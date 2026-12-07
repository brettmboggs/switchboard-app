// Find in a session's chat: Ctrl F (or Find on the session's bar) opens a bar
// over the Chat view. Type a few words, close is good enough (typos, other
// forms of a word, the start of one): the server searches the whole
// transcript, not just what is on screen (lib/chatsearch.js), and lists the
// best matches. Enter, a click or the arrows open the conversation right at
// one, with the words lit up; Enter again goes to the next. A match further
// back opens the chat at that place (cv.hist in chat.js): scrolling down reads
// on, and "Back to latest" returns to the live end.
// One of the page's scripts in public/js, loaded in order by index.html; they
// share one scope, so names defined in an earlier file are usable here.

const cf = { q: '', file: null, hits: [], total: 0, terms: [], i: -1, timer: 0, seq: 0, searching: false, error: '' };

// Lower case and accents off, the same length as what went in (as lib/chatsearch.js fold).
const cfFold = (s) => String(s || '').replace(/[^\x00-\x7f]/g, (c) => { const f = c.normalize('NFD')[0].toLowerCase(); return f.length === 1 ? f : c; }).toLowerCase();

function chatFindEl() {
  let el = $('chat-find');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'chat-find'; el.className = 'chat-find'; el.setAttribute('role', 'search'); el.hidden = true;
  el.innerHTML = `<div class="fnd-bar">
      <svg class="fnd-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="fnd-q" type="text" placeholder="Find in this chat" autocomplete="off" spellcheck="false" aria-label="Find in this chat" aria-controls="fnd-list" aria-autocomplete="list">
      <span class="fnd-count" id="fnd-count" aria-live="polite"></span>
      <button class="fnd-btn" type="button" data-fnd="prev" title="Previous match (Shift Enter)" aria-label="Previous match"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
      <button class="fnd-btn" type="button" data-fnd="next" title="Next match (Enter)" aria-label="Next match"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      <button class="fnd-btn" type="button" data-fnd="close" title="Close (Esc)" aria-label="Close find"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    <div class="fnd-list" id="fnd-list" role="listbox" aria-label="Matches" hidden></div>`;
  chatHost().append(el);
  const q = el.querySelector('#fnd-q');
  q.addEventListener('input', () => {
    clearTimeout(cf.timer);
    cf.timer = setTimeout(() => chatFindSearch(q.value), 160);
  });
  q.addEventListener('focus', () => { if (cf.q) cfList(true); });
  q.addEventListener('keydown', cfKey);
  return el;
}

const chatFindOpen = () => !!$('chat-find') && !$('chat-find').hidden;
function chatFindShow(text) {
  const el = chatFindEl();
  el.hidden = false;
  const q = $('fnd-q');
  if (text != null) q.value = text;
  q.focus(); q.select();
  if (q.value.trim() && q.value.trim() !== cf.q) chatFindSearch(q.value);
  else if (cf.q) cfList(true);
}
function chatFindClose() {
  const el = $('chat-find');
  if (el) el.hidden = true;
  cfList(false);
  CSS.highlights?.delete('chat-find');
  if ($('chat-host') && !$('chat-host').hidden) $('q-text')?.focus();
}
// Another session, or the chat closed: start clean.
function chatFindReset() {
  clearTimeout(cf.timer);
  Object.assign(cf, { q: '', file: null, hits: [], total: 0, terms: [], i: -1, searching: false, error: '' });
  cf.seq++;
  const el = $('chat-find');
  if (el) { el.hidden = true; $('fnd-q').value = ''; $('fnd-count').textContent = ''; cfList(false); }
  CSS.highlights?.delete('chat-find');
  const later = document.querySelector('[data-chat-later]');
  if (later) later.hidden = true;
  chatJumpLabel(false);
}

async function chatFindSearch(text) {
  const q = String(text || '').trim();
  const c = cv;
  if (!c) return;
  const seq = ++cf.seq;
  cf.q = q; cf.i = -1; cf.error = '';
  if (!q) { cf.hits = []; cf.total = 0; cfDraw(); cfList(false); return; }
  cf.searching = true;
  cfDraw(); cfList(true);
  try {
    const r = await api(termPath(termByKey(c.key) || { id: c.id }, 'find') + '?q=' + encodeURIComponent(q));
    if (seq !== cf.seq || cv !== c) return;
    cf.file = r.file; cf.hits = r.hits || []; cf.total = r.total || 0; cf.terms = r.terms || [];
    if (!r.file) cf.error = r.error || ({ starting: 'The conversation has not started yet.', nofile: 'Nothing has been said in this session yet.', agent: 'This agent keeps no conversation Switchboard can search.' }[r.why] || 'Could not read this conversation.');
    cf.i = cf.hits.length ? 0 : -1;
  } catch (err) {
    if (seq !== cf.seq) return;
    cf.hits = []; cf.total = 0;
    cf.error = /Unknown question/.test(err.message) ? 'The other computer runs an older Switchboard; update it to search its sessions.' : err.message;
  } finally {
    if (seq === cf.seq) { cf.searching = false; cfDraw(); }
  }
}

function cfWho(h) {
  if (h.k === 'user') return 'You';
  if (h.k === 'text') return termByKey(cv?.key)?.agentName || 'Agent';
  if (h.k === 'note') return 'Note';
  if (h.k === 'result') return toolWords(h.who, true) + ' · output';
  return toolWords(h.who, true);
}
function cfWhen(at) {
  if (!at) return '';
  const d = new Date(at), now = new Date();
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return t;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
}
// The snippet with its matched words in <mark>, every piece escaped.
function cfSnip(h) {
  let out = '', at = 0;
  for (const [a, b] of h.marks || []) {
    if (a < at || b > h.snip.length) continue;
    out += esc(h.snip.slice(at, a)) + '<mark>' + esc(h.snip.slice(a, b)) + '</mark>';
    at = b;
  }
  return out + esc(h.snip.slice(at));
}
function cfDraw() {
  const count = $('fnd-count'), list = $('fnd-list');
  if (!count || !list) return;
  const n = cf.hits.length;
  count.textContent = cf.searching ? 'Searching…' : !cf.q ? '' : n ? `${cf.i + 1 || '–'} of ${n}${cf.total > n ? '+' : ''}` : 'No matches';
  count.classList.toggle('none', !!cf.q && !cf.searching && !n);
  if (cf.searching && !n) { list.innerHTML = '<p class="fnd-note">Reading the whole conversation…</p>'; return; }
  if (cf.error) { list.innerHTML = `<p class="fnd-note">${esc(cf.error)}</p>`; return; }
  if (!n) { list.innerHTML = cf.q ? '<p class="fnd-note">Nothing close to that in this conversation. Try fewer or other words.</p>' : ''; return; }
  list.innerHTML = cf.hits.map((h, i) => `<button type="button" class="fnd-hit" role="option" id="fnd-hit-${i}" data-fnd-hit="${i}" aria-selected="${i === cf.i}">
      <span class="fnd-meta"><span class="fnd-who ${esc(h.k)}">${esc(cfWho(h))}</span><span class="fnd-when">${esc(cfWhen(h.at))}</span></span>
      <span class="fnd-snip">${cfSnip(h)}</span></button>`).join('');
  $('fnd-q')?.setAttribute('aria-activedescendant', cf.i >= 0 ? `fnd-hit-${cf.i}` : '');
}
function cfList(show) {
  const list = $('fnd-list');
  if (list) list.hidden = !show || !cf.q;
}
function cfPick(i, { go = false } = {}) {
  if (!cf.hits.length) return;
  cf.i = (i + cf.hits.length) % cf.hits.length;
  cfDraw();
  $(`fnd-hit-${cf.i}`)?.scrollIntoView({ block: 'nearest' });
  if (go) { cfList(false); chatGoTo(cf.hits[cf.i], cf.file, cf.terms); }
}
function cfKey(e) {
  const listOpen = !$('fnd-list').hidden;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (listOpen) cfList(false); else chatFindClose(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!listOpen) { cfList(true); return; }
    cfPick(cf.i + (e.key === 'ArrowDown' ? 1 : -1));
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (cf.searching) return;
    if (cf.q !== $('fnd-q').value.trim()) { clearTimeout(cf.timer); chatFindSearch($('fnd-q').value); return; }
    // The first Enter opens the one picked in the list; after that, the next one.
    if (listOpen) cfPick(cf.i < 0 ? 0 : cf.i, { go: true });
    else cfPick(cf.i + (e.shiftKey ? -1 : 1), { go: true });
  }
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-chat-find]')) { chatFindShow(); return; }
  const hit = e.target.closest('[data-fnd-hit]');
  if (hit) { cfPick(Number(hit.dataset.fndHit), { go: true }); return; }
  const b = e.target.closest('[data-fnd]');
  if (b) {
    if (b.dataset.fnd === 'close') chatFindClose();
    else cfPick(cf.i + (b.dataset.fnd === 'next' ? 1 : -1), { go: true });
    return;
  }
  if (!e.target.closest('#chat-find')) cfList(false);
});

// Ctrl F (Cmd F on a Mac) on a session: find in its chat. From its terminal it
// switches to the chat first, when the session has one.
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f') return;
  if (page !== 'sessions' || topDialog()) return;
  const t = termByKey(currentTerm);
  if (!t || chatBlocked(t)) return;
  e.preventDefault();
  if (!chatOn(t.key)) { setChatMode(t.key, 'chat'); setTimeout(() => chatFindShow(), 60); return; }
  chatFindShow();
}, true);

// ---- opening the chat at a match
const cfReduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function chatJumpLabel(hist) {
  const b = $('chat-jump');
  if (!b) return;
  b.innerHTML = `${hist ? 'Back to latest' : 'Jump to latest'} <span aria-hidden="true">↓</span>`;
  if (hist) b.hidden = false;
}
function chatLaterButton() {
  const b = document.querySelector('[data-chat-later]');
  if (b) b.hidden = !cv?.hist;
  chatJumpLabel(!!cv?.hist);
}

async function chatGoTo(hit, file, terms) {
  const c = cv;
  if (!c || !hit) return;
  const list = $('chat-list');
  let i = c.file === file ? c.items.findIndex((m) => m.id === hit.id) : -1;
  if (i < 0) {
    let r;
    try { r = await api(termPath(termByKey(c.key) || { id: c.id }, 'chat') + `?file=${encodeURIComponent(file)}&at=${Number(hit.off) || 0}`); }
    catch (err) { toast(err.message, { kind: 'error' }); return; }
    if (cv !== c) return;
    if (!r.around) {
      // The session moved on to a new conversation since the search.
      toast('This session started a new conversation since that search. Search again.');
      c.hist = false; c.file = null; chatLaterButton(); fetchChat();
      return;
    }
    c.hist = !r.atEnd;
    c.file = r.file; c.start = r.start; c.end = r.end;
    c.items = []; c.tools = new Map(); c.ids = new Set();
    list.textContent = '';
    chatTake(r.messages);
    c.first = 0;
    list.append(chatNodes(c.items));
    chatEarlierButton(); chatLaterButton(); renderChatLive();
    i = c.items.findIndex((m) => m.id === hit.id);
  } else if (i < c.first) {
    list.prepend(chatNodes(c.items.slice(i, c.first)));
    c.first = i;
    chatEarlierButton();
  }
  c.stick = false; c.auto = false;
  const m = c.items[i];
  if (!m?.el) { toast('That part of the conversation could not be shown. The terminal still has everything.'); return; }
  if (m.el.tagName === 'DETAILS' && !m.el.open) m.el.open = true;   // a tool call: show what went in and came back
  setTimeout(() => {
    if (cv !== c) return;
    m.el.scrollIntoView({ block: 'center', behavior: cfReduce() ? 'auto' : 'smooth' });
    chatMark(m.el, terms);
    m.el.classList.remove('cm-found');
    void m.el.offsetWidth;
    m.el.classList.add('cm-found');
    setTimeout(() => m.el.classList.remove('cm-found'), 2600);
  }, 40);
}

// Light up the matched words in one message (the CSS Custom Highlight API:
// the message's own nodes are left as they are).
function chatMark(el, terms) {
  if (!window.CSS?.highlights || typeof window.Highlight === 'undefined' || !terms?.length) return;
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...terms].sort((a, b) => b.length - a.length).map(escRe).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const ranges = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && ranges.length < 300; n = walk.nextNode()) {
    for (const x of cfFold(n.nodeValue).matchAll(re)) {
      const r = new Range();
      r.setStart(n, x.index); r.setEnd(n, x.index + x[0].length);
      ranges.push(r);
    }
  }
  CSS.highlights.set('chat-find', new window.Highlight(...ranges));
}

// Reading on from a place further back; at the end, the chat is live again.
async function chatLater() {
  const c = cv;
  if (!c?.hist || c.laterBusy) return;
  c.laterBusy = true;
  try {
    const r = await api(termPath(termByKey(c.key) || { id: c.id }, 'chat') + `?file=${encodeURIComponent(c.file)}&after=${c.end}`);
    if (cv !== c || !c.hist) return;
    if (!r.later || r.file !== c.file) { chatLeavePlace(); return; }
    c.end = r.end;
    const before = c.items.length;
    chatTake(r.messages);
    const fresh = c.items.slice(before);
    if (fresh.length) $('chat-list').append(chatNodes(fresh));
    if (r.atEnd) {
      c.hist = false;
      chatLaterButton(); $('chat-jump').hidden = true;
      renderChatLive();
      fetchChat();
    }
  } catch (err) { toast(err.message, { kind: 'error' }); }
  finally { c.laterBusy = false; }
}

// "Back to latest": the newest part again, following the bottom.
function chatLeavePlace() {
  const c = cv;
  if (!c) return;
  c.hist = false; c.file = null;
  chatLaterButton();
  CSS.highlights?.delete('chat-find');
  fetchChat();
}

// Jarvis: "find where we talked about X in the Y session". Opens that session
// (action.open, public/js/jarvis.js) and then this.
function chatFindFor(key, text) {
  let tries = 0;
  const go = async () => {
    if (cv?.key !== key || !cv.file) { if (++tries < 40) setTimeout(go, 100); return; }
    chatFindShow();
    $('fnd-q').value = text;
    await chatFindSearch(text);
    if (cf.hits.length) cfPick(0, { go: true });
  };
  go();
}
