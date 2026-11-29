// Notes made from a session (lib/sessionnotes.js): its pages, a line jotted on
// its notes page (made if it has none), and a new notes page.
// Called by server.js for every request after its host and header checks;
// sends a response when the path is one of these, otherwise does nothing.
import { send, readJson } from '../http.js';
import { friendlyError } from '../friendly.js';
import { sessionPages, jotForSession, newSessionPage } from '../sessionnotes.js';

export async function route({ req, res, path, changed }) {
  const m = path.match(/^\/api\/terms\/([\w-]+)\/(notes|note|note-page)$/);
  if (!m) return;
  const [, id, what] = m;
  if (req.method === 'GET' && what === 'notes') return send(res, 200, sessionPages(id));
  if (req.method !== 'POST' || what === 'notes') return;
  const b = await readJson(req, 64 * 1024);
  try {
    const r = what === 'note' ? jotForSession(id, b.text, { page: b.page }) : newSessionPage(id, { title: b.title, text: b.text });
    changed();
    return send(res, 200, { ok: true, ...r });
  } catch (e) { return send(res, 400, { error: friendlyError(e, 'Switchboard') }); }
}
