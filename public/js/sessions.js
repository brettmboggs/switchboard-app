// The Sessions page: live terminals, the message bar and its queue, and images pasted into it.
// One of the page's scripts in public/js, loaded in order by index.html; they
// share one scope, so names defined in an earlier file are usable here.
// ---------- Sessions page
// Sessions on this computer use their tmux name as key; sessions on another of
// your computers use "r:<device>:<name>" and go through the relay.
function allTerms() {
  return [...(S.terms || []).map((t) => ({ ...t, key: t.id })),
    ...(S.remoteTerms || []).map((t) => ({ ...t, key: `r:${t.device}:${t.id}` }))];
}
const termByKey = (k) => allTerms().find((t) => t.key === k);
// A session goes by your name for it if you gave one, else by what it is
// working on (Claude Code's title for it), else by its folder.
const termLabel = (t) => (!t.named && t.title) || t.name;
const termPath = (t, act) => t.remote ? `/api/remote/${t.device}/${encodeURIComponent(t.id)}/${act}` : `/api/terms/${encodeURIComponent(t.id)}/${act}`;

function openTerm(id) {
  currentTerm = id; store.set('term', id);
  if (location.hash !== '#sessions') location.hash = '#sessions'; else render();
}

// Sessions follow the project picked on the rail; the one open stays listed.
const visibleTerms = () => allTerms().filter((t) => inProject(t) || t.key === currentTerm);

function renderSessions() {
  if (window.WEB) return renderWebSessions();
  const terms = allTerms();
  if (currentTerm && !terms.some((t) => t.key === currentTerm)) currentTerm = null;
  if (currentTerm && project !== 'all' && !inProject(termByKey(currentTerm))) currentTerm = null;
  if (!currentTerm) currentTerm = (terms.find(inProject) || terms[0])?.key || null;
  let html = `<div class="sessions-head"><h1 class="page-title">Sessions</h1>${subTabs()}<span class="grow"></span>${projectPicker()}</div>
    <div class="lines-strip">${visibleTerms().map((t) => `<button type="button" class="strip-line ${esc(t.state)}" data-term="${esc(t.key)}" aria-pressed="${t.key === currentTerm}" title="${esc(t.name)}">${esc(termLabel(t))}<span>${esc(TERM_STATE[t.state] || t.state)}</span></button>`).join('')}<button class="btn" type="button" data-new-term>New</button></div>`;
  if (!terms.length) html += `<section class="card"><p class="empty">No sessions yet. Start one here; sessions on your other computers show up here too when they are on and signed in.</p><div class="actions"><button class="btn btn--primary" type="button" data-new-term>New session</button></div></section>`;
  $('page').innerHTML = html;
}

// The lines: the panel's one job is picking a session. Each is one row in a
// list grouped under its repo: the name (without the repo's name repeated),
// then what it is doing, in a column of its own so the eye can run down it.
// The order never shuffles, so a session stays where you last saw it. Orange
// is kept for the one thing that asks for you, as on Now; a second line shows
// only when there is something more to know (a queue, a build gone wrong).
const shortAgo = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };
function lineGroup(t) { if (t.agent === 'engine') return 'Local AI chats'; return t.ci?.fullName?.split('/')[1] || (t.cwd || '').split(/[\\/]/).filter(Boolean).pop() || t.name; }
function sessionLines() {
  const terms = visibleTerms();
  const groups = new Map();
  for (const t of terms) { const g = lineGroup(t); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(t); }
  const hidden = allTerms().length - terms.length;
  const line = (t, g, list) => {
    const p = g + '-';
    let name = termLabel(t);
    if (name === t.name) {
      // A folder name: without the repo's name repeated, and two alike told apart by their id.
      if (name.startsWith(p) && name.length > p.length) name = name.slice(p.length);
      const alike = list.filter((o) => termLabel(o) === t.name);
      if (alike.length > 1) name = `${name} (${(/-(\d+)$/.exec(t.id) || [])[1] || alike.indexOf(t) + 1})`;
    }
    const ask = t.state === 'waiting' || t.state === 'finished';
    const more = [t.queued.length ? `${t.queued.length} queued` : '', sessionBuildWord(t), t.agent !== 'claude' ? esc(t.agentName) : '', t.remote ? 'on ' + esc(t.deviceName) : ''].filter(Boolean).join(' · ');
    return `<button class="line ${esc(t.state)}" type="button" data-term="${esc(t.key)}" aria-pressed="${t.key === currentTerm}" title="${esc([t.name, t.ci?.branch, t.remote ? '' : 'double-click to rename'].filter(Boolean).join(' · '))}">
      <span class="l-name" title="${esc(name)}">${esc(name)}</span><span class="l-state">${esc(TERM_STATE[t.state] || t.state)}${ask && t.updatedAt ? ` <span class="l-ago">${shortAgo(t.updatedAt)}</span>` : ''}</span>${more ? `<span class="l-more">${more}</span>` : ''}</button>`;
  };
  return `<nav class="lines" aria-label="Sessions">${[...groups].map(([g, list]) => `<div class="line-group" role="group" aria-label="${esc(g)}"><div class="lg-name">${esc(g)}</div>${list.map((t) => line(t, g, list)).join('')}</div>`).join('')}
    <button class="line-new" type="button" data-new-term><span aria-hidden="true">+</span> New session</button>
    ${hidden ? `<p class="lines-note">${hidden} more in other projects. <button class="btn btn--ghost" type="button" data-show-all>Show all</button></p>` : ''}</nav>`;
}

// The console's look: JetBrains Mono, and the sixteen terminal colours tuned to
// the counter (ink background, signal-orange cursor), soft enough to read all day.
// The background, foreground, cursor and selection come from the --con-* tokens
// (public/css/tokens.css) so the terminal and the Chat view share one palette;
// the literals are the fallback if a token is ever empty.
const TERM_FONT = '"JetBrains Mono", "DejaVu Sans Mono", "Ubuntu Mono", ui-monospace, Menlo, Consolas, monospace';
const cssVar = (name, fallback) => (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim() || fallback;
const TERM_THEME = {
  background: cssVar('--con-bg', '#121418'), foreground: cssVar('--con-fg', '#E4E6E9'), cursor: cssVar('--accent', '#FF4F00'), cursorAccent: cssVar('--con-bg', '#121418'),
  selectionBackground: cssVar('--con-selection', 'rgba(255, 79, 0, 0.30)'), selectionInactiveBackground: cssVar('--con-thumb', 'rgba(255, 255, 255, 0.12)'),
  scrollbarSliderBackground: 'rgba(255, 255, 255, 0.10)', scrollbarSliderHoverBackground: 'rgba(255, 255, 255, 0.18)', scrollbarSliderActiveBackground: 'rgba(255, 79, 0, 0.45)',
  black: '#1D2027', red: cssVar('--con-bad', '#EF6F68'), green: cssVar('--con-ok', '#5FC98E'), yellow: cssVar('--con-warn', '#E6B657'), blue: cssVar('--con-info', '#78A5DE'), magenta: '#C395E6', cyan: '#57C3CD', white: cssVar('--con-fg-soft', '#C8CBD0'),
  brightBlack: '#626873', brightRed: cssVar('--con-bad-2', '#FF8B82'), brightGreen: cssVar('--con-ok-2', '#80DEA9'), brightYellow: '#FFD07A', brightBlue: cssVar('--con-info-2', '#9BC1F1'), brightMagenta: '#DBB2F4', brightCyan: '#80D9E2', brightWhite: '#FCFCFA'
};
const TERM_STATE = { running: 'Working', waiting: 'Needs you', finished: 'Your turn', idle: 'Ready', starting: 'Starting' };

// The bar over the terminal: what it is, how long it has been doing it, and the
// controls a terminal window would have.
// A Local AI (Switchboard) session: whether the model is on the graphics card, and Unload (lib/engine.js).
function engineChip() {
  const e = S.engine || {};
  if (e.status === 'ready') return `<span class="tb-engine" title="${esc(e.name || '')} is on the graphics card. It unloads by itself after a few idle minutes.">model loaded <button class="tb-btn" type="button" data-engine-unload>Unload</button></span>`;
  if (e.status === 'loading') return '<span class="tb-engine">model loading…</span>';
  return '<span class="tb-engine" title="It loads onto the graphics card with your next message (about 10 seconds).">model not loaded</span>';
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-engine-unload]'); if (!b) return;
  b.disabled = true;
  try { await api('/api/ai/stop', {}); toast('Unloaded the model. It loads again with your next message.'); await load(); } catch (err) { toast(err.message, { kind: 'error' }); }
});
function renderTermBar() {
  const t = termByKey(currentTerm), el = $('term-bar');
  if (!t || !el) return;
  const branch = t.ci?.branch || '';
  const size = Number(S?.prefs?.termSize) || 13.5;
  const meta = [
    t.agent !== 'claude' ? `<span>${esc(t.agentName)}</span>` : '',
    t.agent === 'engine' ? engineChip() : '',
    liveReadout(t),
    branch && !/^(main|master)$/.test(branch) ? `<span title="The branch: a separate line of work in this folder">on ${esc(branch)}</span>` : '',
    devChips(t),
    t.queued.length ? `<span class="hot">${t.queued.length} queued</span>` : '',
    t.remote ? `<span>on ${esc(t.deviceName)}</span>` : '',
    termBuild(t),
    ...(t.links || []).map((l) => `<span title="${l.auto ? 'New messages go in by themselves' : 'Linked; new messages wait for you'}">with ${esc(l.who || 'Teams chat')}${l.auto ? ' (auto)' : ''}</span>`),
    t.mode === 'direct' ? `<span title="This session ends if Switchboard restarts or updates.${S.platform === 'darwin' ? ' Install the free tool tmux to keep it running (Homebrew: brew install tmux).' : ''}">ends on restart</span>` : '',
    t.cwd ? `<span class="tb-path" title="${esc(t.cwd)}">in ${esc(String(t.cwd).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || t.cwd)}</span>` : ''].filter(Boolean).join('');
  const html = `<div class="tb-id"><b class="tb-name" title="${esc(t.name)}">${esc(termLabel(t))}</b>
      <span class="tb-state ${esc(t.state)}">${esc(TERM_STATE[t.state] || t.state)}${t.updatedAt ? ` · <span data-tick="${Number(t.updatedAt) || 0}">${dur(Date.now() - t.updatedAt)}</span>` : ''}</span></div>
    <div class="tb-meta">${meta}</div>
    <div class="tb-actions">
      ${chatToggle(t)}
      ${chatOn(t.key) ? `<button class="tb-btn" type="button" data-chat-find title="Find anything said in this session (${MOD} F)">Find</button>` : ''}
      <button class="tb-btn" type="button" data-tsize="-1" title="Smaller text" ${size <= 11 ? 'disabled' : ''}>A−</button>
      <button class="tb-btn" type="button" data-tsize="1" title="Bigger text" ${size >= 18 ? 'disabled' : ''}>A+</button>
      <button class="tb-btn" type="button" data-tcopy title="Copy what is selected">Copy</button>
      ${endAsk === t.key ? `<span class="tb-ask" role="group" aria-label="End this session?"><span>End this session?</span><button class="tb-btn danger" type="button" data-end-yes>End it</button><button class="tb-btn" type="button" data-end-no>Keep</button></span>` : `
      <button class="tb-btn stop" type="button" data-qact="interrupt" ${t.state === 'running' || t.state === 'waiting' ? '' : 'disabled'} title="Stop what it is doing right now, like pressing Esc. The session stays open and you can keep talking to it.">Stop</button>
      <button class="tb-btn end" type="button" data-end-session title="Close this session for good">End</button>`}
      <details class="tb-more"><summary class="tb-btn" title="More">More</summary><div class="tb-menu">
        ${t.remote ? '' : `<button type="button" data-rename="${esc(t.key)}">Rename</button>`}
        ${t.mode === 'tmux' && !t.remote ? `<button type="button" data-tcopy-attach="${esc(t.id)}" title="tmux attach -t ${esc(t.id)}">Copy the command to open it in your own terminal</button>` : ''}
        ${(t.links || []).map((l) => `<label class="tb-check"><input type="checkbox" data-auto="${esc(l.chat_key)}" ${l.auto ? 'checked' : ''}> Send ${esc(l.who || 'chat')}'s new messages in</label><button type="button" data-unlink="${esc(l.chat_key)}">Unlink ${esc(l.who || 'chat')}</button>`).join('')}
      </div></details></div>`;
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}
const TERM_SIZES = [11, 12, 13, 13.5, 14, 15, 16, 18];
document.addEventListener('click', (e) => {
  const z = e.target.closest('[data-tsize]');
  if (z) {
    const cur = Number(S.prefs.termSize) || 13.5, i = TERM_SIZES.indexOf(cur);
    const v = TERM_SIZES[Math.max(0, Math.min(TERM_SIZES.length - 1, (i < 0 ? 3 : i) + Number(z.dataset.tsize)))];
    S.prefs = { ...S.prefs, termSize: v }; applyPrefs(S.prefs); renderTermBar(); chatFont();
    api('/api/settings', { prefs: { termSize: v } }).catch(() => {});
    tv.term?.focus(); return;
  }
  if (e.target.closest('[data-tcopy]')) {
    const sel = chatOn(currentTerm) ? String(getSelection() || '') : tv.term?.getSelection();
    if (!sel) { toast('Select some text first.'); return; }
    navigator.clipboard.writeText(sel).then(() => toast('Copied.'), () => toast('Could not copy.'));
  }
});

let tv = { id: null, term: null, fit: null, ws: null, ro: null };
let termMouse = null;   // the open terminal's listeners on the window, removed with it
function closeTerminal() { closeChat(); closeXterm(); }
function closeXterm() {
  if (!tv.term && !tv.ws) return;
  try { tv.ws?.close(); } catch {}
  try { tv.ro?.disconnect(); } catch {}
  if (tv.ro?.front) { window.removeEventListener('focus', tv.ro.front); document.removeEventListener('visibilitychange', tv.ro.front); }
  try { tv.term?.dispose(); } catch {}
  termMouse?.abort(); termMouse = null;
  tv = { id: null, term: null, fit: null, ws: null, ro: null };
  $('term-host').innerHTML = '';
}
// A finished session open on screen for a few seconds counts as seen: its
// "Your turn" leaves Now without a click (lib/claude.js boardState). A
// question or permission prompt stays until it is answered or cleared.
let seeTimer = null;
function seeOpenSession() {
  const t = page === 'sessions' && !document.hidden ? termByKey(currentTerm) : null;
  const s = t && !t.remote && t.claude_id && (S.sessions || []).find((x) => x.id === t.claude_id);
  if (!s || s.state !== 'finished') { clearTimeout(seeTimer); seeTimer = null; return; }
  if (seeTimer) return;
  seeTimer = setTimeout(() => {
    seeTimer = null;
    const n = termByKey(currentTerm);
    if (page === 'sessions' && !document.hidden && n?.claude_id === s.id) api('/api/seen', { sessionId: s.id }).catch(() => {});
  }, 3000);
}
document.addEventListener('visibilitychange', () => { if (S) seeOpenSession(); });

function syncTerminal() {
  if (!currentTerm) { closeTerminal(); return; }
  // The Chat view (chat.js) replaces the terminal; the terminal's connection
  // closes while it shows, and opens again on Terminal.
  if (chatOn(currentTerm)) { closeXterm(); $('term-host').hidden = true; openChat(currentTerm); return; }
  closeChat();
  $('term-host').hidden = false;
  if (tv.id === currentTerm) return;
  closeXterm();
  const host = $('term-host');
  host.innerHTML = '';
  host.hidden = false;
  const term = new Terminal({ fontFamily: TERM_FONT, fontSize: Number(S?.prefs?.termSize) || 13.5, lineHeight: 1.18, fontWeightBold: 700,
    cursorBlink: true, cursorStyle: 'bar', cursorWidth: 2, scrollback: 10000, allowProposedApi: false, macOptionClickForcesSelection: true, altClickMovesCursor: false, theme: TERM_THEME });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(host);
  // File names on the screen open the reader (fileview.js), here or from the computer the session runs on.
  termFileLinks(term, currentTerm);
  // Selecting text belongs to this screen; a click belongs to the program.
  // A session's tmux takes the mouse (for the wheel), so a plain drag would be
  // tmux's selection: drawn on every computer showing the session, and copied
  // on the one it runs on. Here a left drag is made the browser's own (as
  // Shift-drag, or Option-drag on a Mac, is in xterm), so it shows only on this
  // screen, and letting go copies it to this computer's clipboard. A plain
  // click (no drag) goes through to the program, so Claude Code's own clickable
  // parts work: a running fork or agent opens with a click and Esc comes back.
  // A double click still selects a word. The wheel scrolls in tmux.
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  let press = null;   // a left press waiting to become a click or a drag
  termMouse?.abort(); termMouse = new AbortController();
  const onWin = { capture: true, signal: termMouse.signal };
  const resend = (type, e, sel) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, view: window, detail: e.detail, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, shiftKey: sel && !isMac, altKey: sel && isMac });
    ev.sbLocal = true;
    (type === 'mousedown' ? e.target : e.target.isConnected ? e.target : term.element).dispatchEvent(ev);
  };
  host.addEventListener('mousedown', (e) => {
    if (e.sbLocal || e.button !== 0 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!term.element?.contains(e.target) || term.modes.mouseTrackingMode === 'none') return;
    e.stopImmediatePropagation(); e.preventDefault();
    term.clearSelection();
    term.focus();
    if (e.detail >= 2) { press = null; resend('mousedown', e, true); return; }   // double click: a word, here
    press = { e, x: e.clientX, y: e.clientY, dragging: false };
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!press || press.dragging || e.sbLocal) return;
    if (Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) < 4) return;
    press.dragging = true;
    resend('mousedown', press.e, true);   // a drag: start the selection where it began
  }, onWin);
  window.addEventListener('mouseup', (e) => {
    if (!press || e.sbLocal || e.button !== 0) return;
    const p = press; press = null;
    if (p.dragging) return;   // the real mouseup ends the selection
    e.stopImmediatePropagation();
    resend('mousedown', p.e, false); resend('mouseup', p.e, false);   // a click: to the program
  }, onWin);
  host.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || e.sbLocal) return;
    setTimeout(() => {
      const sel = term.hasSelection() ? term.getSelection() : '';
      if (sel.trim()) navigator.clipboard.writeText(sel).then(() => toast('Copied.'), () => {});
    }, 0);
  });
  // Cmd C on a Mac copies the selection here; Ctrl C stays the terminal's (it stops the agent).
  term.attachCustomKeyEventHandler((e) => {
    if (e.type === 'keydown' && e.metaKey && (e.key === 'c' || e.key === 'C') && term.hasSelection()) {
      navigator.clipboard.writeText(term.getSelection()).then(() => toast('Copied.'), () => {});
      return false;
    }
    // Ctrl+V in a Claude session is the browser's paste (caught below), not ^V:
    // ^V makes Claude Code read the clipboard itself and fold long text into
    // "[Pasted text #1 +22 lines]".
    if (!e.shiftKey && !e.altKey && !e.metaKey && e.ctrlKey && (e.key === 'v' || e.key === 'V') && isClaudeTerm()) return false;
    // Ctrl+Backspace deletes the word before the cursor, as in every text box.
    // The terminal would send ^H (one character back); ^W is "delete a word" in
    // Claude Code, Codex and any shell.
    if (e.key === 'Backspace' && e.ctrlKey && !e.altKey && !e.metaKey) {
      if (e.type === 'keydown') { e.preventDefault(); term.input('\x17'); }
      return false;
    }
    // In a Claude session, the keys Claude Code itself uses: Shift+Enter is a
    // new line (its Ctrl+J), Ctrl+Enter sends now even while it works (its
    // Ctrl+X Ctrl+S). Anywhere else Enter stays Enter.
    if (e.key === 'Enter' && !e.altKey && !e.metaKey && (e.shiftKey !== e.ctrlKey)) {
      if (isClaudeTerm()) {
        if (e.type === 'keydown') { e.preventDefault(); term.input(e.shiftKey ? '\n' : '\x18\x13'); }
        return false;
      }
    }
    return true;
  });
  // Text pasted into a Claude session is typed in, so it shows as text, not
  // "[Pasted text #1 +22 lines]" (typeSlowly).
  host.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!isClaudeTerm()) return;
    // A picture (no text): Claude Code's own Ctrl+V takes it from the clipboard, as before.
    if (!text) { e.preventDefault(); e.stopImmediatePropagation(); term.input('\x16'); return; }
    if (!typedPieces(text)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    typeSlowly(term, text);
  }, onWin);   // #term-host outlives this terminal: the listener goes with it (termMouse)
  termGpu(term);
  try { fit.fit(); } catch {}
  const t0 = termByKey(currentTerm);
  const wsPath = t0?.remote ? `/term/r/${t0.device}/${encodeURIComponent(t0.id)}` : `/term/${encodeURIComponent(currentTerm)}`;
  const ws = new WebSocket(`ws://${location.host}${wsPath}?cols=${term.cols}&rows=${term.rows}`);
  ws.onmessage = (e) => { if (typeof e.data === 'string') term.write(e.data); else e.data.text?.().then((t) => term.write(t)); };
  ws.onclose = () => { if (tv.term === term) term.write('\r\n\x1b[90m[disconnected: the session ended, or Switchboard restarted. Click its tab to reconnect.]\x1b[0m\r\n'); };
  // One session, one size. This view claims it when it is in use (opened,
  // resized, brought to the front, clicked or typed in). When another view
  // holds it, this one shows the same screen at that size, scaled to fit,
  // so nothing is clipped or jumbled on either computer.
  let sizeTimer = null, win = null;
  const scaleToFit = () => {
    const el = term.element, screen = host.querySelector('.xterm-screen');
    if (!el || !screen) return;
    if (!win || holds()) { el.style.transform = ''; return; }
    const cs = getComputedStyle(host);
    const w = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = host.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const k = Math.min(w / screen.offsetWidth, h / screen.offsetHeight, 1.3);
    el.style.transformOrigin = '0 0';
    el.style.transform = `scale(${k})`;
  };
  // What this view would be on its own, and whether the session is that size.
  const own = () => { try { const d = fit.proposeDimensions(); return d && d.cols > 0 ? { c: d.cols, r: d.rows } : null; } catch { return null; } };
  const holds = () => { const o = own(); return !o || (win && o.c === win.c && o.r === win.r); };
  const claim = () => {
    try { fit.fit(); } catch {}
    win = { c: term.cols, r: term.rows };
    scaleToFit();
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'size', c: term.cols, r: term.rows }));
  };
  // JetBrains Mono (shipped in public/fonts) can arrive a moment after the page: measure again once it has.
  document.fonts?.load(`400 ${term.options.fontSize}px "JetBrains Mono"`).then(() => { if (tv.term === term) { term.options.fontFamily = TERM_FONT; claim(); } }).catch(() => {});
  term.parser.registerOscHandler(7747, (data) => {
    const [c, r] = data.split('x').map(Number);
    if (!(c > 0 && r > 0)) return true;
    win = { c, r };
    if (c !== term.cols || r !== term.rows) term.resize(c, r);
    requestAnimationFrame(scaleToFit);
    return true;
  });
  // A copy made inside the session (Claude Code's copy, tmux's mouse select)
  // comes down the stream as OSC 52; it goes on the clipboard of the computer
  // looking at it, not the one the session runs on. Only the window in use
  // takes it, so two computers showing one session do not both get it; a
  // request to read the clipboard ("?") is never answered.
  term.parser.registerOscHandler(52, (data) => {
    const b64 = data.slice(data.indexOf(';') + 1);
    if (!b64 || b64 === '?' || !document.hasFocus()) return true;
    try {
      const text = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      if (text) navigator.clipboard.writeText(text).then(() => toast('Copied.'), () => {});
    } catch {}
    return true;
  });
  term.onData((d) => {
    if (!holds()) claim();
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'in', d }));
  });
  term.textarea?.addEventListener('focus', () => { host.classList.add('focused'); if (!holds()) claim(); });
  term.textarea?.addEventListener('blur', () => host.classList.remove('focused'));
  const ro = new ResizeObserver(() => { clearTimeout(sizeTimer); sizeTimer = setTimeout(claim, 80); });
  ro.observe(host);
  ws.onopen = claim;
  ro.front = () => { if (!document.hidden) claim(); };
  // Coming back to this computer often fires no focus (its window was already
  // in front), so the mouse resting on the terminal also takes the size back:
  // 400 ms inside it, in the window in use, so a mouse only passing over a
  // computer nobody is using does not flip the size back and forth.
  let dwell = null;
  term.element?.addEventListener('pointermove', () => {
    if (dwell || holds()) return;
    dwell = setTimeout(() => { dwell = null; if (tv.term === term && document.hasFocus() && !holds()) claim(); }, 400);
  }, { passive: true });
  term.element?.addEventListener('pointerleave', () => { clearTimeout(dwell); dwell = null; });
  window.addEventListener('focus', ro.front);
  document.addEventListener('visibilitychange', ro.front);
  ro.claim = claim;
  tv = { id: currentTerm, term, fit, ws, ro };
  setTimeout(() => term.focus(), 50);
}

// The graphics card draws the terminal (xterm's WebGL renderer) when the
// browser has WebGL2 and Settings allow it. If it fails, or the GPU drops the
// context more than once, terminals go back to the normal renderer.
let gpuLosses = 0;
const gpuAvailable = (() => { let v; return () => v ??= (() => { try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } })(); })();
function termGpu(term) {
  if (S?.prefs?.termGpu === false || gpuLosses > 1 || typeof WebglAddon === 'undefined' || !gpuAvailable()) return;
  try {
    const gl = new WebglAddon.WebglAddon();
    gl.onContextLoss(() => {
      gpuLosses++;
      try { gl.dispose(); } catch {}
      if (gpuLosses <= 1) setTimeout(() => { if (tv.term === term) termGpu(term); }, 1000);
    });
    term.loadAddon(gl);
    term.gpu = gl;
  } catch { gpuLosses = 2; }
}

function termDetail() {
  const t = termByKey(currentTerm);
  if (!t && window.WEB) return `<div class="lines-empty"><h2>Shared sessions</h2><p class="muted">Open one to follow it as the Chat view. What you send goes to whoever shares it, who lets it in.</p></div>`;
  if (!t) return `${allTerms().length ? sessionLines() : ''}<div class="lines-empty"><h2>Claude, inside Switchboard</h2><p class="muted">Start a session and it shows here: type in the terminal like always, or queue messages so they go in when Claude is free.</p></div>`;
  const rename = renaming === t.key ? `<form class="rename-form" id="rename-form"><label for="rename-input" class="sr">Session name</label><input id="rename-input" type="text" maxlength="60" value="${esc(renameVal ?? (t.named ? t.name : ''))}" placeholder="${esc(termLabel(t))}" autocomplete="off"><button class="btn btn--primary" type="submit">Save</button><button class="btn" type="button" data-rename-cancel>Cancel</button></form>` : '';
  return rename + sessionLines() + (t.agent === 'engine' ? pastChats(t) : sessionMessages(t) + sessionNotes(t));
}

// Past Local AI chats (lib/localchats.js): only while a Local AI chat is open (Nov 13 2026).
// Click one to carry it on; Delete asks once ("Delete? Yes"); they clear themselves after 30 days.
const lc = { list: null, at: 0, armed: null, busy: false };
async function lcLoad(force = false) {
  if (lc.busy || (!force && lc.list && Date.now() - lc.at < 15000)) return;
  lc.busy = true;
  try { const r = await api('/api/ai/chats'); lc.list = r.chats; lc.keep = r.keepDays; lc.at = Date.now(); } catch {}
  lc.busy = false;
  const el = $('lc-past'); if (el) el.outerHTML = pastChats(termByKey(currentTerm));
}
// Confidential: kept in a folder backups skip; every chat is wiped when deleted (lib/localchats.js).
const LC_CONF = 'Confidential: never backed up, and wiped when deleted. Every deleted chat is wiped.';
const LC_LOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';
const lcLock = (c) => `<button class="lc-lock" type="button" data-lc-conf="${esc(c.id)}" aria-pressed="${c.confidential}" title="${c.confidential ? 'Confidential (click to unmark). ' : 'Mark confidential. '}${LC_CONF}">${LC_LOCK}<span class="sr">Confidential</span></button>`;
function pastChats(t) {
  lcLoad();
  const past = (lc.list || []).filter((c) => !c.open);
  const rows = past.map((c) => `<div class="lc-row"><button class="lc-open" type="button" data-lc-open="${esc(c.id)}" title="${esc(c.title)}"><span class="lc-title">${esc(c.title)}</span><span class="lc-ago">${shortAgo(c.at)}</span></button>${lcLock(c)}<button class="btn btn--quiet lc-del" type="button" data-lc-del="${esc(c.id)}">${lc.armed === c.id ? 'Delete? Yes' : 'Delete'}</button></div>`).join('');
  // This chat's own mark, while it is open (Nov 13 2026).
  const mine = t && (lc.list || []).find((c) => c.open && c.term === t.id);
  const here = mine ? `<div class="lc-here"><span class="lines-note">This chat</span><button class="btn btn--quiet lc-conf" type="button" data-lc-conf="${esc(mine.id)}" aria-pressed="${mine.confidential}" title="${LC_CONF}">${mine.confidential ? 'Confidential ✓' : 'Mark confidential'}</button></div>` : '';
  return `<section class="lc-past" id="lc-past" aria-label="Past Local AI chats">${here}<div class="lc-head"><span class="lg-name">Past chats</span>${past.length > 1 ? `<button class="btn btn--quiet lc-del" type="button" data-lc-del="*">${lc.armed === '*' ? 'Delete all? Yes' : 'Delete all'}</button>` : ''}</div>
    ${!lc.list ? '<p class="lines-note">Loading…</p>' : past.length ? `<div class="lc-list">${rows}</div>` : '<p class="lines-note">Chats you end show here to pick up again.</p>'}
    <p class="lines-note">Kept ${lc.keep || 30} days after their last message, then wiped. Confidential ones are never backed up.</p></section>`;
}
document.addEventListener('click', async (e) => {
  const op = e.target.closest('[data-lc-open]');
  if (op) {
    op.disabled = true;
    try { const r = await api('/api/ai/chats/reopen', { id: op.dataset.lcOpen }); currentTerm = r.id; store.set('term', r.id); lc.at = 0; await load(); openTerm(r.id); }
    catch (err) { toast(err.message, { kind: 'error' }); op.disabled = false; }
    return;
  }
  const conf = e.target.closest('[data-lc-conf]');
  if (conf) {
    const on = conf.getAttribute('aria-pressed') !== 'true';
    conf.disabled = true;
    try { const r = await api('/api/ai/chats/confidential', { id: conf.dataset.lcConf, on }); lc.list = r.chats; lc.at = Date.now(); toast(on ? `Marked confidential.${r.backup ? ' ' + r.backup : ''}` : 'No longer confidential: it is backed up again.'); }
    catch (err) { toast(err.message, { kind: 'error' }); }
    const el = $('lc-past'); if (el) el.outerHTML = pastChats(termByKey(currentTerm));
    return;
  }
  const del = e.target.closest('[data-lc-del]'); if (!del) return;
  const id = del.dataset.lcDel;
  if (lc.armed !== id) { lc.armed = id; lcLoad(true); setTimeout(() => { if (lc.armed === id) { lc.armed = null; const el = $('lc-past'); if (el) el.outerHTML = pastChats(termByKey(currentTerm)); } }, 6000); return; }
  lc.armed = null; del.disabled = true;
  try { const r = await api('/api/ai/chats/delete', id === '*' ? { all: true } : { id }); lc.list = r.chats; lc.at = Date.now(); toast(r.deleted === 1 ? 'Chat deleted.' : `${r.deleted} chats deleted.`); }
  catch (err) { toast(err.message, { kind: 'error' }); }
  const el = $('lc-past'); if (el) el.outerHTML = pastChats(termByKey(currentTerm));
});

// End session: End on the bar, then "End it" in the same place. The question
// stays until it is answered (no timer), and a click anywhere else, or another
// session, puts the buttons back.
let endAsk = null;
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-end-session]')) { endAsk = currentTerm; renderTermBar(); return; }
  if (e.target.closest('[data-end-yes]')) { if (termByKey(endAsk)) queueAct('close', null); endAsk = null; return; }
  if (e.target.closest('[data-end-no]') || (endAsk && !e.target.closest('.tb-ask'))) { endAsk = null; renderTermBar(); }
  if (e.target.closest('[data-show-all]')) { project = 'all'; store.set('space', project); render(); return; }
  const at = e.target.closest('[data-tcopy-attach]');
  if (at) { e.target.closest('details')?.removeAttribute('open'); navigator.clipboard.writeText(`tmux attach -t ${at.dataset.tcopyAttach}`).then(() => toast('Copied.'), () => toast('Could not copy.')); return; }
  // A click anywhere else closes the More menu.
  for (const d of document.querySelectorAll('.tb-more[open]')) if (!d.contains(e.target)) d.removeAttribute('open');
});

// The docked message bar under the terminal. The textarea stays put across
// refreshes (so typing and dictation are never interrupted); its draft follows
// whichever session is open.
let composeFor = null;
function renderTermCompose() {
  const t = termByKey(currentTerm);
  if (!t) return;
  renderTermBar();
  renderBringPop();
  const ta = $('q-text');
  if (composeFor !== t.key) {
    if (composeFor) draft['term:' + composeFor] = ta.value;
    ta.value = draft['term:' + t.key] || '';
    composeFor = t.key;
    growText(ta);
    slashUpdate();   // the "/" menu follows the draft shown
  }
  // Claude Code working (and not asking anything) takes a message as its own
  // terminal does: it waits greyed out and is read at the next step, never
  // stopping the work (lib/terminals.js takesWhileWorking). A question on
  // screen holds it in the queue: typed keys would answer the question.
  const asking = chatOn(t.key) && !!cv?.menu;
  const takes = t.state === 'running' && t.agent === 'claude' && t.mode === 'tmux' && !asking;
  const free = t.state === 'finished' || t.state === 'idle' || takes;
  // One button: an arrow when the agent takes it now; "Queue" while it cannot.
  const qs = $('q-send');
  qs.classList.toggle('queue', !free);
  qs.title = takes ? `Send (Enter): ${t.agentName} reads it at its next step, without stopping` : free ? 'Send (Enter)' : `Queue: goes in the moment ${t.agentName} is free (Enter)`;
  qs.querySelector('.sr').textContent = free ? 'Send' : 'Queue';
  if (!free && !qs.querySelector('.ql')) qs.insertAdjacentHTML('afterbegin', '<span class="ql">Queue</span>');
  if (free) qs.querySelector('.ql')?.remove();
  $('q-think-box').hidden = t.agent !== 'engine';   // Think first: only a Local AI (Switchboard) session
  $('q-hint').textContent = takes ? `${t.agentName} is working · Enter sends, it reads it next · Ctrl+Enter stops and sends` : asking ? `${t.agentName} is asking you · Enter queues it for after` : free ? 'Enter to send · Shift+Enter for a new line' : `${t.agentName} is working · Enter queues it`;
  // Drawn again only when it changes: a redraw under the mouse swallowed clicks on its buttons.
  const qHtml = t.queued.map((q, i) => `<div class="qline ${q.held ? 'held' : ''}" title="${esc(q.text)}"><span class="qn">${q.held ? 'Held' : 'Next' + (i ? ' +' + i : '')}</span><span class="txt">${esc(q.text)}</span><span class="src">${esc(q.source)}</span>${q.held ? `<button type="button" class="go" data-q="${esc(q.id)}" data-qa="release">Send when free</button>` : ''}${q.held && / asks$/.test(q.source || '') ? `<button type="button" data-letin="${esc(q.id)}" title="Send this, and let their messages into this session from now on without asking">Always let them in</button>` : ''}<button type="button" data-q="${esc(q.id)}" data-qa="now" title="Stops what ${esc(t.agentName)} is doing, then sends this, like Ctrl+Enter">Stop and send</button>${q.source === 'You' ? `<button type="button" data-q="${esc(q.id)}" data-qa="back" title="Take it out of the queue and back into the message bar, to change it or send it later">Edit</button>` : `<button type="button" data-q="${esc(q.id)}" data-qa="drop" title="Remove from the queue">Remove</button>`}</div>`).join('');
  const qEl = $('term-queue');
  if (qEl.dataset.drawn !== qHtml) { qEl.innerHTML = qHtml; qEl.dataset.drawn = qHtml; }
}
function growText(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 180) + 'px'; }
document.addEventListener('input', (e) => { if (e.target.id === 'q-text') growText(e.target); });

// ---------- files in the message bar: paste, drop or pick any file, it goes
// with the message as its location on this computer, which is how Claude Code
// and Codex take files (pictures, PDFs, spreadsheets, code, anything). In the
// Terminal view a dropped file's location is typed where the cursor is.
const images = {};   // 'term:<key>' -> [{ path, name, url (pictures only) }]
function renderImages() {
  const host = $('q-images'); if (!host) return;
  const list = images['term:' + currentTerm] || [];
  host.innerHTML = list.map((x, i) => x.url
    ? `<span class="q-img" title="${esc(x.name)}"><img src="${esc(x.url)}" alt="${esc(x.name)}"><button type="button" data-img-del="${i}" aria-label="Remove ${esc(x.name)}">×</button></span>`
    : `<span class="q-file" title="${esc(x.path)}"><span class="q-file-name">${esc(x.name)}</span><span class="q-file-size">${fmtSize(x.size)}</span><button type="button" data-img-del="${i}" aria-label="Remove ${esc(x.name)}">×</button></span>`).join('');
}
function fileTarget() {
  const t = termByKey(currentTerm);
  if (!t) return null;
  if (t.remote) { toast(`Files go to sessions on this computer. This one runs on ${t.deviceName || 'another computer'}: add the file there.`); return null; }
  return t;
}
async function addImage(file) {
  const t = fileTarget(); if (!t) return;
  try {
    const f = await uploadFile(file);
    (images['term:' + t.key] ||= []).push({ path: f.path, name: f.name, size: f.size, url: f.image ? URL.createObjectURL(file) : null });
    renderImages(); $('q-text').focus();
  } catch (err) { toast(err.message, { kind: 'error' }); }
}
// Terminal view: the file's location goes in at the cursor, quoted, nothing sent.
async function fileIntoTerminal(files) {
  const t = fileTarget(); if (!t || !tv.term) return;
  for (const file of files) {
    try { const f = await uploadFile(file); tv.term.paste(" '" + f.path.replace(/'/g, "'\\''") + "' "); }
    catch (err) { toast(err.message, { kind: 'error' }); }
  }
  tv.term.focus();
}
// The paperclip: pick files from the computer.
document.addEventListener('click', (e) => { if (e.target.closest('#q-attach')) $('q-file').click(); });
document.addEventListener('change', (e) => {
  if (e.target.id !== 'q-file') return;
  [...e.target.files].forEach(addImage);
  e.target.value = '';
});
// Clicking the prompt's empty space puts the cursor in it, like a chat app.
document.addEventListener('mousedown', (e) => { if (e.target.id === 'q-prompt' || e.target.classList?.contains('prompt-tools')) { e.preventDefault(); $('q-text').focus(); } });
document.addEventListener('paste', (e) => {
  if (e.target.id !== 'q-text') return;
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length) return;
  e.preventDefault();
  files.forEach(addImage);
});
document.addEventListener('drop', (e) => {
  if (!e.target.closest?.('#q-prompt, #term-host, #chat-host')) return;
  const files = [...(e.dataTransfer?.files || [])];
  if (!files.length) return;
  e.stopImmediatePropagation(); e.preventDefault(); $('q-prompt')?.classList.remove('drop');
  if (e.target.closest('#term-host') && !$('term-host').hidden && tv.term) fileIntoTerminal(files);
  else files.forEach(addImage);
}, true);
document.addEventListener('click', (e) => {
  const d = e.target.closest('[data-img-del]');
  if (!d) return;
  const list = images['term:' + currentTerm] || [];
  const [gone] = list.splice(Number(d.dataset.imgDel), 1);
  if (gone?.url) URL.revokeObjectURL(gone.url);
  renderImages();
});
// Enter: while dictating, stops dictation; in the message bar, sends.
// Shift+Enter is a new line.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  if (rec && rec.target === e.target) { e.preventDefault(); stopDictation(); return; }
  if (e.target.id === 'q-text') {
    e.preventDefault();
    // The "/" menu open: Enter picks the command; the next Enter sends it.
    if (slash.open && slashPick() !== 'same') return;
    queueAct('queue', null);
  }
}, true);

// ---------- the session's readout: model, effort, context used and cost, as
// Claude Code reports them live (its status line and hooks, lib/claude.js);
// before it has, what the session was started with.
// A model id in words: opus[1m] is "Opus, 1M memory", claude-sonnet-4-5-20250929 is "Sonnet 4.5".
function modelWord(id) {
  let s = String(id || '').trim();
  if (!s) return '';
  const long = /\[1m\]|\(1M context\)/i.test(s);
  s = s.replace(/\[1m\]|\s*\(1M context\)/ig, '').trim();
  const m = /^(?:claude-)?(sonnet|opus|haiku|fable)(?:-(\d+)(?:-(\d{1,2}))?)?(?:-\d{8})?$/i.exec(s);
  if (m) s = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + (m[2] ? ` ${m[2]}${m[3] ? '.' + m[3] : ''}` : '');
  return s + (long ? ', 1M memory' : '');
}
const EFFORT_WORD = { xhigh: 'extra high', max: 'maximum' };
const kTok = (n) => n >= 10000 ? `${Math.floor(n / 1024)}k` : `${(n / 1024).toFixed(1)}k`;
function liveReadout(t) {
  const l = t.live || {};
  // The local agent (bin/localagent.mjs): its memory and speed, as it last said.
  if (l.local) {
    const parts = [`memory ${l.context}%`, l.writeTps ? `${l.writeTps} tok/s` : ''].filter(Boolean);
    return `<span class="mono tb-live" title="${esc(`${l.model || 'Local model'}: memory (context) ${kTok(l.used)} of ${kTok(l.ctx)} tokens${l.writeTps ? `; writes ${l.writeTps} tokens a second` : ''}. Type /usage in the session for what fills it.`)}">${esc(parts.join(' · '))}</span>`;
  }
  const parts = [modelWord(l.model || t.model), EFFORT_WORD[l.effort || t.effort] || l.effort || t.effort, l.context != null ? `${l.context}%` : '', l.cost != null ? `$${Number(l.cost).toFixed(2)}` : ''].filter(Boolean);
  if (!parts.length) return '';
  const title = t.live ? `Model · how hard it thinks · how full its memory is · cost this session, from Claude Code${t.model || l.model ? ` (${l.model || t.model})` : ''}` : `Model and how hard it thinks, asked for at start${t.model ? ` (${t.model})` : ''}`;
  // A Claude Code session also shows its account's plan limits, each a tiny gauge (usage.js).
  return `<span class="mono tb-live" title="${title}">${esc(parts.join(' · '))}</span>${t.live ? usageChip(l.account || 'claude') : ''}`;
}

// ---------- the "/" menu in the message bar. A message that starts with "/"
// is a command to Claude Code; typing one lists what it can be: Claude's own
// commands, and the folder's skills (GET /api/terms/<id>/slash), filtered by
// what is typed. Arrows move, Enter or Tab picks (the box then holds the
// command, and Enter sends it like any message), Esc closes. The menu never
// changes what Enter does when the text does not start with "/".
const SLASH_BUILTIN = [
  ['model', 'Pick the model (Claude\'s picker, shown as buttons in Chat)'],
  ['effort', 'How hard it thinks, from low to maximum (the slider opens in the terminal)'],
  ['clear', 'Start the conversation over, same folder'],
  ['compact', 'Fold the conversation down to a summary to free context'],
  ['context', 'What is taking up the context window'],
  ['cost', 'What this session has cost so far'],
  ['rename', 'Name this conversation (the session\'s name here follows its title)'],
  ['plan', 'Plan first: it works out an approach before changing anything'],
  ['resume', 'Pick an earlier conversation to continue'],
  ['help', 'Claude Code\'s own help'],
  ['status', 'Version, model, account and what is connected'],
  ['diff', 'What has changed in the files'],
  ['review', 'Review a pull request or the changes'],
  ['security-review', 'Look over the changes for security problems']
].map(([name, description]) => ({ name, description, where: '' }));
const slashCache = {};   // term id -> { at, list, busy }
let slash = { open: false, items: [], at: 0, picked: '', html: '' };

function slashHost() {
  let el = $('slash-pop');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'slash-pop'; el.className = 'slash-pop'; el.hidden = true;
  el.setAttribute('role', 'listbox'); el.setAttribute('aria-label', 'Commands');
  $('q-prompt').before(el);
  return el;
}
// The folder's skills, fetched at most every 30 s per session (the server caches too).
function slashFetch(t) {
  const c = slashCache[t.id] || (slashCache[t.id] = { at: 0, list: [], busy: false });
  if (c.busy || Date.now() - c.at < 30e3) return;
  c.busy = true;
  api(`/api/terms/${encodeURIComponent(t.id)}/slash`).then((list) => { c.list = Array.isArray(list) ? list : []; c.at = Date.now(); slashUpdate(); })
    .catch(() => { c.at = Date.now(); }).finally(() => { c.busy = false; });
}
function slashClose(picked) {
  const ta = $('q-text'), el = $('slash-pop');
  slash = { ...slash, open: false, items: [], at: 0, picked: picked ?? '', html: '' };
  if (el) { el.hidden = true; el.innerHTML = ''; }
  if (ta) { ta.removeAttribute('aria-activedescendant'); ta.removeAttribute('aria-controls'); ta.removeAttribute('aria-expanded'); }
}
function slashUpdate() {
  const ta = $('q-text'), t = termByKey(currentTerm);
  const v = ta?.value || '';
  if (!t || t.agent !== 'claude' || !v.startsWith('/') || v.includes('\n') || v === slash.picked) { if (slash.open) slashClose(slash.picked); return; }
  if (!t.remote) slashFetch(t);
  const q = v.slice(1).toLowerCase();
  const all = [...SLASH_BUILTIN, ...(t.remote ? [] : (slashCache[t.id]?.list || []))];
  const items = [...all.filter((c) => c.name.toLowerCase().startsWith(q)), ...all.filter((c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q))].slice(0, 60);
  const same = slash.open && items.length === slash.items.length && items.every((c, i) => c === slash.items[i]);
  slash.items = items;
  if (!same) slash.at = 0;
  slash.open = true;
  slashRender();
}
function slashRender() {
  const el = slashHost(), ta = $('q-text');
  const html = slash.items.length
    ? slash.items.map((c, i) => `<button type="button" role="option" id="slash-opt-${i}" class="slash-opt" aria-selected="${i === slash.at}" data-slash="${i}"><span class="sl-name">/${esc(c.name)}</span><span class="sl-desc">${esc(c.description || '')}</span><span class="sl-where">${esc(c.where || '')}</span></button>`).join('')
    : `<p class="slash-none">No command starts like that. Enter sends it as written.</p>`;
  if (slash.html !== html) { el.innerHTML = html; slash.html = html; }
  el.hidden = false;
  ta.setAttribute('aria-controls', 'slash-pop'); ta.setAttribute('aria-expanded', 'true');
  if (slash.items.length) { ta.setAttribute('aria-activedescendant', `slash-opt-${slash.at}`); el.querySelector(`#slash-opt-${slash.at}`)?.scrollIntoView({ block: 'nearest' }); }
  else ta.removeAttribute('aria-activedescendant');
}
// Put the command in the box. Returns 'same' when it was already there in full (so Enter sends).
function slashPick(i = slash.at) {
  const c = slash.items[i], ta = $('q-text');
  if (!c || !ta) { slashClose(ta?.value); return 'none'; }
  const cmd = '/' + c.name;
  if (ta.value === cmd) { slashClose(cmd); return 'same'; }
  ta.value = cmd;
  slashClose(cmd);
  draft['term:' + currentTerm] = cmd;
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  ta.focus(); ta.setSelectionRange(cmd.length, cmd.length);
  return 'picked';
}
document.addEventListener('input', (e) => { if (e.target.id === 'q-text') slashUpdate(); });
document.addEventListener('keydown', (e) => {
  if (!slash.open || e.target.id !== 'q-text' || e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!slash.items.length) return;
    e.preventDefault();
    slash.at = (slash.at + (e.key === 'ArrowDown' ? 1 : slash.items.length - 1)) % slash.items.length;
    slashRender();
  } else if (e.key === 'Tab') { e.preventDefault(); slashPick(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); slashClose(e.target.value); }
}, true);
// Clicks: the mouse picks without taking focus from the box; a click elsewhere closes it.
document.addEventListener('mousedown', (e) => { if (e.target.closest('#slash-pop')) e.preventDefault(); });
document.addEventListener('mouseover', (e) => { const o = e.target.closest('[data-slash]'); if (o && slash.open) { const i = Number(o.dataset.slash); if (i !== slash.at) { slash.at = i; slashRender(); } } });
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-slash]');
  if (o) { slashPick(Number(o.dataset.slash)); return; }
  if (slash.open && e.target.isConnected && !e.target.closest('#q-prompt')) slashClose($('q-text')?.value);
});

// New session. The agents come from the server with the choices each takes
// (Claude: a model and an effort, and a 1M-context form of some models; Codex: any
// model name); the last choice is remembered per folder and agent, in the browser.
let ntAgents = [];
const ntKey = () => $('nt-folder').value + '|' + $('nt-agent').value;
const ntAgent = () => ntAgents.find((a) => a.id === $('nt-agent').value) || {};
async function openNewTerm() {
  const [list, agents] = await Promise.all([api('/api/folders'), api('/api/agents')]);
  ntAgents = agents;
  // Your repos first; folders that are not repos, then the agents' side copies of a repo (git worktrees),
  // each in a group of their own. Hidden ones (Unsorted, Hide) are left out.
  const shown = list.filter((f) => !f.hidden);
  const mains = shown.filter((f) => f.kind === 'repo' || (!f.kind && !f.copyOf)), plain = shown.filter((f) => f.kind === 'none'), copies = shown.filter((f) => f.copyOf);
  const opt = (f, note) => `<option value="${esc(f.path)}">${esc(f.name)}${note ? ' · ' + esc(note) : ''}</option>`;
  $('nt-folder').innerHTML = '<option value="__new">New folder…</option><option value="__home" hidden>Home folder</option>' + mains.map((f) => opt(f, f.fork ? 'your copy' : f.others ? 'from ' + f.owner : '')).join('')
    + (plain.length ? `<optgroup label="Other folders (${plain.length})">${plain.map((f) => opt(f)).join('')}</optgroup>` : '')
    + (copies.length ? `<optgroup label="Copies the agents made (${copies.length})">${copies.map((f) => opt(f, 'copy of ' + f.copyOf)).join('')}</optgroup>` : '');
  $('nt-agent').innerHTML = agents.map((a) => `<option value="${esc(a.id)}" ${a.installed ? '' : 'disabled'}>${esc(a.name)}${a.installed ? '' : ' (not installed)'}</option>`).join('');
  $('nt-agent').value = store.get('lastAgent', 'claude');
  if ($('nt-agent').selectedOptions[0]?.disabled) $('nt-agent').value = 'claude';
  ntFolderWas = null;
  syncAgentFields();
  // The list opens on the first repo, not on New folder.
  const firstRepo = [...$('nt-folder').options].find((o) => !o.value.startsWith('__'));
  if ($('nt-folder').value === '__new' && firstRepo) $('nt-folder').value = firstRepo.value;
  syncNewFolder();
  $('nt-msg').textContent = '';
  openDialog('newterm-scrim');
}
// New folder…: a name, where it goes (when there is more than one code folder), and git / GitHub.
let ntRoots = null;
function syncNewFolder() {
  const on = $('nt-folder').value === '__new';
  document.querySelectorAll('.nt-new').forEach((el) => { el.hidden = !on; });
  if (!on) return;
  const fill = () => {
    $('nt-root').innerHTML = (ntRoots || []).map((r) => `<option value="${esc(r)}">${esc(r.replace(/^\/home\/[^/]+|^\/Users\/[^/]+/, '~'))}</option>`).join('');
    document.querySelectorAll('.nt-roots').forEach((el) => { el.hidden = (ntRoots || []).length < 2; });
  };
  if (ntRoots) fill(); else api('/api/folders/roots').then((r) => { ntRoots = r.roots || []; fill(); }).catch(() => {});
  $('nt-gh').disabled = !$('nt-git').checked;
  $('nt-newname').focus();
}
$('nt-folder').addEventListener('change', syncNewFolder);
$('nt-git').addEventListener('change', () => { $('nt-gh').disabled = !$('nt-git').checked; if (!$('nt-git').checked) $('nt-gh').checked = false; });
let ntFolderWas = null;   // the folder picked before switching to the local agent, given back when switching away
function syncAgentFields() {
  const a = ntAgent(), custom = $('nt-agent').value === 'custom', chat = $('nt-agent').value === 'engine';
  // The local agent works in a folder too, or in the home folder (its own choice, first for it; lib/terminals.js).
  const home = $('nt-folder').querySelector('option[value="__home"]');
  if (home) {
    home.hidden = !chat;
    if (chat && ntFolderWas == null) { ntFolderWas = $('nt-folder').value; $('nt-folder').value = store.get('agentFolder', '__home'); if (!$('nt-folder').value) $('nt-folder').value = '__home'; }
    else if (!chat && ntFolderWas != null) { if ($('nt-folder').value === '__home') $('nt-folder').value = ntFolderWas; ntFolderWas = null; }
  }
  syncNewFolder();
  document.querySelectorAll('.nt-custom').forEach((el) => { el.hidden = !custom; });
  document.querySelectorAll('.nt-model').forEach((el) => { el.hidden = !a.models; });
  document.querySelectorAll('.nt-effort').forEach((el) => { el.hidden = !a.efforts; });
  document.querySelectorAll('.nt-free').forEach((el) => { el.hidden = !a.modelFree; });
  const mem = store.get('ntChoices', {})[ntKey()] || {};
  if (a.models) { $('nt-model').innerHTML = a.models.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join(''); $('nt-model').value = mem.model || ''; }
  if (a.efforts) { $('nt-effort').innerHTML = a.efforts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join(''); $('nt-effort').value = mem.effort || ''; }
  if (a.modelFree) $('nt-free').value = mem.model || '';
  $('nt-1m').checked = !!mem.long;
  syncLongBox();
  $('nt-note').textContent = $('nt-agent').value === 'engine'
    ? 'The local agent: the AI model on this computer (the one Jarvis uses) with tools. It runs commands, reads and edits files, searches the web, makes documents and uses Switchboard, in the folder you pick. It asks before sudo, flashing, disk writes, bulk deletes and system changes; its instructions are in Settings, Connections. The model loads with your first message (about 10 seconds).'
    : $('nt-agent').value === 'claude'
    ? 'Runs Claude Code in that folder, inside Switchboard. Switchboard knows exactly when it is busy or free. Default keeps the model and effort you set in Claude Code itself.'
    : 'Runs it in that folder, signed in with your own account for it. Switchboard treats it as busy while it prints and free after a few quiet seconds.';
}
// The 1M box only for models that have a 1M form (Sonnet and Opus); Default keeps Claude's own choice.
function syncLongBox() {
  const a = ntAgent(), v = $('nt-model').value;
  const ok = !!a.long && !!(a.models || []).find(([id, , long]) => id === v && long);
  const box = $('nt-1m');
  box.disabled = !ok;
  if (!ok) box.checked = false;
  box.parentElement.title = ok ? 'Lets it keep far more of the conversation and your files in mind at once (the 1M-token context window)' : 'Pick Sonnet or Opus to give it long memory (the 1M-token context window)';
}
$('nt-agent').addEventListener('change', syncAgentFields);
$('nt-folder').addEventListener('change', syncAgentFields);
$('nt-model').addEventListener('change', syncLongBox);
$('newterm-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('nt-msg').textContent = 'Starting…';
  try {
    const a = ntAgent(), agent = $('nt-agent').value;
    store.set('lastAgent', agent);
    const picked = a.models ? $('nt-model').value : a.modelFree ? $('nt-free').value.trim() : '';
    const long = !!(a.long && picked && !$('nt-1m').disabled && $('nt-1m').checked);
    const effort = a.efforts ? $('nt-effort').value : '';
    const mem = store.get('ntChoices', {});
    mem[ntKey()] = { model: picked, long, effort };
    store.set('ntChoices', mem);
    let cwd = $('nt-folder').value;
    if (agent === 'engine' && cwd === '__home') { store.set('agentFolder', cwd); cwd = ''; }
    if (cwd === '__new') {
      if (!$('nt-newname').value.trim()) { $('nt-msg').textContent = 'Give the new folder a name.'; $('nt-newname').focus(); return; }
      $('nt-msg').textContent = $('nt-gh').checked ? 'Making the folder and its private copy on GitHub…' : 'Making the folder…';
      const f = await api('/api/folders/new', { name: $('nt-newname').value, root: $('nt-root').value || null, git: $('nt-git').checked, github: $('nt-gh').checked });
      cwd = f.path;
      // Made: from here on it is in the list like any other folder, so a retry starts there instead of making another.
      $('nt-folder').insertAdjacentHTML('beforeend', `<option value="${esc(f.path)}">${esc(f.name)}</option>`);
      $('nt-folder').value = f.path; $('nt-newname').value = ''; syncNewFolder();
      toast(f.warning || `Made ${f.name}${f.git ? `, with change history${f.github ? ' and a private copy on GitHub' : ''}` : f.github ? ', with a private copy on GitHub' : ''}. It shows on Unsorted to put in a project.`, f.warning ? { kind: 'error' } : undefined);
      $('nt-msg').textContent = 'Starting…';
    }
    if (agent === 'engine' && cwd) store.set('agentFolder', cwd);
    const r = await api('/api/terms', { cwd, agent, command: $('nt-command').value, model: picked + (long ? a.long : ''), effort });
    // A message from Ctrl K "sesh … → New session" waits in its box (cmdtarget.js).
    if (ntDraft) { draft['term:' + r.id] = ntDraft; ntDraft = null; }
    // The list has to know the new session before it opens, or the page falls back to the first one.
    closeDialog('newterm-scrim'); currentTerm = r.id; store.set('term', r.id); await load(); openTerm(r.id);
  } catch (err) { $('nt-msg').textContent = err.message; }
});

// Renaming a session: Rename in the panel, or double-click its tab. Sessions on
// another computer are renamed there.
let renaming = null, renameVal = null;
document.addEventListener('input', (e) => { if (e.target.id === 'rename-input') renameVal = e.target.value; });
function startRename(key) {
  const t = termByKey(key); if (!t || t.remote) return;
  renaming = key; renameVal = null; renderDetail();
  const i = $('rename-input'); if (i) { i.focus(); i.select(); }
}
document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-rename]');
  if (r) { startRename(r.dataset.rename); return; }
  if (e.target.closest('[data-rename-cancel]')) { renaming = null; renameVal = null; renderDetail(); }
});
document.addEventListener('dblclick', (e) => { const tt = e.target.closest('[data-term]'); if (tt) startRename(tt.dataset.term); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && renaming && e.target.id === 'rename-input') { renaming = null; renameVal = null; renderDetail(); } });
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'rename-form') return;
  e.preventDefault();
  const t = termByKey(renaming); if (!t) return;
  try { await api(`/api/terms/${encodeURIComponent(t.id)}/rename`, { name: $('rename-input').value }); renaming = null; renameVal = null; await load(); toast('Renamed.'); }
  catch (err) { toast(err.message, { kind: 'error' }); }
});

// Claude Code folds a paste of more than two lines or a burst over ~800
// characters into "[Pasted text #1 +22 lines]". In a Claude session, long text
// is typed in instead: pieces of 400 characters a moment apart, lines joined by
// its new-line key (Ctrl+J), tabs as spaces, a closing space so a last @file is
// not completed. Starting with / ! or ? it stays a paste (typed, those open
// Claude's menus). Past 30 lines or 3000 characters it goes in as one paste,
// at once (typing that much took minutes). The server types queued messages
// the same way (lib/terminals.js typedPieces).
function isClaudeTerm() { const t = termByKey(currentTerm); return !!t && ((t.agent || 'claude') === 'claude' || !!t.claude_id); }
function typedPieces(text) {
  text = String(text || '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n').length;
  if (lines <= 3 && text.length <= 800) return null;
  if (lines > 30 || text.length > 3000) return null;
  if (/^\s*[/!?]/.test(text)) return null;
  const out = [];
  text.replace(/\t/g, '    ').split('\n').forEach((line, i) => {
    if (i) out.push('\n');
    for (let at = 0; at < line.length; at += 400) out.push(line.slice(at, at + 400));
  });
  out.push(' ');
  return out;
}
async function typeSlowly(term, text) {
  for (const p of typedPieces(text) || [text]) {
    if (tv.term !== term) return;
    term.input(p);
    await new Promise((r) => setTimeout(r, 30));
  }
}
// Text put into the terminal from elsewhere (Bring, a note): typed the same way in a Claude session.
function pasteIntoTerm(term, text) {
  if (isClaudeTerm() && typedPieces(text)) typeSlowly(term, text); else term.paste(text);
}
