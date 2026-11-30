const TD_SCHEMA_VERSION = '1';
const TD_SCHEMA = Object.freeze({
  Tasks: [
    'task_id', 'title', 'description', 'domain', 'project_id', 'priority', 'status',
    'estimated_minutes', 'suggested_due_date', 'hard_deadline', 'planned_date', 'review_date',
    'next_action', 'waiting_on', 'source_url', 'recurrence_id', 'reschedule_count',
    'created_at', 'updated_at', 'completed_at', 'version',
  ],
  Projects: ['project_id', 'name', 'domain', 'description', 'status', 'created_at', 'updated_at', 'version'],
  TaskHistory: ['event_id', 'operation_id', 'task_id', 'action', 'old_values', 'new_values', 'actor', 'timestamp'],
  Settings: ['setting_key', 'setting_value', 'updated_at'],
  OperationJournal: [
    'operation_id', 'entity_type', 'entity_id', 'operation_type', 'expected_version',
    'request', 'before_state', 'after_state', 'status', 'actor', 'created_at', 'updated_at', 'error_details',
  ],
});

const TD_MAX_INTEGER = 999999999999999;
const TD_NUMERIC_COLUMNS = Object.freeze(['estimated_minutes', 'reschedule_count', 'version', 'expected_version']);

function tdFail_(code, message) {
  const error = new Error(code + ': ' + message);
  error.taskDeskCode = code;
  throw error;
}

function tdBlankRow_(row) {
  return row.every(value => value === '');
}

function tdCheckHeaders_(sheet, columns) {
  if (sheet.getLastColumn() !== columns.length ||
      JSON.stringify(sheet.getRange(1, 1, 1, columns.length).getValues()[0]) !== JSON.stringify(columns)) {
    tdFail_('SCHEMA_MISMATCH', 'Unexpected header in ' + sheet.getName() + '.');
  }
}

function tdWorkbook_() {
  const id = PropertiesService.getScriptProperties().getProperty('TASKDESK_SPREADSHEET_ID');
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
    tdFail_('SETUP_REQUIRED', 'Set TASKDESK_SPREADSHEET_ID in Script Properties.');
  }
  return SpreadsheetApp.openById(id);
}

function tdWithLock_(action) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) tdFail_('BUSY', 'Another request is using the workbook. Retry.');
  try {
    return action();
  } finally {
    lock.releaseLock();
  }
}

function tdSchemaVersion_(settings) {
  if (!settings || settings.getLastRow() < 2) return null;
  const rows = settings.getRange(2, 1, settings.getLastRow() - 1, TD_SCHEMA.Settings.length).getValues();
  const versions = rows.filter(row => row[0] === 'schema_version');
  if (versions.length > 1) tdFail_('SCHEMA_MISMATCH', 'Duplicate schema version settings.');
  return versions.length === 1 ? versions[0][1] : null;
}

function tdInitializeSchema_(book, timestamp) {
  const existing = {};
  for (const [name, columns] of Object.entries(TD_SCHEMA)) {
    const sheet = book.getSheetByName(name);
    existing[name] = sheet;
    if (sheet && sheet.getLastRow()) tdCheckHeaders_(sheet, columns);
  }
  const version = tdSchemaVersion_(existing.Settings);
  if (version !== null) {
    if (version !== TD_SCHEMA_VERSION || Object.values(existing).some(sheet => !sheet || !sheet.getLastRow())) {
      tdFail_('SCHEMA_MISMATCH', 'Versioned workbook is incomplete or uses an unsupported schema.');
    }
    return { version, initialized: false };
  }

  if (Object.values(existing).some(sheet => sheet && sheet.getLastRow() > 1)) {
    tdFail_('SCHEMA_MISMATCH', 'Initialization requires empty TaskDesk worksheets.');
  }
  for (const [name, columns] of Object.entries(TD_SCHEMA)) {
    const sheet = existing[name] || book.insertSheet(name);
    if (!sheet.getLastRow()) {
      if (sheet.getMaxColumns() < columns.length) {
        sheet.insertColumnsAfter(sheet.getMaxColumns(), columns.length - sheet.getMaxColumns());
      }
      sheet.getRange(1, 1, 1, columns.length).setValues([columns]);
    }
    sheet.setFrozenRows(1);
  }
  SpreadsheetApp.flush();

  // Write the version only after the worksheet structure is durable.
  const store = tdStore_(book, true);
  store.write('Settings', { setting_key: 'schema_version', setting_value: TD_SCHEMA_VERSION, updated_at: timestamp });
  return { version: TD_SCHEMA_VERSION, initialized: true };
}

function tdStore_(book, initializing = false) {
  const sheets = {};
  for (const [name, columns] of Object.entries(TD_SCHEMA)) {
    const sheet = book.getSheetByName(name);
    if (!sheet || !sheet.getLastRow()) tdFail_('SETUP_REQUIRED', 'Initialize the TaskDesk workbook.');
    tdCheckHeaders_(sheet, columns);
    sheets[name] = sheet;
  }
  if (!initializing && tdSchemaVersion_(sheets.Settings) !== TD_SCHEMA_VERSION) {
    tdFail_('SCHEMA_MISMATCH', 'Workbook schema version is missing or unsupported.');
  }

  // Cache each batch read for this lock acquisition. Refresh the cache after a successful write.
  const indexes = new Map();
  function index(name) {
    if (indexes.has(name)) return indexes.get(name);
    const sheet = sheets[name];
    const columns = TD_SCHEMA[name];
    const entries = new Map();
    const count = sheet.getLastRow() - 1;
    const rows = count ? sheet.getRange(2, 1, count, columns.length).getValues() : [];
    rows.forEach((row, offset) => {
      if (tdBlankRow_(row)) return;
      const record = {};
      columns.forEach((column, columnIndex) => {
        const value = row[columnIndex];
        if (value === '') record[column] = null;
        else if (TD_NUMERIC_COLUMNS.includes(column) && /^[1-9][0-9]*$|^0$/.test(String(value)) &&
                 Number.isSafeInteger(Number(value))) record[column] = Number(value);
        else record[column] = value;
      });
      const id = record[columns[0]];
      if (typeof id !== 'string' || !id) tdFail_('INTEGRITY_ERROR', 'Missing record identity in ' + name + '.');
      const matches = entries.get(id) || [];
      matches.push({ row: offset + 2, record });
      entries.set(id, matches);
    });
    indexes.set(name, entries);
    return entries;
  }

  function entry(name, id) {
    const matches = index(name).get(id) || [];
    if (matches.length > 1) tdFail_('DUPLICATE_RECORD', 'Duplicate record identity in ' + name + '.');
    return matches[0] || null;
  }

  return {
    refresh() {
      indexes.clear();
    },
    get(name, id) {
      return entry(name, id)?.record || null;
    },
    list(name) {
      return Array.from(index(name).keys(), id => entry(name, id).record);
    },
    write(name, record) {
      const sheet = sheets[name];
      const columns = TD_SCHEMA[name];
      const id = record[columns[0]];
      const values = columns.map(column => record[column] ?? '');
      if (values.some(value => (typeof value !== 'number' && typeof value !== 'string') ||
          (typeof value === 'string' && /^\s*=/.test(value)))) {
        tdFail_('INTEGRITY_ERROR', 'Unsafe cell value in ' + name + '.');
      }

      const previous = entry(name, id);
      const row = previous ? previous.row : sheet.getLastRow() + 1;
      const capacity = sheet.getMaxRows();
      if (row > capacity) sheet.insertRowsAfter(capacity, Math.max(100, row - capacity));
      const range = sheet.getRange(row, 1, 1, columns.length);
      range.setNumberFormats([columns.map(column => TD_NUMERIC_COLUMNS.includes(column) ? '0' : '@')]);
      range.setValues([values]);
      SpreadsheetApp.flush();
      index(name).set(id, [{ row, record: Object.fromEntries(columns.map(column => [column, record[column] ?? null])) }]);
    },
  };
}
