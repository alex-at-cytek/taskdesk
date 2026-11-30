const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { createEnvironment } = require('./apps-script-mock.cjs');

for (const [cause, category] of [
  ['Authorization required', 'AUTHORIZATION_OR_PERMISSION'],
  ['Quota exceeded', 'QUOTA_OR_RATE_LIMIT'],
  ['Unexpected failure', 'UNEXPECTED_EXCEPTION'],
]) {
  test('ENG-001 records only the fixed operation and category for ' + category, () => {
    const env = createEnvironment();
    env.call('initializeTaskDesk');
    const request = { title: 'Synthetic private content', operation_id: randomUUID() };
    env.failAt('Tasks', 'beforeWrite', null, () => {
      throw new Error(cause + ' synthetic-token owner@example.test ' + JSON.stringify(request));
    });
    assert.throws(() => env.call('createTask', request), {
      message: 'SERVICE_ERROR: The request could not be confirmed. Retry the same action or refresh.',
    });
    assert.deepEqual(env.diagnostics, [['TaskDesk TASK_CREATE ' + category]]);
    assert.equal(env.isLocked(), false);
    env.call('createTask', request);
    assert.equal(env.rows('TaskHistory').length, 2);
    assert.equal(env.rows('OperationJournal')[1][8], 'COMMITTED');
  });
}

test('ENG-001 preserves expected validation and owner errors', () => {
  const env = createEnvironment();
  env.call('initializeTaskDesk');
  assert.throws(() => env.call('createTask', { title: '', operation_id: randomUUID() }), /INVALID_INPUT:/);
  env.setCaller('other@example.test');
  assert.throws(() => env.call('getWorkspace'), /FORBIDDEN:/);
  assert.deepEqual(env.diagnostics, []);
  assert.equal(env.rows('OperationJournal').length, 1);
});
