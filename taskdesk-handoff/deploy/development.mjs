import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyReview } from './review.mjs';
import { connect } from './google.mjs';
import { release, sourceTypes, validateSource } from './release.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const privateDir = join(homedir(), '.config', 'taskdesk-development');
const ci = process.env.GITHUB_ACTIONS === 'true';
const record = { gitSha: null, deploymentId: null, previousVersion: null, appsScriptVersion: null,
  stage: 'authorize revision', result: 'in progress' };
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
let work, lock, journal;
function checkpoint() {
  const line = JSON.stringify({ ...record, timestamp: new Date().toISOString() }) + '\n';
  if (journal) appendFileSync(journal, line, { mode: 0o600 });
  if (ci) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n    ' + line);
}
try {
  const [confirm, sha, ...extra] = process.argv.slice(2);
  assert.ok(confirm === 'authorize-development' && /^[0-9a-f]{40}$/.test(sha) && !extra.length);
  record.gitSha = sha;
  const verifyRevision = () => {
    assert.equal(git('rev-parse', 'HEAD').trim(), sha);
    assert.equal(git('status', '--porcelain').trim(), '');
    if (!ci) {
      // Query the canonical main ref each time, independent of local remote configuration.
      assert.equal(git('ls-remote', '--exit-code', 'https://github.com/alex-at-cytek/taskdesk.git',
        'refs/heads/main').split(/\s+/)[0], sha);
    }
  };
  verifyRevision();
  if (ci) {
    assert.equal(process.env.GITHUB_REPOSITORY, 'alex-at-cytek/taskdesk');
    assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch');
    assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
    assert.equal(process.env.GITHUB_REF_PROTECTED, 'true');
    assert.equal(process.env.GITHUB_SHA, sha);
    assert.equal(process.env.GITHUB_RUN_ATTEMPT, '1');
  } else {
    record.stage = 'acquire local lock';
    mkdirSync(privateDir, { recursive: true, mode: 0o700 });
    const lockPath = join(privateDir, 'deployment.lock');
    mkdirSync(lockPath);
    lock = lockPath;
    journal = join(privateDir, 'releases.jsonl');
    record.stage = 'confirm reviewed pull request';
    verifyReview(sha);
    record.stage = 'complete test suite';
    execFileSync(process.execPath, [fileURLToPath(new URL('./check-tests.mjs', import.meta.url))], { stdio: 'inherit' });
    verifyRevision();
  }
  record.stage = 'load development configuration';
  const config = ci ? {
    scriptId: process.env.DEV_SCRIPT_ID, deploymentId: process.env.DEV_DEPLOYMENT_ID,
    client_id: process.env.DEV_CLIENT_ID, client_secret: process.env.DEV_CLIENT_SECRET,
    refresh_token: process.env.DEV_REFRESH_TOKEN,
  } : JSON.parse(readFileSync(join(privateDir, 'development-owner.json'), 'utf8'));
  for (const id of [config.scriptId, config.deploymentId]) assert.ok(typeof id === 'string' && /^[A-Za-z0-9_-]{16,256}$/.test(id));
  record.deploymentId = config.deploymentId;
  record.stage = 'stage tracked source';
  work = mkdtempSync(join(tmpdir(), 'taskdesk-development-'));
  mkdirSync(join(work, 'src'));
  const prefix = 'taskdesk-handoff/src/';
  const paths = git('ls-tree', '-r', '--name-only', sha, '--', prefix).trim().split('\n');
  const files = paths.map(path => {
    const filename = path.slice(prefix.length);
    assert.ok(Object.hasOwn(sourceTypes, filename));
    const source = git('show', sha + ':' + path);
    writeFileSync(join(work, 'src', filename), source);
    return { name: filename.split('.')[0], type: sourceTypes[filename], source };
  });
  validateSource(files);
  record.stage = 'authorize deployment API';
  const api = await connect(config, work);
  await release(api, config, files, record, checkpoint);
} catch {
  record.result = 'failure';
  console.error('Development deployment stopped during ' + record.stage + '. Review the private run record before retrying.');
  process.exitCode = 1;
} finally {
  try {
    if (work) rmSync(work, { recursive: true, force: true });
    checkpoint();
  } finally {
    if (lock) rmSync(lock, { recursive: true });
  }
}
