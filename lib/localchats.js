// Past Local AI chats (Sessions, Agent: Local AI (Switchboard); lib/engine.js).
// Each chat is a log file bin/localchat.mjs keeps in Switchboard's data folder
// (chats/local). The history is those files, not session records: a record
// can be replaced or swept, a file stays until it is deleted (Nov 13 2026: a
// chat vanished from the history when a new session reused its record).
// An ended chat stays KEEP_DAYS after its last message, then clears itself;
// Reopen carries it on in a new session; Delete and Delete all remove it at
// once. Sessions shows the list only while a Local AI chat is open.
//
// Confidential (Nov 13 2026: "chats that have been deleted or marked not
// important or confidential should be wiped"): a marked chat moves to its own
// folder (chats/private), which the computer's backup tool is told to skip
// (lib/desktop.js excludeFromBackup); unmarked ones are backed up as before.
// bin/localchat.mjs writes to its log by path, so an open chat that moves leaves
// a pointer (a symlink) at the old path; backups copy only the pointer, never
// what it points to, and it goes once no session is open on the chat.
// Every delete, by hand or after 30 days, wipes: the file is overwritten with
// zeros before it is removed. On a solid-state drive that is best effort (the
// drive may keep the old blocks until it reuses them); only disk encryption
// makes it certain. The database never holds what was said (a chat's session
// row has its name and file path only), so there is nothing to wipe there.
import { existsSync, readFileSync, readdirSync, statSync, lstatSync, rmSync, renameSync, symlinkSync, unlinkSync, readlinkSync, mkdirSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { join, basename, resolve, dirname } from 'node:path';
import { db } from './db.js';
import { closeTerm, LOCAL_CHATS, PRIVATE_CHATS } from './terminals.js';
import { excludeFromBackup } from './desktop.js';

export const KEEP_DAYS = 30;
// Swapped out by the tests, so they never change this computer's backup settings.
export const hooks = { excludeFromBackup };

// The first thing said, as the chat's name.
export function titleFrom(text) {
  for (const line of String(text || '').split('\n')) {
    let r; try { r = JSON.parse(line); } catch { continue; }
    if (r.type !== 'user') continue;
    const c = r.message?.content;
    const t = (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text || '').join(' ') : '').replace(/^\/[^\n]+\.(png|jpe?g|webp|gif)$/gim, '').replace(/\s+/g, ' ').trim();
    if (t) return t.slice(0, 80);
  }
  return null;
}

const DIRS = () => [LOCAL_CHATS, PRIVATE_CHATS];
const isLink = (f) => { try { return lstatSync(f).isSymbolicLink(); } catch { return false; } };
const entries = (dir) => { try { return readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => join(dir, f)); } catch { return []; } };
// The chat files themselves, never the pointers an open chat leaves behind when it moves.
const files = () => DIRS().flatMap(entries).filter((f) => !isLink(f));
const links = () => DIRS().flatMap(entries).filter(isLink);
const isPrivate = (f) => dirname(f) === PRIVATE_CHATS;
const find = (id) => files().find((f) => basename(f) === basename(String(id || '')));
// The sessions open on a chat right now: by its file, or by a pointer to it.
const openOn = (file) => {
  const paths = [file, ...links().filter((l) => resolve(dirname(l), readlinkSync(l)) === file)];
  return paths.flatMap((p) => db.prepare("SELECT id FROM terms WHERE agent = 'engine' AND ended_at IS NULL AND chat = ?").all(p).map((r) => r.id));
};

// Overwrite with zeros, then remove. A pointer is only removed (it holds nothing).
export function wipe(file) {
  try {
    if (!isLink(file) && existsSync(file)) {
      const size = statSync(file).size, fd = openSync(file, 'r+'), zeros = Buffer.alloc(Math.min(size, 1 << 20));
      try { for (let at = 0; at < size; at += zeros.length) writeSync(fd, zeros, 0, Math.min(zeros.length, size - at), at); fsyncSync(fd); } finally { closeSync(fd); }
    }
  } catch {}
  rmSync(file, { force: true });
}
// Pointers no session is using any more go.
function tidyLinks() {
  for (const l of links()) {
    let target; try { target = resolve(dirname(l), readlinkSync(l)); } catch { continue; }
    const used = db.prepare("SELECT 1 FROM terms WHERE agent = 'engine' AND ended_at IS NULL AND chat IN (?, ?)").get(l, target);
    if (used && existsSync(target)) continue;
    if (existsSync(target)) db.prepare("UPDATE terms SET chat = ? WHERE agent = 'engine' AND chat = ?").run(target, l);
    unlinkSync(l);
  }
}
function forget(file) {
  for (const t of [file, ...links().filter((l) => resolve(dirname(l), readlinkSync(l)) === file)]) db.prepare("DELETE FROM terms WHERE agent = 'engine' AND chat = ?").run(t);
  for (const l of links()) { try { if (resolve(dirname(l), readlinkSync(l)) === file) unlinkSync(l); } catch {} }
  wipe(file);
}

// Every chat with something said, newest first. id: the file's name (what Reopen, Delete and Confidential take).
export function listChats() {
  const out = [];
  for (const file of files()) {
    let text = '', at = 0;
    try { text = readFileSync(file, 'utf8'); at = statSync(file).mtimeMs; } catch { continue; }
    const title = titleFrom(text);
    if (!title) continue;
    const open = openOn(file);
    out.push({ id: basename(file), title, at: Math.round(at), open: open.length > 0, term: open[0] || null, confidential: isPrivate(file), messages: text.split('\n').filter(Boolean).length });
  }
  return out.sort((a, b) => b.at - a.at);
}

// Delete one chat (an open one is ended first) or all past ones (never one open right now). Wiped, not just removed.
export async function deleteChats({ id, all } = {}) {
  const pick = all ? files().filter((f) => !openOn(f).length) : files().filter((f) => basename(f) === basename(String(id || '')));
  for (const f of pick) {
    for (const t of openOn(f)) await closeTerm(t).catch(() => {});
    forget(f);
  }
  tidyLinks();
  return pick.length;
}

// Mark a chat confidential (on) or not (off): it moves between the two folders.
// Returns what the backup tool was told, in plain words, or null.
export async function setConfidential({ id, on }) {
  const src = find(id);
  if (!src) throw new Error('That chat is not there any more.');
  const dest = join(on ? PRIVATE_CHATS : LOCAL_CHATS, basename(src));
  mkdirSync(PRIVATE_CHATS, { recursive: true, mode: 0o700 });
  const backup = on ? await hooks.excludeFromBackup(PRIVATE_CHATS).catch(() => null) : null;
  if (src === dest) return { backup };
  const open = openOn(src).length > 0;
  if (isLink(dest)) unlinkSync(dest);
  renameSync(src, dest);
  // The open chat's program still writes to the old path: point it at the new one.
  if (open) symlinkSync(dest, src);
  db.prepare("UPDATE terms SET chat = ? WHERE agent = 'engine' AND chat = ? AND ended_at IS NOT NULL").run(dest, src);
  tidyLinks();
  return { backup };
}

// Ended chats untouched for KEEP_DAYS clear themselves, wiped (server.js runs this each hour).
export function sweepChats(now = Date.now()) {
  let n = 0;
  for (const f of files()) {
    if (openOn(f).length) continue;
    let at = 0; try { at = statSync(f).mtimeMs; } catch { continue; }
    if (now - at < KEEP_DAYS * 86400e3) continue;
    forget(f);
    n++;
  }
  tidyLinks();
  return n;
}
export const chatExists = (id) => !!find(id);
