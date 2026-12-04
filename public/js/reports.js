// Problem reports (lib/reports.js): Report a problem (the rail's Report button,
// Settings, System, or an error's toast), errors on the page reported on their
// own, and the list from every computer of the account in Settings, System.
// A report travels only between the account's own computers, encrypted.

const prVersion = () => { const v = (typeof S !== 'undefined' && S?.version) || {}; return `${v.pkg || '?'} (${v.sha || v.build || '?'}, ${v.channel || 'no channel'})`; };
const prPage = () => location.hash || '#now';
let prDetails = '';   // an error's details, carried by the next report made from its toast

function openReport(details = '') {
  prDetails = details;
  $('report-words').value = '';
  $('report-result').textContent = '';
  $('report-send').disabled = false;
  $('report-what').textContent = `Sent with it: this computer's name and system, Switchboard ${prVersion()}, the page you are on (${prPage()})${details ? ', the error that just happened' : ''}, and the server's recent warnings. It goes only to your own computers, and to anyone you picked under Problem reports in Settings, System.`;
  openDialog('report-scrim');
}

$('report-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const words = $('report-words').value.trim();
  if (!words) { $('report-result').textContent = 'Say what went wrong first.'; $('report-words').focus(); return; }
  const btn = $('report-send'); btn.disabled = true;
  $('report-result').textContent = 'Sending…';
  try {
    const details = [`Page: ${prPage()}`, `Browser: ${navigator.userAgent}`, `Screen: ${innerWidth}×${innerHeight}`, prDetails].filter(Boolean).join('\n');
    await api('/api/reports', { kind: 'person', words, details, version: prVersion() });
    closeDialog('report-scrim');
    toast(S.relay?.devices?.length > 1 ? 'Report sent to your other computers.' : 'Report saved. It goes to your other computers when one is online.');
    prDetails = '';
    renderReports();
  } catch (err) { $('report-result').textContent = err.message; btn.disabled = false; }
});

// An error on the page (actions.js, oops): reported on its own, at most once
// per error an hour (the server drops repeats).
function autoReport(details) {
  if (window.WEB) return;
  fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Switchboard': '1' }, body: JSON.stringify({ kind: 'auto', details, version: prVersion() }) }).catch(() => {});
}

// ---------- the list, in Settings, System
let prAll = false;
async function renderReports() {
  const box = $('pr-list'); if (!box || window.WEB) return;
  let data;
  try { data = await api('/api/reports' + (prAll ? '?all=1' : '')); }
  catch (err) { box.innerHTML = `<p class="muted pr-empty">${esc(err.message)}</p>`; return; }
  $('pr-all').textContent = prAll ? 'Hide fixed' : 'Show fixed too';
  // Owners of projects shared with you: this computer's reports can go to them too (off until ticked).
  const st = $('pr-sendto'), to = new Set(data.sendTo || []);
  st.hidden = !data.targets?.length;
  st.innerHTML = (data.targets || []).map((t) => `<label class="nt-check"><input type="checkbox" data-pr-to="${esc(t.email)}" ${to.has(t.email) ? 'checked' : ''}> Also send this computer's reports to ${esc(t.name)}${t.name !== t.email ? ` (${esc(t.email)})` : ''}, over your private chat</label>`).join('');
  if (!data.reports.length) { box.innerHTML = `<p class="muted pr-empty">${prAll ? 'No reports.' : 'Nothing open. Problems you report, and errors Switchboard catches, show here.'}</p>`; return; }
  box.innerHTML = data.reports.map((r) => {
    const first = r.words || (r.details.split('\n').find((l) => l.startsWith('Error:')) || r.details.split('\n')[0] || '').replace(/^Error:\s*/, '');
    const all = [`${r.kind === 'auto' ? 'Caught on its own' : 'Reported'} on ${r.deviceName || 'a computer'} (${r.os || '?'})${r.from ? `, signed in as ${r.from}` : ''}, ${new Date(r.at).toLocaleString()}`, `Switchboard ${r.version || '?'}`, r.words ? `\nWhat happened: ${r.words}` : '', r.details ? `\n${r.details}` : '', r.logs ? `\nServer log:\n${r.logs}` : ''].filter(Boolean).join('\n');
    return `<details class="pr-row${r.doneAt ? ' done' : ''}" data-pr="${esc(r.id)}">
      <summary><span class="pr-dev" title="${esc(r.from ? `From ${r.from}` : '')}">${esc(r.deviceName || '?')}</span><span class="pr-when">${esc(when(r.at))}</span><span class="pr-text" title="${esc(first)}">${esc(first || 'No words')}</span><span class="pr-kind">${r.kind === 'auto' ? 'error' : 'reported'}</span></summary>
      <div class="pr-body"><pre>${esc(all)}</pre>
        <div class="pr-acts"><button class="btn btn--quiet" type="button" data-pr-copy>Copy</button><button class="btn btn--quiet" type="button" data-pr-do="${r.doneAt ? 'open' : 'done'}">${r.doneAt ? 'Not fixed yet' : 'Mark fixed'}</button><button class="btn btn--quiet" type="button" data-pr-do="delete">Delete</button></div></div>
    </details>`;
  }).join('');
}

document.addEventListener('change', async (e) => {
  if (!e.target.matches?.('[data-pr-to]')) return;
  const emails = [...document.querySelectorAll('[data-pr-to]:checked')].map((x) => x.dataset.prTo);
  try { await api('/api/reports/send-to', { emails }); toast(emails.length ? 'Reports from this computer go there too, from now on and for the last week.' : 'Reports stay on your own computers.'); }
  catch (err) { toast(err.message, { kind: 'error' }); e.target.checked = !e.target.checked; }
});

document.addEventListener('click', async (e) => {
  if (e.target.closest('#open-report, [data-report-open]')) { openReport(); return; }
  if (e.target.closest('[data-pane="system"]')) { renderReports(); return; }
  if (e.target.closest('#pr-all')) { prAll = !prAll; renderReports(); return; }
  const row = e.target.closest('[data-pr]'); if (!row) return;
  const copy = e.target.closest('[data-pr-copy]');
  if (copy) { navigator.clipboard.writeText(row.querySelector('pre').textContent).then(() => { copy.textContent = 'Copied'; }).catch(() => { copy.textContent = 'Could not copy'; }); return; }
  const act = e.target.closest('[data-pr-do]'); if (!act) return;
  act.disabled = true;
  try { await api(`/api/reports/${row.dataset.pr}/${act.dataset.prDo}`, {}); renderReports(); }
  catch (err) { toast(err.message, { kind: 'error' }); act.disabled = false; }
});
