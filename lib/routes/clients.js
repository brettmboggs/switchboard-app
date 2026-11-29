// A client project's consulting view (lib/consulting.js): what the Client tab
// shows, every client at a glance, the files it names (a receipt, a
// screenshot) and Open or Show in folder for its notes and repo, and where the
// consulting folder is.
// Called by server.js for every request after its host and header checks;
// sends a response when the path is one of these, otherwise does nothing.
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { clientView, clientsAll, pathFor, setFolder, folder } from '../consulting.js';
import { sendFile } from './files.js';
import { openPath, revealPath, opensAsProgram } from '../desktop.js';
import { send, readJson } from '../http.js';
import { friendlyError } from '../friendly.js';

const fail = (res, e) => send(res, e.status || 400, { error: e.status ? e.message : friendlyError(e, 'the consulting folder') });

export async function route({ req, res, path, url, changed }) {
  try {
    if (path === '/api/clients') {
      if (req.method === 'GET') return send(res, 200, clientsAll());
      return;
    }
    if (path === '/api/clients/folder') {
      if (req.method === 'GET') return send(res, 200, folder());
      if (req.method !== 'POST') return;
      const b = await readJson(req, 8 * 1024);
      const r = setFolder(b.dir);
      changed();
      return send(res, 200, r);
    }
    const m = path.match(/^\/api\/projects\/([a-z0-9-]{1,60})\/client(?:\/(file|open))?$/);
    if (!m) return;
    const [, id, part] = m;
    if (req.method === 'GET' && !part) return send(res, 200, clientView(id));
    if (req.method === 'GET' && part === 'file') {
      // Shown in the page (a picture, a PDF) or downloaded; never a file outside the consulting folder.
      const rel = url.searchParams.get('path') || '';
      if (rel.startsWith('~')) return send(res, 400, { error: 'That one opens on this computer: use Open.' });
      const full = pathFor(id, rel);
      if (statSync(full).isDirectory()) return send(res, 400, { error: 'That is a folder: use Open.' });
      return sendFile(res, full, basename(full), { view: true, download: url.searchParams.has('download') });
    }
    if (req.method === 'POST' && part === 'open') {
      const b = await readJson(req, 8 * 1024);
      const full = pathFor(id, b.path);
      const dir = statSync(full).isDirectory();
      if (b.how === 'reveal' || dir) return send(res, 200, { ok: revealPath(full, dir) });
      if (opensAsProgram(full)) return send(res, 400, { error: 'This is a program or script, and opening it would run it. Show in folder instead.' });
      return openPath(full) ? send(res, 200, { ok: true }) : send(res, 500, { error: 'This computer has no app set to open that kind of file. Show in folder, then open it from there.' });
    }
  } catch (e) { return fail(res, e); }
}
