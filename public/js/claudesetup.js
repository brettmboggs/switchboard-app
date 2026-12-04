// Claude Code on this computer (lib/claudesetup.js), on its card in Settings,
// Connections: Install runs Anthropic's installer with its progress here, and
// Why not? lists each check with what it found and what to do. Drawn into the
// card by renderDev (settings.js) through csPanel().

let CS = { open: false, data: null, checking: false, timer: null };

function csPanel() {
  if (!CS.open) return '';
  const d = CS.data, inst = d?.install;
  const steps = CS.checking && !d ? '<p class="muted">Checking…</p>'
    : (d?.steps || []).map((s) => `<li class="cs-step ${s.ok ? 'ok' : 'bad'}"><span class="cs-mark" aria-hidden="true">${s.ok ? '✓' : '✕'}</span><div><b>${esc(s.label)}</b><span class="cs-says">${esc(s.says || '')}</span>${csFix(s.fix)}</div></li>`).join('');
  const run = inst && (inst.running || inst.done) ? `<div class="cs-run">
      <p class="cs-state ${inst.running ? '' : inst.ok ? 'ok' : 'bad'}" aria-live="polite">${inst.running ? 'Installing… this takes a minute or two.' : inst.ok ? 'Installed.' : esc(inst.why || 'It did not install.')}${!inst.running && !inst.ok ? ' This was sent to your problem reports.' : ''}</p>
      <details${inst.running || !inst.ok ? ' open' : ''}><summary>What the installer said</summary><pre class="cs-log">${esc((inst.log || []).join('\n'))}</pre></details></div>` : '';
  return `<div class="cs-panel" id="cs-panel">${run}<ul class="cs-steps">${steps}</ul>
    <div class="form-row"><button class="btn btn--quiet" type="button" data-cs-check ${CS.checking ? 'disabled' : ''}>${CS.checking ? 'Checking…' : 'Check again'}</button><button class="btn btn--quiet" type="button" data-cs-close>Hide</button></div></div>`;
}
function csFix(fix) {
  const busy = CS.data?.install?.running ? 'disabled' : '';
  if (fix === 'install') return `<button class="btn" type="button" data-cs-install ${busy}>Install</button>`;
  if (fix === 'npm') return `<button class="btn" type="button" data-cs-install="npm" ${busy}>Install with npm</button>`;
  if (fix === 'git') return `<button class="btn" type="button" data-cs-git ${busy} title="Runs winget install Git.Git, agreeing to Git's licence">Install Git</button>`;
  if (fix === 'signin') return '<button class="btn" type="button" data-term-cmd="claude">Sign in</button>';
  return '';
}
function csDraw() {
  const box = $('cs-panel');
  if (box) box.outerHTML = csPanel() || '<div id="cs-panel" hidden></div>';
  else if (typeof renderDev === 'function' && SET) renderDev();
}

async function csCheck() {
  CS.open = true; CS.checking = true; csDraw();
  try { CS.data = await api('/api/claude/setup'); }
  catch (err) { CS.data = { steps: [{ ok: false, label: 'The check did not run', says: err.message }] }; }
  CS.checking = false; csDraw();
}

async function csInstall(path, body) {
  CS.open = true;
  try {
    const inst = await api(path, body);
    CS.data = { ...(CS.data || { steps: [] }), install: inst };
    csDraw(); csPoll();
  } catch (err) { toast(err.message, { kind: 'error' }); }
}
function csPoll() {
  clearTimeout(CS.timer);
  CS.timer = setTimeout(async () => {
    try {
      const inst = await api('/api/claude/install');
      CS.data = { ...(CS.data || { steps: [] }), install: inst };
      if (inst.running) { csDraw(); csPoll(); return; }
      // Done: check again, and read the agents again so the card and New session know.
      SET = await api('/api/settings'); renderDev();
      await csCheck();
      CS.data.install = inst; csDraw();
      if (inst.ok) toast('Claude Code is installed.');
    } catch { csPoll(); }
  }, 1500);
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-cs-check]')) { csCheck(); return; }
  if (e.target.closest('[data-cs-close]')) { CS.open = false; csDraw(); return; }
  const inst = e.target.closest('[data-cs-install]');
  if (inst) { csInstall('/api/claude/install', { via: inst.dataset.csInstall === 'npm' ? 'npm' : 'native' }); return; }
  if (e.target.closest('[data-cs-git]')) { csInstall('/api/claude/install-git', {}); return; }
});
