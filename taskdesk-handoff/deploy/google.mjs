import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

export const managementScopes = ['script.deployments', 'script.projects']
  .map(scope => 'https://www.googleapis.com/auth/' + scope);

export async function connect(config, work) {
  const { client_id, client_secret, refresh_token } = config;
  assert.ok([client_id, client_secret, refresh_token].every(value => typeof value === 'string' && value.length > 0));
  const options = { redirect: 'error', signal: AbortSignal.timeout(30000) };
  const response = await fetch('https://oauth2.googleapis.com/token', {
    ...options, method: 'POST',
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
  });
  assert.ok(response.ok);
  const token = await response.json();
  assert.ok(typeof token.access_token === 'string' && token.access_token.length > 0);
  assert.deepEqual(token.scope.split(/\s+/).sort(), managementScopes);
  const auth = join(work, '.clasprc.json');
  writeFileSync(auth, JSON.stringify({ tokens: { default: {
    type: 'authorized_user', client_id, client_secret, refresh_token,
    access_token: token.access_token, expiry_date: Date.now() + token.expires_in * 1000,
  } } }), { mode: 0o600 });
  writeFileSync(join(work, '.clasp.json'), JSON.stringify({ scriptId: config.scriptId, rootDir: 'src' }));
  const project = 'https://script.googleapis.com/v1/projects/' + config.scriptId;
  const target = '/deployments/' + config.deploymentId;
  async function request(path, method = 'GET', body) {
    const response = await fetch(project + path, {
      redirect: 'error', signal: AbortSignal.timeout(30000), method,
      headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.ok(response.ok);
    return response.json();
  }
  return {
    deployment: () => request(target),
    files: async version => (await request('/content' + (version ? '?versionNumber=' + version : ''))).files,
    push() {
      const cli = fileURLToPath(new URL('./node_modules/@google/clasp/build/src/index.js', import.meta.url));
      execFileSync(process.execPath, [cli, '--auth', auth, 'push', '--force'], {
        cwd: work, windowsHide: true, timeout: 120000, stdio: 'ignore',
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: work, USERPROFILE: work },
      });
    },
    version: async description => (await request('/versions', 'POST', { description })).versionNumber,
    update: (versionNumber, description) => request(target, 'PUT', {
      deploymentConfig: { versionNumber, manifestFileName: 'appsscript', description },
    }),
  };
}
