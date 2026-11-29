// Scenes and a schedule for the Govee lights (lib/govee.js), shown on the Lights page
// (public/js/lights.js).
//   scenes    four built in (Day, Evening, Night, Off) and any saved from how the lights
//             are now, which keep each light's own colour and brightness
//   schedule  times of day that put a scene on, each day or on chosen days, each with
//             its own switch; checked every 20 seconds while Switchboard runs
// The Govee app can keep its own schedules too; whichever runs last wins.
import { getSetting, setSetting } from './db.js';
import { bulbs, lightsState, sendLights } from './govee.js';

export const BUILT_IN = [
  { id: 'day', name: 'Day', all: { on: true, kelvin: 4000, brightness: 100 } },
  { id: 'evening', name: 'Evening', all: { on: true, kelvin: 2700, brightness: 70 } },
  { id: 'night', name: 'Night', all: { on: true, color: { r: 255, g: 0, b: 0 }, brightness: 40 } },
  { id: 'off', name: 'Off', all: { on: false } },
];
// Until something is set: Day at 7 and Night at 9:30, both switched off.
const FIRST_SCHEDULE = [
  { id: 'morning', at: '07:00', scene: 'day', days: [], on: false },
  { id: 'bedtime', at: '21:30', scene: 'night', days: [], on: false },
];

const saved = () => getSetting('lightScenes', []);          // [{ id, name, lights: { device: {on, brightness, color, kelvin} } }]
export const schedule = () => getSetting('lightSchedule', FIRST_SCHEDULE);
export const lastScene = () => getSetting('lightLast', null); // { scene, name, by, at }
export const scenes = () => [...BUILT_IN, ...saved()];

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const newId = (name, taken) => { const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'scene'; let id = base, n = 2; while (taken.has(id)) id = `${base}-${n++}`; return id; };

// A scene by id or name ("night", "Movie time").
export function findScene(which) {
  const t = String(which || '').trim().toLowerCase();
  return scenes().find((s) => s.id === t || s.name.toLowerCase() === t) || null;
}

export async function applyScene(which, by = 'you') {
  const s = findScene(which);
  if (!s) throw bad(`There is no scene called "${String(which).slice(0, 30)}". The scenes are ${scenes().map((x) => x.name).join(', ')}.`, 404);
  const list = bulbs();
  if (!list.length) throw bad('Switchboard has not found any lights yet. Use Find lights first.', 404);
  // A saved scene sets each light as it was; one it does not know (found later) is left alone.
  const pairs = s.all ? list.map((b) => [b, s.all]) : list.filter((b) => s.lights?.[b.device]).map((b) => [b, s.lights[b.device]]);
  await sendLights(pairs);
  setSetting('lightLast', { scene: s.id, name: s.name, by, at: Date.now() });
  return state();
}

// Save how the lights are now as a scene (a name already used is replaced).
export function saveScene(name) {
  const n = String(name || '').trim().slice(0, 30);
  if (!n) throw bad('A scene needs a name.');
  if (BUILT_IN.some((b) => b.name.toLowerCase() === n.toLowerCase())) throw bad(`${n} is one of the built-in scenes. Pick another name.`);
  const now = lightsState().bulbs.filter((b) => b.on != null);
  if (!now.length) throw bad('None of the lights answered just now, so there is nothing to save. Try again in a moment.', 503);
  const lights = Object.fromEntries(now.map((b) => [b.device, b.on ? { on: true, brightness: b.brightness, ...((b.color.r || b.color.g || b.color.b) ? { color: b.color } : { kelvin: b.kelvin || 4000 }) } : { on: false }]));
  const list = saved(), old = list.find((s) => s.name.toLowerCase() === n.toLowerCase());
  if (old) old.lights = lights;
  else list.push({ id: newId(n, new Set(scenes().map((s) => s.id))), name: n, lights });
  setSetting('lightScenes', list);
  return state();
}

export function deleteScene(id) {
  if (BUILT_IN.some((b) => b.id === id)) throw bad('The built-in scenes stay.');
  const list = saved();
  if (!list.some((s) => s.id === id)) throw bad('That scene is already gone.', 404);
  setSetting('lightScenes', list.filter((s) => s.id !== id));
  setSetting('lightSchedule', schedule().filter((e) => e.scene !== id));
  return state();
}

// Add a time, or change one: { id?, at: "21:30", scene, days: [0-6] (none = every day), on }.
export function setTime(e = {}) {
  const list = schedule();
  const old = e.id ? list.find((x) => x.id === e.id) : null;
  if (e.id && !old) throw bad('That time is not in the schedule any more.', 404);
  const next = { ...(old || { id: newId('t' + Date.now().toString(36), new Set(list.map((x) => x.id))), on: true, days: [] }) };
  if (e.at != null) { const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(e.at).trim()); if (!m) throw bad('A time looks like 21:30.'); next.at = `${m[1].padStart(2, '0')}:${m[2]}`; }
  if (e.scene != null) { const s = findScene(e.scene); if (!s) throw bad(`There is no scene called "${String(e.scene).slice(0, 30)}".`, 404); next.scene = s.id; }
  if (e.days != null) { if (!Array.isArray(e.days) || e.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw bad('Days are 0 (Sunday) to 6 (Saturday).'); next.days = [...new Set(e.days)].sort(); }
  if (typeof e.on === 'boolean') next.on = e.on;
  if (!next.at || !next.scene) throw bad('A time needs a time of day and a scene.');
  setSetting('lightSchedule', old ? list.map((x) => (x.id === old.id ? next : x)) : [...list, next].sort((a, b) => a.at.localeCompare(b.at)));
  return state();
}

export function deleteTime(id) {
  const list = schedule();
  if (!list.some((x) => x.id === id)) throw bad('That time is already gone.', 404);
  setSetting('lightSchedule', list.filter((x) => x.id !== id));
  return state();
}

// Everything the Home page shows.
export function state() {
  return { ...lightsState(), scenes: scenes().map(({ id, name, all, lights }) => ({ id, name, builtIn: !!all, ...(all ? { all } : { lights }) })), schedule: schedule(), last: lastScene() };
}

// The times due this minute (pure, for tests): entries switched on whose time is now and whose day it is.
export function due(list, d = new Date()) {
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return list.filter((e) => e.on && e.at === hm && (!e.days?.length || e.days.includes(d.getDay())));
}

let timer = null;
const fired = new Set();   // "id@YYYY-MM-DD HH:MM", so a time runs once
export function startSchedule(onChange) {
  if (timer) return;
  timer = setInterval(async () => {
    const d = new Date(), stamp = `${d.toDateString()} ${d.getHours()}:${d.getMinutes()}`;
    for (const e of due(schedule(), d)) {
      const k = `${e.id}@${stamp}`; if (fired.has(k)) continue; fired.add(k);
      try { await applyScene(e.scene, 'schedule'); onChange?.(); } catch { /* a lost light or no lights: the next time tries again */ }
    }
    for (const k of fired) if (!k.endsWith('@' + stamp)) fired.delete(k);
  }, 20e3);
  timer.unref?.();
}

