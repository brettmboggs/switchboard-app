// The Lights page (#lights): the Govee lights in the room (lib/govee.js), their scenes and
// their schedule (lib/lightscenes.js).
//   tiles     one for all the lights together, then one per light, glowing in its own
//             colour: on/off, brightness, whites from warm to cool, colour swatches and a
//             picker for any colour; click a light's name to rename it
//   scenes    Day, Evening, Night, Off, and looks saved from how the lights are now
//   schedule  times of day that put a scene on, each with its own switch and days
// Every change goes out at once; the answer is the lights as they now are (S.lights).
// One of the page's scripts in public/js, loaded in order by index.html; they
// share one scope, so names defined in an earlier file are usable here.
const LT = { busy: '', shown: '', hold: false, renaming: '' };
const LT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], LT_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LT_SWATCHES = [['warm white', 'Warm white', 'warm'], ['white', 'White', 'white'], ['cool white', 'Cool white', 'cool'], ['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['cyan', 'Cyan'], ['blue', 'Blue'], ['purple', 'Purple'], ['pink', 'Pink']];
// The swatches' own colours (a light's colour is data, as in lib/govee.js NAMED, not a design colour).
const LT_RGB = { red: [255, 0, 0], orange: [255, 90, 0], yellow: [255, 200, 0], green: [0, 255, 0], cyan: [0, 220, 255], blue: [0, 0, 255], purple: [140, 0, 255], pink: [255, 40, 150] };

const ltHasColor = (c) => !!(c && (c.r || c.g || c.b));
// A white's colour from its temperature, near enough to show (Tanner Helland's fit).
function ltKelvin(k) {
  const t = (k || 4000) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
  return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))));
}
const ltRgb = (b) => (ltHasColor(b.color) ? [b.color.r, b.color.g, b.color.b] : ltKelvin(b.kelvin));
const ltCss = ([r, g, b]) => `rgb(${r} ${g} ${b})`;
const ltHex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
// What a light is showing, in words.
function ltWord(b) {
  if (b.on == null) return 'not answering';
  if (!b.on) return 'off';
  if (ltHasColor(b.color)) { const hit = Object.entries(LT_RGB).find(([, v]) => v[0] === b.color.r && v[1] === b.color.g && v[2] === b.color.b); return `${b.brightness}% · ${hit ? hit[0] : 'colour'}`; }
  return `${b.brightness}% · ${b.kelvin < 3300 ? 'warm white' : b.kelvin > 5500 ? 'cool white' : 'white'}`;
}
const ltTime = (hm) => { const [h, m] = hm.split(':').map(Number); return new Date(2026, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

// The next time the schedule puts a scene on, in words.
function ltNext(list, scenes) {
  const now = new Date();
  for (let add = 0; add < 8; add++) {
    const d = new Date(now); d.setDate(now.getDate() + add);
    const hits = list.filter((e) => e.on && (!e.days?.length || e.days.includes(d.getDay())))
      .filter((e) => add > 0 || e.at > `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`).sort((a, b) => a.at.localeCompare(b.at));
    if (hits.length) { const e = hits[0], s = scenes.find((x) => x.id === e.scene); return `Next: ${s?.name || e.scene} at ${ltTime(e.at)}${add === 0 ? ' today' : add === 1 ? ' tomorrow' : ' ' + LT_DAY_NAMES[d.getDay()]}`; }
  }
  return 'Nothing scheduled';
}

function ltTile(b, all) {
  const id = all ? 'all' : b.device, rgb = ltRgb(b), dead = b.on == null;
  const white = !ltHasColor(b.color);
  const name = all ? '<span class="lt-name">All lights</span>'
    : LT.renaming === b.device ? `<input class="lt-rename" data-lt-rename="${esc(b.device)}" value="${esc(b.name)}" maxlength="40" aria-label="Name for this light">`
    : `<button class="lt-name lt-name--edit" type="button" data-lt="rename" data-d="${esc(b.device)}" title="Rename this light">${esc(b.name)}</button>`;
  return `<article class="lt-tile ${b.on ? '' : 'lt-tile--off'}" style="--lt-c: ${ltCss(rgb)}" data-d="${esc(id)}" aria-label="${esc(all ? 'All lights' : b.name)}">
    <div class="lt-top"><i class="lt-dot ${b.on ? '' : 'lt-dot--off'}"></i>${name}
      <span class="lt-st mono" ${all ? '' : `title="${esc(`${b.sku || 'Govee'} at ${b.ip}`)}"`}>${esc(all ? `${b.count} of ${b.total} on` : ltWord(b))}</span>
      <button class="lt-sw" type="button" role="switch" data-lt="power" data-d="${esc(id)}" aria-checked="${!!b.on}" ${dead && !all ? 'disabled' : ''}><span class="sr">${all ? 'All lights' : esc(b.name)} on</span></button></div>
    <label class="lt-slide"><span class="k">Brightness</span><input type="range" min="1" max="100" value="${b.brightness || 50}" data-lt-range="brightness" data-d="${esc(id)}"><span class="mono v">${b.brightness || 50}%</span></label>
    <label class="lt-slide lt-slide--k ${white ? '' : 'lt-slide--idle'}"><span class="k">White</span><input type="range" min="2000" max="6500" step="100" value="${white && b.kelvin ? b.kelvin : 4000}" data-lt-range="kelvin" data-d="${esc(id)}" aria-label="White, from warm to cool"><span class="mono v">${white && b.kelvin ? b.kelvin + 'K' : '–'}</span></label>
    <div class="lt-swatches">${LT_SWATCHES.map(([c, w, k]) => `<button class="lt-swatch ${k ? 'lt-swatch--' + k : ''}" type="button" data-lt="color" data-c="${c}" data-d="${esc(id)}" title="${w}" ${k ? '' : `style="--lt-s: ${ltCss(LT_RGB[c])}"`}><span class="sr">${w}</span></button>`).join('')}
      <label class="lt-swatch lt-pick" title="Any colour"><input type="color" value="${ltHex(ltHasColor(b.color) ? rgb : [255, 255, 255])}" data-lt-pick data-d="${esc(id)}"><span class="sr">Any colour</span></label></div>
  </article>`;
}

function ltScenes(L) {
  const last = L.last;
  return `<section class="card lt-card" aria-label="Scenes"><div class="res-head"><h3>Scenes</h3><span class="aside">${last ? esc(`${last.name}, ${last.by === 'schedule' ? 'by the schedule' : last.by === 'jarvis' ? 'by Jarvis' : 'by you'} ${since(last.at)}`) : 'one tap sets every light'}</span></div>
    <div class="lt-scenes">${L.scenes.map((s) => {
      const looks = s.all ? [s.all] : Object.values(s.lights || {});
      const dots = looks.slice(0, 4).map((o) => `<i class="lt-dot ${o.on ? '' : 'lt-dot--off'}" style="--lt-c: ${ltCss(o.color ? [o.color.r, o.color.g, o.color.b] : ltKelvin(o.kelvin))}"></i>`).join('');
      return `<span class="lt-scene ${last?.scene === s.id ? 'is-on' : ''}"><button class="lt-scene-go" type="button" data-lt="scene" data-s="${esc(s.id)}"><span class="lt-scene-dots">${dots}</span><span class="lt-scene-n">${esc(s.name)}</span></button>${s.builtIn ? '' : `<button class="lt-x" type="button" data-lt="scene-del" data-s="${esc(s.id)}" title="Delete ${esc(s.name)}"><span aria-hidden="true">×</span><span class="sr">Delete ${esc(s.name)}</span></button>`}</span>`;
    }).join('')}</div>
    <form class="lt-save" data-lt-save><label class="sr" for="lt-save-name">Name for the lights as they are now</label><input id="lt-save-name" class="input" maxlength="30" placeholder="Save the lights as they are now…" autocomplete="off"><button class="btn btn--sm" type="submit">Save</button></form>
  </section>`;
}

function ltSchedule(L) {
  const opts = (sel) => L.scenes.map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  return `<section class="card lt-card" aria-label="Schedule"><div class="res-head"><h3>Schedule</h3><span class="aside">${esc(ltNext(L.schedule, L.scenes))}</span></div>
    <div class="lt-times">${L.schedule.map((e) => `<div class="lt-time ${e.on ? '' : 'lt-time--off'}" data-id="${esc(e.id)}">
      <button class="lt-sw lt-sw--sm" type="button" role="switch" data-lt="t-on" aria-checked="${!!e.on}"><span class="sr">Run this time</span></button>
      <input class="input lt-at mono" type="time" value="${esc(e.at)}" data-lt-t="at" aria-label="Time">
      <select class="input lt-sel" data-lt-t="scene" aria-label="Scene">${opts(e.scene)}</select>
      <span class="lt-days">${LT_DAYS.map((d, i) => `<button type="button" data-lt="t-day" data-day="${i}" aria-pressed="${!e.days?.length || e.days.includes(i)}" title="${LT_DAY_NAMES[i]}">${d}</button>`).join('')}</span>
      <button class="lt-x" type="button" data-lt="t-del" title="Remove this time"><span aria-hidden="true">×</span><span class="sr">Remove this time</span></button>
    </div>`).join('') || '<p class="mon-note">No times yet.</p>'}</div>
    <div class="form-row"><button class="btn btn--sm" type="button" data-lt="t-add">Add a time</button><span class="mon-note">The Govee app can keep its own times too; whichever runs last wins.</span></div>
  </section>`;
}

function renderLights() {
  const pg = $('page'); if (!pg) return;
  const L = S?.lights || { bulbs: [], scenes: [], schedule: [] };
  const list = L.bulbs || [];
  // Leave the page alone while a slider is held or a box is being typed in.
  const act = document.activeElement;
  if (LT.shown && (LT.hold || (act && pg.contains(act) && /^(INPUT|SELECT)$/.test(act.tagName) && act.type !== 'range' && act.type !== 'color'))) return;
  const on = list.filter((b) => b.on);
  const avg = on.length ? Math.round(on.reduce((n, b) => n + b.brightness, 0) / on.length) : 50;
  const lead = on[0] || list[0] || {};
  const allTile = { device: 'all', on: on.length > 0, brightness: avg, color: lead.color, kelvin: lead.kelvin, count: on.length, total: list.length };
  const find = `<button class="btn btn--quiet btn--sm" type="button" data-lt="find" ${LT.busy ? 'disabled' : ''} title="Look for lights on the home network again">${LT.busy === 'find' ? 'Looking…' : 'Find lights'}</button>`;
  const html = !list.length
    ? `<section class="lights-page"><div class="page-head"><h1>Lights</h1></div>
        <div class="card lt-empty"><h3>Your room lights, from here and by voice</h3><p>Switchboard talks to Govee lights on your home network only: no Govee account, no cloud. In the Govee app, open each light, Settings, and turn on <b>LAN Control</b>. Then:</p>
        <div class="form-row"><button class="btn btn--primary" type="button" data-lt="find" ${LT.busy ? 'disabled' : ''}>${LT.busy === 'find' ? 'Looking…' : 'Find lights'}</button></div></div></section>`
    : `<section class="lights-page"><div class="page-head"><h1>Lights</h1><span class="aside">${esc(`${on.length} of ${list.length} on`)}</span><span class="grow"></span>${find}</div>
        <div class="lt-grid"><div class="lt-tiles">${ltTile(allTile, true)}${list.map((b) => ltTile(b, false)).join('')}</div>
        <div class="lt-side">${ltScenes(L)}${ltSchedule(L)}</div></div></section>`;
  if (html === LT.shown && pg.querySelector('.lights-page')) return;
  pg.innerHTML = html; LT.shown = html;
  const box = pg.querySelector('[data-lt-rename]'); if (box) { box.focus(); box.select(); }
}

// Send a change; the answer is the new state. Nothing is held back while it goes.
async function ltDo(path, body, ok) {
  try { const r = await api(path, body); if (r?.bulbs) S.lights = r; if (ok) toast(ok(r)); }
  catch (e) { toast(e.message, { kind: 'error' }); }
  finally { LT.shown = ''; if (page === 'lights') renderLights(); }
}
const ltWhich = (d) => (d === 'all' ? 'all' : d);
const ltSet = (d, body) => ltDo('/api/lights/set', { which: ltWhich(d), ...body });
const ltTimeSet = (id, body) => ltDo('/api/lights/schedule/set', { id, ...body });

document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-lt]');
  if (!b || !b.closest('.lights-page')) return;
  const k = b.dataset.lt, d = b.dataset.d, row = b.closest('.lt-time'), L = S.lights;
  if (k === 'find') { LT.busy = 'find'; LT.shown = ''; renderLights(); ltDo('/api/lights/find', {}, (r) => `${r.found ?? r.bulbs.length} light${(r.found ?? r.bulbs.length) === 1 ? '' : 's'} answered.`).finally(() => { LT.busy = ''; LT.shown = ''; renderLights(); }); }
  else if (k === 'power') ltSet(d, { on: b.getAttribute('aria-checked') !== 'true' });
  else if (k === 'color') ltSet(d, { color: b.dataset.c });
  else if (k === 'rename') { LT.renaming = d; LT.shown = ''; renderLights(); }
  else if (k === 'scene') ltDo('/api/lights/scene', { scene: b.dataset.s });
  else if (k === 'scene-del') { const s = L.scenes.find((x) => x.id === b.dataset.s); toast(`Delete the scene ${s?.name || ''}?${L.schedule.some((t) => t.scene === b.dataset.s) ? ' Its schedule times go too.' : ''}`, { action: { label: 'Delete', run: () => ltDo('/api/lights/scenes/delete', { id: b.dataset.s }) } }); }
  else if (k === 't-add') { const h = (new Date().getHours() + 1) % 24; ltDo('/api/lights/schedule/set', { at: `${String(h).padStart(2, '0')}:00`, scene: 'evening' }); }
  else if (k === 't-on') ltTimeSet(row.dataset.id, { on: b.getAttribute('aria-checked') !== 'true' });
  else if (k === 't-day') {
    const t = L.schedule.find((x) => x.id === row.dataset.id); if (!t) return;
    const cur = t.days?.length ? t.days : [0, 1, 2, 3, 4, 5, 6], i = Number(b.dataset.day);
    const next = cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i];
    if (!next.length) { toast('A time needs at least one day. Switch it off instead to pause it.'); return; }
    ltTimeSet(row.dataset.id, { days: next.length === 7 ? [] : next });
  }
  else if (k === 't-del') ltDo('/api/lights/schedule/delete', { id: row.dataset.id });
});
// Sliders: the number follows the drag, the change goes when it is let go.
document.addEventListener('input', (e) => {
  const r = e.target.closest?.('[data-lt-range]');
  if (r) { LT.hold = true; const v = r.parentElement.querySelector('.v'); if (v) v.textContent = r.value + (r.dataset.ltRange === 'kelvin' ? 'K' : '%'); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (!t.closest?.('.lights-page')) return;
  if (t.dataset.ltRange) { LT.hold = false; ltSet(t.dataset.d, { [t.dataset.ltRange === 'kelvin' ? 'color' : 'brightness']: t.dataset.ltRange === 'kelvin' ? t.value + 'k' : Number(t.value) }); }
  else if (t.matches('[data-lt-pick]')) ltSet(t.dataset.d, { color: t.value });
  else if (t.dataset.ltT) { const row = t.closest('.lt-time'); if (t.value) ltTimeSet(row.dataset.id, { [t.dataset.ltT]: t.value }); }
});
document.addEventListener('pointerup', () => { if (LT.hold) setTimeout(() => { LT.hold = false; }, 50); });
// Renaming: Enter or leaving the box saves, Esc puts it back.
document.addEventListener('keydown', (e) => {
  const box = e.target.closest?.('[data-lt-rename]'); if (!box) return;
  if (e.key === 'Enter') { e.preventDefault(); box.blur(); }
  if (e.key === 'Escape') { e.stopPropagation(); LT.renaming = ''; LT.shown = ''; renderLights(); }
}, true);
document.addEventListener('focusout', (e) => {
  const box = e.target.closest?.('[data-lt-rename]'); if (!box || LT.renaming !== box.dataset.ltRename) return;
  const name = box.value.trim(), old = S.lights.bulbs.find((b) => b.device === box.dataset.ltRename)?.name;
  LT.renaming = '';
  if (name && name !== old) ltDo('/api/lights/name', { device: box.dataset.ltRename, name });
  else { LT.shown = ''; setTimeout(renderLights); }
});
document.addEventListener('submit', (e) => {
  if (!e.target.matches?.('[data-lt-save]')) return;
  e.preventDefault();
  const box = e.target.querySelector('input'), name = box.value.trim();
  if (!name) { box.focus(); return; }
  box.value = ''; box.blur();
  ltDo('/api/lights/scenes/save', { name }, () => `Saved ${name}. Tap it under Scenes to put it back on.`);
});
