// Notes made from a session (Nov 20 2026: "sessions should have an
// intuitive way to add notes … create new notes also if they don't exist").
// They are ordinary notebook pages (lib/pages.js): searchable, synced, in the
// session's project and tied to its repo (lib/belongs.js), so they show beside
// every later session in that repo and to its agents (switchboard_notes).
// This file only remembers which pages a session made, so its jot line knows
// where to write: the session's newest page, made on the first jot.
import { basename } from 'node:path';
import { db } from './db.js';
import { getPage, newPage, addToList, checks } from './pages.js';
import { addBelongs } from './belongs.js';
import { spaceFor } from './spaces.js';

db.exec(`CREATE TABLE IF NOT EXISTS session_pages (
  term TEXT NOT NULL, uid TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (term, uid)
)`);

const termRow = (id) => db.prepare('SELECT * FROM terms WHERE id = ?').get(String(id || '')) || null;
const nameOf = (t) => String(t.name || basename(t.cwd || '') || 'Session').replace(/\s+/g, ' ').trim().slice(0, 80);
const placeOf = (t) => {
  const repo = t.cwd ? basename(t.cwd) : '';
  return { repo: repo || null, space: t.cwd ? (spaceFor(t.cwd, repo) || 'personal') : (t.space || 'personal') };
};
// The repo's notes page is "<repo> - Notes" (Nov 20 2026), one per repo
// and project: every session in that repo shares it.
export const repoTitle = (t) => `${placeOf(t).repo || nameOf(t)} - Notes`;
const repoPage = (t) => db.prepare('SELECT uid FROM pages WHERE lower(title) = ? AND space = ? ORDER BY updated_at DESC').get(repoTitle(t).toLowerCase(), placeOf(t).space)?.uid || null;

// The session's pages, newest first: those made from it and its repo's notes
// page (deleted ones left out), with how many checkboxes are open.
export function sessionPages(termId) {
  const t = termRow(termId);
  const uids = db.prepare('SELECT uid FROM session_pages WHERE term = ? ORDER BY created_at DESC').all(String(termId)).map((r) => r.uid);
  const rp = t && repoPage(t);
  if (rp && !uids.includes(rp)) uids.push(rp);
  return uids.map(getPage).filter(Boolean)
    .map((p) => { const c = checks(p.body); return { uid: p.uid, title: p.title || 'Untitled', updated: p.updated_at, total: c.total, open: c.total - c.done }; });
}

// The repo's notes page for the session, made if it is not there yet (in its
// project, tied to its repo); with a title, a new page of that name.
export function newSessionPage(termId, { title = '', text = '' } = {}, now = Date.now()) {
  const t = termRow(termId);
  if (!t) throw new Error('That session is gone. Open it again, then add the note.');
  const { space, repo } = placeOf(t);
  const named = String(title).trim().slice(0, 200);
  const have = !named && repoPage(t);
  if (have) {
    const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length) addToList(have, lines, now);
    return { uid: have, title: getPage(have).title, made: false };
  }
  const p = newPage({ title: named || repoTitle(t), body: '<p></p>', space }, now);
  db.prepare('INSERT OR IGNORE INTO session_pages (term, uid, created_at) VALUES (?, ?, ?)').run(t.id, p.uid, now);
  addBelongs({ space, key: 'page:' + p.uid, label: p.title, repo });
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length) addToList(p.uid, lines, now);
  return { uid: p.uid, title: p.title, made: true };
}

// One line on the session's notes page (a checkbox, so it can be ticked off),
// making the page first if the session has none.
export function jotForSession(termId, text, { page = '' } = {}, now = Date.now()) {
  const line = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (!line) throw new Error('Write the note first.');
  if (!termRow(termId)) throw new Error('That session is gone. Open it again, then add the note.');
  const uid = page && getPage(String(page)) ? String(page) : sessionPages(termId)[0]?.uid;
  if (!uid) return newSessionPage(termId, { text: line }, now);
  addToList(uid, [line], now);
  return { uid, title: getPage(uid).title || 'Untitled', made: false };
}
