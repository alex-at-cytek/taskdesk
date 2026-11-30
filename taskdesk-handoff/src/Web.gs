// Only code-owned operation names and fixed categories reach the execution log.
function tdDiagnosticCategory_(error) {
  const message = typeof error?.message === 'string' ? error.message : '';
  if (/oauth|authoriz|permission|scope|access denied/i.test(message)) return 'AUTHORIZATION_OR_PERMISSION';
  if (/quota|too many times|rate limit/i.test(message)) return 'QUOTA_OR_RATE_LIMIT';
  return 'UNEXPECTED_EXCEPTION';
}

function tdAsOwner_(operation, action) {
  try {
    const owner = Session.getEffectiveUser().getEmail();
    const caller = Session.getActiveUser().getEmail();
    if (!owner || !caller || owner.toLowerCase() !== caller.toLowerCase()) {
      tdFail_('FORBIDDEN', 'TaskDesk is accessible only to its deployment owner.');
    }
    return action(owner.toLowerCase());
  } catch (error) {
    if (error?.taskDeskCode) throw error;
    console.error('TaskDesk ' + operation + ' ' + tdDiagnosticCategory_(error));
    throw new Error('SERVICE_ERROR: The request could not be confirmed. Retry the same action or refresh.');
  }
}

function doGet() {
  return tdAsOwner_('doGet', () => HtmlService.createHtmlOutputFromFile('Index').setTitle('TaskDesk'));
}

function initializeTaskDesk() {
  return tdAsOwner_('initializeTaskDesk', () => tdWithLock_(() => tdInitializeSchema_(tdWorkbook_(), tdNow_())));
}

function recoverTaskDesk() {
  return tdWithStore_('recoverTaskDesk', store => tdRecoverPending_(store));
}

function tdWithStore_(operation, action) {
  return tdAsOwner_(operation, actor => tdWithLock_(() => {
    const book = tdWorkbook_();
    return action(tdStore_(book), actor, book);
  }));
}

function tdRead_(operation, action, validate = () => undefined) {
  return tdWithStore_(operation, (store, actor, book) => {
    const input = validate();
    tdRecoverPending_(store);
    return action(store, book, input);
  });
}

function tdMutate_(entity, operation, input) {
  return tdWithStore_(entity + '_' + operation, (store, actor) => tdRunMutation_(store, entity, operation, tdRequest_(entity, operation, input), actor));
}

function createTask(input) { return tdMutate_('TASK', 'CREATE', input); }
function updateTask(input) { return tdMutate_('TASK', 'UPDATE', input); }
function transitionTask(input) { return tdMutate_('TASK', 'TRANSITION', input); }
function completeTask(input) { return tdMutate_('TASK', 'COMPLETE', input); }
function reopenTask(input) { return tdMutate_('TASK', 'REOPEN', input); }
function cancelTask(input) { return tdMutate_('TASK', 'CANCEL', input); }

function createProject(input) { return tdMutate_('PROJECT', 'CREATE', input); }
function updateProject(input) { return tdMutate_('PROJECT', 'UPDATE', input); }
function archiveProject(input) { return tdMutate_('PROJECT', 'ARCHIVE', input); }

function getTask(id) { return tdGet_('Tasks', id); }
function getProject(id) { return tdGet_('Projects', id); }

function tdGet_(sheet, id) {
  return tdRead_('get ' + sheet, (store, book, validId) => {
    const record = store.get(sheet, validId);
    if (!record) tdFail_('NOT_FOUND', 'Record not found.');
    return record;
  }, () => tdUuid_(id, 'id'));
}

function listTasks(filters = {}) {
  return tdRead_('listTasks', (store, book, validFilters) => tdListTasks_(store, validFilters, store.list('Projects')),
    () => tdTaskFilters_(filters));
}

function listProjects() {
  return tdRead_('listProjects', store => store.list('Projects'));
}

function getWorkspace() {
  return tdRead_('getWorkspace', (store, book) => ({
    tasks: store.list('Tasks'),
    projects: store.list('Projects'),
    transitions: TD_TRANSITIONS,
    today: Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'),
    time_zone: book.getSpreadsheetTimeZone(),
    schema_version: TD_SCHEMA_VERSION,
    quarantined: store.list('OperationJournal').filter(row => row.status === 'QUARANTINED').length,
  }));
}
