// Find in a session's chat (lib/chatsearch.js): close spellings and word forms
// match, the phrase and nearness rank first, offsets point at the message's
// line, the index catches up as the transcript grows; and the Chat view can
// open at an offset and read on (lib/transcript.js readAfter).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { searchTranscript, closeness, fold, stem } from '../lib/chatsearch.js';
import { readAfter, readBefore } from '../lib/transcript.js';
import { quick } from '../lib/jarvistools.js';

const dir = mkdtempSync(join(tmpdir(), 'sb-find-'));
let n = 0;
const line = (type, content) => JSON.stringify({ type, uuid: `u${++n}`, timestamp: new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString(), message: { role: type, content } }) + '\n';
const user = (t) => line('user', t);
const agent = (t) => line('assistant', [{ type: 'text', text: t }]);
const tool = (id, cmd, out) => line('assistant', [{ type: 'tool_use', id, name: 'Bash', input: { command: cmd } }]) + line('user', [{ type: 'tool_result', tool_use_id: id, content: out }]);

const file = join(dir, 'a.jsonl');
writeFileSync(file, [
  user('Can you look at why the Google token refresh fails after an hour?'),
  agent('The refresh token is saved, but the expiry check uses seconds where it should use milliseconds.'),
  tool('t1', 'grep -rn expires_in lib/google.js', 'lib/google.js:88: expiresAt: Date.now() + r.expires_in'),
  agent('Fixed it. Caching the access token now respects the real lifetime.'),
  ...Array.from({ length: 40 }, (_, i) => agent(`Filler message number ${i} about the calendar layout and colours.`)),
  user('Now make the panels fit without scrolling please'),
  agent('Done: every panel fits one screen and long lists scroll in their own box.')
].join(''));

test('close spellings, word forms and starts of words count', () => {
  assert.equal(closeness('token', 'token'), 1);
  assert.ok(closeness('tokn', 'token') > 0, 'one letter missing');
  assert.ok(closeness('refesh', 'refresh') > 0, 'one letter missing');
  assert.ok(closeness('cached', 'caching') >= 0.9, 'another form of the word');
  assert.ok(closeness('scroll', 'scrolling') > 0);
  assert.ok(closeness('refr', 'refresh') > 0, 'the start of a word');
  assert.equal(closeness('tokn', 'now'), 0, 'two edits away is too far for a short word');
  assert.equal(closeness('no', 'now'), 0, 'short words match whole');
  assert.equal(stem('caching'), stem('cache'));
  assert.equal(fold('Café ÅNGSTRÖM').length, 'Café ÅNGSTRÖM'.length);
  assert.equal(fold('Café'), 'cafe');
});

test('a misspelled search finds the place, and the offset is that message\'s line', async () => {
  const r = await searchTranscript(file, 'tokn refesh');
  assert.ok(r.hits.length >= 2);
  const text = readFileSync(file, 'utf8');
  for (const h of r.hits) {
    const rec = JSON.parse(text.slice(h.off, text.indexOf('\n', h.off)));
    assert.ok(rec.uuid, 'the offset starts a transcript line');
  }
  assert.ok(['user', 'text'].includes(r.hits[0].k), 'what was said ranks above tool output');
  assert.ok(r.hits[0].marks.length >= 1);
  const [a, b] = r.hits[0].marks[0];
  assert.match(r.hits[0].snip.slice(a, b).toLowerCase(), /token|refresh/);
});

test('the exact phrase comes first; a tool result opens at its call', async () => {
  const r = await searchTranscript(file, 'panels fit without scrolling');
  assert.equal(r.hits[0].k, 'user');
  assert.match(r.hits[0].snip, /panels fit without scrolling/);
  const t = await searchTranscript(file, 'expiresAt');
  const res = t.hits.find((h) => h.id === 't1');
  assert.ok(res, 'found in the tool call or its result');
  const text = readFileSync(file, 'utf8');
  assert.match(text.slice(res.off, text.indexOf('\n', res.off)), /tool_use/);
});

test('most of the words is enough when nothing has them all', async () => {
  const r = await searchTranscript(file, 'expiry check seconds zebra');
  assert.ok(r.hits.length >= 1);
  assert.match(r.hits[0].snip, /expiry check/);
});

test('the index reads only what was added', async () => {
  const before = await searchTranscript(file, 'pineapple');
  assert.equal(before.hits.length, 0);
  appendFileSync(file, user('Remember the pineapple deadline on Friday.'));
  const after = await searchTranscript(file, 'pinapple');
  assert.equal(after.hits.length, 1);
  assert.equal(after.hits[0].k, 'user');
});

test('the Chat view opens at an offset and reads on to the end', async () => {
  const r = await searchTranscript(file, 'Filler message number 3');
  const at = r.hits[0].off;
  const b = readBefore(file, at, { want: 3, windows: 1, bytes: 600 });
  assert.ok(b.messages.length >= 1 && b.start < at);
  const a = readAfter(file, at, { want: 5, bytes: 400 });
  assert.match(a.messages[0].t, /number 3\b/);
  assert.ok(a.messages.length >= 5 && !a.atEnd);
  let end = a.end, last;
  for (let i = 0; i < 100 && !(last?.atEnd); i++) { last = readAfter(file, end, { want: 10, bytes: 2000 }); end = last.end; }
  assert.ok(last.atEnd);
  assert.match(last.messages.at(-1).t, /pineapple/);
  // A line still being written is left for the next read, not skipped.
  appendFileSync(file, user('half').slice(0, 20));
  const partial = readAfter(file, end, {});
  assert.equal(partial.messages.length, 0);
  assert.equal(partial.end, end);
});

test('Jarvis hears "find … in the … session"', () => {
  assert.deepEqual(quick('find the token refresh bug in the switchboard session'), ['find_in_session', { words: 'the token refresh bug', session: 'switchboard' }]);
  assert.deepEqual(quick('Jarvis, where did we talk about caching in my website session?'), ['find_in_session', { words: 'caching', session: 'website' }]);
});
