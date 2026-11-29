// Home (the Deck, #deck; Nov 27 2026 redesign): a greeting with the date and
// weather, one Ask Jarvis bar (type, or the mic to talk), what Jarvis last said
// under it, and every system as a card in one grid. A card opens into its full
// page (the page it always was), zooming out of its tile; Esc comes back.
// Jarvis's own orb lives at the top of the sidebar and shows him listening,
// thinking and speaking everywhere, so Home no longer draws a big core.
// One of the page's scripts in public/js, loaded in order by index.html; they
// share one scope, so names defined in an earlier file are usable here.
const DECK_MODS = ['now', 'sessions', 'builds', 'inbox', 'calendar', 'money', 'notes', 'checks', 'projects'];

function deckGreeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Working late.' : h < 12 ? 'Good morning.' : h < 17 ? 'Good afternoon.' : 'Good evening.';
}

// One card: its icon and title with the number at the right, a line of words, and up to three lines.
function deckMod(id, title, big, word, lines, { hot = false, live = false, href = '#' + id } = {}) {
  return `<a class="mod ${hot ? 'mod--hot' : ''} ${live ? 'mod--live' : ''}" href="${href}" data-mod="${id}" style="view-transition-name: mod-${id}">
    <span class="mod-head">${pageIcon(id).replace('sb-ico', 'mod-ico')}<span class="mod-t">${esc(title)}</span><span class="mod-big">${big}</span></span>
    <span class="mod-word">${esc(word)}</span>
    <span class="mod-lines">${lines.slice(0, 3).map((l) => `<span class="mod-l"><i class="${l.cls || ''}"></i><span>${esc(l.t)}</span>${l.r ? `<em>${esc(l.r)}</em>` : ''}</span>`).join('') || '<span class="mod-l mod-quiet">All quiet.</span>'}</span>
  </a>`;
}

function deckModules() {
  const cards = flight();
  const needs = cards.filter((c) => c.st === 'needs');
  const terms = allTerms();
  const working = terms.filter((t) => t.state === 'running').length, waiting = terms.filter((t) => t.state === 'waiting' || t.state === 'finished').length;
  const repos = S.actions || [];
  const running = ciActiveCount(), failed = repos.filter((a) => a.runs[0]?.state === 'failure' && Date.now() - a.runs[0].updatedAt < 2 * 86400e3);
  const now = Date.now(), evs = (S.events || []).filter((e) => e.end > now).sort((a, b) => a.start - b.start);
  const owed = (S.money?.invoices || []).reduce((n, v) => n + (Number(v.amount) || 0), 0);
  const paid30 = (S.money?.paid || []).filter((p) => now - p.created_at < 30 * 86400e3).reduce((n, v) => n + (Number(v.amount) || 0), 0);
  const checks = (S.checks || []), cFail = checks.filter((c) => bcLast(c)?.state === 'failure' && !c.cleared);
  const STW = { running: 'working', waiting: 'needs you', finished: 'your turn', idle: 'ready', starting: 'starting' };
  const dot = (st) => ({ running: 'run', waiting: 'hot', finished: 'hot', failure: 'bad', success: 'ok', queued: 'run' })[st] || '';
  return {
    now: deckMod('now', 'Needs you', needs.length, needs.length === 1 ? 'thing waiting on you' : 'things waiting on you', needs.map((c) => ({ t: c.what || c.where, r: c.label, cls: 'hot' })), { hot: needs.length > 0 }),
    sessions: deckMod('sessions', 'Sessions', terms.length, `${working} working · ${waiting} your turn`, terms.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((t) => ({ t: termLabel(t), r: STW[t.state] || t.state, cls: dot(t.state) })), { live: working > 0, hot: waiting > 0 }),
    builds: deckMod('builds', 'Builds', running || failed.length, running ? (running === 1 ? 'build running' : 'builds running') : failed.length ? 'failed lately' : 'all green', repos.slice(0, 4).map((a) => ({ t: a.name, r: CI_LABEL[a.runs[0]?.state] || '', cls: dot(a.runs[0]?.state) })), { live: running > 0, hot: failed.length > 0 }),
    inbox: deckMod('inbox', 'Inbox', inboxCount('all'), 'waiting on a reply', (S.threads || []).map((t) => ({ t: `${t.who || t.from || ''}: ${t.subject || t.snippet || ''}`, cls: 'run' }))),
    calendar: deckMod('calendar', 'Calendar', evs.length ? new Date(evs[0].start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—', evs.length ? 'next up' : 'nothing coming up', evs.map((e) => ({ t: e.title, r: e.allDay ? 'all day' : new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }))),
    money: deckMod('money', 'Money', $$(owed), 'owed to you', [{ t: 'Paid to you, 30 days', r: $$(paid30) }, ...(S.money?.invoices || []).map((v) => ({ t: v.text, r: $$(v.amount) }))]),
    notes: deckMod('notes', 'Notes', (S.pages || []).length, 'pages', (S.pages || []).slice().sort((a, b) => b.updated_at - a.updated_at).map((p) => ({ t: p.title || 'Untitled', r: since(p.updated_at) }))),
    checks: deckMod('checks', 'Browser checks', checks.length, cFail.length ? `${cFail.length} failing` : 'checks', checks.map((c) => ({ t: c.name, r: CI_LABEL[bcLast(c)?.state] || 'not run yet', cls: dot(bcLast(c)?.state) })), { hot: cFail.length > 0 }),
    projects: deckMod('projects', 'Projects', S.spaces.length, 'projects', S.spaces.map((s) => ({ t: s.name, r: needsCount(s.id) ? needsCount(s.id) + ' need you' : '' })), { href: '#project/' + (S.spaces[0]?.id || 'personal') })
  };
}

// What Jarvis last heard and said, under the core, in plain large type.
function deckTalk() {
  const el = $('deck-talk'); if (!el) return;
  const you = [...jv.log].reverse().find((m) => m.who === 'you'), me = [...jv.log].reverse().find((m) => m.who === 'me');
  el.innerHTML = me || you ? `${you ? `<p class="dk-you">${esc(you.text)}</p>` : ''}${me ? `<p class="dk-me">${esc(me.text)}</p>` : ''}`
    : `<p class="dk-hint">Type here, press the mic, or hold <kbd>Ctrl</kbd> <kbd>Space</kbd> anywhere to talk.</p>`;
}

function renderDeck() {
  const m = deckModules();
  const w = S.weather?.ok && S.weather.now;
  const date = `${esc(new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}${w ? ` · ${Math.round(w.temp)}° ${esc(String(w.text || '').toLowerCase())}` : ''}`;
  const cards = m.now + m.sessions + m.inbox + m.calendar + usageCard('deck') + m.builds + m.money + m.notes + m.checks;   // projects are always listed in the sidebar, with what needs you in each
  // The board refreshes often: only the cards and the date are redrawn, so the
  // Ask bar keeps what you are saying or typing.
  const home = $('page').querySelector('.deck');
  if (home) {
    const put = (sel, html) => { const el = home.querySelector(sel); if (el && el.innerHTML !== html) el.innerHTML = html; };
    put('.home-grid', cards); put('.deck-date', date); put('.home-hi', esc(deckGreeting().replace('.', '')));
    return;
  }
  $('page').innerHTML = `<section class="deck home" aria-label="Home">
    <header class="home-head">
      <h1 class="home-hi">${esc(deckGreeting().replace('.', ''))}</h1>
      <p class="home-sub"><span class="deck-date">${date}</span><span class="home-dot" aria-hidden="true">·</span><span id="deck-time"></span></p>
    </header>
    <form class="home-ask deck-cmd" id="deck-form">
      <span class="home-orb" aria-hidden="true"></span>
      <label for="deck-text" class="sr">Ask Jarvis</label><input id="deck-text" autocomplete="off" placeholder="Ask Jarvis anything, or tell him what to do…">
      <button class="mic" type="button" id="deck-mic" data-mic="deck-text" title="Talk">${JV_MIC}<span class="sr">Talk</span></button>
      <button class="home-send" type="submit" title="Send (Enter)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg><span class="sr">Send</span></button>
    </form>
    <div class="deck-talk" id="deck-talk" aria-live="polite"></div>
    <div class="home-grid">${cards}</div>
  </section>`;
  deckTalk(); deckClock();
}

function deckClock() { const t = $('deck-time'); if (t) t.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
setInterval(() => { if (page === 'deck') deckClock(); }, 5000);

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'deck-form') return;
  e.preventDefault(); const box = $('deck-text'); const text = box.value; box.value = ''; jvAsk(text);
});
// Esc from any module comes back to the Deck (when nothing else is open or being typed in).
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || page === 'deck' || topDialog() || CV || jv.open || bkOn()) return;   // an open book keeps Esc (bookreader.js)
  if (document.activeElement && document.activeElement !== document.body) return;
  location.hash = '#deck';
});
