// AI plans page (public/js/usagepage.js): one plan's history, habits and big
// sessions (lib/usagehist.js), and a name of the user's own for a Claude account
// (lib/claudeaccounts.js). The current windows and their forecasts come with
// the board itself (state.usage).
import { send, readJson } from '../http.js';
import { usageHistory } from '../usagehist.js';
import { nameAccount } from '../claudeaccounts.js';

export async function route({ req, res, path, url, changed }) {
  if (req.method === 'POST' && path === '/api/usage/name') {
    const b = await readJson(req);
    if (!nameAccount(String(b.provider || ''), b.name)) return send(res, 404, { error: 'Switchboard has not seen that Claude account yet. Run a Claude Code session signed in to it, then name it.' });
    changed?.();
    return send(res, 200, { ok: true });
  }
  if (req.method !== 'GET' || path !== '/api/usage') return;
  return send(res, 200, usageHistory(url.searchParams.get('provider') || null, Date.now(), { win: url.searchParams.get('win'), at: url.searchParams.get('at') }));
}
