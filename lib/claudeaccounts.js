// Which Claude account a Claude Code session runs under, so each account's plan
// limits are kept apart (lib/usage.js) and a session's bar shows its own.
// Claude Code keeps its sign-in in a setup folder: ~/.claude, with its record in
// ~/.claude.json, unless CLAUDE_CONFIG_DIR points elsewhere (that folder's own
// .claude.json). A session's transcript lives in that folder's projects/, and
// the status line sends its path, so the folder, and from it the account,
// follow. Only the account's ids, plan and organization name are read, never
// its token. An account is "claude-" and 8 hex of a hash of its ids, so two
// sign-ins under one person, or one person in two organizations, stay apart.
// Their names live in settings (usage.accounts), never in the code.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, isAbsolute, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { getSetting, setSetting } from './db.js';

const KEY = 'usage.accounts';
const PLAN = { claude_max: 'Max', claude_pro: 'Pro', claude_team: 'Team', claude_enterprise: 'Enterprise' };
const WORK = new Set(['claude_team', 'claude_enterprise']);

export const defaultConf = () => join(homedir(), '.claude');

// The setup folder a transcript path is in: everything before /projects/.
export function confOf(transcript) {
  const m = /^(.*?)[\\/]projects[\\/]/.exec(String(transcript || ''));
  return m && isAbsolute(m[1]) ? resolve(m[1]) : null;
}
// Where that folder's sign-in record is.
function recordOf(conf) {
  const own = join(conf, '.claude.json');
  if (existsSync(own)) return own;
  return resolve(conf) === resolve(defaultConf()) ? join(homedir(), '.claude.json') : null;
}

export const accounts = () => getSetting(KEY, {}) || {};
function remember(id, a) {
  const all = accounts(), cur = all[id] || {};
  if (cur.plan === a.plan && cur.org === a.org && cur.conf === a.conf) return;
  setSetting(KEY, { ...all, [id]: { ...cur, ...a } });
}

// The account a setup folder is signed in to, or null (not signed in, or signed
// in with an API key, which has no plan limits). The record is read at most once
// a minute per folder: Claude Code rewrites it often.
const cache = new Map();
export function accountOf(conf, now = Date.now()) {
  if (!conf) return null;
  const c = cache.get(conf);
  if (c && now - c.at < 60e3) return c.id;
  const file = recordOf(conf);
  let a = null;
  if (file) try { a = JSON.parse(readFileSync(file, 'utf8')).oauthAccount; } catch {}
  const id = a?.accountUuid ? 'claude-' + createHash('sha256').update(`${a.accountUuid}:${a.organizationUuid || ''}`).digest('hex').slice(0, 8) : null;
  cache.set(conf, { at: now, id });
  if (id) remember(id, { conf, plan: String(a.planDisplayName || PLAN[a.organizationType] || '').slice(0, 30), org: WORK.has(a.organizationType) ? String(a.organizationName || '').slice(0, 60) : '' });
  return id;
}
// The account a status-line report came from: its transcript's folder, else
// (no transcript path) the default one. A folder not signed in to a plan: null.
export function accountForStatus(body) {
  const conf = confOf(body?.transcript_path);
  return accountOf(conf || defaultConf());
}

// Every setup folder that may hold transcripts: the default, any ~/.claude-*
// folder with projects in it, and the folders accounts were seen in.
export function knownConfs() {
  const out = new Set([defaultConf()]);
  try { for (const n of readdirSync(homedir())) if (n.startsWith('.claude-') && existsSync(join(homedir(), n, 'projects'))) out.add(join(homedir(), n)); } catch {}
  for (const a of Object.values(accounts())) if (a.conf) out.add(a.conf);
  return [...out];
}

// What an account is called: its own name if given one, else "Claude Ultra", or
// "Claude Team · Acme" for a work plan. short leaves the organization off (the
// card and the session bar have little room); tag is the one word on the bar.
export function planNames(id) {
  const a = accounts()[id];
  if (!a) return null;
  const base = `Claude${a.plan ? ' ' + a.plan : ''}`;
  if (a.label) return { name: a.label, short: a.label, tag: a.label, org: a.org || '', work: !!a.org };
  return { name: a.org ? `${base} · ${a.org}` : base, short: base, tag: a.plan || 'Claude', org: a.org || '', work: !!a.org };
}
// The user's own name for an account ('' puts the plan name back).
export function nameAccount(id, label) {
  const all = accounts();
  if (!all[id]) return false;
  const name = String(label || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  setSetting(KEY, { ...all, [id]: { ...all[id], label: name || undefined } });
  return true;
}
