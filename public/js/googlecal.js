// Google Calendar in Settings, Connections (lib/google.js): one Sign in with
// Google button (Google's own page opens in a new tab and you sign in there),
// then a tick per calendar on the account, a project and Add. Switchboard never
// sees a Google password. One of the page's scripts in public/js, loaded in
// order by index.html; they share one scope, so names defined earlier are usable.
let gPick = null;   // { calendars, email, error, busy } while the list of the account's calendars is open
// One line per Google account (a personal one and a work one, say), each with
// its own Choose calendars and Sign out, and Add another Google account below.
// Google sign-in's key between your own accounts (lib/routes/google.js): on a
// computer without it, Use it when your other account has sent it, else how to
// send it; on one with it, Send sign-in key to the accounts in projects you own.
function gKeyHtml() {
  const g = SET?.google || {};
  if (!g.configured) {
    if (g.offer) return `<div class="cal-acct"><span><b>${esc(g.offer.from)}</b> sent this computer Google sign-in. Use it to sign in with Google here.</span><span class="form-row"><button class="btn btn--primary" type="button" data-gkey="accept">Use it</button><button class="btn btn--quiet" type="button" data-gkey="decline">No</button></span></div>`;
    return `<div class="cal-acct"><span class="muted small">Google sign-in is not set up on this computer yet. On the computer where it works (signed in to the account that shares a project with this one), open Settings, Connections, Calendars and press Send sign-in key. Use it then shows up here.</span></div>`;
  }
  return (g.keyTargets || []).map((t) => `<div class="cal-acct"><span class="muted small">Sign in with Google on ${esc(t.name)}'s computer too (your other account?): send it this computer's sign-in key, privately over your team chat.</span><button class="btn" type="button" data-gkey="send" data-gkey-to="${esc(t.email)}">Send sign-in key</button></div>`).join('');
}

function renderGoogleCal() {
  const host = $('cal-google'); if (!host || !SET) return;
  if (gPick?.calendars && host.querySelector('[data-g-pick]')) return;   // ticks stay put
  const g = SET.google || {};
  if (gPick?.calendars) {
    host.innerHTML = `<div class="cal-acct" data-g-pick><b>Google calendars for ${esc(gPick.email || 'your account')}</b>
      ${gPick.calendars.map((c, i) => `<label class="cal-tick"><input type="checkbox" data-g-i="${i}" ${c.added ? 'disabled checked' : c.primary ? 'checked' : ''}> ${c.color ? `<span class="tag" style="background:${safeColor(c.color)}"></span>` : ''}${esc(c.name)}${c.canWrite ? '' : ' <span class="muted small">read only</span>'}${c.added ? ' <span class="muted small">added</span>' : ''}</label>`).join('')}
      <div class="form-row"><select id="g-space" class="field field--sm" aria-label="Project">${SET.spaces.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>
        <button class="btn btn--primary" type="button" data-g="add" ${gPick.calendars.some((c) => !c.added) ? '' : 'disabled'}>Add</button><button class="btn" type="button" data-g="cancel">Cancel</button><span id="g-msg" class="small"></span></div></div>`;
    return;
  }
  const accts = g.accounts || [];
  const line = (a) => {
    const em = esc(a.email || 'your account'), err = gPick?.email === a.email && gPick.error ? ` <span class="bad-text small">${esc(gPick.error)}</span>` : '';
    // Google signed Switchboard out of this one: its calendars stay; one click signs it in again.
    if (a.expired) return `<div class="cal-acct"><span>Google: <b>${em}</b> <span class="bad-text small">signed Switchboard out, so its calendars are paused</span></span>
      <span class="form-row">${signInButton('google', { attrs: `data-g="signin" data-g-email="${em}"`, label: 'Sign in again' })}<button class="btn btn--quiet" type="button" data-g="disconnect" data-g-email="${em}">Sign out</button></span></div>`;
    return `<div class="cal-acct"><span>Google: <b>${em}</b>${a.calendars ? ` <span class="muted small">${a.calendars} calendar${a.calendars === 1 ? '' : 's'} added</span>` : ''}${err}</span>
      <span class="form-row"><button class="btn" type="button" data-g="find" data-g-email="${em}">${gPick?.busy && gPick.email === a.email ? 'Looking…' : a.calendars ? 'Add more' : 'Choose calendars'}</button><button class="btn btn--quiet" type="button" data-g="disconnect" data-g-email="${em}">Sign out</button></span></div>`;
  };
  if (!g.configured) { host.innerHTML = gKeyHtml(); return; }
  host.innerHTML = gKeyHtml() + (accts.length
    ? accts.map(line).join('') + `<div class="cal-acct"><span class="muted small">A work or school Google account too? Sign it in the same way.</span>${signInButton('google', { attrs: 'data-g="signin"', label: 'Add another Google account' })}</div>`
    : `<div class="cal-acct"><span>Your Google calendars and mail, personal and work: pick the account on Google's page and you are in.</span>${signInButton('google', { attrs: 'data-g="signin"' })}</div>`);
}

async function gFind(email) {
  gPick = { busy: true, email }; renderGoogleCal();
  try { const r = await api('/api/google/calendars', { email }); gPick = { calendars: r.calendars, email: r.email }; }
  catch (err) { gPick = { error: err.message, email }; }
  renderGoogleCal();
}

document.addEventListener('click', async (e) => {
  const k = e.target.closest('[data-gkey]');
  if (!k) return;
  k.disabled = true;
  try {
    if (k.dataset.gkey === 'send') { await api('/api/google/key/send', { email: k.dataset.gkeyTo }); toast(`Sent. On that computer, Settings, Connections shows Use it under Calendars (within a couple of minutes).`); }
    else { await api('/api/google/key/' + k.dataset.gkey, {}); toast(k.dataset.gkey === 'accept' ? 'Google sign-in is set up here. Press Sign in with Google.' : 'Left as it was.'); }
    SET = await api('/api/settings'); renderCalendars(); renderGmail();
  } catch (err) { toast(err.message, { kind: 'error' }); k.disabled = false; }
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  const act = b.dataset.g, email = b.dataset.gEmail || undefined;
  if (act === 'signin') {
    // Open the tab first (the click allows it), then point it at Google's own page.
    const tab = window.open('', '_blank');
    try {
      const r = await api('/api/google/start', { email, ...(b.dataset.gWant ? { want: b.dataset.gWant.split(',') } : {}) });
      if (tab) tab.location = r.url; else location.href = r.url;
      toast(email ? `Google's sign-in is open in a new tab for ${email}. Sign in there, then come back.` : 'Google\'s sign-in is open in a new tab. Pick or add the account there, then come back.');
      // The new tab finishes the sign-in; when this page sees it, offer the calendars.
      // Signing in again after Google signed Switchboard out keeps the calendars already chosen.
      const sig = (list) => (list || []).map((a) => `${a.email}|${a.expired ? 'x' : 'ok'}`);
      const before = new Set(sig(SET.google?.accounts));
      const t = setInterval(async () => {
        SET = await api('/api/settings').catch(() => SET);
        const now = (SET.google?.accounts || []).filter((a) => !a.expired && !before.has(`${a.email}|ok`));
        if (now.length) {
          clearInterval(t); renderCalendars();
          const back = now.find((a) => before.has(`${a.email}|x`));
          renderGmail();
          if (back) toast(`Signed in to ${back.email} again. Its mail and calendars are back.`); else { toast(`${now[0].email} is connected. Pick which of its calendars to show.`); gFind(now[0].email); }
        }
        else if (!document.body.contains($('cal-google'))) clearInterval(t);
      }, 2000);
      setTimeout(() => clearInterval(t), 10 * 60e3);
    } catch (err) { tab?.close(); toast(err.message, { kind: 'error' }); }
  } else if (act === 'find') gFind(email);
  else if (act === 'cancel') { gPick = null; $('cal-google').innerHTML = ''; renderGoogleCal(); }
  else if (act === 'disconnect') {
    b.disabled = true;
    try { await api('/api/google/disconnect', { email }); gPick = null; SET = await api('/api/settings'); renderCalendars(); toast(`Signed out of ${email || 'Google'}. Its calendars are removed from Switchboard.`); }
    catch (err) { b.disabled = false; toast(err.message, { kind: 'error' }); }
  } else if (act === 'add' && gPick?.calendars) {
    const ids = [...document.querySelectorAll('[data-g-i]')].filter((x) => x.checked && !x.disabled).map((x) => gPick.calendars[Number(x.dataset.gI)].calendarId);
    b.disabled = true;
    try {
      const r = await api('/api/google/add', { email: gPick.email, calendarIds: ids, space: $('g-space').value });
      gPick = null; $('cal-google').innerHTML = '';
      SET = await api('/api/settings'); renderCalendars();
      toast(r.added === 1 ? 'Calendar added.' : `${r.added} calendars added.`);
    } catch (err) { b.disabled = false; $('g-msg').textContent = err.message; $('g-msg').className = 'small bad-text'; }
  }
});
