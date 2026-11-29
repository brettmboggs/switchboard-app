// Notes made from a session (lib/sessionnotes.js): the first jot makes the
// session's notes page in its project, tied to its repo; later jots land on it;
// New page starts another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-sesnotes-'));
const { db } = await import('../lib/db.js');
await import('../lib/terminals.js');
const { jotForSession, newSessionPage, sessionPages } = await import('../lib/sessionnotes.js');
const { getPage, checks } = await import('../lib/pages.js');
const { notesFor } = await import('../lib/sorting.js');

db.prepare('INSERT INTO terms (id, name, cwd, space, created_at) VALUES (?, ?, ?, ?, ?)').run('t1', 'Fix login', '/home/x/dev/webapp', null, Date.now());

test('the first jot makes the page; the next one goes on it', () => {
  const a = jotForSession('t1', 'ask about the API key');
  assert.equal(a.made, true);
  assert.equal(a.title, 'webapp - Notes');
  const b = jotForSession('t1', 'check the tests');
  assert.equal(b.made, false);
  assert.equal(b.uid, a.uid);
  assert.deepEqual(checks(getPage(a.uid).body), { total: 2, done: 0 });
  assert.ok(notesFor({ space: getPage(a.uid).space, repo: 'webapp' }).some((n) => n.uid === a.uid));   // beside the repo's sessions
  assert.ok(!notesFor({ space: getPage(a.uid).space, repo: 'other' }).some((n) => n.uid === a.uid));
});

test('Make notes page reuses the repo page; a titled one is new', () => {
  const again = newSessionPage('t1', {});
  assert.equal(again.made, false);
  assert.equal(again.title, 'webapp - Notes');
  db.prepare('INSERT INTO terms (id, name, cwd, space, created_at) VALUES (?, ?, ?, ?, ?)').run('t2', 'Other work', '/home/x/dev/webapp', null, Date.now());
  assert.equal(sessionPages('t2')[0].uid, again.uid);                 // a later session in the repo shares it
  assert.equal(sessionPages('t2')[0].open, 2);
});

test('New page with a title starts another, and jots go on the newest', () => {
  const p = newSessionPage('t1', { title: 'Launch plan', text: 'one\ntwo' });
  assert.equal(p.title, 'Launch plan');
  assert.equal(checks(getPage(p.uid).body).total, 2);
  assert.equal(sessionPages('t1')[0].uid, p.uid);
  assert.equal(jotForSession('t1', 'three').uid, p.uid);
});

test('plain words when something is missing', () => {
  assert.throws(() => jotForSession('t1', '  '), /Write the note first/);
  assert.throws(() => jotForSession('nope', 'x'), /session is gone/);
});

test('done checkboxes are left out of what is brought in, and of the counts', async () => {
  const { noteText } = await import('../lib/sorting.js');
  const { savePage } = await import('../lib/pages.js');
  const p = newSessionPage('t1', { title: 'Done list', text: 'a\nb' });
  savePage(p.uid, { body: getPage(p.uid).body.replace('<li data-checked="false">a', '<li data-checked="true">a') });
  assert.match(noteText(p.uid).text, /- \[x\] a/);
  assert.doesNotMatch(noteText(p.uid, null, { open: true }).text, /\ba\b/);
  assert.equal(sessionPages('t1').find((x) => x.uid === p.uid).open, 1);
});
