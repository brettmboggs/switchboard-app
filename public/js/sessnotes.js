// Notes beside a session: the pages and sections in the session's project (its
// main one or also, lib/belongs.js), and those tied to its repo, under its
// messages. Add puts the note's text into what you are writing (on Terminal,
// types it in at the cursor); Open opens the page. Tie a note to a repo on the
// project's page (In this project). Make notes page (shown while the repo has
// none) makes "<repo> - Notes" and opens it; the jot line writes a checkbox on
// it, making it on the first note (lib/sessionnotes.js). Notes whose checkboxes
// are all ticked leave the list, and Add brings in only what is still open.
// One of the page's scripts in public/js, loaded in order by index.html; they
// share one scope, so names defined in an earlier file are usable here.
const sesNotes = {};   // session key -> { at, list, own }
const snDraft = {};    // session key -> the note being written, kept through redraws
function loadSesNotes(t) {
  const repo = String(t.cwd || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const was = sesNotes[t.key];
  if (was && Date.now() - was.at < 30e3 && was.sig === (S.belongs || []).length + '|' + (S.pages || []).length) return was;
  sesNotes[t.key] = { at: Date.now(), list: was?.list || [], own: was?.own || [], sig: (S.belongs || []).length + '|' + (S.pages || []).length };
  Promise.all([
    api(`/api/notes-for?space=${encodeURIComponent(t.space || '')}&repo=${encodeURIComponent(repo)}`),
    api(`/api/terms/${encodeURIComponent(t.id)}/notes`).catch(() => [])
  ]).then(([list, own]) => {
    const same = JSON.stringify([list, own]) === JSON.stringify([sesNotes[t.key]?.list, sesNotes[t.key]?.own]);
    sesNotes[t.key] = { ...sesNotes[t.key], list, own };
    if (!same && page === 'sessions' && currentTerm === t.key) renderDetail();
  }).catch(() => {});
  return sesNotes[t.key];
}
// The session's own pages first (made here), then the rest of its project's and repo's.
function sessionNotes(t) {
  if (!t || t.remote) return '';
  const { list, own } = loadSesNotes(t);
  const mine = new Set(own.map((p) => p.uid));
  // Only notes with something still to do: a page or section whose checkboxes
  // are all ticked is done and leaves the list (Nov 20 2026). Pages with
  // no checkboxes stay: they are reference.
  const live = (n) => !(n.total > 0 && !n.open);
  const rows = [...own.map((p) => ({ key: 'page:' + p.uid, uid: p.uid, title: p.title, open: p.open, total: p.total, mine: true })), ...list.filter((n) => n.section || !mine.has(n.uid))].filter(live);
  const repo = String(t.cwd || '').split(/[\\/]/).filter(Boolean).pop() || t.name;
  const name = spaceOf(t.space).name;
  const jot = `<form class="sn-jot" data-sn-jot="${esc(t.key)}"><label for="sn-jot" class="sr">A note for this session</label><input id="sn-jot" class="field field--sm" type="text" maxlength="2000" autocomplete="off" placeholder="${own.length ? `Jot a note on ${esc(own[0].title)}…` : 'Jot a note for this session…'}" value="${esc(snDraft[t.key] || '')}"><button class="btn btn--sm" type="submit">Add</button></form>`;
  const item = (n) => `<div class="bring-item"><button class="bring-add" type="button" data-note-add="${esc(n.key)}" title="Add this note to your message"><span class="bi-who">${esc(n.title)}${n.section ? ` → ${esc(n.section)}` : ''}</span><span class="bi-when">${n.open ? `${Number(n.open)} open` : ''}</span><span class="bi-s">${n.mine ? 'This repo\'s notes' : n.repo ? `Only in ${esc(n.repo)}` : n.section ? 'One section' : 'Whole page'}</span></button><span class="bring-acts"><button class="bring-more" type="button" data-note-add="${esc(n.key)}">Add to message</button><button class="bring-more" type="button" data-note-open="${esc(n.uid)}">Open</button></span></div>`;
  return `<section class="ses-msgs ses-notes" aria-label="Notes for ${esc(name)}"><div class="ses-msgs-head"><h3 class="kicker">Notes · ${esc(name)}</h3><span>${own.length ? '' : `<button class="btn btn--sm" type="button" data-sn-new="${esc(t.key)}" title="Make the page ${esc(repo)} - Notes in ${esc(name)}, tied to this repo, and open it">Make notes page</button>`}</span></div>${jot}${rows.length ? `<div class="bring">${rows.slice(0, 6).map(item).join('')}</div>` : ''}</section>`;
}
document.addEventListener('input', (e) => { const f = e.target.closest('[data-sn-jot]'); if (f && e.target.id === 'sn-jot') snDraft[f.dataset.snJot] = e.target.value; });
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-sn-jot]'); if (!f) return;
  e.preventDefault();
  const t = termByKey(f.dataset.snJot), input = f.querySelector('input'), text = input.value.trim();
  if (!t || !text) return;
  try {
    const r = await api(`/api/terms/${encodeURIComponent(t.id)}/note`, { text });
    snDraft[t.key] = ''; input.value = '';
    if (sesNotes[t.key]) sesNotes[t.key].at = 0;
    toast(r.made ? `Noted on a new page, ${r.title}.` : `Noted on ${r.title}.`);
    renderDetail();
  } catch (err) { toast(err.message, { kind: 'error' }); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sn-new]'); if (!b) return;
  const t = termByKey(b.dataset.snNew); if (!t) return;
  try {
    const r = await api(`/api/terms/${encodeURIComponent(t.id)}/note-page`, {});
    if (sesNotes[t.key]) sesNotes[t.key].at = 0;
    openPage(r.uid);
  } catch (err) { toast(err.message, { kind: 'error' }); }
});
async function noteForSession(key) {
  const [uid, section] = key.slice(key.indexOf(':') + 1).split('#');
  const r = await api(`/api/note-text?open=1&uid=${encodeURIComponent(uid)}${section ? '&section=' + encodeURIComponent(section) : ''}`);
  return `From my notes, "${r.title}${r.section ? ' → ' + r.section : ''}":\n${r.text}`;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-note-add]');
  if (a) {
    const p = noteForSession(a.dataset.noteAdd).catch((err) => { toast(err.message, { kind: 'error' }); return ''; });
    if (document.body.classList.contains('term-only') && tv.term) { p.then((txt) => { if (txt) { pasteIntoTerm(tv.term, txt); tv.term.focus(); } }); return; }
    addToComposer(p); return;
  }
  const o = e.target.closest('[data-note-open]');
  if (o) openPage(o.dataset.noteOpen);
});
