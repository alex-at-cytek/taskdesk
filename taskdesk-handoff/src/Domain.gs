const TD_DOMAINS = Object.freeze(['UNASSIGNED', 'WORK', 'PERSONAL']);
const TD_PRIORITIES = Object.freeze(['UNASSIGNED', 'P0', 'P1', 'P2', 'P3']);
const TD_TRANSITIONS = Object.freeze({
  INBOX: ['ACTIVE', 'IN_PROGRESS', 'WAITING', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
  ACTIVE: ['IN_PROGRESS', 'WAITING', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['ACTIVE', 'WAITING', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
  WAITING: ['ACTIVE', 'IN_PROGRESS', 'DEFERRED', 'COMPLETED', 'CANCELLED'],
  DEFERRED: ['ACTIVE', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'CANCELLED'],
  COMPLETED: ['ACTIVE'],
  CANCELLED: ['ACTIVE'],
});
const TD_REVIEW_STATUSES = Object.freeze(['WAITING', 'DEFERRED']);
const TD_TERMINAL = Object.freeze(['COMPLETED', 'CANCELLED']);
const TD_TASK_DATES = Object.freeze(['suggested_due_date', 'hard_deadline', 'planned_date', 'review_date']);
const TD_TASK_FIELDS = Object.freeze({
  title: 200, description: 4000, domain: 0, project_id: 0, priority: 0, estimated_minutes: 0,
  suggested_due_date: 0, hard_deadline: 0, planned_date: 0, review_date: 0,
  next_action: 500, waiting_on: 500, source_url: 2048,
});
const TD_PROJECT_FIELDS = Object.freeze({ name: 200, domain: 0, description: 4000 });

function tdObject_(value, allowed) {
  if (!value || Object.prototype.toString.call(value) !== '[object Object]' ||
      Object.keys(value).some(key => !allowed.includes(key))) {
    tdFail_('INVALID_INPUT', 'Unexpected request fields.');
  }
  return value;
}

function tdEnum_(value, allowed, field) {
  if (!allowed.includes(value)) tdFail_('INVALID_INPUT', 'Invalid ' + field + '.');
  return value;
}

function tdText_(value, field, limit, required = false) {
  if (value === null && !required) return null;
  if (typeof value !== 'string') tdFail_('INVALID_INPUT', 'Invalid ' + field + '.');
  const text = value.trim();
  if (text.length > limit || (required && !text) ||
      /^[=+\-@']/.test(text) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    tdFail_('INVALID_INPUT', 'Invalid ' + field + '.');
  }
  return text || null;
}

function tdUuid_(value, field) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    tdFail_('INVALID_INPUT', field + ' must be a UUID.');
  }
  return value.toLowerCase();
}

function tdPositiveInt_(value, field) {
  if (!Number.isSafeInteger(value) || value < 1 || value > TD_MAX_INTEGER) {
    tdFail_('INVALID_INPUT', field + ' must be a positive integer of at most 15 digits.');
  }
  return value;
}

function tdDate_(value, field) {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    tdFail_('INVALID_INPUT', 'Invalid ' + field + '. Use YYYY-MM-DD.');
  }
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    tdFail_('INVALID_INPUT', 'Invalid ' + field + '.');
  }
  return value;
}

function tdUrl_(value) {
  const url = tdText_(value, 'source URL', TD_TASK_FIELDS.source_url);
  if (url === null) return null;
  // Apps Script lacks the browser URL constructor. Accept conventional HTTP(S) host URLs.
  const match = /^https?:\/\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)(?::(\d{1,5}))?(?:[/?#][^\s\\<>"']*)?$/i.exec(url);
  if (!match || (match[2] && (Number(match[2]) === 0 || Number(match[2]) > 65535))) {
    tdFail_('INVALID_INPUT', 'Source URL must use HTTP or HTTPS with a host.');
  }
  return url;
}

function tdFields_(input, fields) {
  tdObject_(input, Object.keys(fields));
  const normalized = {};
  for (const [field, limit] of Object.entries(fields)) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
    const value = input[field];
    if (field === 'domain') normalized[field] = tdEnum_(value, TD_DOMAINS, field);
    else if (field === 'priority') normalized[field] = tdEnum_(value, TD_PRIORITIES, field);
    else if (field === 'project_id') normalized[field] = value === null ? null : tdUuid_(value, field);
    else if (field === 'estimated_minutes') normalized[field] = value === null ? null : tdPositiveInt_(value, field);
    else if (TD_TASK_DATES.includes(field)) normalized[field] = tdDate_(value, field);
    else if (field === 'source_url') normalized[field] = tdUrl_(value);
    else normalized[field] = tdText_(value, field, limit, field === 'title' || field === 'name');
  }
  return normalized;
}

function tdRequest_(entity, operation, input) {
  const fields = entity === 'TASK' ? TD_TASK_FIELDS : TD_PROJECT_FIELDS;
  if (operation === 'CREATE') {
    if (entity === 'TASK') {
      tdObject_(input, ['operation_id', 'title']);
      return { operation_id: tdUuid_(input.operation_id, 'operation_id'), title: tdText_(input.title, 'title', 200, true) };
    }
    tdObject_(input, ['operation_id', ...Object.keys(fields)]);
    const { operation_id, ...values } = input;
    const project = tdFields_(values, fields);
    if (!project.name) tdFail_('INVALID_INPUT', 'A project name is required.');
    return { operation_id: tdUuid_(operation_id, 'operation_id'), ...project };
  }

  const additional = operation === 'UPDATE' ? ['changes'] :
    operation === 'TRANSITION' ? ['status', 'review_date'] : [];
  tdObject_(input, ['operation_id', 'id', 'expected_version', ...additional]);
  const request = {
    operation_id: tdUuid_(input.operation_id, 'operation_id'),
    id: tdUuid_(input.id, 'id'),
    expected_version: tdPositiveInt_(input.expected_version, 'expected_version'),
  };
  if (operation === 'UPDATE') {
    request.changes = tdFields_(input.changes, fields);
    if (!Object.keys(request.changes).length) tdFail_('INVALID_INPUT', 'Provide at least one field to update.');
  }
  if (operation === 'TRANSITION') {
    request.status = tdEnum_(input.status, Object.keys(TD_TRANSITIONS), 'status');
    if (Object.prototype.hasOwnProperty.call(input, 'review_date')) {
      request.review_date = tdDate_(input.review_date, 'review_date');
    }
  }
  return request;
}

function tdTaskProject_(store, id) {
  if (id === null) return;
  const project = store.get('Projects', id);
  if (!project || project.status !== 'ACTIVE' ||
      store.list('OperationJournal').some(row => row.entity_type === 'PROJECT' &&
        row.entity_id === id && row.status === 'QUARANTINED')) {
    tdFail_('INVALID_PROJECT', 'Choose an active project that is available for assignment.');
  }
}

function tdApplyTaskOperation_(store, before, operation, request, timestamp, newId) {
  if (operation === 'CREATE') {
    return {
      task_id: newId, title: request.title, description: null, domain: 'UNASSIGNED',
      project_id: null, priority: 'UNASSIGNED', status: 'INBOX', estimated_minutes: null,
      suggested_due_date: null, hard_deadline: null, planned_date: null, review_date: null,
      next_action: null, waiting_on: null, source_url: null, recurrence_id: null,
      reschedule_count: 0, created_at: timestamp, updated_at: timestamp, completed_at: null, version: 1,
    };
  }

  const destinations = TD_TRANSITIONS[before.status];
  if (!Array.isArray(destinations)) tdFail_('INVALID_TRANSITION', 'The current task status is unknown.');
  const after = { ...before, updated_at: timestamp, version: before.version + 1 };
  if (operation === 'UPDATE') {
    const changes = request.changes;
    if ('project_id' in changes && changes.project_id !== before.project_id) {
      tdTaskProject_(store, changes.project_id);
    }
    Object.assign(after, changes);
  } else {
    const target = { COMPLETE: 'COMPLETED', CANCEL: 'CANCELLED', REOPEN: 'ACTIVE' }[operation] || request.status;
    const terminal = TD_TERMINAL.includes(before.status);
    const actionMatches = (operation === 'REOPEN') === terminal &&
      (operation !== 'TRANSITION' || !TD_TERMINAL.includes(target));
    if (!actionMatches || !destinations.includes(target)) {
      tdFail_('INVALID_TRANSITION', 'This action is unavailable from ' + before.status + '.');
    }
    after.status = target;
    after.completed_at = target === 'COMPLETED' ? timestamp : null;
    if ('review_date' in request) after.review_date = request.review_date;
    if (TD_REVIEW_STATUSES.includes(target) && !request.review_date) {
      tdFail_('INVALID_INPUT', 'Provide a review date when entering ' + target + '.');
    }
  }
  if (TD_REVIEW_STATUSES.includes(after.status) && !after.review_date) {
    tdFail_('INVALID_INPUT', 'A review date is required for ' + after.status + '.');
  }
  return after;
}

function tdApplyProjectOperation_(before, operation, request, timestamp, newId) {
  if (operation === 'CREATE') {
    return {
      project_id: newId, name: request.name, domain: request.domain || 'UNASSIGNED',
      description: request.description ?? null, status: 'ACTIVE',
      created_at: timestamp, updated_at: timestamp, version: 1,
    };
  }
  if (before.status !== 'ACTIVE') tdFail_('INVALID_TRANSITION', 'This project is archived.');
  return {
    ...before, ...request.changes, status: operation === 'ARCHIVE' ? 'ARCHIVED' : 'ACTIVE',
    updated_at: timestamp, version: before.version + 1,
  };
}

function tdTaskFilters_(filters) {
  tdObject_(filters, ['domain', 'status', 'search', 'project_id']);
  const search = filters.search ?? '';
  if (typeof search !== 'string' || search.length > 200) tdFail_('INVALID_INPUT', 'Invalid search text.');
  return {
    domain: tdEnum_(filters.domain ?? 'ALL', ['ALL', ...TD_DOMAINS], 'domain'),
    status: filters.status === undefined ? null : tdEnum_(filters.status, Object.keys(TD_TRANSITIONS), 'status'),
    project_id: filters.project_id === undefined ? null : tdUuid_(filters.project_id, 'project_id'),
    search: search.trim().toLowerCase(),
  };
}

function tdListTasks_(store, filters, projects) {
  const names = new Map(projects.map(project => [project.project_id, project.name]));
  return store.list('Tasks').filter(task => {
    if (filters.domain !== 'ALL' && task.domain !== filters.domain) return false;
    if (filters.status && task.status !== filters.status) return false;
    if (filters.project_id && task.project_id !== filters.project_id) return false;
    return !filters.search || [task.title, task.description, task.next_action, task.waiting_on,
      task.source_url, names.get(task.project_id)].some(value => value?.toLowerCase().includes(filters.search));
  });
}
