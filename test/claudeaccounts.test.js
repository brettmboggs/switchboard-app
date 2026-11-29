// Two Claude accounts (a personal plan and a work one) kept apart: the account
// comes from the setup folder a session's transcript is in, each has its own
// windows, the readings from before they were told apart are split once, and
// Jarvis can say each one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const HOME = mkdtempSync(join(tmpdir(), 'sb-accts-home-'));
process.env.HOME = HOME; process.env.USERPROFILE = HOME;
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-accts-'));
process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), 'sb-accts-codex-'));

// The default setup (record in ~/.claude.json) on a personal plan; a second
// folder on a work Team plan, as CLAUDE_CONFIG_DIR would point to.
const MAIN = join(HOME, '.claude'), WORK = join(HOME, '.claude-work');
for (const d of [MAIN, WORK]) mkdirSync(join(d, 'projects', '-home-me-dev-x'), { recursive: true });
writeFileSync(join(HOME, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: 'a1', organizationUuid: 'o1', organizationType: 'claude_max', planDisplayName: 'Ultra', organizationName: "me's Organization" } }));
writeFileSync(join(WORK, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: 'a2', organizationUuid: 'o2', organizationType: 'claude_team', organizationName: 'Acme' } }));
writeFileSync(join(MAIN, 'projects', '-home-me-dev-x', 'sess-main.jsonl'), '');
writeFileSync(join(WORK, 'projects', '-home-me-dev-x', 'sess-work.jsonl'), '');

const { confOf, accountOf, accountForStatus, planNames, nameAccount } = await import('../lib/claudeaccounts.js');
const { noteClaudeLimits, usageForBoard, splitClaudeHistory, noteUsage } = await import('../lib/usage.js');
const { usageHistory } = await import('../lib/usagehist.js');
const { planMatches, planSay, quick } = await import('../lib/jarvistools.js');
const { db, setSetting } = await import('../lib/db.js');

const H = 3600e3, D = 24 * H, WEEK = 7 * D;
const tx = (conf, sid) => join(conf, 'projects', '-home-me-dev-x', sid + '.jsonl');

test('the setup folder comes from the transcript path', () => {
  assert.equal(confOf(tx(WORK, 'x')), WORK);
  assert.equal(confOf('relative/projects/x.jsonl'), null);
  assert.equal(confOf(''), null);
});

test('each folder is its own account, named by its plan; a work plan shows its organization', () => {
  const me = accountOf(MAIN), work = accountOf(WORK);
  assert.match(me, /^claude-[0-9a-f]{8}$/);
  assert.notEqual(me, work);
  assert.equal(accountForStatus({ transcript_path: tx(WORK, 'y') }), work);
  assert.equal(accountForStatus({}), me);   // no transcript: the default folder
  assert.equal(accountForStatus({ transcript_path: join(HOME, 'nowhere', 'projects', 'p', 'z.jsonl') }), null);
  assert.deepEqual(planNames(me), { name: 'Claude Ultra', short: 'Claude Ultra', tag: 'Ultra', org: '', work: false });
  assert.deepEqual(planNames(work), { name: 'Claude Team · Acme', short: 'Claude Team', tag: 'Team', org: 'Acme', work: true });
  assert.equal(JSON.stringify(planNames(me)).includes('Organization'), false);   // a personal org's name is not shown
});

test('a name of his own replaces the plan name, and empty puts it back', () => {
  const work = accountOf(WORK);
  assert.equal(nameAccount(work, '  Day   job '), true);
  assert.equal(planNames(work).name, 'Day job');
  assert.equal(planNames(work).tag, 'Day job');
  nameAccount(work, '');
  assert.equal(planNames(work).name, 'Claude Team · Acme');
  assert.equal(nameAccount('claude-00000000', 'x'), false);
});

test('two accounts\' limits stay apart on the board', () => {
  const me = accountOf(MAIN), work = accountOf(WORK), now = Date.now();
  noteClaudeLimits({ seven_day: { used_percentage: 36, resets_at: (now + 2 * D) / 1000 } }, now - 60e3, 's1', me);
  noteClaudeLimits({ seven_day: { used_percentage: 8, resets_at: (now + 5 * D) / 1000 } }, now - 30e3, 's2', work);
  noteClaudeLimits({ seven_day: { used_percentage: 37, resets_at: (now + 2 * D) / 1000 } }, now, 's1', me);
  const plans = usageForBoard(now);
  const a = plans.find((p) => p.id === me), b = plans.find((p) => p.id === work);
  assert.equal(a.windows[0].pct, 37);
  assert.equal(b.windows[0].pct, 8);
  assert.equal(b.name, 'Claude Team · Acme');
  assert.equal(b.tag, 'Team');
  assert.ok(usageHistory(work, now).providers.some((p) => p.id === work && p.account && p.name === 'Claude Team · Acme'));
});

test('readings from before accounts were told apart are split once, by where each session lives', () => {
  const me = accountOf(MAIN), work = accountOf(WORK), now = Date.now();
  const rMe = now + 2 * D + 7 * H, rWork = now + 4 * D + 7 * H;
  db.prepare('DELETE FROM usage_samples').run(); db.prepare('DELETE FROM usage_windows').run();
  setSetting('usage.split', false);
  noteUsage('claude', 'seven_day', 30, rMe, WEEK, now - 5 * H, 'sess-main');
  noteUsage('claude', 'seven_day', 5, rWork, WEEK, now - 4 * H, 'sess-work');
  noteUsage('claude', 'seven_day', 6, rWork, WEEK, now - 3 * H, null);   // no session: its window says which
  noteUsage('claude', 'seven_day', 31, rMe, WEEK, now - 2 * H, 'gone');  // a session whose transcript is gone: same
  noteUsage('claude', 'seven_day', 20, now - 30 * D, WEEK, now - 31 * D, null);   // an old window: the default account
  assert.equal(splitClaudeHistory([MAIN, WORK], MAIN), 5);
  const of = (p) => db.prepare('SELECT pct FROM usage_samples WHERE provider = ? ORDER BY at').all(p).map((r) => r.pct);
  assert.deepEqual(of(me), [20, 30, 31]);
  assert.deepEqual(of(work), [5, 6]);
  assert.equal(of('claude').length, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM usage_windows WHERE provider = 'claude'").get().n, 0);
  assert.equal(db.prepare('SELECT peak FROM usage_windows WHERE provider = ? AND resets_at = ?').get(work, rWork).peak, 6);
  assert.equal(splitClaudeHistory([MAIN, WORK], MAIN), 0);   // once
});

test('Jarvis says each plan, and picks one by a word for it', () => {
  const now = Date.now();
  const me = { id: 'claude-1', name: 'Claude Ultra', tag: 'Ultra', org: '', work: false, windows: [{ id: 'seven_day', len: WEEK, pct: 36.4, resetsAt: now + 2 * D, state: 'ok', lands: 70 }] };
  const work = { id: 'claude-2', name: 'Claude Team · Acme', tag: 'Team', org: 'Acme', work: true, windows: [{ id: 'five_hour', len: 5 * H, pct: 90, resetsAt: now + 2 * H + 10 * 60e3 + 5e3, state: 'over', lands: 140 }] };
  assert.ok(planMatches(work, 'work') && !planMatches(me, 'work'));
  assert.ok(planMatches(me, 'personal') && !planMatches(work, 'personal'));
  assert.ok(planMatches(work, 'acme') && planMatches(me, 'ultra'));
  assert.equal(planSay(work), 'Claude Team at Acme: five-hour 90 percent used, resets in 2 hours 10 minutes, and runs out before then at this pace.');
  assert.match(planSay(me), /^Claude Ultra: weekly 36 percent used, resets \w+day/);
  assert.deepEqual(quick('How much Claude do I have left?'), ['ai_plans', { which: '' }]);
  assert.deepEqual(quick("how's my work account"), ['ai_plans', { which: 'work' }]);
  assert.deepEqual(quick('how much usage do I have left on my work account'), ['ai_plans', { which: 'work' }]);
  assert.deepEqual(quick('am I close to my limit'), ['ai_plans', {}]);
  assert.deepEqual(quick('show claude usage'), ['show_page', { page: 'usage' }]);
});
