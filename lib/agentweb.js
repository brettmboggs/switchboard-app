// The local agent's reach onto the web (bin/localagent.mjs): reading a page
// and searching. No key and nothing paid (AGENTS.md): pages are fetched
// straight from this computer, and searches go to DuckDuckGo's plain HTML
// page, which needs no account. What the agent reads is the page's text, cut
// to what fits its memory, with a start offset to read on.
import { execFile } from 'node:child_process';
import { writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const PAGE = 14000;   // characters handed to the model at a time (about 4k tokens)

// Lookups on some networks stall once and then work (docs: flaky DNS): one retry.
async function get(url, opts = {}, tries = 2) {
  for (let i = 0; ; i++) {
    try { return await fetch(url, { redirect: 'follow', ...opts, headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.8', ...(opts.headers || {}) }, signal: AbortSignal.timeout(25000) }); }
    catch (e) { if (i + 1 >= tries) throw e; await new Promise((r) => setTimeout(r, 800)); }
  }
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", mdash: '—', ndash: '–', hellip: '…', copy: '©', reg: '®', trade: '™' };
export const unentity = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m);

// A page's HTML as plain text, with headings, list items and links kept readable.
export function htmlToText(html, base = '') {
  let h = String(html || '');
  const title = (h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  h = h.replace(/<(script|style|noscript|svg|template|iframe|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(nav|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ');
  const abs = (u) => { try { return new URL(unentity(u), base || undefined).href; } catch { return u; } };
  h = h.replace(/<a\b[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, u, t) => { const tx = t.replace(/<[^>]+>/g, '').trim(); return tx ? `[${tx}](${abs(u)})` : ''; })
    .replace(/<h([1-6])[^>]*>/gi, (m, n) => '\n\n' + '#'.repeat(Number(n)) + ' ')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<(pre)[^>]*>/gi, '\n```\n').replace(/<\/pre>/gi, '\n```\n')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|tr|table|ul|ol|blockquote|header|main|dd|dt)>/gi, '\n')
    .replace(/<t[dh][^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, '');
  const text = unentity(h).replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return (title ? `Title: ${unentity(title).trim()}\n\n` : '') + text;
}

const pdfText = (buf) => new Promise((res) => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-pdf-')), f = join(dir, 'page.pdf');
  writeFileSync(f, buf);
  execFile('pdftotext', ['-layout', f, '-'], { maxBuffer: 30e6, timeout: 30000 }, (err, out) => { rmSync(dir, { recursive: true, force: true }); res(err ? null : String(out)); });
});

// WebFetch: { url, start } -> the text from start, and where to read on.
export async function fetchPage(url, start = 0) {
  let u;
  try { u = new URL(String(url)); } catch { return { error: `That is not a web address: ${url}` }; }
  if (!/^https?:$/.test(u.protocol)) return { error: 'Only http and https pages can be read.' };
  let r;
  try { r = await get(u.href); }
  catch (e) { return { error: `Could not reach ${u.host} (${e.cause?.code || e.name}). Check the address, or try again in a moment.` }; }
  const type = r.headers.get('content-type') || '';
  const buf = Buffer.from(await r.arrayBuffer()).subarray(0, 20e6);
  let text;
  if (/pdf/i.test(type) || buf.subarray(0, 5).toString() === '%PDF-') text = await pdfText(buf) ?? 'This is a PDF and pdftotext is not installed to read it. Download it with curl and open it another way.';
  else if (/html|xml/i.test(type) || /^\s*</.test(buf.subarray(0, 200).toString())) text = htmlToText(buf.toString('utf8'), r.url);
  else if (/^(text\/|application\/(json|javascript|x-sh|yaml|toml))/i.test(type) || !buf.subarray(0, 4000).includes(0)) text = buf.toString('utf8');
  else return { status: r.status, text: `${r.url} is a ${type || 'binary'} file of ${buf.length} bytes, not text. To keep it, download it with curl -L -o <file> "${r.url}".` };
  const from = Math.max(0, Number(start) || 0), part = text.slice(from, from + PAGE), more = from + PAGE < text.length;
  return { status: r.status, url: r.url, text: `${r.status >= 400 ? `The site answered ${r.status}.\n` : ''}${part}${more ? `\n\n[${text.length - from - PAGE} more characters: read on with start ${from + PAGE}]` : ''}` };
}

// DuckDuckGo's result links go through a redirect; the real address is in uddg.
const realUrl = (href) => { try { const u = new URL(unentity(href), 'https://duckduckgo.com'); return u.searchParams.get('uddg') || u.href; } catch { return href; } };
export function parseResults(html) {
  const out = [];
  const h = String(html);
  const links = [...h.matchAll(/<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  links.forEach((m, i) => {
    const url = realUrl(m[1]);
    if (/duckduckgo\.com\/y\.js|ad_provider/.test(url)) return;   // adverts
    const after = h.slice(m.index + m[0].length, links[i + 1]?.index ?? h.length);
    const sn = after.match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/);
    out.push({ title: unentity(m[2].replace(/<[^>]+>/g, '')).trim(), url, snippet: sn ? unentity(sn[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '' });
  });
  if (!out.length) {   // the lite page: plain rows of links (href before or after the class) and snippets
    const lite = [...h.matchAll(/<a\b([^>]*class=['"]result-link['"][^>]*)>([\s\S]*?)<\/a>/g)];
    lite.forEach((m, i) => {
      const href = (m[1].match(/href=['"]([^'"]+)['"]/) || [])[1];
      if (!href) return;
      const after = h.slice(m.index + m[0].length, lite[i + 1]?.index ?? h.length);
      const sn = after.match(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/);
      out.push({ title: unentity(m[2].replace(/<[^>]+>/g, '')).trim(), url: realUrl(href), snippet: sn ? unentity(sn[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '' });
    });
  }
  return out;
}

// WebSearch: { query } -> up to 10 results as text.
export async function search(query) {
  const q = String(query || '').trim();
  if (!q) return { error: 'Say what to search for.' };
  const tries = [
    () => get('https://html.duckduckgo.com/html/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ q }).toString() }),
    () => get('https://lite.duckduckgo.com/lite/?' + new URLSearchParams({ q }))
  ];
  let why = '';
  for (const t of tries) {
    try {
      const r = await t();
      const list = parseResults(await r.text()).slice(0, 10);
      if (list.length) return { text: list.map((x, i) => `${i + 1}. ${x.title}\n   ${x.url}${x.snippet ? '\n   ' + x.snippet : ''}`).join('\n') };
      why = r.status === 200 ? 'no results' : `it answered ${r.status}`;
    } catch (e) { why = e.cause?.code || e.name; }
  }
  return { error: `The search did not work (${why}). Try other words, or read a page you know with WebFetch.` };
}
