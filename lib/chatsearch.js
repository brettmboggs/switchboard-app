// Find in a session's chat: search the whole transcript, not just what the
// Chat view has loaded, and say where each match is (the byte offset of its
// line), so the page can open the conversation right there.
//
// The index is a word list per transcript, kept in memory: every word in what
// the user said, what the agent said, its tool calls and their results, with
// the messages it appears in. It is built the first time a session is
// searched (a large transcript takes about a second), then only the lines
// added since are read. A few transcripts are kept; one unused for a quarter
// of an hour is dropped. Nothing is written to disk and nothing leaves the
// computer.
//
// Close is good enough: every word may be spelled a little wrong ("tokn
// refesh"), be another form of the word ("caching" for "cached"), or be the
// start of one ("refr"). Ranking, best first: the exact phrase; all the words,
// close together; all the words; most of them. Rare words count for more than
// common ones, and the newer of two equal matches comes first.
import { scanMessages, sizeOf } from './transcript.js';

const MAX_FILES = 3;
const IDLE_MS = 15 * 60e3;
const SLICE = 8 * 1024 * 1024;     // read this much, then let the server breathe
const WORD_MAX = 40;               // longer runs (hashes, base64) are not words
const VARIANTS = 48;               // spellings kept per query word
const indexes = new Map();         // path -> index, the most recently used last

// Lower case, accents off, the same length as what went in, so a position in
// the folded text is the same position in the original.
export function fold(s) {
  return String(s || '').replace(/[^\x00-\x7f]/g, (c) => {
    const f = c.normalize('NFD')[0].toLowerCase();
    return f.length === 1 ? f : c;
  }).toLowerCase();
}
const WORD = /[\p{L}\p{N}]+/gu;
export const words = (folded) => (folded.match(WORD) || []).filter((w) => w.length <= WORD_MAX);

// A light English stem, so "caching", "cached" and "cache" meet.
export function stem(w) {
  if (w.length <= 4) return w;
  let s = w;
  if (s.endsWith('ies') && s.length > 5) s = s.slice(0, -3) + 'y';
  else if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
  else if (/(sh|ch|x|ss|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  else if (s.endsWith('ly') && s.length > 5) s = s.slice(0, -2);
  if (/([b-df-hj-np-tv-z])\1$/.test(s) && !/(ll|ss|zz)$/.test(s)) s = s.slice(0, -1);
  if (s.endsWith('e') && s.length > 4) s = s.slice(0, -1);
  return s;
}

// Edits (insert, delete, change, swap two) between a and b, or max + 1 once past max.
export function distance(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = null, prev = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    const cur = new Array(lb + 1);
    cur[0] = i;
    let low = i;
    for (let j = 1; j <= lb; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[lb];
}

// How well word w (in the transcript) stands for q (typed): 0 for not at all.
export function closeness(q, w, qs = stem(q), ws = stem(w)) {
  if (w === q) return 1;
  if (q.length >= 4 && qs === ws) return 0.9;
  if (q.length >= 3 && w.startsWith(q)) return 0.8;
  if (q.length < 4) return 0;
  const max = q.length >= 7 ? 2 : 1;
  const d = Math.min(distance(q, w, max), distance(qs, ws, max));
  return d > max ? 0 : d === 1 ? 0.6 : 0.4;
}

// ---- the index of one transcript
function fresh(path, norm) {
  return { path, norm, done: 0, docs: [], vocab: new Map(), tools: new Map(), used: Date.now(), work: null };
}
const WHO = { user: 'You', text: 'Agent', note: 'Note' };
function add(ix, m, off) {
  let doc;
  if (m.k === 'result') {
    const tool = ix.tools.get(m.id);
    if (!tool || !m.t) return;
    doc = { off: tool.off, id: m.id, k: 'result', at: tool.at, who: tool.name, text: m.t };
  } else if (m.k === 'tool') {
    ix.tools.set(m.id, { off, at: m.at, name: m.name });
    if (ix.tools.size > 20000) ix.tools.delete(ix.tools.keys().next().value);
    doc = { off, id: m.id, k: 'tool', at: m.at, who: m.name, text: [m.sum, m.input, m.caption].filter(Boolean).join('\n') };
  } else {
    if (!m.t) return;
    doc = { off, id: m.id, k: m.k, at: m.at, who: WHO[m.k] || 'Agent', text: m.t };
  }
  const n = ix.docs.push(doc) - 1;
  for (const w of new Set(words(fold(doc.text)))) {
    let e = ix.vocab.get(w);
    if (!e) ix.vocab.set(w, e = { stem: stem(w), docs: [] });
    e.docs.push(n);
  }
}

// Read what was added since last time, a slice at a time.
async function update(ix) {
  const size = sizeOf(ix.path);
  if (size < ix.done) Object.assign(ix, fresh(ix.path, ix.norm), { used: ix.used });   // rewritten: start again
  while (ix.done < size) {
    const upto = Math.min(size, ix.done + SLICE);
    const next = scanMessages(ix.path, ix.done, (m, off) => add(ix, m, off), { norm: ix.norm, upto: upto < size ? upto : undefined });
    if (next <= ix.done) {
      if (upto >= size) break;   // only a line still being written
      // One line longer than a slice: read it whole.
      ix.done = scanMessages(ix.path, ix.done, (m, off) => add(ix, m, off), { norm: ix.norm });
      break;
    }
    ix.done = next;
    if (ix.done < size) await new Promise((r) => setImmediate(r));
  }
}

async function indexFor(path, norm) {
  let ix = indexes.get(path);
  if (ix) indexes.delete(path);
  else ix = fresh(path, norm);
  indexes.set(path, ix);
  ix.used = Date.now();
  while (indexes.size > MAX_FILES) indexes.delete(indexes.keys().next().value);
  // One reader at a time; a search arriving meanwhile waits for the same read.
  if (!ix.work) ix.work = update(ix).finally(() => { ix.work = null; });
  await ix.work;
  return ix;
}
setInterval(() => {
  for (const [p, ix] of indexes) if (Date.now() - ix.used > IDLE_MS && !ix.work) indexes.delete(p);
}, 60e3).unref?.();

// ---- searching
// What was said counts for more than tool output, since that is what is looked for.
const KIND = { user: 1.15, text: 1.1, tool: 0.85, result: 0.75, note: 0.8 };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Where the words (any of `variants`) and the whole phrase sit in folded text.
function spots(f, variants, phrase) {
  const out = [];
  if (phrase && phrase.includes(' ')) for (let i = f.indexOf(phrase); i >= 0; i = f.indexOf(phrase, i + phrase.length)) out.push([i, i + phrase.length, -1]);
  if (variants.length) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${variants.map((v) => v.w).sort((a, b) => b.length - a.length).map(escRe).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
    const tokOf = new Map(variants.map((v) => [v.w, v.t]));
    for (const m of f.matchAll(re)) out.push([m.index, m.index + m[0].length, tokOf.get(m[0])]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

function snippet(text, at, len = 180) {
  let a = Math.max(0, at - 60), b = Math.min(text.length, a + len);
  if (a > 0) { const sp = text.lastIndexOf(' ', a + 12); if (sp > a - 20 && sp >= 0) a = sp + 1; }
  if (b < text.length) { const sp = text.indexOf(' ', b - 12); if (sp > 0 && sp < b + 20) b = sp; }
  return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ').trim() + (b < text.length ? '…' : '');
}

// The best matches for q in one transcript, best first.
// { hits: [{ off, id, k, who, at, snip, marks: [[from, to]] }], total, terms }
// who: the tool's name for a tool call or its result (k tool, result).
// terms: the words (and phrase) that matched, for the page to light up.
export function searchIndex(ix, q, { limit = 40 } = {}) {
  const phrase = fold(q).replace(/\s+/g, ' ').trim();
  const toks = [...new Set(words(phrase))];
  if (!toks.length) return { hits: [], total: 0, terms: [] };
  const N = ix.docs.length || 1;
  // Each query word: the spellings in the transcript close to it, and the
  // messages they are in with how close.
  const per = toks.map((t, ti) => {
    const ts = stem(t), found = [];
    for (const [w, e] of ix.vocab) {
      const c = closeness(t, w, ts, e.stem);
      if (c) found.push({ w, c, e });
    }
    found.sort((a, b) => b.c - a.c || b.e.docs.length - a.e.docs.length);
    const best = new Map();
    for (const v of found.slice(0, VARIANTS)) for (const d of v.e.docs) if (!(best.get(d) >= v.c)) best.set(d, v.c);
    const idf = Math.max(0.15, Math.log(1 + N / (best.size + 1)));
    return { t, ti, idf, best, variants: found.slice(0, VARIANTS).map((v) => ({ w: v.w, t: ti })) };
  });
  const total = per.reduce((s, p) => s + p.idf, 0);
  const need = toks.length <= 2 ? toks.length : toks.length >= 5 ? Math.ceil(toks.length * 0.6) : toks.length - 1;
  const scored = new Map();
  for (const p of per) for (const [d, c] of p.best) {
    const s = scored.get(d) || { d, sum: 0, n: 0 };
    s.sum += c * p.idf; s.n++;
    scored.set(d, s);
  }
  let list = [...scored.values()].filter((s) => s.n >= need);
  // Nothing has all of them: settle for most.
  if (!list.length && toks.length > 1) list = [...scored.values()].filter((s) => s.n >= Math.ceil(toks.length / 2));
  for (const s of list) s.base = (s.sum / total) * (s.n === toks.length ? 1 : 0.8);
  list.sort((a, b) => b.base - a.base);
  const allVariants = per.flatMap((p) => p.variants);
  // The leading ones looked at closely: the phrase, how near the words are.
  const head = list.slice(0, 500).map((s) => {
    const doc = ix.docs[s.d], f = fold(doc.text);
    const at = spots(f, allVariants, phrase);
    let score = s.base;
    const ph = at.find((x) => x[2] === -1);
    if (ph) score += 1;
    else if (s.n > 1) {
      // The words it has, near each other: the closest run that holds one of each.
      const span = nearest(at.filter((x) => x[2] >= 0), s.n);
      score += span < 60 ? 0.35 : span < 200 ? 0.15 : 0;
    }
    score = score * (KIND[doc.k] || 1) + 0.03 * (s.d / N);
    return { s, doc, at, ph, score };
  }).sort((a, b) => b.score - a.score);
  const seen = new Set(), hits = [];
  for (const h of head) {
    if (seen.has(h.doc.id)) continue;   // a tool call and its result are one place in the chat
    seen.add(h.doc.id);
    const centre = (h.ph || h.at[0] || [0])[0];
    const snip = snippet(h.doc.text, centre);
    const sf = fold(snip);
    const marks = spots(sf, allVariants, phrase).map(([a, b]) => [a, b]);
    hits.push({ off: h.doc.off, id: h.doc.id, k: h.doc.k, who: h.doc.who, at: h.doc.at, snip, marks: merge(marks) });
    if (hits.length >= limit) break;
  }
  const terms = [...new Set(allVariants.map((v) => v.w))].slice(0, 120);
  return { hits, total: list.length, terms: phrase.includes(' ') ? [phrase, ...terms] : terms };
}
// The shortest stretch of text holding `kinds` different query words.
function nearest(at, kinds) {
  let best = Infinity;
  const count = new Map();
  for (let i = 0, j = 0; j < at.length; j++) {
    count.set(at[j][2], (count.get(at[j][2]) || 0) + 1);
    while (count.size >= kinds) {
      best = Math.min(best, at[j][0] - at[i][0]);
      const c = count.get(at[i][2]) - 1;
      if (c) count.set(at[i][2], c); else count.delete(at[i][2]);
      i++;
    }
  }
  return best;
}
function merge(r) {
  const out = [];
  for (const [a, b] of r.sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

export async function searchTranscript(path, q, { norm, limit } = {}) {
  const ix = await indexFor(path, norm);
  return { ...searchIndex(ix, q, { limit }), size: ix.done, messages: ix.docs.length };
}
