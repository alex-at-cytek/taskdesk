import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

export const sourceTypes = {
  'Domain.gs': 'SERVER_JS', 'Index.html': 'HTML', 'Operations.gs': 'SERVER_JS',
  'Schema.gs': 'SERVER_JS', 'Web.gs': 'SERVER_JS', 'appsscript.json': 'JSON',
};
const ownerPolicy = { access: 'MYSELF', executeAs: 'USER_DEPLOYING' };
const manifest = {
  timeZone: 'America/Los_Angeles', runtimeVersion: 'V8', exceptionLogging: 'STACKDRIVER',
  oauthScopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/userinfo.email'],
  webapp: ownerPolicy,
};

function content(files) {
  return files.map(({ name, type, source }) => ({
    name, type, source: type === 'JSON' ? JSON.parse(source) : source.replace(/\r\n/g, '\n'),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export function validateSource(files) {
  const normalized = content(files);
  const expected = Object.entries(sourceTypes).map(([file, type]) => [file.split('.')[0], type]).sort();
  assert.deepEqual(normalized.map(f => [f.name, f.type]).sort(), expected);
  assert.deepEqual(normalized.find(f => f.name === 'appsscript').source, manifest);
}

export function targetVersion(deployment, config) {
  const { deploymentId, deploymentConfig, entryPoints } = deployment;
  assert.equal(deploymentId, config.deploymentId);
  assert.equal(deploymentConfig.scriptId, config.scriptId);
  assert.equal(deploymentConfig.manifestFileName, 'appsscript');
  assert.ok(Number.isSafeInteger(deploymentConfig.versionNumber) && deploymentConfig.versionNumber > 0);
  assert.equal(entryPoints.length, 1);
  const entry = entryPoints[0];
  assert.equal(entry.entryPointType, 'WEB_APP');
  assert.deepEqual(entry.webApp.entryPointConfig, ownerPolicy);
  // Workspace domain-specific URLs may have an /a/... prefix.
  const url = new URL(entry.webApp.url);
  assert.equal(url.origin, 'https://script.google.com');
  assert.ok(url.pathname.endsWith('/s/' + deploymentId + '/exec'));
  return deploymentConfig.versionNumber;
}

// Every adapter failure reaches the caller at a named stage. Never retry a write
// after an ambiguous response. Record the old version before the first mutation.
export async function release(api, config, files, record, checkpoint = () => {}) {
  record.stage = 'validate source and target';
  validateSource(files);
  const current = await api.deployment();
  const previous = targetVersion(current, config);
  record.previousVersion = previous;
  const expected = content(files);
  record.stage = 'compare draft and active version';
  const previousFiles = await api.files(previous);
  validateSource(previousFiles);
  const active = content(previousFiles);
  const draft = content(await api.files());
  assert.ok(isDeepStrictEqual(draft, active) || isDeepStrictEqual(draft, expected));
  record.stage = 'push approved source';
  checkpoint();
  await api.push();
  assert.deepEqual(content(await api.files()), expected);
  record.stage = 'create immutable version';
  const description = 'TaskDesk development ' + record.gitSha;
  const version = await api.version(description);
  assert.ok(Number.isSafeInteger(version) && version > previous);
  record.appsScriptVersion = version;
  record.stage = 'verify immutable source and previous deployment';
  assert.deepEqual(content(await api.files(version)), expected);
  assert.equal(targetVersion(await api.deployment(), config), previous);
  record.stage = 'update existing deployment';
  checkpoint();
  await api.update(version, description);
  record.stage = 'verify deployed version and URL';
  const updated = await api.deployment();
  assert.equal(targetVersion(updated, config), version);
  assert.equal(updated.entryPoints[0].webApp.url, current.entryPoints[0].webApp.url);
  record.stage = 'complete';
  record.result = 'success';
}
