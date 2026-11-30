const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createEnvironment() {
  const sheets = new Map();
  const writes = [];
  const diagnostics = [];
  let fault;
  let locked = false;
  let busy = false;
  let caller = 'owner@example.test';

  function checkFault(sheet, status, stage) {
    if (fault && fault.sheet === sheet && fault.stage === stage &&
        (!fault.status || status === fault.status)) {
      const { action } = fault;
      fault = null;
      if (action) action();
      else throw new Error('Injected spreadsheet failure');
    }
  }

  function insertSheet(name) {
    const rows = [];
    let maxRows = 4;
    let maxColumns = 26;
    const sheet = {
      rows,
      getName: () => name,
      getLastRow: () => rows.findLastIndex(row => row.some(cell => cell !== '')) + 1,
      getLastColumn: () => Math.max(0, ...rows.map(row => row.findLastIndex(cell => cell !== '') + 1)),
      getMaxRows: () => maxRows,
      getMaxColumns: () => maxColumns,
      insertRowsAfter: (index, count) => { assert.equal(index, maxRows); maxRows += count; },
      insertColumnsAfter: (index, count) => { assert.equal(index, maxColumns); maxColumns += count; },
      setFrozenRows: count => { assert.equal(count, 1); },
      getRange(row, column, height, width) {
        assert.ok(row + height - 1 <= maxRows);
        assert.ok(column + width - 1 <= maxColumns);
        let formats;
        return {
          getValues() {
            return Array.from({ length: height }, (_, offset) =>
              Array.from({ length: width }, (_, index) => rows[row - 1 + offset]?.[column - 1 + index] ?? ''));
          },
          setNumberFormats(values) { formats = values; },
          setValues(values) {
            assert.equal(locked, true);
            assert.equal(values.length, height);
            assert.ok(values.every(cells => cells.length === width));
            if (row > 1) {
              assert.ok(formats);
              values.flat().forEach(cell => assert.ok(typeof cell !== 'string' || !cell.startsWith('=')));
            }
            const status = row > 1 && name === 'OperationJournal' ? values[0][8] : null;
            checkFault(name, status, 'beforeWrite');
            values.forEach((cells, offset) => {
              while (rows.length < row + offset) rows.push([]);
              cells.forEach((cell, index) => { rows[row + offset - 1][column + index - 1] = cell; });
            });
            writes.push({ name, row, status });
            checkFault(name, status, 'afterWrite');
          },
        };
      },
    };
    sheets.set(name, sheet);
    return sheet;
  }

  const book = { insertSheet, getSheetByName: name => sheets.get(name) || null,
    getSpreadsheetTimeZone: () => 'America/Los_Angeles' };
  const context = vm.createContext({
    console: { error: (...args) => diagnostics.push(args) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'synthetic_workbook' }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }),
      getActiveUser: () => ({ getEmail: () => caller }) },
    LockService: {
      getScriptLock: () => ({
        tryLock() {
          if (busy) return false;
          assert.equal(locked, false);
          locked = true;
          return true;
        },
        releaseLock() { assert.equal(locked, true); locked = false; },
      }),
    },
    SpreadsheetApp: {
      openById(id) { assert.equal(id, 'synthetic_workbook'); return book; },
      flush() {
        assert.equal(locked, true);
        const write = writes.at(-1);
        if (write) checkFault(write.name, write.status, 'flush');
      },
    },
    Utilities: { getUuid: randomUUID, formatDate: () => '2026-12-01' },
    HtmlService: {
      createHtmlOutputFromFile: file => ({ setTitle: title => ({ file, title }) }),
    },
  });
  const src = path.join(__dirname, '..', 'src');
  for (const file of ['Web.gs', 'Operations.gs', 'Domain.gs', 'Schema.gs']) {
    vm.runInContext(fs.readFileSync(path.join(src, file), 'utf8'), context, { filename: file });
  }

  function call(method, ...args) {
    const result = context[method](...JSON.parse(JSON.stringify(args)));
    return JSON.parse(JSON.stringify(result));
  }

  return {
    book, call, writes, diagnostics,
    rows: name => sheets.get(name).rows,
    failAt: (sheet, stage, status, action) => { fault = { sheet, stage, status, action }; },
    setCaller: value => { caller = value; },
    setBusy: value => { busy = value; },
    isLocked: () => locked,
  };
}

module.exports = { createEnvironment };
