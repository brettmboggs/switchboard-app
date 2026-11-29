// Which email conversations wait on you (gmail.js mailThreads): read is handled,
// calendar invitations never wait (Nov 21 2026: answered and read mail stayed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-mailwait-'));
const { db } = await import('../lib/db.js');
const { mailThreads } = await import('../lib/gmail.js');

const ME = 'me@example.com', THEM = 'sam@example.org';
const add = (thread, msg, at, { fromMe = 0, unread = 0, subject = 'Lunch' } = {}) => db.prepare(`INSERT INTO mail (account, msg_id, thread_id, from_name, from_addr, to_addrs, subject, snippet, date, inbox, unread, from_me, bulk, kind, primary_cat)
  VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, 0, 'mail', 1)`).run(ME, msg, thread, fromMe ? 'Me' : 'Sam', fromMe ? ME : THEM, fromMe ? THEM : ME, subject, at, fromMe ? 0 : 1, unread, fromMe);
db.prepare('INSERT INTO contacts (addr, last_at) VALUES (?, ?)').run(THEM, Date.now());

test('unread waits, read does not, a new message brings it back', () => {
  const now = Date.now();
  add('t1', 'a', now - 3600e3, { unread: 1 });
  add('t2', 'b', now - 7200e3);                                  // read, never answered
  add('t3', 'c', now - 9000e3, { fromMe: 1 }); add('t3', 'd', now - 8000e3);   // answered, they had the last word, read
  add('t4', 'e', now - 5000e3, { unread: 1, subject: 'Updated invitation: Lunch @ Fri 11am' });
  const keys = mailThreads().email.map((t) => t.threadId);
  assert.deepEqual(keys, ['t1']);
  add('t2', 'f', now - 60e3, { unread: 1 });
  assert.deepEqual(mailThreads().email.map((t) => t.threadId).sort(), ['t1', 't2']);
});
