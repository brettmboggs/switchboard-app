// Where problem reports go besides this account's own computers (lib/relay.js):
// the teammates named in the reportsTo setting, over your one-to-one chat with
// each (lib/chat.js, sealed for the two of you). Off until the person picks
// someone, in Settings, System. Meant for one person with two accounts (a work
// account on a work laptop, sending to their own account where the fixing
// happens); a report carries logs, so it never goes to anyone by default.
import { getSetting, setSetting } from './db.js';
import { unsentTeam, markSentTeam } from './reports.js';
import { postReport } from './chat.js';
import { shareState } from './share.js';

const lc = (s) => String(s || '').trim().toLowerCase();
export const reportsTo = () => (getSetting('reportsTo', []) || []).filter((e) => typeof e === 'string');

// The people a report could go to: the owners of projects shared with you.
export function reportTargets() {
  const out = new Map();
  let projects = {};
  try { projects = shareState().projects || {}; } catch {}
  for (const sh of Object.values(projects)) {
    if (sh.role === 'owner' || !sh.owner) continue;
    out.set(lc(sh.owner), { email: lc(sh.owner), name: sh.ownerName || sh.owner });
  }
  return [...out.values()];
}

export function setReportsTo(emails) {
  const ok = new Set(reportTargets().map((t) => t.email));
  const list = [...new Set((Array.isArray(emails) ? emails : []).map(lc))].filter((e) => ok.has(e));
  setSetting('reportsTo', list);
  return list;
}

let busy = false;
export async function sendTeamReports() {
  const to = reportsTo();
  if (!to.length || busy) return 0;
  busy = true;
  let n = 0;
  try {
    for (const r of unsentTeam()) {
      let all = true;
      for (const email of to) { try { if (!(await postReport(email, r))) all = false; } catch { all = false; } }
      if (all) { markSentTeam(r.id); n++; }
    }
  } finally { busy = false; }
  return n;
}
