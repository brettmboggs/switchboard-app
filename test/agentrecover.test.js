import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kind, waitFor, unfinished } from '../lib/agentrecover.js';

test('a failed call is memory, a hiccup to wait out, or something to stop on', () => {
  assert.equal(kind({ error: 'This conversation is longer than the model\'s memory. Start a new chat.' }), 'full');
  assert.equal(kind({ error: 'x', full: true }), 'full');
  for (const e of ['The model dropped the connection part way. Usually a brief hiccup.', 'Could not reach the model (ECONNREFUSED).', 'The model went quiet for 6 minutes', 'The model stopped answering part way'])
    assert.equal(kind({ error: e }), 'hiccup', e);
  assert.equal(kind({ error: 'The model could not answer (it said 500).', status: 503 }), 'hiccup');
  assert.equal(kind({ error: 'busy', status: 429 }), 'hiccup');
  assert.equal(kind({ error: 'There is no model downloaded yet.', status: 503 }), 'fatal');
  assert.equal(kind({ error: 'bad tool message', status: 400 }), 'bad');
});

test('the waits grow, then hold at a minute', () => {
  assert.deepEqual([0, 1, 2, 3, 6, 50].map(waitFor), [2, 5, 10, 20, 60, 60]);
});

test('a reopened session carries on only when the job stopped part way', () => {
  assert.equal(unfinished([]), false);
  assert.equal(unfinished([{ role: 'user', content: 'go' }, { role: 'assistant', content: 'Done.' }]), false);
  assert.equal(unfinished([{ role: 'user', content: 'go' }]), true);
  assert.equal(unfinished([{ role: 'assistant', content: '', tool_calls: [{ id: '1' }] }, { role: 'tool', content: 'ok' }]), true);
  assert.equal(unfinished([{ role: 'tool', content: '(stopped: the session ended before this finished)' }]), true);
  assert.equal(unfinished([{ role: 'tool', content: 'NOT RUN: the user stopped the agent before this step.' }]), false);
  assert.equal(unfinished([{ role: 'tool', content: 'NOT RUN: the user said no, so this step did not happen.' }]), false);
});

test('memory grows one size at a time, up to 128k', async () => {
  const { nextSize } = await import('../lib/agentrecover.js');
  assert.deepEqual([16384, 32768, 65536, 131072].map(nextSize), [32768, 65536, 131072, null]);
});
