// Documents the local agent makes (bin/localagent.mjs, MakeDocument): Word,
// PDF, OpenDocument and spreadsheets, from Markdown (or HTML) the model writes.
// Markdown and HTML files are written as they are; the others go through
// LibreOffice, run hidden with a profile of its own so an open LibreOffice
// window is never disturbed. Where LibreOffice is missing, it says so and
// offers HTML, which any browser prints to PDF.
import { execFile, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, renameSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename, extname, resolve } from 'node:path';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
}

// Markdown to HTML: headings, paragraphs, lists (one level of nesting), quotes,
// code blocks, tables, rules, bold, italic, code and links. Enough for reports,
// letters and notes; anything fancier can be written as HTML directly.
export function markdownToHtml(md, title = '') {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue; }
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      const head = cells(l); i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d/.test(l), items = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
        const deep = /^\s{2,}/.test(lines[i]), text = inline(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '').replace(/^\[( |x)\]\s*/i, (m, x) => x === ' ' ? '☐ ' : '☑ '));
        if (deep && items.length) items[items.length - 1].sub.push(text); else items.push({ text, sub: [] });
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((x) => `<li>${x.text}${x.sub.length ? `<ul>${x.sub.map((s) => `<li>${s}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${tag}>`);
      continue;
    }
    if (/^>\s?/.test(l)) { const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${inline(q.join(' '))}</blockquote>`); continue; }
    if (!l.trim()) { i++; continue; }
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s+|\s*\|)/.test(lines[i])) p.push(lines[i++]);
    if (!p.length) p.push(lines[i++]);
    out.push(`<p>${p.map(inline).join('<br>')}</p>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font-family:Carlito,Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4;max-width:46em;margin:2em auto;color:#111}
h1{font-size:20pt}h2{font-size:15pt}h3{font-size:12.5pt}table{border-collapse:collapse;margin:.6em 0}
th,td{border:1px solid #999;padding:4px 8px;text-align:left}th{background:#eee}code,pre{font-family:'DejaVu Sans Mono',monospace;font-size:9.5pt}
pre{background:#f4f4f4;padding:8px;white-space:pre-wrap}blockquote{border-left:3px solid #bbb;margin-left:0;padding-left:1em;color:#444}
</style></head><body>
${out.join('\n')}
</body></html>`;
}

// LibreOffice, wherever this computer keeps it.
export function office() {
  const tries = process.platform === 'darwin' ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice', 'soffice']
    : process.platform === 'win32' ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'soffice'] : ['soffice', 'libreoffice'];
  for (const t of tries) {
    if (t.includes('/') || t.includes('\\')) { if (existsSync(t)) return t; continue; }
    try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [t], { stdio: 'ignore' }); return t; } catch {}
  }
  return null;
}

const FILTER = { docx: 'docx:MS Word 2007 XML', pdf: 'pdf:writer_pdf_Export', odt: 'odt', rtf: 'rtf', xlsx: 'xlsx:Calc MS Excel 2007 XML', ods: 'ods', pptx: 'pptx:Impress MS PowerPoint 2007 XML', odp: 'odp' };
export const FORMATS = ['docx', 'pdf', 'odt', 'rtf', 'html', 'md', 'xlsx', 'ods', 'csv'];

// Rows for a spreadsheet: CSV text as it is, or a JSON array of arrays / objects.
function toCsv(content) {
  const s = String(content || '').trim();
  let rows; try { rows = JSON.parse(s); } catch { return s; }
  if (!Array.isArray(rows)) return s;
  if (rows.length && !Array.isArray(rows[0]) && typeof rows[0] === 'object') { const keys = Object.keys(rows[0]); rows = [keys, ...rows.map((r) => keys.map((k) => r[k]))]; }
  const cell = (v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return rows.map((r) => (Array.isArray(r) ? r : [r]).map(cell).join(',')).join('\n');
}

// MakeDocument: { file_path, content } (format from the name, or given) -> what was made.
export async function makeDocument({ file_path, content, format, title }, cwd = process.cwd()) {
  if (!file_path) return { error: 'Give the document a file_path, like report.docx.' };
  const file = resolve(cwd, String(file_path));
  const fmt = String(format || extname(file).slice(1)).toLowerCase();
  if (!FORMATS.includes(fmt)) return { error: `Pick one of: ${FORMATS.join(', ')} (or a file name ending in one).` };
  mkdirSync(dirname(file), { recursive: true });
  const sheet = ['xlsx', 'ods', 'csv'].includes(fmt);
  const body = String(content ?? '');
  const html = /^\s*<(!doctype|html)/i.test(body) ? body : markdownToHtml(body, title || basename(file, extname(file)));
  if (fmt === 'md') { writeFileSync(file, body); return { file, text: `Wrote ${file}.` }; }
  if (fmt === 'html') { writeFileSync(file, html); return { file, text: `Wrote ${file}.` }; }
  if (fmt === 'csv') { writeFileSync(file, toCsv(body) + '\n'); return { file, text: `Wrote ${file}.` }; }
  const so = office();
  if (!so) return { error: `Making a .${fmt} needs LibreOffice, which is not installed. Install it (sudo apt install libreoffice on Linux, or from libreoffice.org), or make it as .html, which any browser can print to PDF.` };
  const work = mkdtempSync(join(tmpdir(), 'sb-doc-'));
  const src = join(work, basename(file, extname(file)) + (sheet ? '.csv' : '.html'));
  writeFileSync(src, sheet ? toCsv(body) : html);
  const args = [`-env:UserInstallation=file://${join(work, 'profile').replace(/\\/g, '/')}`, '--headless', '--norestore',
    sheet ? '--infilter=CSV:44,34,76,1' : '--infilter=HTML (StarWriter)',   // HTML opened as a Writer document, not a web page
    '--convert-to', FILTER[fmt], '--outdir', work, src];
  try {
    await new Promise((res, rej) => execFile(so, args, { timeout: 180e3, windowsHide: true }, (err, out, errOut) => err ? rej(new Error(String(errOut || err.message).trim().split('\n').pop())) : res()));
    const made = join(work, basename(src, extname(src)) + '.' + fmt);
    if (!existsSync(made)) throw new Error('LibreOffice did not make the file.');
    try { renameSync(made, file); } catch { copyFileSync(made, file); }
    return { file, text: `Made ${file}.` };
  } catch (e) {
    return { error: `LibreOffice could not make the ${fmt} (${e.message}). If LibreOffice is open with a dialog waiting, close it and try again.` };
  } finally { rmSync(work, { recursive: true, force: true }); }
}
