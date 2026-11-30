import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { completeSuitePassed } from '../deploy/check-tests.mjs';
import { approvedHead } from '../deploy/review.mjs';
import { release, sourceTypes } from '../deploy/release.mjs';
import { connect, managementScopes } from '../deploy/google.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a skipped, missing or failing required browser test blocks deployment', () => {
  const tap = 'ok 1 - BUG-006/007: a\nok 2 - BUG-003/004/008: b\nok 3 - BUG-005: c\n' +
    'ok 4 - same-page retry after a lost reply\n# skipped 0\n# todo 0\n';
  assert.ok(completeSuitePassed(tap, 0));
  assert.equal(completeSuitePassed(tap.replace('skipped 0', 'skipped 1'), 0), false);
  assert.equal(completeSuitePassed(tap.replace('BUG-005', 'different'), 0), false);
  assert.equal(completeSuitePassed(tap, 1), false);
});

test('release review must approve the final PR head and survive later review decisions', () => {
  const pr = { head: { sha: 'approved-head' }, user: { id: 10 } };
  const approval = { state: 'APPROVED', commit_id: pr.head.sha, user: { id: 11 }, author_association: 'COLLABORATOR' };
  assert.ok(approvedHead(pr, [approval]));
  for (const changes of [{ state: 'DISMISSED' }, { state: 'CHANGES_REQUESTED' }, { commit_id: 'stale' },
    { author_association: 'NONE' }, { user: pr.user }]) {
    assert.equal(approvedHead(pr, [{ ...approval, ...changes }]), false);
  }
  assert.equal(approvedHead(pr, [approval, { ...approval, state: 'CHANGES_REQUESTED' }]), false);
});

const deploymentId = 'synthetic-development';
const scriptId = 'synthetic-script';
const config = { deploymentId, scriptId };
const sample = Object.entries(sourceTypes).map(([file, type]) => ({
  name: file.split('.')[0], type, source: file === 'appsscript.json'
    ? readFileSync(new URL('../src/appsscript.json', import.meta.url), 'utf8') : 'synthetic approved source',
}));

function fixture() {
  const previous = structuredClone(sample);
  previous[0].source = 'synthetic previous source';
  const deployment = {
    deploymentId, deploymentConfig: { scriptId, manifestFileName: 'appsscript', versionNumber: 4 },
    entryPoints: [{ entryPointType: 'WEB_APP', webApp: {
      url: 'https://script.google.com/macros/s/' + deploymentId + '/exec',
      entryPointConfig: { access: 'MYSELF', executeAs: 'USER_DEPLOYING' },
    } }],
  };
  const state = { draft: previous, immutable: sample, writes: [], deployment, previous,
    record: { gitSha: 'a'.repeat(40), result: 'failure' } };
  state.api = {
    deployment: () => structuredClone(deployment),
    files: version => version === 4 ? previous : version === 5 ? state.immutable : state.draft,
    push() { state.writes.push('push'); state.draft = sample; },
    version(description) {
      assert.ok(description.includes(state.record.gitSha));
      state.writes.push('version');
      return 5;
    },
    update(version) { state.writes.push('update'); deployment.deploymentConfig.versionNumber = version; },
  };
  return state;
}

test('development release records prior version before push and verifies the same URL', async () => {
  const s = fixture(), checkpoints = [];
  await release(s.api, config, sample, s.record, () => checkpoints.push(structuredClone(s.record)));
  assert.deepEqual(s.writes, ['push', 'version', 'update']);
  assert.equal(checkpoints[0].previousVersion, 4);
  assert.equal(checkpoints[1].appsScriptVersion, 5);
  assert.equal(s.record.result, 'success');
});

test('invalid deployment identities, policies, source and draft drift fail before writes', async () => {
  for (const change of [
    s => { s.deployment.deploymentId = 'other'; },
    s => { s.deployment.deploymentConfig.scriptId = 'another-script'; },
    s => { delete s.deployment.deploymentConfig.versionNumber; },
    s => { s.deployment.entryPoints[0].webApp.entryPointConfig.access = 'ANYONE'; },
    s => { s.deployment.entryPoints[0].webApp.url += '-other'; },
    s => { s.draft = []; },
    s => { s.previous.push({ name: 'RemoteOnly', type: 'SERVER_JS', source: '' }); },
    (_, files) => { files.find(f => f.type === 'JSON').source = '{}'; },
    (_, files) => { files.pop(); },
  ]) {
    const s = fixture(), files = structuredClone(sample);
    change(s, files);
    await assert.rejects(release(s.api, config, files, s.record));
    assert.deepEqual(s.writes, []);
  }
});

test('stops on wrong immutable bytes, failed write, or unconfirmed readback', async () => {
  for (const [setup, writes] of [
    [s => { s.api.push = () => { throw Error('synthetic'); }; }, []],
    [s => { s.api.version = () => { throw Error('synthetic'); }; }, ['push']],
    [s => { s.immutable = s.previous; }, ['push', 'version']],
    [s => { s.api.update = () => { throw Error('synthetic'); }; }, ['push', 'version']],
    [s => { s.api.update = () => s.writes.push('update'); }, ['push', 'version', 'update']],
  ]) {
    const s = fixture();
    setup(s);
    await assert.rejects(release(s.api, config, sample, s.record));
    assert.deepEqual(s.writes, writes);
    assert.equal(s.record.result, 'failure');
  }
});

test('API adapter addresses one fixed deployment with PUT and rejects over-scoped grants', async t => {
  const work = mkdtempSync(join(tmpdir(), 'taskdesk-adapter-test-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  let scope = managementScopes.join(' ');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options]);
    return { ok: true, json: () => ({ access_token: 'fixture', expires_in: 3600, scope }) };
  });
  const fake = { ...config, client_id: 'test', client_secret: 'test', refresh_token: 'test' };
  const api = await connect(fake, work);
  await api.update(5, 'fixture');
  assert.equal(calls[1][0], 'https://script.googleapis.com/v1/projects/synthetic-script/deployments/synthetic-development');
  assert.equal(calls[1][1].method, 'PUT');
  assert.deepEqual(JSON.parse(calls[1][1].body).deploymentConfig, {
    versionNumber: 5, manifestFileName: 'appsscript', description: 'fixture',
  });
  scope += ' https://www.googleapis.com/auth/drive';
  await assert.rejects(connect(fake, work));
});
