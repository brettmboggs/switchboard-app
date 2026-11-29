// Govee lights on the home network, through Govee's own LAN control (switched on
// per bulb in the Govee app: the bulb, Settings, LAN Control). No cloud, no key,
// no account: Switchboard asks the bulbs directly and they answer on UDP 4002.
//   find      a scan to the group address 239.255.255.250:4001, and to every bulb
//             already known, since one lost packet is common; each answers with its id and model
//   status    devStatus to <ip>:4003; the answer (on, brightness, colour, white
//             temperature) comes back to 4002
//   set       turn / brightness / colorwc to <ip>:4003; the bulbs do not answer these
// Only answers from bulbs Switchboard found (or is finding) are read; anything else
// on 4002 is dropped. On a computer with a firewall, 4002 has to be open to the bulbs.
import dgram from 'node:dgram';
import { getSetting, setSetting } from './db.js';

const SCAN_ADDR = '239.255.255.250', SCAN_PORT = 4001, LISTEN = 4002, CMD = 4003;
const pkt = (cmd, data = {}) => Buffer.from(JSON.stringify({ msg: { cmd, data } }));

let sock = null, ready = null, finding = null;
const live = new Map();     // device id -> { on, brightness, color:{r,g,b}, kelvin, at }
const waiters = new Set();  // (ip, msg) => void, while something waits for answers

export const bulbs = () => getSetting('govee', []);   // [{ device, ip, sku, name }]
const save = (list) => setSetting('govee', list);

function open() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('message', (buf, r) => {
      let msg; try { msg = JSON.parse(buf.toString('utf8')).msg; } catch { return; }
      if (!msg || typeof msg.cmd !== 'string') return;
      const known = bulbs().find((b) => b.ip === r.address);
      if (msg.cmd === 'devStatus' && known) live.set(known.device, readStatus(msg.data));
      if (finding || known) for (const w of waiters) w(r.address, msg);
    });
    s.once('error', (e) => { ready = null; sock = null; reject(e); });
    s.bind(LISTEN, () => { sock = s; resolve(s); });
  });
  return ready;
}

export function readStatus(d = {}) {
  const c = d.color || {};
  return { on: d.onOff === 1, brightness: Number(d.brightness) || 0, color: { r: c.r | 0, g: c.g | 0, b: c.b | 0 }, kelvin: Number(d.colorTemInKelvin) || 0, at: Date.now() };
}

// Find the bulbs: three scans a few hundred ms apart, answers for three seconds.
// Keeps the names already given; a bulb that moved to a new address is updated.
export async function findBulbs() {
  const s = await open();
  const seen = new Map();
  const w = (ip, msg) => { if (msg.cmd === 'scan' && msg.data?.device) seen.set(msg.data.device, { device: msg.data.device, ip: msg.data.ip || ip, sku: msg.data.sku || '' }); };
  waiters.add(w); finding = true;
  try {
    for (let i = 0; i < 3; i++) {
      s.send(pkt('scan', { account_topic: 'reserve' }), SCAN_PORT, SCAN_ADDR);
      for (const b of bulbs()) s.send(pkt('scan', { account_topic: 'reserve' }), SCAN_PORT, b.ip);
      await sleep(600);
    }
    await sleep(1500);
  } finally { waiters.delete(w); finding = false; }
  const old = bulbs(), list = [...seen.values()].map((b, i) => ({ ...b, name: old.find((o) => o.device === b.device)?.name || `Light ${old.length + i + 1}` }));
  // Ones not heard this time stay (asleep or a lost packet), so a name is never lost.
  for (const o of old) if (!seen.has(o.device)) list.push(o);
  list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  save(list);
  await refresh();
  return { found: seen.size, bulbs: lightsState().bulbs };
}

// Ask every bulb how it is; a bulb that missed it is asked again, twice.
export async function refresh() {
  const list = bulbs(); if (!list.length) return;
  const s = await open();
  const start = Date.now();
  for (let i = 0; i < 3; i++) {
    for (const b of list) if (!(live.get(b.device)?.at > start)) s.send(pkt('devStatus'), CMD, b.ip);
    await sleep(500);
    if (list.every((b) => live.get(b.device)?.at > start)) break;
  }
}

// Change bulbs: which = 'all', a device id or name, or a list of them.
export async function setLights(which, opts = {}) {
  const list = pick(which);
  if (!list.length) throw Object.assign(new Error('Switchboard has not found any lights yet. Use Find lights first.'), { status: 404 });
  await sendLights(list.map((b) => [b, opts]));
  return lightsState();
}

// Several lights at once, each with its own change: [[bulb, {on, brightness, color, kelvin}], …].
// Every change goes out twice (UDP, no answer to these), then the bulbs are asked how they are, once.
export async function sendLights(pairs) {
  const s = await open();
  const out = pairs.map(([b, o]) => [b, lightMsgs(o)]);
  for (let round = 0; round < 2; round++) {
    for (const [b, msgs] of out) for (const m of msgs) s.send(m, CMD, b.ip);
    await sleep(150);
  }
  await sleep(300);
  await refresh();
}

function lightMsgs({ on, brightness, color, kelvin } = {}) {
  const msgs = [];
  if (on === false) return [pkt('turn', { value: 0 })];
  if (on === true || brightness != null || color || kelvin) msgs.push(pkt('turn', { value: 1 }));
  if (brightness != null) msgs.push(pkt('brightness', { value: clamp(Math.round(brightness), 1, 100) }));
  if (kelvin) msgs.push(pkt('colorwc', { color: { r: 0, g: 0, b: 0 }, colorTemInKelvin: clamp(Math.round(kelvin), 2000, 9000) }));
  else if (color) msgs.push(pkt('colorwc', { color: { r: color.r | 0, g: color.g | 0, b: color.b | 0 }, colorTemInKelvin: 0 }));
  return msgs;
}

export function renameLight(device, name) {
  const list = bulbs(), b = list.find((x) => x.device === device);
  if (!b) throw Object.assign(new Error('That light is not in Switchboard any more. Use Find lights.'), { status: 404 });
  b.name = String(name || '').trim().slice(0, 40) || b.name;
  save(list);
  return lightsState();
}

export function forgetLights() { save([]); live.clear(); return lightsState(); }

export function lightsState() {
  return { bulbs: bulbs().map((b) => ({ ...b, ...(live.get(b.device) || { on: null }) })) };
}

export const pick = (which) => {
  const list = bulbs();
  if (!which || which === 'all') return list;
  const ids = new Set([].concat(which));
  return list.filter((b) => ids.has(b.device) || ids.has(b.name));
};

// Plain words for a colour: "red", "warm white", "#ff8800", "2700k".
export const NAMED = { red: [255, 0, 0], orange: [255, 90, 0], yellow: [255, 200, 0], green: [0, 255, 0], blue: [0, 0, 255], purple: [140, 0, 255], pink: [255, 40, 150], cyan: [0, 220, 255] };
export function parseColor(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  if (/^warm( white)?$/.test(t)) return { kelvin: 2700 };
  if (/^(cool|cold|daylight)( white)?$/.test(t)) return { kelvin: 6500 };
  if (/^white$/.test(t)) return { kelvin: 4000 };
  let m;
  if ((m = /^(\d{4})\s*k$/.exec(t))) return { kelvin: Number(m[1]) };
  if ((m = /^#?([0-9a-f]{6})$/.exec(t))) { const n = parseInt(m[1], 16); return { color: { r: n >> 16, g: (n >> 8) & 255, b: n & 255 } }; }
  if (NAMED[t]) { const [r, g, b] = NAMED[t]; return { color: { r, g, b } }; }
  return null;
}

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Keep the readings fresh while lights are set up: every minute, and nothing at all otherwise.
let timer = null;
export function startLights(onChange) {
  if (timer) return;
  const tick = async () => {
    if (!bulbs().length) return;
    const before = JSON.stringify(lightsState());
    try { await refresh(); } catch { /* the next minute tries again */ }
    if (JSON.stringify(lightsState()) !== before) onChange?.();
  };
  timer = setInterval(tick, 60e3); timer.unref?.();
  setTimeout(tick, 3000).unref?.();
}
