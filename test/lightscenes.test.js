// The lights' scenes and schedule (lib/lightscenes.js): which times are due, and that
// times, days and scenes are checked before they are kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-lights-'));
const L = await import('../lib/lightscenes.js');

test('a time is due only in its minute, on its days, and when switched on', () => {
  const list = [{ id: 'a', at: '21:30', scene: 'night', days: [], on: true }, { id: 'b', at: '21:30', scene: 'day', days: [1], on: true }, { id: 'c', at: '21:30', scene: 'off', days: [], on: false }];
  const sun = new Date(2026, 10, 22, 21, 30, 15), mon = new Date(2026, 10, 23, 21, 30);
  assert.deepEqual(L.due(list, sun).map((e) => e.id), ['a']);
  assert.deepEqual(L.due(list, mon).map((e) => e.id), ['a', 'b']);
  assert.deepEqual(L.due(list, new Date(2026, 10, 22, 21, 31)), []);
});

test('the schedule starts with Day at 7 and Night at 9:30, both off', () => {
  assert.deepEqual(L.schedule().map((e) => [e.at, e.scene, e.on]), [['07:00', 'day', false], ['21:30', 'night', false]]);
});

test('times are checked and kept in order', () => {
  L.setTime({ at: '6:05', scene: 'Evening' });
  assert.deepEqual(L.schedule().map((e) => e.at), ['06:05', '07:00', '21:30']);
  assert.equal(L.schedule()[0].scene, 'evening');
  const id = L.schedule()[0].id;
  L.setTime({ id, days: [0, 6], on: false });
  assert.deepEqual(L.schedule()[0].days, [0, 6]);
  assert.throws(() => L.setTime({ at: '25:00', scene: 'day' }), /21:30/);
  assert.throws(() => L.setTime({ at: '10:00', scene: 'disco' }), /no scene/);
  assert.throws(() => L.setTime({ id, days: [7] }), /Sunday/);
  L.deleteTime(id);
  assert.equal(L.schedule().length, 2);
});

test('built-in scenes cannot be replaced or deleted; scenes are found by name', () => {
  assert.equal(L.findScene('night').name, 'Night');
  assert.equal(L.findScene('EVENING').id, 'evening');
  assert.throws(() => L.saveScene('Night'), /built-in/);
  assert.throws(() => L.deleteScene('day'), /stay/);
});
