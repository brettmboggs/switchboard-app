// A client project's Client tab (#project/<id>/client): the consulting side of
// the work in one screen, read from the consulting folder (lib/consulting.js):
// a strip of headline facts (stage, live since, paid, saves them a year,
// retainer, quotes), then six tiles: what is open and who it waits on, before
// and after scores, proof (owner quotes and whether each is cleared to
// publish), what happened since launch, the timeline, and money, accounts and
// links. Nothing is typed here: the facts live in the consulting folder's
// clients/<slug>/dashboard.json, which the client's own sessions keep current.
// One of the page's scripts in public/js, loaded in order by index.html; they
// share one scope, so names defined in an earlier file are usable here.
let CLIENT = { id: null, d: null, at: 0, busy: false };
let CLIENTS = { list: null, at: 0, busy: false };   // which projects have a consulting folder (the tab shows on those)

function loadClients(force = false) {
  if (CLIENTS.busy || (!force && CLIENTS.list && Date.now() - CLIENTS.at < 60e3)) return;
  CLIENTS.busy = true;
  api('/api/clients').then((r) => {
    const list = (r.clients || []).map((c) => c.project), was = JSON.stringify(CLIENTS.list);
    CLIENTS = { list, at: Date.now(), busy: false };
    if (was !== JSON.stringify(list) && page === 'project') renderProject();
  }).catch(() => { CLIENTS = { ...CLIENTS, at: Date.now(), busy: false }; });
}
// The Client tab shows on a project with a consulting folder, and on any in a Clients group (where it says how to add one).
function hasClientTab(sp) {
  loadClients();
  return !!sp && ((CLIENTS.list || []).includes(sp.id) || /client/i.test(sp.group || '') || projView === 'client');
}

function loadClient(id, force = false) {
  if (CLIENT.busy || (!force && CLIENT.id === id && Date.now() - CLIENT.at < 10e3)) return;
  if (CLIENT.id !== id) CLIENT = { id, d: null, at: 0, busy: false };
  CLIENT.busy = true;
  api('/api/projects/' + encodeURIComponent(id) + '/client').then((d) => {
    const changedNow = JSON.stringify(d) !== JSON.stringify(CLIENT.d);
    CLIENT = { ...CLIENT, d, at: Date.now() };
    if (changedNow && page === 'project' && openProject === id && projView === 'client') renderProject();
  }).catch((e) => { CLIENT.at = Date.now(); toast(e.message, { kind: 'error' }); }).finally(() => { CLIENT.busy = false; });
}

const cDay = (s) => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1).toLocaleDateString('en-US', d ? { month: 'short', day: 'numeric', year: y !== new Date().getFullYear() ? 'numeric' : undefined } : { month: 'short', year: 'numeric' }); };
const cMoney = (n) => n == null ? '–' : '$' + Math.round(n).toLocaleString('en-US');
const cVal = (r, unit) => r?.value == null ? '–' : typeof r.value === 'number' ? (unit === '/100' ? String(r.value) : unit === '%' ? r.value + '%' : unit ? `${r.value} ${unit}` : r.value.toLocaleString('en-US')) : r.value;
const cDaysSince = (s) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return Math.floor((Date.now() - new Date(y, m - 1, d || 1)) / 864e5); };
const C_STAGE = { prospect: 'Prospect', project: 'Project', retainer: 'Retainer', done: 'Done' };
const C_PUBLISH = { yes: ['Cleared', 'is-good'], asked: ['Asked', 'is-warn'], 'not asked': ['Not asked', ''], no: ['Not for publishing', 'is-bad'] };
const cOpen = (path, label, cls = 'btn btn--quiet') => `<button class="${cls}" type="button" data-client-open="${esc(path)}" title="${esc(path)}">${esc(label)}</button>`;
const cFile = (id, path, label) => `<a class="btn btn--quiet" href="/api/projects/${encodeURIComponent(id)}/client/file?path=${encodeURIComponent(path)}" target="_blank" rel="noopener" title="${esc(path)}">${esc(label)}</a>`;

// A before/after row: the name, then before, after and the change, each date and source on hover.
function cScore(s) {
  const b = s.before, a = s.after, nums = typeof b?.value === 'number' && typeof a?.value === 'number';
  const diff = nums ? a.value - b.value : null, good = diff != null && diff !== 0 && (s.better === 'down' ? diff < 0 : diff > 0);
  const tip = (r, w) => r ? `${w}${r.date ? ': ' + cDay(r.date) : ''}${r.source ? ' · ' + r.source : ''}` : `${w}: not measured`;
  const chg = diff == null ? (a?.value == null ? '<span class="dash-chg muted">to measure</span>' : '<span class="dash-chg muted"></span>')
    : diff === 0 ? '<span class="dash-chg muted">same</span>'
    : `<span class="dash-chg ${good ? 'is-good' : 'is-bad'}">${diff > 0 ? '▲' : '▼'} ${esc(String(+Math.abs(diff).toFixed(2)))}<span class="sr"> ${good ? 'better' : 'worse'}</span></span>`;
  return `<div class="client-score"><span class="dash-name" title="${esc(s.name)}">${esc(s.name)}</span>
    <span class="dash-val mono muted" title="${esc(tip(b, 'Before'))}">${esc(cVal(b, s.unit))}</span><span class="dash-val mono" title="${esc(tip(a, 'After'))}">${esc(cVal(a, s.unit))}</span>${chg}</div>`;
}

function clientTiles(D, id) {
  const tile = (key, title, body, extra = '') => `<section class="card dash-tile client-tile--${key}"><div class="group-head"><h2>${title}</h2>${extra}</div><div class="dash-body">${body}</div></section>`;
  const noFile = !D.file;
  const hint = (what) => empty(noFile ? `Nothing yet. ${what} go in ${esc(D.kind)}/${esc(D.slug)}/dashboard.json in the consulting folder; its CLAUDE.md says how.` : `None yet. ${what} go in dashboard.json.`);
  const P = D.pipeline;
  const open = `${P?.next ? `<div class="client-next"><span class="dash-label">Next step${P.by ? ` · by ${esc(P.by)}` : ''}${P.who ? ` · ${esc(P.who)}` : ''}</span><p title="${esc(P.next)}">${esc(P.next)}</p></div>` : ''}
    ${D.open.length ? D.open.map((o) => `<div class="client-open"><span class="client-who">${esc(o.who || '–')}</span><span>${esc(o.what)}</span><span class="mono muted">${o.since ? esc(cDay(o.since)) : ''}</span></div>`).join('') : P?.next ? '' : hint('Open items')}`;
  const scores = D.scores.length ? `<div class="client-score client-score--head"><span></span><span class="dash-label">Before</span><span class="dash-label">After</span><span></span></div>${D.scores.map(cScore).join('')}
    <p class="dash-meta muted">Hover a number for its date and source.</p>` : hint('Scores');
  const proof = D.testimonials.length ? D.testimonials.map((t) => { const [w, c] = C_PUBLISH[t.publish] || C_PUBLISH['not asked']; return `<figure class="client-quote"><blockquote>${esc(t.quote)}</blockquote>
      <figcaption><span class="client-from">${esc(t.from || 'Owner')}</span><span class="mono muted">${esc(cDay(t.date))}</span><span class="muted">${esc(t.source)}</span><span class="dash-flag ${c}">${w}</span>${t.evidence ? cFile(id, t.evidence, 'Screenshot') : ''}</figcaption>
      ${t.about ? `<p class="dash-meta muted" title="${esc(t.about)}">${esc(t.about)}</p>` : ''}</figure>`; }).join('') : hint('Owner quotes');
  const outcomes = D.outcomes.length ? `<ul class="client-list">${D.outcomes.map((o) => `<li><span class="mono muted">${esc(cDay(o.date))}</span><span>${esc(o.what)}${o.source ? ` <span class="muted">(${esc(o.source)})</span>` : ''}</span></li>`).join('')}</ul>` : hint('Outcomes');
  const live = D.goLive;
  const miles = D.milestones.length ? `<ol class="client-time">${D.milestones.map((m) => `<li class="${m.date === live ? 'is-live' : ''}"><span class="mono muted">${esc(cDay(m.date))}</span><span>${esc(m.what)}</span></li>`).join('')}</ol>` : hint('Milestones');
  const M = D.money, R = M.retainer, rm = D.readme || {};
  const money = `${M.paid.map((p) => `<div class="client-pay"><span class="mono">${esc(cMoney(p.amount))}</span><span title="${esc(p.what)}">${esc(p.what || 'Payment')}</span><span class="mono muted">${esc(cDay(p.date))}</span>${p.receipt ? cOpen(p.receipt, 'Receipt') : ''}</div>`).join('')}
    ${!M.paid.length && rm.paid ? `<p class="dash-help">Paid to date: ${esc(rm.paid)}</p>` : ''}
    ${M.savings.map((s) => `<div class="client-pay"><span class="mono is-good">${esc(cMoney(s.perYear))}/yr</span><span title="${esc(s.source)}">Saved: ${esc(s.what)}</span></div>`).join('')}
    ${!D.file && rm.retainer ? `<p class="dash-help">Retainer: ${esc(rm.retainer)}</p>` : R.note ? `<p class="dash-help muted">${esc(R.note)}</p>` : ''}`;
  const accounts = D.accounts.length ? `<h3 class="section-label">Accounts</h3>${D.accounts.map((a) => `<div class="client-acct"><span class="dash-name" title="${esc(a.what)}">${esc(a.what)}</span><span title="${esc([a.owner, a.note].filter(Boolean).join(' · '))}">${esc(a.owner)}${a.note ? ` <span class="muted">· ${esc(a.note)}</span>` : ''}</span></div>`).join('')}` : '';
  const links = [...D.links, ...D.docs].map((l) => l.url ? `<a class="btn btn--ghost" href="${safeHref(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.url)}">${esc(l.label)}</a>` : cOpen(l.path, l.label, 'btn btn--ghost')).join('');
  const side = `${money}${accounts}${links ? `<h3 class="section-label">Links</h3><div class="client-links">${links}</div>` : ''}`;
  return tile('open', 'Open', open, D.open.length ? `<span class="sum">${D.open.length}</span>` : '')
    + tile('scores', 'Before and after', scores)
    + tile('proof', 'Proof', proof, D.testimonials.length ? `<span class="sum">${D.testimonials.filter((t) => t.publish === 'yes').length} of ${D.testimonials.length} cleared</span>` : '')
    + tile('time', 'Timeline', miles)
    + tile('outcomes', 'Since launch', outcomes)
    + tile('money', 'Money, accounts and links', side);
}

function clientStrip(D) {
  const since = cDaysSince(D.goLive), T = D.totals, R = T.retainer;
  const cell = (label, big, small = '', title = '') => `<div class="dash-head-num"${title ? ` title="${esc(title)}"` : ''}><span class="dash-label">${label}</span><span class="dash-big">${big}${small ? `<small>${small}</small>` : ''}</span></div>`;
  const quotes = D.testimonials.length, cleared = D.testimonials.filter((t) => t.publish === 'yes').length;
  return `<div class="dash-heads client-heads">
    ${cell('Stage', esc(C_STAGE[D.stage] || D.stage), D.pipeline?.stage && D.pipeline.stage !== D.stage ? esc(D.pipeline.stage) : '', D.pipeline ? `Pipeline: ${D.pipeline.stage}` : '')}
    ${cell('Live', D.goLive ? esc(cDay(D.goLive)) : '–', since != null && since >= 0 ? `${since} days` : '')}
    ${cell('Paid to date', T.paid ? esc(cMoney(T.paid)) : D.readme?.paid ? '<small>see notes</small>' : '–', '', D.readme?.paid || '')}
    ${cell('Saves them', T.saves ? esc(cMoney(T.saves)) : '–', T.saves ? 'a year' : '')}
    ${cell('Retainer', esc(R.status.charAt(0).toUpperCase() + R.status.slice(1)), R.monthly ? esc(cMoney(R.monthly)) + '/mo' + (/active|signed|yes/i.test(R.status) ? '' : ' planned') : '')}
    ${cell('Quotes', String(quotes), quotes ? `${cleared} cleared` : '')}</div>`;
}

// Where the consulting folder is, typed in when it is not in a usual place.
function clientFolderForm(F) {
  return `<form class="client-folder" id="client-folder-form"><label class="dash-label" for="client-folder">Consulting folder</label>
    <input class="field" id="client-folder" placeholder="~/dev/consulting" value="${esc(F?.dir || F?.missing || '')}"><button class="btn btn--primary" type="submit">Use this folder</button></form>`;
}

function clientHtml(id) {
  loadClient(id);
  const D = CLIENT.id === id ? CLIENT.d : null;
  if (!D) return `<div class="dash client" data-client="${esc(id)}"><section class="card">${empty('Loading…')}</section></div>`;
  if (!D.folder?.dir) return `<div class="dash client" data-client="${esc(id)}"><section class="card client-start"><h2>Where is your consulting folder?</h2>
    <p class="dash-help">The Client tab reads the folder you keep your practice in: clients/&lt;name&gt; for each client (its dashboard.json and notes), case-studies and PIPELINE.md. ${D.folder?.missing ? `${esc(D.folder.missing)} is not on this computer.` : 'It was not in a usual place (~/dev/consulting, ~/consulting, Documents).'}</p>${clientFolderForm(D.folder)}</section></div>`;
  if (!D.found) return `<div class="dash client" data-client="${esc(id)}"><section class="card client-start"><h2>No client folder for this project yet</h2>
    <p class="dash-help">Add a folder named <span class="mono">clients/${esc(D.looked || 'name')}</span> to ${esc(D.folder.dir)} (or put this project's name in a dashboard.json's "switchboard"), and this tab fills from it. The consulting folder's CLAUDE.md says what goes in dashboard.json.</p>${clientFolderForm(D.folder)}</section></div>`;
  return `<div class="dash client" data-client="${esc(id)}">${D.fileError ? `<p class="dash-err">${esc(D.fileError)}</p>` : ''}${clientStrip(D)}<div class="dash-grid client-grid">${clientTiles(D, id)}</div></div>`;
}
function clientActions(id) {
  const D = CLIENT.id === id ? CLIENT.d : null;
  if (!D?.found) return '';
  const when = D.updatedAt ? `<span class="muted mono client-upd" title="dashboard.json last changed">${esc(ago(D.updatedAt))}</span>` : '';
  return `${when}${D.file ? cOpen(D.file, 'Edit dashboard.json', 'btn btn--ghost') : ''}${cOpen(D.folderPath, 'Open folder', 'btn btn--ghost')}`;
}

document.addEventListener('click', (e) => {
  if (page !== 'project' || projView !== 'client') return;
  const o = e.target.closest('[data-client-open]');
  if (!o) return;
  o.disabled = true;
  api(`/api/projects/${encodeURIComponent(openProject)}/client/open`, { path: o.dataset.clientOpen })
    .then(() => toast('Opened on this computer.')).catch((err) => toast(err.message, { kind: 'error' })).finally(() => { o.disabled = false; });
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'client-folder-form') return;
  e.preventDefault();
  api('/api/clients/folder', { dir: $('client-folder').value }).then(() => { toast('Consulting folder saved.'); loadClients(true); loadClient(openProject, true); })
    .catch((err) => toast(err.message, { kind: 'error' }));
});
