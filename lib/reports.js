// Problem reports: what went wrong, where, on which computer. Made two ways:
// Report a problem on the page (the person's own words), and on their own when
// the page or the server hits an error. Each one is kept here and passed to
// the account's other computers over the relay (lib/relay.js), so a problem on
// the work laptop shows up on the main computer too, where it can be fixed.
// Nothing goes anywhere else: the relay carries it encrypted with the account
// key, like everything it carries.
//
// The server keeps its last 200 warning and error lines in memory, and a report
// carries them, so what happened on the server comes with what the page saw.
import { randomBytes } from 'node:crypto';
import { hostname, platform, release, arch } from 'node:os';
import { db, getSetting } from './db.js';

db.exec(`CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, device TEXT, device_name TEXT, os TEXT,
  version TEXT, kind TEXT NOT NULL, words TEXT, details TEXT, logs TEXT,
  sent INTEGER NOT NULL DEFAULT 0, done_at INTEGER
)`);
// Sent to the teammates in the reportsTo setting (lib/reportsend.js); a report from a teammate says who.
try { db.exec('ALTER TABLE reports ADD COLUMN sent_team INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE reports ADD COLUMN from_who TEXT'); } catch {}

// ---- the server's recent warnings and errors
const LOG_KEEP = 200;
const logLines = [];
let hooked = false;
export function keepLogs() {
  if (hooked) return;
  hooked = true;
  for (const level of ['warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      try {
        const line = args.map((a) => a instanceof Error ? (a.stack || a.message) : typeof a === 'string' ? a : safeJson(a)).join(' ');
        if (/ExperimentalWarning/.test(line)) return orig(...args);
        logLines.push(`${new Date().toISOString()} ${level} ${line.slice(0, 2000)}`);
        if (logLines.length > LOG_KEEP) logLines.splice(0, logLines.length - LOG_KEEP);
      } catch {}
      orig(...args);
    };
  }
}
const safeJson = (v) => { try { return JSON.stringify(v); } catch { return String(v); } };
export const recentLogs = () => logLines.slice();

const OS_WORD = { linux: 'Linux', darwin: 'macOS', win32: 'Windows' };
export const osWord = () => `${OS_WORD[platform()] || platform()} ${release()} (${arch()})`;
const deviceName = () => getSetting('deviceName', null) || hostname().replace(/\.local$/, '');

// Long fields cut so a report always fits one relay message.
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + ' …' : s; };
const row = (r) => ({
  id: r.id, at: r.at, device: r.device, deviceName: r.device_name, os: r.os, version: r.version,
  kind: r.kind, words: r.words || '', details: r.details || '', logs: r.logs || '', sent: !!r.sent, doneAt: r.done_at || null, from: r.from_who || null
});

// The same automatic report is not made again within an hour: an error that
// repeats every second must not fill the list.
const lastAuto = new Map();
const AUTO_GAP = 60 * 60e3;

// A new report on this computer. kind: 'person' (Report a problem) or 'auto'.
// Gives the report, or null when it repeated an automatic one.
export function makeReport({ kind = 'person', words = '', details = '', version = '', device = '' } = {}) {
  kind = kind === 'auto' ? 'auto' : 'person';
  if (kind === 'person' && !String(words).trim() && !String(details).trim()) throw new Error('Say what went wrong first.');
  if (kind === 'auto') {
    const sig = String(details).split('\n').find((l) => /^Error:/.test(l)) || cut(details, 200);
    if (Date.now() - (lastAuto.get(sig) || 0) < AUTO_GAP) return null;
    lastAuto.set(sig, Date.now());
    if (lastAuto.size > 500) lastAuto.delete(lastAuto.keys().next().value);
  }
  const r = {
    id: randomBytes(10).toString('hex'), at: Date.now(), device, device_name: deviceName(), os: osWord(),
    version: cut(version, 200), kind, words: cut(words, 4000), details: cut(details, 12000),
    logs: cut(recentLogs().slice(-60).join('\n'), 20000), sent: 0, done_at: null
  };
  db.prepare('INSERT INTO reports (id, at, device, device_name, os, version, kind, words, details, logs, sent, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(r.id, r.at, r.device, r.device_name, r.os, r.version, r.kind, r.words, r.details, r.logs, 0, null);
  prune();
  return row(r);
}

// A report from another computer of the account (over the relay), or from a
// teammate who sends you theirs (over your one-to-one chat; from is their email).
// One from a teammate is passed on to this account's other computers; one
// from the relay is not passed on again.
export function receiveReport(r, from = null) {
  if (!r || typeof r.id !== 'string' || !/^[0-9a-f]{20}$/.test(r.id)) return false;
  const res = db.prepare('INSERT OR IGNORE INTO reports (id, at, device, device_name, os, version, kind, words, details, logs, sent, done_at, sent_team, from_who) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)')
    .run(r.id, Number(r.at) || Date.now(), cut(r.device, 40), cut(r.deviceName, 80), cut(r.os, 120), cut(r.version, 200), r.kind === 'auto' ? 'auto' : 'person', cut(r.words, 4000), cut(r.details, 12000), cut(r.logs, 20000), from ? 0 : 1, from ? cut(from, 200) : (r.from ? cut(r.from, 200) : null));
  prune();
  return res.changes > 0;
}

export const unsentReports = () => db.prepare('SELECT * FROM reports WHERE sent = 0 ORDER BY at').all().map(row);
export const markSent = (id) => db.prepare('UPDATE reports SET sent = 1 WHERE id = ?').run(id);
// Made here (no from), not yet sent to the teammates who take them, from the last week.
export const unsentTeam = () => db.prepare('SELECT * FROM reports WHERE sent_team = 0 AND from_who IS NULL AND at > ? ORDER BY at').all(Date.now() - 7 * 864e5).map(row);
export const markSentTeam = (id) => db.prepare('UPDATE reports SET sent_team = 1 WHERE id = ?').run(id);

export function listReports({ all = false } = {}) {
  const rows = db.prepare('SELECT * FROM reports WHERE (? OR done_at IS NULL) ORDER BY at DESC LIMIT 200').all(all ? 1 : 0).map(row);
  const open = db.prepare('SELECT COUNT(*) n FROM reports WHERE done_at IS NULL').get().n;
  return { reports: rows, open };
}
export function reportDone(id, done = true) {
  const r = db.prepare('UPDATE reports SET done_at = ? WHERE id = ?').run(done ? Date.now() : null, String(id));
  if (!r.changes) throw new Error('That report is not here any more.');
}
export function deleteReport(id) {
  const r = db.prepare('DELETE FROM reports WHERE id = ?').run(String(id));
  if (!r.changes) throw new Error('That report is not here any more.');
}

// The newest 500 are kept; fixed ones go after 30 days.
function prune() {
  db.prepare('DELETE FROM reports WHERE done_at IS NOT NULL AND done_at < ?').run(Date.now() - 30 * 864e5);
  db.prepare('DELETE FROM reports WHERE id NOT IN (SELECT id FROM reports ORDER BY at DESC LIMIT 500)').run();
}
