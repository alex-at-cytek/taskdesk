const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { createEnvironment } = require('./apps-script-mock.cjs');

function configured() {
  const env = createEnvironment();
  env.call('initializeTaskDesk');
  return env;
}

function input(fields = {}) {
  return { operation_id: randomUUID(), ...fields };
}

function change(record, fields = {}) {
  return input({ id: record.task_id || record.project_id, expected_version: record.version, ...fields });
}

function createTask(env, title = 'Synthetic task') {
  return env.call('createTask', input({ title }));
}

function records(env, sheet) {
  const [header, ...rows] = env.rows(sheet);
  return rows.map(row => Object.fromEntries(header.map((key, index) => [key, row[index]])));
}

test('schema initialization resumes after a partial setup and preserves data on subsequent runs', () => {
  const env = createEnvironment();
  assert.throws(() => env.call('getWorkspace'), /SETUP_REQUIRED/);
  env.failAt('Projects', 'afterWrite');
  assert.throws(() => env.call('initializeTaskDesk'), /SERVICE_ERROR/);
  assert.equal(env.isLocked(), false);
  assert.deepEqual(env.call('initializeTaskDesk'), { version: '1', initialized: true });
  const task = createTask(env);
  const count = env.writes.length;
  assert.deepEqual(env.call('initializeTaskDesk'), { version: '1', initialized: false });
  assert.equal(env.writes.length, count);
  assert.deepEqual(env.call('getTask', task.task_id), task);
  assert.equal(records(env, 'Settings')[0].setting_value, '1');
  assert.equal(records(env, 'OperationJournal')[0].status, 'COMMITTED');
});

test('schema refuses incompatible sandbox headers and unversioned rows', () => {
  const legacy = createEnvironment();
  legacy.book.insertSheet('Tasks').rows.push(['id', 'title', 'domain'], ['legacy', 'Synthetic']);
  assert.throws(() => legacy.call('initializeTaskDesk'), /SCHEMA_MISMATCH/);
  assert.equal(legacy.writes.length, 0);

  const seeded = configured();
  createTask(seeded);
  seeded.rows('Settings').pop();
  const writes = seeded.writes.length;
  assert.throws(() => seeded.call('initializeTaskDesk'), /SCHEMA_MISMATCH/);
  assert.equal(seeded.writes.length, writes);
});

test('title-only capture generates a UUID, version 1, Inbox defaults and one audit event', () => {
  const env = configured();
  const request = input({ title: '  007  ' });
  const task = env.call('createTask', request);
  assert.match(task.task_id, /^[a-f0-9-]{36}$/);
  assert.equal(task.title, '007');
  assert.equal(task.domain, 'UNASSIGNED');
  assert.equal(task.priority, 'UNASSIGNED');
  assert.equal(task.status, 'INBOX');
  assert.equal(task.version, 1);
  assert.equal(task.completed_at, null);
  assert.equal(task.created_at, task.updated_at);
  assert.deepEqual(env.call('createTask', { title: '007', operation_id: request.operation_id }), task);
  assert.deepEqual(env.call('listTasks'), [task]);
  const [event] = records(env, 'TaskHistory');
  assert.equal(event.event_id, request.operation_id);
  assert.equal(event.actor, 'owner@example.test');
  assert.equal(event.old_values, 'null');
  assert.deepEqual(JSON.parse(event.new_values), task);
});

test('all task lifecycle transitions agree with the approved matrix', () => {
  const env = configured();
  const matrix = {
    INBOX: ['ACTIVE', 'IN_PROGRESS', 'WAITING', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
    ACTIVE: ['IN_PROGRESS', 'WAITING', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
    IN_PROGRESS: ['ACTIVE', 'WAITING', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
    WAITING: ['ACTIVE', 'IN_PROGRESS', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
    DEFERRED: ['ACTIVE', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'CANCELLED'],
    COMPLETED: ['ACTIVE'],
    CANCELLED: ['ACTIVE'],
  };
  const review = ['WAITING', 'DEFERRED'];
  function move(task, status) {
    if (status === 'COMPLETED') return env.call('completeTask', change(task));
    if (status === 'CANCELLED') return env.call('cancelTask', change(task));
    if (status === 'ACTIVE' && ['COMPLETED', 'CANCELLED'].includes(task.status)) {
      return env.call('reopenTask', change(task));
    }
    const fields = review.includes(status) ? { status, review_date: '2026-12-06' } : { status };
    return env.call('transitionTask', change(task, fields));
  }
  assert.deepEqual(env.call('getWorkspace').transitions, matrix);
  for (const [from, targets] of Object.entries(matrix)) {
    for (const to of Object.keys(matrix)) {
      let task = createTask(env, from + ' to ' + to);
      if (from !== 'INBOX') task = move(task, from);
      if (targets.includes(to)) {
        const next = move(task, to);
        assert.equal(next.status, to);
        assert.equal(next.task_id, task.task_id);
        assert.equal(next.version, task.version + 1);
        assert.equal(Boolean(next.completed_at), to === 'COMPLETED');
      } else {
        const count = env.writes.length;
        assert.throws(() => move(task, to), /INVALID_TRANSITION/);
        assert.equal(env.writes.length, count);
      }
    }
  }
});

test('terminal actions preserve audit trail and manual reactivation requires the intended entry point', () => {
  const env = configured();
  const task = createTask(env);
  const done = env.call('completeTask', change(task));
  assert.ok(done.completed_at);
  assert.throws(() => env.call('transitionTask', change(done, { status: 'ACTIVE' })), /INVALID_TRANSITION/);
  const reopened = env.call('reopenTask', change(done));
  assert.equal(reopened.completed_at, null);
  const cancelled = env.call('cancelTask', change(reopened));
  assert.equal(cancelled.task_id, task.task_id);
  assert.equal(env.call('reopenTask', change(cancelled)).status, 'ACTIVE');
  assert.deepEqual(records(env, 'TaskHistory').map(event => event.action),
    ['CREATE', 'COMPLETE', 'REOPEN', 'CANCEL', 'REOPEN']);
  assert.ok(JSON.parse(records(env, 'TaskHistory')[2].old_values).completed_at);
});

test('Waiting and Deferred require explicit real review dates, and reactivation is manual', () => {
  const env = configured();
  const task = createTask(env);
  const start = env.writes.length;
  for (const fields of [{ status: 'WAITING' }, { status: 'DEFERRED', review_date: '2026-02-29' }]) {
    assert.throws(() => env.call('transitionTask', change(task, fields)), /INVALID_INPUT/);
  }
  assert.equal(env.writes.length, start);
  const waiting = env.call('transitionTask', change(task, { status: 'WAITING', review_date: '2024-02-29' }));
  assert.equal(env.call('getTask', task.task_id).status, 'WAITING');
  assert.throws(() => env.call('updateTask', change(waiting, { changes: { review_date: null } })), /INVALID_INPUT/);
  assert.throws(() => env.call('transitionTask', change(waiting, { status: 'DEFERRED' })), /INVALID_INPUT/);
  assert.equal(env.call('transitionTask', change(waiting, { status: 'ACTIVE', review_date: null })).review_date, null);
});

test('task validation rejects malformed, formula-like and unapproved inputs without writes', () => {
  const env = configured();
  const task = createTask(env);
  const invalid = [
    ['createTask', input({ title: ' ', domain: 'WORK' })],
    ['createTask', input({ title: '    ' })],
    ['createTask', input({ title: 'a'.repeat(201) })],
    ['createTask', input({ title: ' \t=SUM(1)' })],
    ['updateTask', change(task, { changes: { description: '+1+2' } })],
    ['updateTask', change(task, { changes: { next_action: '@unsafe' } })],
    ['updateTask', change(task, { changes: { domain: 'HIDDEN' } })],
    ['updateTask', change(task, { changes: { priority: 'P5' } })],
    ['updateTask', change(task, { changes: { hard_deadline: '2026-04-31' } })],
    ['updateTask', change(task, { changes: { source_url: 'javascript:alert(1)' } })],
    ['updateTask', change(task, { changes: { source_url: 'https://a.test@b.test' } })],
    ['updateTask', change(task, { changes: { source_url: 'https://a.test\\b.test' } })],
    ['updateTask', change(task, { changes: { estimated_minutes: 0 } })],
    ['updateTask', change(task, { changes: { estimated_minutes: 1000000000000000 } })],
    ['updateTask', change(task, { changes: { task_id: randomUUID(), version: 3 } })],
    ['updateTask', change(task, { expected_version: '1', changes: { title: 'changed' } })],
    ['updateTask', change(task, { changes: {} })],
    ['completeTask', { id: task.task_id, expected_version: task.version }],
  ];
  const count = env.writes.length;
  for (const [method, request] of invalid) assert.throws(() => env.call(method, request), /INVALID_INPUT/);
  assert.equal(env.writes.length, count);
  assert.deepEqual(env.call('getTask', task.task_id), task);
});

test('project create, retrieve, list, edit and archive preserve references and version history', () => {
  const env = configured();
  const request = input({ name: 'Synthetic project', domain: 'WORK' });
  const project = env.call('createProject', request);
  assert.deepEqual(env.call('createProject', request), project);
  assert.equal(project.version, 1);
  assert.equal(project.status, 'ACTIVE');
  assert.deepEqual(env.call('getProject', project.project_id), project);
  assert.deepEqual(env.call('listProjects'), [project]);
  const edited = env.call('updateProject', change(project, { changes: { name: 'Synthetic renamed project' } }));
  assert.equal(edited.version, 2);
  assert.throws(() => env.call('archiveProject', change(project)), /STALE_VERSION/);

  const original = createTask(env);
  const linked = env.call('updateTask', change(original, { changes: {
    domain: 'WORK', project_id: edited.project_id, source_url: 'https://example.test/resource?q=1',
    suggested_due_date: '2026-12-01', hard_deadline: '2026-12-20', planned_date: '2026-12-12',
  } }));
  assert.equal(env.call('listTasks', { search: 'RENAMED', domain: 'WORK' })[0].task_id, linked.task_id);
  assert.equal(env.call('getTask', linked.task_id).source_url, 'https://example.test/resource?q=1');
  const archived = env.call('archiveProject', change(edited));
  assert.equal(archived.status, 'ARCHIVED');
  assert.equal(archived.version, 3);
  assert.equal(env.call('getTask', linked.task_id).project_id, archived.project_id);
  assert.throws(() => env.call('updateProject', change(archived, { changes: { name: 'No' } })), /INVALID_TRANSITION/);
  const unassigned = createTask(env, 'Unassigned');
  for (const id of [archived.project_id, randomUUID()]) {
    assert.throws(() => env.call('updateTask', change(unassigned, { changes: { project_id: id } })), /INVALID_PROJECT/);
  }
  assert.equal(env.call('updateTask', change(linked, { changes: { project_id: archived.project_id, title: 'Updated' } })).version, 3);
  assert.deepEqual(records(env, 'OperationJournal').filter(row => row.entity_type === 'PROJECT')
    .map(row => [row.operation_type, row.status]), [['CREATE', 'COMMITTED'], ['UPDATE', 'COMMITTED'], ['ARCHIVE', 'COMMITTED']]);
});

test('domain and text filters can be combined and All includes unassigned', () => {
  const env = configured();
  const inbox = createTask(env, 'Unassigned synthetic');
  const work = env.call('updateTask', change(createTask(env, 'Work synthetic'), { changes: { domain: 'WORK' } }));
  const personal = env.call('updateTask', change(createTask(env, 'Personal synthetic'), { changes: { domain: 'PERSONAL' } }));
  assert.deepEqual(env.call('listTasks', { domain: 'ALL', search: 'SYNTH' }), [inbox, work, personal]);
  assert.deepEqual(env.call('listTasks', { domain: 'WORK' }), [work]);
  assert.deepEqual(env.call('listTasks', { domain: 'PERSONAL' }), [personal]);
  assert.deepEqual(env.call('listTasks', { status: 'ACTIVE' }), []);
  assert.throws(() => env.call('listTasks', { search: [] }), /INVALID_INPUT/);
});

test('lock contention and competing versions prevent conflicting mutations', () => {
  const env = configured();
  const task = createTask(env);
  const first = change(task, { changes: { title: 'First' } });
  const second = change(task, { changes: { title: 'Second' } });
  const count = env.writes.length;
  env.setBusy(true);
  assert.throws(() => env.call('updateTask', first), /BUSY/);
  assert.equal(env.writes.length, count);
  env.setBusy(false);
  const updated = env.call('updateTask', first);
  assert.throws(() => env.call('updateTask', second), /STALE_VERSION/);
  assert.equal(env.call('getTask', task.task_id).title, 'First');
  env.call('completeTask', change(updated));
  assert.deepEqual(env.call('updateTask', first), updated);
  assert.throws(() => env.call('updateTask', { ...first, changes: { title: 'Different request' } }), /OPERATION_ID_REUSED/);
  assert.throws(() => env.call('createProject', { name: 'Different entity', operation_id: first.operation_id }), /OPERATION_ID_REUSED/);
  assert.equal(records(env, 'TaskHistory').length, 3);
});

for (const [sheet, stage, status] of [
  ['OperationJournal', 'beforeWrite', 'PREPARED'],
  ['OperationJournal', 'flush', 'PREPARED'],
  ['Tasks', 'beforeWrite'],
  ['Tasks', 'afterWrite'],
  ['TaskHistory', 'beforeWrite'],
  ['TaskHistory', 'afterWrite'],
  ['OperationJournal', 'beforeWrite', 'COMMITTED'],
  ['OperationJournal', 'flush', 'COMMITTED'],
]) {
  test('retry recovers once after failure at ' + [sheet, stage, status].filter(Boolean).join(' '), () => {
    const env = configured();
    const request = input({ title: 'Synthetic retry' });
    const firstWrite = env.writes.length;
    env.failAt(sheet, stage, status);
    assert.throws(() => env.call('createTask', request), /SERVICE_ERROR/);
    assert.equal(env.isLocked(), false);
    const result = env.call('createTask', request);
    assert.deepEqual(env.call('createTask', request), result);
    assert.deepEqual(env.call('listTasks'), [result]);
    assert.equal(records(env, 'TaskHistory').length, 1);
    assert.equal(records(env, 'OperationJournal').length, 1);
    assert.deepEqual(env.writes.slice(firstWrite).map(write => [write.name, write.status]), [
      ['OperationJournal', 'PREPARED'], ['Tasks', null], ['TaskHistory', null], ['OperationJournal', 'COMMITTED'],
    ]);
  });
}

test('workspace reconciliation resumes an update while unrelated mutations and invalid reads leave pending work alone', () => {
  const env = configured();
  const task = createTask(env);
  const request = change(task, { changes: { title: 'Recovered change' } });
  env.failAt('TaskHistory', 'beforeWrite');
  assert.throws(() => env.call('updateTask', request), /SERVICE_ERROR/);
  const count = env.writes.length;
  assert.throws(() => createTask(env, 'Unrelated'), /RECOVERY_REQUIRED/);
  assert.throws(() => env.call('getTask', 'bad-id'), /INVALID_INPUT/);
  assert.equal(env.writes.length, count);
  const [result] = env.call('getWorkspace').tasks;
  assert.equal(result.title, 'Recovered change');
  assert.equal(result.version, 2);
  assert.deepEqual(env.call('updateTask', request), result);
  assert.deepEqual(env.call('recoverTaskDesk'), { status: 'IDLE' });
  assert.equal(records(env, 'TaskHistory').length, 2);
});

test('project recovery recognizes an already-written authoritative change', () => {
  const env = configured();
  const project = env.call('createProject', input({ name: 'Synthetic project' }));
  const request = change(project);
  env.failAt('Projects', 'afterWrite');
  assert.throws(() => env.call('archiveProject', request), /SERVICE_ERROR/);
  assert.deepEqual(env.call('recoverTaskDesk'), { status: 'COMMITTED', operation_id: request.operation_id });
  const archived = env.call('archiveProject', request);
  assert.equal(archived.version, 2);
  assert.equal(archived.status, 'ARCHIVED');
  assert.equal(records(env, 'Projects').length, 1);
  assert.equal(records(env, 'OperationJournal').length, 2);
});

test('recovery quarantines an out-of-band conflict without overwriting the entity or appending audit', () => {
  const env = configured();
  const task = createTask(env);
  const request = change(task, { changes: { title: 'Journal intent' } });
  env.failAt('Tasks', 'beforeWrite');
  assert.throws(() => env.call('updateTask', request), /SERVICE_ERROR/);
  env.rows('Tasks')[1][1] = 'Out-of-band synthetic change';
  assert.deepEqual(env.call('recoverTaskDesk'), { status: 'QUARANTINED', operation_id: request.operation_id });
  assert.equal(env.call('getTask', task.task_id).title, 'Out-of-band synthetic change');
  assert.equal(records(env, 'TaskHistory').length, 1);
  const journal = records(env, 'OperationJournal').at(-1);
  assert.equal(journal.status, 'QUARANTINED');
  assert.match(journal.error_details, /differs/);
  assert.equal(env.call('getWorkspace').quarantined, 1);
  assert.throws(() => env.call('updateTask', request), /QUARANTINED/);
  assert.throws(() => env.call('cancelTask', change(task)), /QUARANTINED/);
  assert.ok(createTask(env, 'Unrelated task'));
});

test('a conflicting audit event is quarantined without rewriting audit history', () => {
  const env = configured();
  const task = createTask(env);
  const request = change(task);
  env.failAt('OperationJournal', 'beforeWrite', 'COMMITTED');
  assert.throws(() => env.call('completeTask', request), /SERVICE_ERROR/);
  env.rows('TaskHistory').at(-1)[3] = 'Altered event';
  assert.equal(env.call('recoverTaskDesk').status, 'QUARANTINED');
  assert.match(records(env, 'OperationJournal').at(-1).error_details, /audit event/);
  assert.equal(records(env, 'TaskHistory').at(-1).action, 'Altered event');
});

test('revalidation after preparing an operation detects a change during the original request', () => {
  const env = configured();
  const task = createTask(env);
  env.failAt('OperationJournal', 'flush', 'PREPARED', () => {
    env.rows('Tasks')[1][1] = 'Intervening synthetic change';
  });
  assert.throws(() => env.call('cancelTask', change(task)), /QUARANTINED/);
  assert.equal(env.call('getTask', task.task_id).title, 'Intervening synthetic change');
  assert.equal(records(env, 'TaskHistory').length, 1);
});

test('owner identity is required for page, database initialization, reads, recovery and mutations', () => {
  const env = configured();
  assert.deepEqual(env.call('doGet'), { file: 'Index', title: 'TaskDesk' });
  const count = env.writes.length;
  for (const caller of ['guest@example.test', '']) {
    env.setCaller(caller);
    for (const method of ['doGet', 'initializeTaskDesk', 'getWorkspace', 'recoverTaskDesk', 'listTasks', 'createTask']) {
      assert.throws(() => env.call(method, input({ title: 'Synthetic' })), /FORBIDDEN/);
    }
  }
  assert.equal(env.writes.length, count);
});

test('recovery quarantines a modified intended snapshot before applying it', () => {
  const env = configured();
  const task = createTask(env);
  const request = change(task, { changes: { title: 'Synthetic intent' } });
  env.failAt('Tasks', 'beforeWrite');
  assert.throws(() => env.call('updateTask', request), /SERVICE_ERROR/);
  const row = env.rows('OperationJournal').at(-1);
  const column = env.rows('OperationJournal')[0].indexOf('after_state');
  row[column] = JSON.stringify({ ...JSON.parse(row[column]), title: 'Synthetic conflicting snapshot' });
  assert.equal(env.call('recoverTaskDesk').status, 'QUARANTINED');
  assert.deepEqual(env.call('getTask', task.task_id), task);
  assert.equal(records(env, 'TaskHistory').length, 1);
});
