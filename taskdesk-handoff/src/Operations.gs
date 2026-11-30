const TD_ENTITY_SHEETS = Object.freeze({ TASK: 'Tasks', PROJECT: 'Projects' });
const TD_STATUSES = Object.freeze(['PREPARED', 'COMMITTED', 'QUARANTINED']);

function tdNow_() {
  return new Date().toISOString();
}

function tdSame_(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function tdJournal_(store) {
  const operations = store.list('OperationJournal');
  if (operations.some(row => !TD_STATUSES.includes(row.status))) {
    tdFail_('INTEGRITY_ERROR', 'The operation journal contains an unknown status.');
  }
  const pending = operations.filter(row => row.status === 'PREPARED');
  if (pending.length > 1) tdFail_('INTEGRITY_ERROR', 'Multiple prepared operations require review.');
  return { operations, pending: pending[0] || null };
}

function tdQuarantine_(store, operation, reason) {
  store.write('OperationJournal', {
    ...operation, status: 'QUARANTINED', updated_at: tdNow_(), error_details: reason,
  });
  return null;
}

function tdSnapshot_(json, columns) {
  if (typeof json !== 'string') tdFail_('INTEGRITY_ERROR', 'An operation snapshot is missing.');
  let record;
  try {
    record = JSON.parse(json);
  } catch (error) {
    tdFail_('INTEGRITY_ERROR', 'An operation snapshot is unreadable.');
  }
  if (record === null) return null;
  if (!record || !tdSame_(Object.keys(record), columns) ||
      Object.values(record).some(value => value !== null && typeof value !== 'string' && typeof value !== 'number')) {
    tdFail_('INTEGRITY_ERROR', 'An operation snapshot has invalid fields.');
  }
  return record;
}

function tdApplyOperation_(store, entity, before, operation, request, timestamp, newId) {
  return entity === 'TASK' ? tdApplyTaskOperation_(store, before, operation, request, timestamp, newId) :
    tdApplyProjectOperation_(before, operation, request, timestamp, newId);
}

function tdRecoverOperation_(store, operation) {
  const name = TD_ENTITY_SHEETS[operation.entity_type];
  const columns = TD_SCHEMA[name];
  let before;
  let after;
  let request;
  try {
    before = tdSnapshot_(operation.before_state, columns);
    after = tdSnapshot_(operation.after_state, columns);
    request = JSON.parse(operation.request);
    const actions = operation.entity_type === 'TASK' ?
      ['CREATE', 'UPDATE', 'TRANSITION', 'COMPLETE', 'REOPEN', 'CANCEL'] : ['CREATE', 'UPDATE', 'ARCHIVE'];
    if (!actions.includes(operation.operation_type) ||
        !tdSame_(request, tdRequest_(operation.entity_type, operation.operation_type, request)) ||
        request.operation_id !== operation.operation_id || !after ||
        after[columns[0]] !== operation.entity_id ||
        after.updated_at !== operation.created_at ||
        (before === null) !== (operation.operation_type === 'CREATE') ||
        (before ? before[columns[0]] !== operation.entity_id || request.id !== operation.entity_id ||
          request.expected_version !== before.version || operation.expected_version !== before.version ||
          after.version !== before.version + 1 : operation.expected_version !== null || after.version !== 1)) {
      throw new Error('Invalid operation record');
    }
  } catch (error) {
    return tdQuarantine_(store, operation, 'Operation intent is malformed.');
  }

  const event = operation.entity_type === 'TASK' ? {
    event_id: operation.operation_id, operation_id: operation.operation_id, task_id: operation.entity_id,
    action: operation.operation_type, old_values: operation.before_state, new_values: operation.after_state,
    actor: operation.actor, timestamp: operation.created_at,
  } : null;

  let current;
  let priorEvent;
  try {
    current = store.get(name, operation.entity_id);
    priorEvent = event && store.get('TaskHistory', event.event_id);
    const expected = tdApplyOperation_(store, operation.entity_type, before, operation.operation_type, request,
      operation.created_at, operation.entity_id);
    if (!tdSame_(after, expected)) return tdQuarantine_(store, operation, 'The intended state does not match the operation request.');
  } catch (error) {
    if (['DUPLICATE_RECORD', 'INVALID_PROJECT', 'INVALID_INPUT', 'INVALID_TRANSITION'].includes(error.taskDeskCode)) {
      return tdQuarantine_(store, operation, error.message);
    }
    throw error;
  }

  const entityApplied = tdSame_(current, after);
  if (!entityApplied && !tdSame_(current, before)) {
    return tdQuarantine_(store, operation, 'The entity differs from both recorded states.');
  }
  if (priorEvent && (!entityApplied || !tdSame_(priorEvent, event))) {
    return tdQuarantine_(store, operation, 'The existing audit event conflicts with the operation intent.');
  }

  if (!entityApplied) store.write(name, after);
  if (event && !priorEvent) store.write('TaskHistory', event);
  store.write('OperationJournal', {
    ...operation, status: 'COMMITTED', updated_at: tdNow_(), error_details: null,
  });
  return after;
}

function tdRecoverPending_(store) {
  const { pending } = tdJournal_(store);
  if (!pending) return { status: 'IDLE' };
  const result = tdRecoverOperation_(store, pending);
  return { status: result ? 'COMMITTED' : 'QUARANTINED', operation_id: pending.operation_id };
}

function tdRunMutation_(store, entity, operation, request, actor) {
  const { operations, pending } = tdJournal_(store);
  const existing = operations.find(row => row.operation_id === request.operation_id);
  const serialized = JSON.stringify(request);
  if (existing) {
    if (existing.entity_type !== entity || existing.operation_type !== operation ||
        existing.request !== serialized || existing.actor !== actor) {
      tdFail_('OPERATION_ID_REUSED', 'This operation ID already belongs to a different request.');
    }
    if (existing.status === 'COMMITTED') {
      const result = tdSnapshot_(existing.after_state, TD_SCHEMA[TD_ENTITY_SHEETS[entity]]);
      if (!result) tdFail_('INTEGRITY_ERROR', 'The committed operation result is missing.');
      return result;
    }
    if (existing.status === 'PREPARED') {
      const recovered = tdRecoverOperation_(store, existing);
      if (recovered) return recovered;
    }
    tdFail_('QUARANTINED', 'This operation requires integrity review.');
  }
  if (pending) tdFail_('RECOVERY_REQUIRED', 'A previous write was interrupted. Refresh before retrying.');

  const name = TD_ENTITY_SHEETS[entity];
  const idColumn = TD_SCHEMA[name][0];
  let before = null;
  if (operation !== 'CREATE') {
    if (operations.some(row => row.entity_type === entity && row.entity_id === request.id &&
        row.status === 'QUARANTINED')) {
      tdFail_('QUARANTINED', 'This record requires integrity review.');
    }
    before = store.get(name, request.id);
    if (!before) tdFail_('NOT_FOUND', 'Record not found.');
    if (before.version !== request.expected_version) tdFail_('STALE_VERSION', 'This record changed. Refresh and retry.');
    if (before.version >= TD_MAX_INTEGER) tdFail_('INTEGRITY_ERROR', 'Record version limit reached.');
  }
  const timestamp = tdNow_();
  const newId = operation === 'CREATE' ? Utilities.getUuid() : null;
  const after = tdApplyOperation_(store, entity, before, operation, request, timestamp, newId);
  if (operation === 'CREATE' && store.get(name, after[idColumn])) {
    tdFail_('INTEGRITY_ERROR', 'A generated record identity already exists.');
  }
  const intent = {
    operation_id: request.operation_id, entity_type: entity, entity_id: after[idColumn], operation_type: operation,
    expected_version: request.expected_version ?? null, request: serialized,
    before_state: JSON.stringify(before), after_state: JSON.stringify(after), status: 'PREPARED',
    actor, created_at: timestamp, updated_at: timestamp, error_details: null,
  };
  store.write('OperationJournal', intent);
  store.refresh();
  const result = tdRecoverOperation_(store, intent);
  if (!result) tdFail_('QUARANTINED', 'This operation requires integrity review.');
  return result;
}
