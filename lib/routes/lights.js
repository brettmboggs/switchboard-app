// Lights: Govee bulbs on the home network (lib/govee.js), their scenes and schedule
// (lib/lightscenes.js). The Lights page shows them (public/js/lights.js); Jarvis uses the same routes.
// Every answer is the whole lights state: the lights, scenes, schedule and the last scene put on.
import { send, readJson } from '../http.js';
import { findBulbs, setLights, renameLight, forgetLights, refresh, parseColor } from '../govee.js';
import { friendlyError } from '../friendly.js';
import { state, applyScene, saveScene, deleteScene, setTime, deleteTime } from '../lightscenes.js';

export async function route({ req, res, path, changed }) {
  if (!path.startsWith('/api/lights')) return;
  try {
    if (req.method === 'GET' && path === '/api/lights') { await refresh(); return send(res, 200, state()); }
    if (req.method !== 'POST') return;
    const b = await readJson(req);
    let out;
    if (path === '/api/lights/find') {
      out = await findBulbs();
      if (!out.found && !out.bulbs.length) return send(res, 404, { error: 'No Govee lights answered. In the Govee app, open each light, Settings, and turn on LAN Control; then try again. If this computer has a firewall, it has to let the lights answer on port 4002.' });
    } else if (path === '/api/lights/set') {
      const words = b.color != null ? parseColor(b.color) : null;
      if (b.color != null && !words) return send(res, 400, { error: `Switchboard does not know the colour "${String(b.color).slice(0, 30)}". Try red, warm white, white, cool white, blue, or a code like #ff8800.` });
      const brightness = b.brightness == null ? null : Number(b.brightness);
      if (brightness != null && !(brightness >= 1 && brightness <= 100)) return send(res, 400, { error: 'Brightness goes from 1 to 100.' });
      out = await setLights(b.which || 'all', { on: typeof b.on === 'boolean' ? b.on : undefined, brightness, ...(words || {}) });
    } else if (path === '/api/lights/name') {
      out = renameLight(String(b.device || ''), b.name);
    } else if (path === '/api/lights/forget') {
      out = forgetLights();
    } else if (path === '/api/lights/scene') {
      out = await applyScene(b.scene, b.by === 'jarvis' ? 'jarvis' : 'you');
    } else if (path === '/api/lights/scenes/save') {
      out = saveScene(b.name);
    } else if (path === '/api/lights/scenes/delete') {
      out = deleteScene(String(b.id || ''));
    } else if (path === '/api/lights/schedule/set') {
      out = setTime(b);
    } else if (path === '/api/lights/schedule/delete') {
      out = deleteTime(String(b.id || ''));
    } else return;
    if (!out.scenes) out = { ...state(), ...(out.found != null ? { found: out.found } : {}) };
    changed?.();
    return send(res, 200, out);
  } catch (e) {
    return send(res, e.status || 502, { error: e.status ? e.message : friendlyError(e, 'the lights') });
  }
}
