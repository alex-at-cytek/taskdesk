const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { browser, runBrowser } = require('./browser-mock.cjs');

const browserOptions = { skip: browser ? false : 'Set TASKDESK_BROWSER to a Chrome or Edge executable' };
function capture(env, title) {
  return env.call('createTask', { operation_id: randomUUID(), title });
}

test('BUG-006/007: editor selections reach the request and survive readback', browserOptions, async () => {
  const { calls, env } = await runBrowser(async ({ q, click, set, check, settle }) => {
    await settle();
    click('[data-view="Projects"]');
    click('#new-project');
    set('#project-fields [name=name]', 'Synthetic project');
    set('#project-fields [name=domain]', 'WORK');
    click('#save-edit');
    await settle();
    check(q('#status').textContent.includes('Work'), 'missing persisted project domain');
    click('.details');
    check(q('#project-fields [name=domain]').value === 'WORK', 'domain did not round trip');
    click('#close-editor');
    click('[data-view="Inbox"]');
    set('#capture-title', 'Synthetic task');
    click('#capture button');
    await settle();
    click('.details');
    set('#task-fields [name=priority]', 'P1');
    click('#editor-mode');
    check(!q('#edit-form').hidden && q('#editor-status').textContent.includes('Save'), 'unsaved field lost');
    click('#save-edit');
    await settle();
    check(q('#status').textContent.includes('P1'), 'missing persisted priority');
    click('#refresh');
    await settle();
    click('.details');
    check(q('[name=priority]').value === 'P1', 'priority did not round trip');
  });
  assert.equal(calls.find(c => c.method === 'createProject').args[0].domain, 'WORK');
  assert.equal(calls.find(c => c.method === 'updateTask').args[0].changes.priority, 'P1');
  const workspace = env.call('getWorkspace');
  assert.equal(workspace.projects[0].domain, 'WORK');
  assert.equal(workspace.tasks[0].priority, 'P1');
});

test('BUG-003/004/008: explicit moves validate dates, show their destination and audit exactly once', browserOptions, async () => {
  const { calls, env } = await runBrowser(async ({ q, click, set, check, settle }) => {
    await settle();
    async function move(status, label, date) {
      click('.details');
      click('#editor-mode');
      check(q('#edit-form').hidden && q('#move-task').disabled, 'status mode should require a choice');
      set('#new-status', status);
      check(q('#move-task').textContent === 'Move to ' + label, 'wrong destination on submit button');
      if (date) {
        set('#new-review', '2026-02-30');
        check(!q('#new-review').validity.valid, 'impossible/empty date accepted');
        click('#move-task');
        await settle();
        check(q('#editor').open, 'invalid move closed editor');
        set('#new-review', date);
      } else check(q('#new-review-label').hidden, 'unexpected required date');
      click('#move-task');
      await settle();
      check(!q('#editor').open, 'move did not close the editor');
      check(q('#status').textContent.includes(label), 'missing saved status');
      check(q('.meta')?.textContent.includes(label), 'task disappeared after move');
      if (date) check(q('#status').textContent.includes(date) && q('.meta').textContent.includes(date), 'missing saved date');
    }
    await move('WAITING', 'Waiting', '2026-12-03');
    check(q('#heading').textContent === 'Waiting & deferred', 'wrong Waiting destination');
    await move('ACTIVE', 'Active');
    await move('DEFERRED', 'Deferred', '2026-12-04');
    await move('IN_PROGRESS', 'In progress');
    click('#refresh');
    await settle();
    check(q('.meta').textContent.includes('In progress'), 'start missing after refresh');
  }, { prepare: env => capture(env, 'Synthetic lifecycle') });
  const inputs = calls.filter(c => c.method === 'transitionTask').map(c => c.args[0]);
  assert.deepEqual(inputs.map(i => [i.expected_version, i.status, i.review_date]), [
    [1, 'WAITING', '2026-12-03'], [2, 'ACTIVE', undefined],
    [3, 'DEFERRED', '2026-12-04'], [4, 'IN_PROGRESS', undefined],
  ]);
  const history = env.rows('TaskHistory').slice(1);
  const journal = env.rows('OperationJournal').slice(1);
  assert.deepEqual(history.map(row => row[1]), journal.map(row => row[0]));
  assert.deepEqual(history.slice(1).map(row => row[1]), inputs.map(i => i.operation_id));
  assert.equal(new Set(journal.map(row => row[0])).size, 5);
  assert.ok(journal.every(row => row[8] === 'COMMITTED'));
  assert.deepEqual(history.map(row => JSON.parse(row[5]).version), [1, 2, 3, 4, 5]);
  assert.deepEqual(history.map(row => JSON.parse(row[5]).status), ['INBOX', 'WAITING', 'ACTIVE', 'DEFERRED', 'IN_PROGRESS']);
});

test('BUG-005: task search spans statuses, respects domain, and clears back to the selected view', browserOptions, async () => {
  await runBrowser(async ({ q, click, set, check, settle }) => {
    await settle();
    click('[data-view="Today"]');
    set('#search', '  MiXeD  ');
    check(q('#heading').textContent === 'Task search results' && q('#summary').textContent.startsWith('3 tasks'), 'global text match');
    set('#domain', 'WORK');
    check(q('.item-title').textContent === 'Synthetic closed' && q('#summary').textContent === '1 task · Work', 'project and domain match');
    set('#domain', 'PERSONAL');
    check(q('#summary').textContent === '1 task · Personal', 'Personal filter');
    set('#search', 'no synthetic match');
    check(q('.empty').textContent.includes('domain'), 'empty search feedback');
    set('#search', '');
    check(q('#heading').textContent === 'Today' && q('.empty'), 'clear search did not restore Today');
    set('#domain', 'ALL');
    set('#search', 'mixed');
    click('[data-view="Inbox"]');
    check(q('#search').value === '' && q('#summary').textContent === '2 tasks', 'navigation retained stale query');
    click('[data-view="Projects"]');
    set('#search', 'mixed');
    check(q('#summary').textContent === '1 project · All domains', 'project search');
  }, { prepare(env) {
    const project = env.call('createProject', { operation_id: randomUUID(), name: 'Mixed project' });
    const closed = capture(env, 'Synthetic closed');
    env.call('updateTask', { operation_id: randomUUID(), expected_version: 1, id: closed.task_id,
      changes: { project_id: project.project_id, domain: 'WORK' } });
    env.call('completeTask', { operation_id: randomUUID(), expected_version: 2, id: closed.task_id });
    const personal = capture(env, 'Synthetic mixed personal');
    env.call('updateTask', { operation_id: randomUUID(), expected_version: 1, id: personal.task_id, changes: { domain: 'PERSONAL' } });
    capture(env, 'Synthetic mixed unassigned');
  } });
});

test('same-page retry after a lost reply and failed refresh preserves one commit', browserOptions, async () => {
  let loseReply = true;
  let failRefresh = false;
  const { calls, env } = await runBrowser(async ({ q, click, set, check, settle }) => {
    await settle();
    click('.details');
    click('#editor-mode');
    set('#new-status', 'IN_PROGRESS');
    click('#move-task');
    await settle();
    check(!q('#editor-retry').hidden && q('#move-task').disabled, 'uncertain mutation allowed a new write');
    click('#editor-retry');
    await settle();
    check(q('#status').textContent.includes('In progress') && q('#status').textContent.includes('Refresh'), 'lost confirmation after failed read');
    click('#refresh');
    await settle();
    check(q('.meta').textContent.includes('In progress') && q('#retry').hidden, 'missing recovered task');
  }, { prepare: env => capture(env, 'Synthetic retry'), invoke(env, method, args) {
    if (method === 'getWorkspace' && failRefresh) {
      failRefresh = false;
      throw new Error('Synthetic read failure');
    }
    const saved = env.call(method, ...args);
    if (method === 'transitionTask') {
      if (loseReply) { loseReply = false; throw new Error('Synthetic lost reply'); }
      failRefresh = true;
    }
    return saved;
  } });
  const retries = calls.filter(c => c.method === 'transitionTask');
  assert.equal(retries.length, 2);
  assert.deepEqual(retries[0].args, retries[1].args);
  assert.equal(env.rows('TaskHistory').length, 3);
  assert.equal(env.rows('OperationJournal').length, 3);
});
