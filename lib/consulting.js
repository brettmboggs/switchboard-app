// A client project's consulting view (Nov 18 2026): stage, before and after
// scores, owner quotes, outcomes, money, accounts and milestones, read from the
// consulting folder the practice already keeps (a git repo of markdown), never
// copied into Switchboard. Per client:
//
//   clients/<slug>/dashboard.json   the structured facts (shape: CLIENT_SHAPE)
//   clients/<slug>/*.md             its notes (README: paid to date, retainer)
//   case-studies/<slug>.md          the write-up, linked
//   PIPELINE.md                     one table row per business: stage, next step, who, by
//   prospects/<slug>/               a prospect's folder, read the same way
//
// A Switchboard project finds its folder by name: dashboard.json's "switchboard"
// (a project's name or id), else the folder named like the project
// ("Acme Plumbing" is acme-plumbing), else the one starting with it ("Acme"
// is acme-co). A folder without dashboard.json still shows its pipeline
// row and its notes. The folder is found in the usual places, or set on the page.
import { existsSync, readFileSync, readdirSync, statSync, realpathSync } from 'node:fs';
import { join, resolve, sep, basename } from 'node:path';
import { homedir } from 'node:os';
import { getSetting, setSetting } from './db.js';
import { spaces } from './spaces.js';

export const STAGES = ['prospect', 'project', 'retainer', 'done'];
export const PUBLISH = ['not asked', 'asked', 'yes', 'no'];

// Where a consulting folder usually is. One set on the page wins when it is on this computer.
const usual = () => ['dev/consulting', 'consulting', 'Documents/consulting', 'code/consulting'].map((p) => join(homedir(), p));
const looksRight = (d) => { try { return statSync(d).isDirectory() && (existsSync(join(d, 'clients')) || existsSync(join(d, 'PIPELINE.md'))); } catch { return false; } };
export function folder() {
  const set = String(getSetting('consulting', {})?.dir || '');
  if (set && looksRight(set)) return { dir: set, set: true };
  const found = usual().find(looksRight);
  return { dir: found || null, set: false, missing: set || null };
}
export function setFolder(dir) {
  let d = String(dir || '').trim();
  if (!d) { setSetting('consulting', {}); return folder(); }
  if (d === '~' || d.startsWith('~/')) d = join(homedir(), d.slice(1));
  d = resolve(d);
  if (!looksRight(d)) {
    const e = new Error(`${d} is not a consulting folder: it has no clients folder and no PIPELINE.md. Pick the folder that holds them.`);
    e.status = 400; throw e;
  }
  setSetting('consulting', { dir: d });
  return folder();
}

export const slug = (s) => String(s || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
const dirs = (p) => { try { return readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name); } catch { return []; } };
const json = (p) => { const t = read(p); if (t == null) return null; try { return JSON.parse(t); } catch (e) { return { _error: `${basename(p)} could not be read: ${e.message.replace(/^JSON\.parse: /, '')}. Fix it in the consulting folder.` }; } };

// The client folder for a project, or null: { kind: 'clients' | 'prospects', slug, path }.
export function findFolder(sp, dir = folder().dir) {
  if (!sp || !dir) return null;
  const all = ['clients', 'prospects'].flatMap((kind) => dirs(join(dir, kind)).map((s) => ({ kind, slug: s, path: join(dir, kind, s) })));
  const want = [String(sp.id).toLowerCase(), String(sp.name).toLowerCase()];
  const named = all.find((f) => { const j = json(join(f.path, 'dashboard.json')); const w = j && !j._error ? [].concat(j.switchboard || []) : []; return w.some((x) => want.includes(String(x).toLowerCase())); });
  if (named) return named;
  const s = slug(sp.name);
  if (!s) return null;
  return all.find((f) => f.slug === s) || all.find((f) => f.slug.startsWith(s + '-')) || null;
}

// ---- PIPELINE.md: the row for this business, by its header's column names.
export function pipelineRow(text, names) {
  if (!text) return null;
  const rows = text.split('\n').filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
  const hi = rows.findIndex((r) => r.some((c) => /^business$/i.test(c)));
  if (hi < 0) return null;
  const head = rows[hi].map((c) => c.toLowerCase());
  const col = (r, k) => String(r[head.indexOf(k)] ?? '').replace(/\*\*|`/g, '');   // markdown bold and code marks, dropped
  const want = names.map(slug).filter(Boolean);
  for (const r of rows.slice(hi + 1)) {
    if (r.every((c) => /^:?-+:?$/.test(c))) continue;
    const s = slug(col(r, 'business'));
    if (!s) continue;
    if (want.some((w) => s === w || s.startsWith(w + '-') || w.startsWith(s + '-'))) {
      return { business: col(r, 'business'), angle: col(r, 'angle'), stage: col(r, 'stage'), next: col(r, 'next step'), who: col(r, 'who'), by: col(r, 'by') };
    }
  }
  return null;
}
export function stageOf(text) {
  const t = String(text || '').toLowerCase();
  if (STAGES.includes(t)) return t;
  if (/retainer/.test(t)) return 'retainer';
  if (/client|project/.test(t)) return 'project';
  if (/done|ended|past|finished|not a fit|lost/.test(t)) return 'done';
  return 'prospect';
}
// README bullets like "- Paid to date: $1,400, cash" and "- Retainer: not yet offered".
export function readmeFacts(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/^\s*[-*]\s*(Paid to date|Retainer|Repo)\s*:\s*(.+)$/gim)) out[m[1].toLowerCase().replace(/ .*/, '')] = m[2].trim();
  return out;
}

// ---- dashboard.json, cleaned: every field optional, strings cut to size, lists capped.
const str = (v, n = 400) => (v == null ? '' : String(v)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const day = (v) => { const s = str(v, 10); return /^\d{4}-\d{2}(-\d{2})?$/.test(s) ? s : ''; };
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const list = (v, n, fn) => (Array.isArray(v) ? v : []).slice(0, n).map(fn).filter(Boolean);
const val = (v) => (typeof v === 'number' ? v : v == null || v === '' ? null : str(v, 80));
const reading = (r) => (r && typeof r === 'object' ? { value: val(r.value), date: day(r.date), source: str(r.source, 200) } : r == null ? null : { value: val(r), date: '', source: '' });
const link = (x) => { const label = str(x?.label, 80), url = str(x?.url, 600), path = str(x?.path, 400); return (url && /^https?:\/\//i.test(url)) ? { label: label || url, url } : path ? { label: label || basename(path), path } : null; };

export function cleanClient(j = {}) {
  const m = j.money && typeof j.money === 'object' ? j.money : {};
  const r = m.retainer && typeof m.retainer === 'object' ? m.retainer : {};
  return {
    name: str(j.name, 120),
    stage: STAGES.includes(j.stage) ? j.stage : '',
    goLive: day(j.goLive),
    summary: str(j.summary, 600),
    updated: day(j.updated),
    open: list(j.open, 30, (x) => str(x?.what) && { what: str(x.what), who: str(x.who, 60), since: day(x.since) }),
    scores: list(j.scores, 30, (x) => str(x?.name, 120) && { name: str(x.name, 120), unit: str(x.unit, 20), better: x.better === 'down' ? 'down' : 'up', before: reading(x.before), after: reading(x.after) }),
    testimonials: list(j.testimonials, 40, (x) => str(x?.quote, 2000) && { date: day(x.date), from: str(x.from, 80), quote: str(x.quote, 2000), about: str(x.about, 300), source: str(x.source, 120), evidence: str(x.evidence, 400), publish: PUBLISH.includes(x.publish) ? x.publish : 'not asked' }),
    outcomes: list(j.outcomes, 40, (x) => str(x?.what) && { date: day(x.date), what: str(x.what), source: str(x.source, 200) }),
    money: {
      paid: list(m.paid, 40, (x) => num(x?.amount) != null && { date: day(x.date), amount: num(x.amount), what: str(x.what, 200), receipt: str(x.receipt, 400) }),
      retainer: { status: str(r.status, 40) || 'not offered', monthly: num(r.monthly), since: day(r.since), note: str(r.note, 300) },
      savings: list(m.savings, 20, (x) => num(x?.perYear) != null && { what: str(x.what, 200), perYear: num(x.perYear), source: str(x.source, 200) })
    },
    accounts: list(j.accounts, 30, (x) => str(x?.what, 80) && { what: str(x.what, 80), owner: str(x.owner, 120), note: str(x.note, 300) }),
    links: list(j.links, 30, link),
    milestones: list(j.milestones, 40, (x) => str(x?.what) && day(x.date) && { date: day(x.date), what: str(x.what) }).sort((a, b) => a.date.localeCompare(b.date))
  };
}

// The notes beside a client: its folder's markdown, its case study.
function docsOf(dir, f) {
  const out = [];
  const cs = join('case-studies', f.slug + '.md');
  if (existsSync(join(dir, cs))) out.push({ label: 'Case study', path: cs });
  for (const name of (() => { try { return readdirSync(f.path); } catch { return []; } })()) {
    if (/\.(md|pdf|txt)$/i.test(name)) out.push({ label: name.replace(/\.md$/i, ''), path: join(f.kind, f.slug, name) });
  }
  return out;
}

// Everything the Client tab shows for one project.
export function clientView(id) {
  const sp = spaces().find((s) => s.id === id);
  if (!sp) { const e = new Error('That project is gone. Reload the page.'); e.status = 404; throw e; }
  const fo = folder();
  if (!fo.dir) return { folder: fo, found: false };
  const f = findFolder(sp, fo.dir);
  if (!f) return { folder: fo, found: false, looked: slug(sp.name) };
  const raw = json(join(f.path, 'dashboard.json'));
  const data = cleanClient(raw && !raw._error ? raw : {});
  const facts = readmeFacts(read(join(f.path, 'README.md')));
  const pipe = pipelineRow(read(join(fo.dir, 'PIPELINE.md')), [data.name, sp.name, f.slug]);
  let updatedAt = null;
  try { updatedAt = statSync(join(f.path, 'dashboard.json')).mtimeMs; } catch {}
  const paid = data.money.paid.reduce((n, x) => n + x.amount, 0);
  const saves = data.money.savings.reduce((n, x) => n + x.perYear, 0);
  return {
    ...data, folder: fo, found: true, kind: f.kind, slug: f.slug, folderPath: join(f.kind, f.slug),
    file: raw ? join(f.kind, f.slug, 'dashboard.json') : null, fileError: raw?._error || null, updatedAt,
    stage: data.stage || stageOf(pipe?.stage || (f.kind === 'prospects' ? 'prospect' : 'project')),
    pipeline: pipe, readme: facts,
    totals: { paid, saves, retainer: data.money.retainer },
    docs: docsOf(fo.dir, f),
    name: data.name || pipe?.business?.replace(/\s*\([^)]*\)/g, '') || sp.name
  };
}

// Every client project at a glance (Jarvis: "how are my clients doing").
export function clientsAll() {
  const fo = folder();
  if (!fo.dir) return { folder: fo, clients: [] };
  const out = [];
  for (const sp of spaces()) {
    const f = findFolder(sp, fo.dir);
    if (!f) continue;
    try {
      const v = clientView(sp.id);
      out.push({ project: sp.id, name: v.name, stage: v.stage, goLive: v.goLive || null, next: v.pipeline?.next || null, who: v.pipeline?.who || null, by: v.pipeline?.by || null,
        open: v.open?.length || 0, paid: v.totals.paid, savesPerYear: v.totals.saves, retainer: v.totals.retainer.status, quotes: v.testimonials?.length || 0, cleared: (v.testimonials || []).filter((t) => t.publish === 'yes').length });
    } catch {}
  }
  return { folder: fo, clients: out };
}

// A path the view names (a receipt, a screenshot, a note): inside the
// consulting folder, or one of the client's own links (its repo), and nothing
// else. Returns the full path or throws.
export function pathFor(id, rel) {
  const v = clientView(id);
  if (!v.found) throw Object.assign(new Error('This project has no consulting folder.'), { status: 404 });
  const want = str(rel, 600);
  const named = new Set([v.file, v.folderPath, ...v.docs.map((d) => d.path), ...v.links.filter((l) => l.path).map((l) => l.path),
    ...v.testimonials.map((t) => t.evidence), ...v.money.paid.map((p) => p.receipt)].filter(Boolean));
  if (!named.has(want)) throw Object.assign(new Error('That file is not one this client names.'), { status: 404 });
  const home = want === '~' || want.startsWith('~/');
  const full = home ? join(homedir(), want.slice(1)) : resolve(v.folder.dir, want);
  let real;
  try { real = realpathSync(full); } catch { throw Object.assign(new Error(`${want} is not there any more. Check the consulting folder.`), { status: 404 }); }
  if (!home) {
    const root = realpathSync(v.folder.dir);
    if (!real.startsWith(root + sep)) throw Object.assign(new Error('That file is outside the consulting folder.'), { status: 404 });
  }
  return real;
}
