// Switchboard itself: updates and refresh.
// Called by server.js for every request after its host and header checks;
// sends a response when the path is one of these, otherwise does nothing.
import { pollGithub } from '../github.js';
import { pollGmail } from '../gmail.js';
import { updateState, checkForUpdate, applyUpdate, setChannel, appReport } from '../update.js';
import { listTerms, MODE } from '../terminals.js';
import { getSetting } from '../db.js';
import { removeParts, finishRemoval } from '../uninstall.js';
import { pollMicrosoft } from '../microsoft.js';
import { send, readJson } from '../http.js';
import { systemSnapshot, procsNow } from '../sysmon.js';
import { appDetail, endProcs, findApps } from '../procs.js';
import { pollCalendars } from '../calendar.js';
import { forget as forgetCalendarView } from '../calendarview.js';

// Automatic updates (Settings, About) are on unless turned off, on every install
// (Nov 28 2026: "updates happen everywhere"). They go in only when nothing
// is lost by the restart: no agent is working or starting, and, where sessions do
// not survive a restart (no tmux), no session is open at all. A git checkout also
// waits while it has edits of its own (server.js checks cleanTree).
export function autoUpdateOk(PREFS) {
  const pref = ({ ...PREFS, ...getSetting('prefs', {}) }).autoUpdate;
  if (pref === false) return false;
  const terms = listTerms();
  if (MODE !== 'tmux') return terms.length === 0;
  return !terms.some((t) => t.state === 'running' || t.state === 'starting');
}

export async function route({ req, res, path, url, changed, PREFS, PORT }) {
    // Settings, General, Remove Switchboard from this computer (lib/uninstall.js).
    if (req.method === 'POST' && path === '/api/remove-switchboard') {
      const body = await readJson(req), data = body.data === true;
      let r;
      try { r = await removeParts({ data, port: PORT }); }
      catch (e) { return send(res, 400, { error: e.message }); }   // already in plain words (lib/uninstall.js)
      send(res, 200, { ok: true, ...r });
      if (!r.app) finishRemoval({ data });
      return;
    }
    // The Switchboard app reports what its updater found (lib/update.js, desktop/src-tauri/src/main.rs).
    if (req.method === 'POST' && path === '/api/app/update') {
      const r = appReport(await readJson(req), { autoOk: () => autoUpdateOk(PREFS) });
      if (!r) return send(res, 404, { error: 'Not run by the Switchboard app.' });
      if (r.changed || r.install) changed();
      return send(res, 200, { check: r.check, install: r.install });
    }
    // The System monitor (lib/sysmon.js): read on request only, never on a timer.
    if (req.method === 'GET' && path === '/api/system') return send(res, 200, await systemSnapshot());
    // An app's processes in full, apps matching some words, and ending them (lib/procs.js).
    if (req.method === 'GET' && path === '/api/system/app') { await systemSnapshot(); return send(res, 200, await appDetail(String(url.searchParams.get('name') || ''), procsNow())); }
    if (req.method === 'GET' && path === '/api/system/find') { await systemSnapshot(); return send(res, 200, { apps: await findApps(url.searchParams.get('q'), procsNow()) }); }
    if (req.method === 'POST' && path === '/api/system/end') {
      const b = await readJson(req);
      await systemSnapshot();
      const targets = Array.isArray(b.targets) ? b.targets : Array.isArray(b.pids) ? b.pids : b.pid != null ? [{ pid: b.pid, start: b.start }] : [];
      if (!targets.length) return send(res, 400, { error: 'Say which process to end: its pid, from the app\'s details.' });
      const r = await endProcs({ targets, force: b.force === true, sure: b.sure === true }, procsNow());
      if (r.error) return send(res, 400, r);
      if (r.refused.length && !r.ended.length && !r.needSure.length) return send(res, 403, { ...r, error: `${r.refused[0].name} stays: ${r.refused[0].why}` });
      return send(res, 200, r);
    }
    if (req.method === 'POST' && path === '/api/update') {
      const body = await readJson(req);
      try { await applyUpdate({ force: body.force === true }); }
      catch (e) { if (e.localCommits) return send(res, 409, { error: e.message, localCommits: e.localCommits }); throw e; }
      return send(res, 200, { ok: true, restarting: true });
    }
    if (req.method === 'POST' && path === '/api/update/check') {
      await checkForUpdate();
      changed();
      return send(res, 200, updateState());
    }
    // Settings, About: Updates Stable | Latest. Moves the checkout's upstream (lib/update.js).
    if (req.method === 'POST' && path === '/api/update/channel') {
      const body = await readJson(req);
      const r = await setChannel(String(body.channel || ''));
      changed();
      return send(res, 200, { ok: true, ...r, ...updateState() });
    }

    if (req.method === 'POST' && path === '/api/refresh') {
      await Promise.all([pollGmail(), pollGithub(), pollMicrosoft(), checkForUpdate(), pollCalendars().then(() => forgetCalendarView())]);
      changed();
      return send(res, 200, { ok: true });
    }
}
