// Problem reports (lib/reports.js): one made here waits to be sent, one from
// another computer is taken once, an automatic one is not repeated within the
// hour, and the server's own warnings ride along.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-reports-'));
const { makeReport, receiveReport, unsentReports, markSent, listReports, reportDone, deleteReport, keepLogs } = await import('../lib/reports.js');

test('a report made here carries the words, the server log, and waits to be sent', () => {
  keepLogs();
  console.warn('test: the calendar did not answer');
  const r = makeReport({ words: 'Outlook did nothing', details: 'Page: #settings', device: 'dev1' });
  assert.equal(r.kind, 'person');
  assert.match(r.logs, /calendar did not answer/);
  assert.ok(unsentReports().some((x) => x.id === r.id));
  markSent(r.id);
  assert.ok(!unsentReports().some((x) => x.id === r.id));
});

test('a report needs words', () => {
  assert.throws(() => makeReport({ words: '  ' }), /Say what went wrong/);
});

test('the same automatic report is made once an hour', () => {
  assert.ok(makeReport({ kind: 'auto', details: 'Error: boom\nat x' }));
  assert.equal(makeReport({ kind: 'auto', details: 'Error: boom\nat y' }), null);
  assert.ok(makeReport({ kind: 'auto', details: 'Error: another' }));
});

test('a report from another computer is kept once, and can be fixed and deleted', () => {
  const r = { id: 'ab'.repeat(10), at: Date.now(), deviceName: 'WORK-LAPTOP', os: 'Windows', kind: 'person', words: 'Teams blank' };
  assert.equal(receiveReport(r), true);
  assert.equal(receiveReport(r), false);
  assert.equal(receiveReport({ id: 'not hex' }), false);
  assert.ok(listReports().reports.some((x) => x.id === r.id && x.deviceName === 'WORK-LAPTOP'));
  reportDone(r.id);
  assert.ok(!listReports().reports.some((x) => x.id === r.id));
  assert.ok(listReports({ all: true }).reports.some((x) => x.id === r.id && x.doneAt));
  deleteReport(r.id);
  assert.throws(() => deleteReport(r.id), /not here/);
});
