// The local agent's file tools (bin/localagent.mjs): Read, Write, Edit, Glob
// and Grep, with the same names and inputs as Claude Code's so its log reads
// in Switchboard's Chat view like a Claude session. Plain Node, so they work
// the same on Linux, macOS and Windows (no ripgrep or grep needed).
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, mkdirSync, globSync, openSync, readSync, closeSync } from 'node:fs';
import { resolve, dirname, join, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

const MAX_READ = 24000;   // characters of a file handed over at once (about 7k tokens)
const SKIP = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.cache', 'dist', 'build', '.next', 'target', '.pio', '.gradle']);
export const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

const isBinary = (f) => {
  try { const fd = openSync(f, 'r'), b = Buffer.alloc(8000), n = readSync(fd, b, 0, 8000, 0); closeSync(fd); return b.subarray(0, n).includes(0); } catch { return false; }
};
const at = (cwd, p) => resolve(cwd, String(p || '.').replace(/^~(?=$|\/)/, process.env.HOME || '~'));

// Read: numbered lines from offset (1-based), up to limit; a folder lists itself.
export function read({ file_path, offset, limit }, cwd) {
  const f = at(cwd, file_path);
  if (!existsSync(f)) return { error: `There is no file at ${f}.` };
  const st = statSync(f);
  if (st.isDirectory()) {
    const list = readdirSync(f, { withFileTypes: true }).map((d) => d.name + (d.isDirectory() ? '/' : '')).sort();
    return { text: `${f} is a folder with ${list.length} entries:\n${list.slice(0, 300).join('\n')}${list.length > 300 ? `\n… and ${list.length - 300} more` : ''}` };
  }
  if (IMAGE.test(f)) return { image: f, text: `${f}: a picture of ${st.size} bytes.` };
  if (/\.pdf$/i.test(f)) {
    try { return { text: execFileSync('pdftotext', ['-layout', f, '-'], { maxBuffer: 30e6, timeout: 30000 }).toString().slice(0, MAX_READ) }; }
    catch { return { error: `${f} is a PDF and pdftotext could not read it.` }; }
  }
  if (isBinary(f)) return { text: `${f} is a binary file (${st.size} bytes). Use a command (xxd, file, strings, binwalk) to look inside it.` };
  const lines = readFileSync(f, 'utf8').split('\n');
  const from = Math.max(1, Number(offset) || 1), want = Math.max(1, Math.min(Number(limit) || 2000, 5000));
  const out = [];
  let size = 0, last = from - 1;
  for (let i = from - 1; i < Math.min(lines.length, from - 1 + want); i++) {
    const l = `${String(i + 1).padStart(6)}\t${lines[i].length > 2000 ? lines[i].slice(0, 2000) + ' …(line cut)' : lines[i]}`;
    if (size + l.length > MAX_READ) break;
    out.push(l); size += l.length + 1; last = i + 1;
  }
  const more = last < lines.length ? `\n[lines ${last + 1} to ${lines.length} not shown: read on with offset ${last + 1}]` : '';
  return { text: (out.join('\n') || '(empty file)') + more, lines: out.length };
}

// Write: the whole file, folders made as needed.
export function write({ file_path, content }, cwd) {
  const f = at(cwd, file_path);
  if (content == null) return { error: 'Write needs content.' };
  const was = existsSync(f);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, String(content));
  return { text: `${was ? 'Replaced' : 'Made'} ${f} (${String(content).split('\n').length} lines).` };
}

// Edit: old_string, which must be there exactly once (or replace_all), becomes new_string.
export function edit({ file_path, old_string, new_string, replace_all }, cwd) {
  const f = at(cwd, file_path);
  if (!existsSync(f)) return { error: `There is no file at ${f}. Use Write to make it.` };
  if (typeof old_string !== 'string' || typeof new_string !== 'string') return { error: 'Edit needs old_string and new_string.' };
  if (old_string === new_string) return { error: 'old_string and new_string are the same; nothing to change.' };
  const text = readFileSync(f, 'utf8');
  if (old_string === '') { if (text) return { error: 'old_string is empty but the file is not: give the text to replace.' }; writeFileSync(f, new_string); return { text: `Wrote ${f}.` }; }
  const n = text.split(old_string).length - 1;
  if (!n) {
    // A near miss is almost always whitespace: say where the first line is, if it is.
    const first = old_string.split('\n').find((l) => l.trim())?.trim();
    const near = first ? text.split('\n').findIndex((l) => l.includes(first)) : -1;
    return { error: `old_string is not in ${f}${near >= 0 ? `; its first line is at line ${near + 1}, so the spaces or the lines around it differ. Read that part again and copy it exactly` : '. Read the file again and copy the text exactly'}.` };
  }
  if (n > 1 && !replace_all) return { error: `old_string is in ${f} ${n} times. Add more of the lines around it so it is there once, or set replace_all to true.` };
  const out = replace_all ? text.split(old_string).join(new_string) : text.replace(old_string, () => new_string);
  writeFileSync(f, out);
  const line = text.slice(0, text.indexOf(old_string)).split('\n').length;
  return { text: `Edited ${f}${replace_all && n > 1 ? ` (${n} places)` : ` at line ${line}`}.` };
}

// Glob: files matching a pattern under path, newest first.
export function glob({ pattern, path }, cwd) {
  const base = at(cwd, path);
  if (!pattern) return { error: 'Glob needs a pattern, like **/*.py.' };
  let found;
  try { found = globSync(String(pattern), { cwd: base, exclude: (p) => SKIP.has(String(p).split(/[\\/]/).pop()) }); }
  catch (e) { return { error: `That pattern did not work: ${e.message}` }; }
  const files = found.map((p) => join(base, p)).filter((p) => { try { return statSync(p).isFile(); } catch { return false; } })
    .map((p) => [p, statSync(p).mtimeMs]).sort((a, b) => b[1] - a[1]).map(([p]) => relative(cwd, p) || p);
  return { text: files.length ? files.slice(0, 200).join('\n') + (files.length > 200 ? `\n… and ${files.length - 200} more (narrow the pattern)` : '') : 'No files match.' };
}

// Every text file under a folder, skipping the usual heavy ones.
function* walk(dir, depth = 0) {
  if (depth > 25) return;
  let list; try { list = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const d of list) {
    const p = join(dir, d.name);
    if (d.isDirectory()) { if (!SKIP.has(d.name)) yield* walk(p, depth + 1); }
    else if (d.isFile()) yield p;
  }
}
const globToRe = (g) => new RegExp('^' + String(g).split(/[{}]/).map((part, i) => i % 2 ? `(${part.split(',').map((x) => x.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')).join('|')})` : part.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '.').replace(/\u0000/g, '.*')).join('') + '$');

// Grep: a regular expression in files. output_mode: content (lines), files_with_matches, count.
export function grep({ pattern, path, glob: only, output_mode = 'files_with_matches', ignore_case, context, head_limit }, cwd) {
  if (!pattern) return { error: 'Grep needs a pattern.' };
  let re; try { re = new RegExp(String(pattern), ignore_case ? 'i' : ''); } catch (e) { return { error: `That pattern is not a valid regular expression: ${e.message}` }; }
  const base = at(cwd, path);
  if (!existsSync(base)) return { error: `There is nothing at ${base}.` };
  const inc = only ? globToRe(String(only).includes('/') ? only : '**/' + only) : null;
  const files = statSync(base).isFile() ? [base] : walk(base);
  const limit = Math.max(1, Math.min(Number(head_limit) || 200, 1000)), ctx = Math.max(0, Math.min(Number(context) || 0, 10));
  const out = [];
  let size = 0, matched = 0, seen = 0;
  for (const f of files) {
    if (++seen > 50000) { out.push('… stopped after 50,000 files; search a narrower folder'); break; }
    const rel = relative(cwd, f) || f;
    if (inc && !inc.test(rel.split(sep).join('/')) && !inc.test(f.split(sep).join('/'))) continue;
    let st; try { st = statSync(f); } catch { continue; }
    if (st.size > 4e6 || IMAGE.test(f) || /\.(zip|gz|xz|bz2|7z|tar|bin|img|iso|so|o|a|exe|dll|class|jar|pdf|woff2?|ttf|mp[34]|mov)$/i.test(f) || isBinary(f)) continue;
    const lines = readFileSync(f, 'utf8').split('\n');
    const hits = [];
    for (let i = 0; i < lines.length; i++) if (re.test(lines[i])) hits.push(i);
    if (!hits.length) continue;
    matched++;
    if (output_mode === 'files_with_matches') out.push(rel);
    else if (output_mode === 'count') out.push(`${rel}: ${hits.length}`);
    else {
      const show = new Set();
      for (const h of hits) for (let k = Math.max(0, h - ctx); k <= Math.min(lines.length - 1, h + ctx); k++) show.add(k);
      let prev = -2;
      for (const k of [...show].sort((a, b) => a - b)) { if (ctx && prev >= 0 && k > prev + 1) out.push('--'); out.push(`${rel}:${k + 1}${hits.includes(k) ? ':' : '-'}${lines[k].slice(0, 400)}`); prev = k; }
    }
    size = out.reduce((n, l) => n + l.length, 0);
    if (out.length >= limit || size > 20000) { out.push(`… more matches not shown (${matched} files so far); narrow the search`); break; }
  }
  return { text: out.length ? out.join('\n') : 'No matches.' };
}

