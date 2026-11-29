import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinsFromLog, handoffText, summaryRecord, fromLog, userRecord, assistantRecord, resultRecord, SUMMARY_LEAD, ordinal } from '../lib/agentmemory.js';
import { readTail } from '../lib/transcript.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const log = (...recs) => recs.map((r) => JSON.stringify(r)).join('\n');

test('requests, the latest to-do list and notes are read from the whole log, summaries or not', () => {
  const text = log(
    userRecord('Back up the router config to ~/router', '/h'),
    assistantRecord('m', '', [{ id: 'a', name: 'Note', input: { text: 'Router is 192.168.1.1, OpenWrt 23.05' } }, { id: 'b', name: 'TodoWrite', input: { todos: [{ content: 'ssh in', status: 'completed' }, { content: 'copy config', status: 'pending' }] } }]),
    resultRecord('a', 'Noted'), resultRecord('b', 'saved'),
    summaryRecord('did a few things', 'Handed off'),
    userRecord('Also save the firewall rules', '/h'),
    assistantRecord('m', '', [{ id: 'c', name: 'TodoWrite', input: { todos: [{ content: 'copy config', status: 'in_progress' }] } }]));
  const p = pinsFromLog(text);
  assert.deepEqual(p.requests, ['Back up the router config to ~/router', 'Also save the firewall rules']);
  assert.deepEqual(p.notes, ['Router is 192.168.1.1, OpenWrt 23.05']);
  assert.equal(p.todos.length, 1);
  assert.equal(p.handoffs, 1);
});

test('the handoff carries the requests word for word, the to-dos and the notes', () => {
  const t = handoffText('Config copied; rules next.', { requests: ['Back up the router config', 'Also the firewall'], todos: [{ content: 'copy config', status: 'completed' }, { content: 'rules', status: 'in_progress' }], notes: ['Router is 192.168.1.1'] });
  assert.ok(t.startsWith(SUMMARY_LEAD + 'Config copied'));
  assert.match(t, /1\. Back up the router config\n2\. Also the firewall/);
  assert.match(t, /\[x\] copy config\n\[>\] rules/);
  assert.match(t, /- Router is 192\.168\.1\.1/);
});

test('a long history of requests and notes is cut to fit, keeping the first request and the newest', () => {
  const requests = ['The original job', ...Array.from({ length: 200 }, (_, i) => `follow-up ${i} ` + 'x'.repeat(100))];
  const t = handoffText('s', { requests, notes: Array.from({ length: 300 }, (_, i) => `fact ${i} ` + 'y'.repeat(60)) }, 8000);
  assert.ok(t.length < 9000);
  assert.match(t, /1\. The original job/);
  assert.match(t, /follow-up 199/);
  assert.match(t, /earlier not shown/);
  assert.match(t, /fact 299/);
});

test('a reopened chat starts from the last handoff, pins and all', () => {
  const h = handoffText('state of things', { requests: ['do it'] });
  const r = fromLog(log(userRecord('do it', '/h'), summaryRecord(h, 'Handed off'), userRecord('next', '/h')));
  assert.equal(r.messages[0].content, h);
  assert.equal(r.messages.length, 2);
});

test('the Chat view shows a handoff as a note', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-handoff-')), f = join(dir, 'chat.jsonl');
  writeFileSync(f, log(userRecord('do it', '/h'), summaryRecord('x', 'Handed off memory (1st time)')) + '\n');
  const r = readTail(f);
  const msgs = r.messages || r.items || r;
  assert.ok(JSON.stringify(msgs).includes('Handed off memory (1st time)'));
  rmSync(dir, { recursive: true, force: true });
  assert.equal(ordinal(1), '1st'); assert.equal(ordinal(2), '2nd'); assert.equal(ordinal(3), '3rd'); assert.equal(ordinal(11), '11th'); assert.equal(ordinal(22), '22nd');
});
