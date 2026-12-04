// Problem reports (lib/reports.js): the list from every computer of the
// account, a new one from Report a problem or from an error on the page, and
// marking one fixed or deleting it.
import { send, readJson } from '../http.js';
import { friendlyError } from '../friendly.js';
import { makeReport, listReports, reportDone, deleteReport } from '../reports.js';
import { deviceId, shareReports } from '../relay.js';
import { reportsTo, reportTargets, setReportsTo, sendTeamReports } from '../reportsend.js';

export async function route({ req, res, path, changed }) {
  if (path === '/api/reports') {
    if (req.method === 'GET') return send(res, 200, { ...listReports({ all: new URL(req.url, 'http://x').searchParams.get('all') === '1' }), sendTo: reportsTo(), targets: reportTargets() });
    if (req.method !== 'POST') return;
    const b = await readJson(req, 64 * 1024);
    try {
      const r = makeReport({ kind: b.kind, words: b.words, details: b.details, version: b.version, device: deviceId() });
      if (r) { shareReports(); sendTeamReports().catch(() => {}); changed(); }
      return send(res, 200, { ok: true, report: r });
    } catch (e) { return send(res, 400, { error: friendlyError(e, 'Switchboard') }); }
  }
  if (path === '/api/reports/send-to' && req.method === 'POST') {
    const b = await readJson(req, 8192);
    const list = setReportsTo(b.emails);
    sendTeamReports().catch(() => {});
    changed();
    return send(res, 200, { ok: true, sendTo: list });
  }
  const m = path.match(/^\/api\/reports\/([0-9a-f]{8,40})\/(done|open|delete)$/);
  if (!m || req.method !== 'POST') return;
  try {
    if (m[2] === 'delete') deleteReport(m[1]); else reportDone(m[1], m[2] === 'done');
    changed();
    return send(res, 200, { ok: true });
  } catch (e) { return send(res, 400, { error: friendlyError(e, 'Switchboard') }); }
}
