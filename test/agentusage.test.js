import { test } from 'node:test';
import assert from 'node:assert/strict';
import { k, bar, summaryAt, breakdown, stepFrom, emptyTotals, addStep, meterLine, usageReport } from '../lib/agentusage.js';
import { SUMMARY_LEAD } from '../lib/agentmemory.js';

test('sizes read short', () => {
  assert.equal(k(724), '724'); assert.equal(k(3937), '3.8k'); assert.equal(k(32768), '32k'); assert.equal(k(20465), '19k');
  assert.equal(bar(0.12), '▓░░░░░░░░░'); assert.equal(bar(2), '▓▓▓▓▓▓▓▓▓▓');
  assert.equal(summaryAt(32768), Math.round((32768 - 8704) * 0.85));
});

test('memory splits into its parts', () => {
  const p = breakdown({ system: { role: 'system', content: 'x'.repeat(700) }, tools: [{ a: 'y'.repeat(350) }], instructions: 'z'.repeat(70), history: [
    { role: 'user', content: SUMMARY_LEAD + 'done a, b' }, { role: 'user', content: 'make it' },
    { role: 'assistant', content: 'ok', tool_calls: [{ id: '1' }] }, { role: 'tool', content: 'r'.repeat(3500) }] });
  assert.ok(p.summary > 0 && p.asked > 0 && p.replies > 0 && p.yours > 0);
  assert.ok(p.results > 900 && p.results > p.instructions);
  assert.equal(p.total, p.instructions + p.tools + p.summary + p.asked + p.replies + p.results);
  const scaled = breakdown({ system: { role: 'system', content: 'x'.repeat(700) }, tools: [], history: [{ role: 'user', content: 'hi' }], total: 3300 });
  assert.ok(Math.abs(scaled.total - 3300) <= 2);
});

test('a step counts the server\'s timings, else its usage', () => {
  const s = stepFrom({ prompt_tokens: 3937 }, { cache_n: 3706, prompt_n: 204, prompt_ms: 300, predicted_n: 27, predicted_ms: 1200, prompt_per_second: 680, predicted_per_second: 22.5 });
  assert.deepEqual([s.read, s.reused, s.wrote, Math.round(s.writeTps)], [204, 3706, 27, 23]);
  assert.equal(stepFrom({ prompt_tokens: 50, completion_tokens: 9 }).wrote, 9);
  const t = addStep(addStep(emptyTotals(), s), s);
  assert.deepEqual([t.steps, t.read, t.wrote], [2, 408, 54]);
});

test('the status line fits the width, dropping the least useful parts first', () => {
  const full = meterLine({ used: 3937, ctx: 32768, last: { writeTps: 22, readTps: 700, read: 1200 }, card: { usedMb: 11016, totalMb: 12282 } }, 200);
  assert.match(full, /^memory 3\.8k \/ 32k ▓░+ 12% · summarizes at 19k · writes 22 tokens\/s · reads 700\/s · card 10\.8\/12\.0 GB$/);
  const short = meterLine({ used: 3937, ctx: 32768, last: { writeTps: 22 } }, 50);
  assert.ok(short.length <= 50 && short.startsWith('memory 3.8k'));
});

test('/usage says what fills memory and how fast it went', () => {
  const parts = { instructions: 2100, yours: 300, tools: 2600, summary: 0, asked: 400, replies: 900, results: 9000, total: 15000 };
  const r = usageReport({ parts, ctx: 32768, last: stepFrom(null, { cache_n: 14000, prompt_n: 1000, prompt_ms: 1400, predicted_n: 98, predicted_ms: 4300, prompt_per_second: 700, predicted_per_second: 22.8 }), totals: addStep(emptyTotals(), stepFrom({ prompt_tokens: 15000, completion_tokens: 98 })), card: { usedMb: 11016, totalMb: 12282 }, model: 'Qwen' });
  assert.match(r, /14k of 32k tokens, 46%/);
  assert.match(r, /Tool results .*the biggest part/);
  assert.match(r, /300 of them yours/);
  assert.match(r, /reused from the step before/);
  assert.match(r, /writes 23|23 tokens\/s/);
  assert.match(r, /ordinary memory/);
});
