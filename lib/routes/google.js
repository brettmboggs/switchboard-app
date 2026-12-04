// Google Calendar: the sign-in (GET /oauth/google is where Google sends the
// browser back), picking which of the account's calendars to show, and adding,
// changing and deleting events on them. Called by server.js for every request
// after its host and header checks; sends a response when the path is one of
// these, otherwise does nothing. Every change is a click on the page, never automatic.
import { startGoogleSignIn, finishGoogleSignIn, googleDisconnect, googleAccount, googleAccounts, calendarAccount, googleCalendars, createGoogleEvent, updateGoogleEvent, deleteGoogleEvent, clientConfig, saveClientConfig } from '../google.js';
import { getSetting, setSetting } from '../db.js';
import { shareState } from '../share.js';
import { postGoogleClient } from '../chat.js';
import { calendars, saveCalendars, pollCalendars } from '../calendar.js';
import { forget } from '../calendarview.js';
import { friendlyError } from '../friendly.js';
import { send, readJson } from '../http.js';
import { accounts as mailAccounts, saveAccounts as saveMailAccounts, pollGmail } from '../gmail.js';
import { spaceForAddress } from '../spaces.js';

const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;margin:12vh auto;max-width:30rem;padding:0 1rem"><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p>`;
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// email, connected and expired describe the first account (older pages read them);
// accounts lists every one, each with how many calendars it has here.
// This app's Google sign-in key can go to your own other account (a work
// account on a work laptop) over your one-to-one team chat: offered to the
// people in projects you own, and kept there only once they press Use it.
const lcm = (e) => String(e || '').trim().toLowerCase();
function keyTargets() {
  const out = new Map();
  let projects = {};
  try { projects = shareState().projects || {}; } catch {}
  for (const sh of Object.values(projects)) {
    if (sh.role !== 'owner') continue;
    for (const m of sh.members || []) if (m.status === 'joined' && m.email) out.set(lcm(m.email), { email: lcm(m.email), name: m.name || m.email });
  }
  return [...out.values()];
}
export function offerGoogleClient(client, from, at) {
  const have = clientConfig();
  if (have && have.clientId === client.clientId && have.clientSecret === client.clientSecret) return false;
  setSetting('googleClientOffer', { ...client, from: lcm(from), at: Number(at) || Date.now() });
  return true;
}
export const googleStatus = () => {
  const first = googleAccount(), cals = calendars().filter((c) => c.kind === 'google');
  return {
    configured: !!clientConfig(), offer: (() => { const o = getSetting('googleClientOffer', null); return o?.clientId ? { from: o.from, at: o.at } : null; })(), keyTargets: clientConfig() ? keyTargets() : [], email: first?.email || null, connected: !!first?.refreshToken, expired: first?.expired || null,
    accounts: googleAccounts().map((a) => ({ email: a.email, expired: a.expired || null, calendars: cals.filter((c) => calendarAccount(c) === a.email).length }))
  };
};
const same = (h, c, email) => h.kind === 'google' && h.calendarId === c.calendarId && calendarAccount(h) === email;

export async function route({ req, res, path, url, changed, PORT }) {
  if (req.method === 'GET' && path === '/oauth/google') {
    const r = await finishGoogleSignIn(Object.fromEntries(url.searchParams));
    // Signed in (again): read the Google calendars now, so a sign-out clears at once.
    if (r.ok) {
      // Mail allowed too: the account's Gmail is added (signed in with Google, no app password), in the project its address belongs to.
      if (r.mail && r.email) {
        const list = mailAccounts(), had = list.find((a) => a.email === r.email.toLowerCase());
        const entry = { ...(had || {}), email: r.email.toLowerCase(), kind: 'gmail', oauth: 'google', space: had?.space || spaceForAddress(r.email) || 'personal', aliases: had?.aliases || [] };
        delete entry.password;
        saveMailAccounts([...list.filter((a) => a.email !== entry.email), entry]);
        pollGmail().then(changed, () => {});
      }
      changed(); pollCalendars({ only: 'google' }).then(changed, () => {});
    }
    const what = [r.mail ? 'mail' : '', r.calendar ? 'calendars' : ''].filter(Boolean).join(' and ') || 'account';
    return send(res, r.ok ? 200 : 400, r.ok
      ? page('Signed in to Google', `Switchboard is connected to the ${what} of ${safe(r.email || 'your Google account')}. You can close this tab and go back to Switchboard.`)
      : page('Google sign-in did not finish', safe(r.error)), 'text/html; charset=utf-8');
  }
  if (req.method !== 'POST' || !path.startsWith('/api/google')) {
    if (req.method === 'POST' && path.startsWith('/api/calendar/event')) return eventRoute({ req, res, path, changed });
    return;
  }
  const b = await readJson(req, 64 * 1024);
  if (path === '/api/google/key/send') {
    const cfg = clientConfig(), to = lcm(b.email);
    if (!cfg) return send(res, 400, { error: 'This computer has no Google sign-in key to send.' });
    if (!keyTargets().some((t) => t.email === to)) return send(res, 400, { error: 'Only someone in a project you own can be sent the key.' });
    try {
      if (!(await postGoogleClient(to, cfg))) return send(res, 400, { error: `There is no team chat with ${to} yet. Open Inbox, Team chat once, then try again.` });
      return send(res, 200, { ok: true });
    } catch (e) { return send(res, 400, { error: friendlyError(e, 'team chat') }); }
  }
  if (path === '/api/google/key/accept' || path === '/api/google/key/decline') {
    const o = getSetting('googleClientOffer', null);
    if (!o?.clientId) return send(res, 400, { error: 'No Google sign-in key is waiting here.' });
    try { if (path.endsWith('accept')) saveClientConfig(o); }
    catch (e) { return send(res, 400, { error: friendlyError(e, 'Switchboard') }); }
    setSetting('googleClientOffer', null);
    changed();
    return send(res, 200, { ok: true });
  }
  if (path === '/api/google/start') { const r = startGoogleSignIn(PORT, { email: b.email ? String(b.email) : undefined, ...(b.want ? { want: b.want } : {}) }); return send(res, r.error ? 400 : 200, r); }
  // Signs out one account (b.email, else the first) and removes only its calendars.
  if (path === '/api/google/disconnect') {
    const a = googleAccount(b.email ? String(b.email) : undefined);
    if (!a) return send(res, 400, { error: 'That Google account is not signed in here.' });
    const drop = calendars().filter((c) => c.kind === 'google' && calendarAccount(c) === a.email).map((c) => c.id);
    googleDisconnect(a.email);
    saveCalendars(calendars().filter((c) => !drop.includes(c.id)));
    // Its mail, when it came in by this sign-in (an app-password account stays).
    if (mailAccounts().some((m) => m.email === a.email.toLowerCase() && m.oauth === 'google')) saveMailAccounts(mailAccounts().filter((m) => !(m.email === a.email.toLowerCase() && m.oauth === 'google')));
    forget(); await pollCalendars(); changed();
    return send(res, 200, { ok: true });
  }
  const email = googleAccount(b.email ? String(b.email) : undefined)?.email || '';
  if (path === '/api/google/calendars') {
    try {
      const have = calendars();
      return send(res, 200, { email, calendars: (await googleCalendars(email || undefined)).map((c) => ({ ...c, added: have.some((h) => same(h, c, email)) })) });
    } catch (e) { return send(res, 400, { error: friendlyError(e, 'Google'), signin: !!e.signin }); }
  }
  if (path === '/api/google/add') {
    let all;
    try { all = await googleCalendars(email || undefined); } catch (e) { return send(res, 400, { error: friendlyError(e, 'Google'), signin: !!e.signin }); }
    const have = calendars(), ids = new Set((Array.isArray(b.calendarIds) ? b.calendarIds : []).map(String));
    const picked = all.filter((c) => ids.has(c.calendarId) && !have.some((h) => same(h, c, email)));
    if (!picked.length) return send(res, 400, { error: 'Pick a calendar to add.' });
    const space = String(b.space || 'personal');
    saveCalendars([...have, ...picked.map((c) => ({ id: Math.random().toString(36).slice(2, 10), name: c.name, kind: 'google', account: email, calendarId: c.calendarId, canWrite: c.canWrite, space, ...(c.color ? { color: c.color } : {}) }))]);
    forget(); await pollCalendars(); changed();
    return send(res, 200, { ok: true, added: picked.length });
  }
}

// Add, change or delete one event. Only on a Google calendar the account may write to.
async function eventRoute({ req, res, path, changed }) {
  const b = await readJson(req, 64 * 1024);
  const c = calendars().find((x) => x.id === b.calendar);
  if (!c) return send(res, 400, { error: 'Pick a calendar.' });
  if (c.kind !== 'google' || c.canWrite === false) return send(res, 400, { error: 'This calendar can only be read here. Add the calendar through Sign in with Google to change its events.' });
  try {
    if (path === '/api/calendar/event/delete') { await deleteGoogleEvent(c, String(b.id || '')); }
    else {
      const start = Number(b.start), end = Number(b.end);
      if (!Number.isFinite(start) || !Number.isFinite(end)) return send(res, 400, { error: 'Give the event a start and an end.' });
      if (end < start) return send(res, 400, { error: 'The event ends before it starts.' });
      const ev = { title: String(b.title || '').slice(0, 300), location: String(b.location || '').slice(0, 500), description: String(b.description || '').slice(0, 8000), allDay: !!b.allDay, start, end };
      if (b.id) await updateGoogleEvent(c, String(b.id), ev); else await createGoogleEvent(c, ev);
    }
  } catch (e) { return send(res, 400, { error: friendlyError(e, 'Google'), signin: !!e.signin }); }
  forget(); await pollCalendars(); changed();
  return send(res, 200, { ok: true });
}
