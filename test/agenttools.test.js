import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as files from '../lib/agentfiles.js';
import * as mem from '../lib/agentmemory.js';
import { plain, clip, run, workDir } from '../lib/agentshell.js';
import { htmlToText, parseResults } from '../lib/agentweb.js';
import { markdownToHtml, makeDocument } from '../lib/agentdocs.js';
import { systemPrompt, TOOLS } from '../lib/agentprompt.js';

const dir = mkdtempSync(join(tmpdir(), 'sb-agent-test-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('Read numbers lines and reads on from an offset', () => {
  writeFileSync(join(dir, 'a.txt'), 'one\ntwo\nthree\nfour');
  const r = files.read({ file_path: 'a.txt', offset: 2, limit: 2 }, dir);
  assert.match(r.text, /^\s+2\ttwo\n\s+3\tthree/);
  assert.match(r.text, /offset 4/);
  assert.match(files.read({ file_path: 'nope' }, dir).error, /no file/);
  assert.match(files.read({ file_path: '.' }, dir).text, /a\.txt/);
});

test('Edit changes text that is there once, and says why when it cannot', () => {
  writeFileSync(join(dir, 'e.js'), 'let a = 1;\nlet b = 1;\n');
  assert.match(files.edit({ file_path: 'e.js', old_string: '= 1', new_string: '= 2' }, dir).error, /2 times/);
  assert.match(files.edit({ file_path: 'e.js', old_string: 'let  a', new_string: 'x' }, dir).error, /not in/);
  assert.ok(files.edit({ file_path: 'e.js', old_string: 'let a = 1;', new_string: 'let a = 3;' }, dir).text);
  assert.equal(readFileSync(join(dir, 'e.js'), 'utf8'), 'let a = 3;\nlet b = 1;\n');
  files.edit({ file_path: 'e.js', old_string: 'let', new_string: 'const', replace_all: true }, dir);
  assert.equal(readFileSync(join(dir, 'e.js'), 'utf8'), 'const a = 3;\nconst b = 1;\n');
  assert.ok(files.edit({ file_path: 'e.js', old_string: 'a = 3', new_string: '$& $1' }, dir).text);
  assert.match(readFileSync(join(dir, 'e.js'), 'utf8'), /const \$& \$1;/);   // replacement text is taken literally
});

test('Write makes folders; Glob and Grep find things, skipping node_modules', () => {
  files.write({ file_path: 'src/deep/x.c', content: 'int main() { return 0; }\n' }, dir);
  mkdirSync(join(dir, 'node_modules/p'), { recursive: true });
  writeFileSync(join(dir, 'node_modules/p/x.c'), 'int main() {}');
  assert.equal(files.glob({ pattern: '**/*.c' }, dir).text, join('src', 'deep', 'x.c'));
  assert.equal(files.grep({ pattern: 'main\\(' }, dir).text, join('src', 'deep', 'x.c'));
  assert.match(files.grep({ pattern: 'RETURN', ignore_case: true, output_mode: 'content' }, dir).text, /x\.c:1:int main/);
  assert.equal(files.grep({ pattern: 'main', glob: '*.py' }, dir).text, 'No matches.');
  assert.match(files.grep({ pattern: '(' }, dir).error, /not a valid/);
});

test('terminal output becomes plain text; long output keeps its start and end', () => {
  assert.equal(plain('\x1b[32mok\x1b[0m\r\nprogress 10%\rprogress 100%\n'), 'ok\nprogress 100%\n');
  const c = clip('a'.repeat(5000) + 'END', 1000);
  assert.ok(c.length < 1100 && c.endsWith('END') && c.includes('cut from the middle'));
});

test('Bash runs in a terminal and a cd carries over', { skip: process.platform === 'win32' }, async () => {
  const r = await run(`cd ${dir}/src && echo hi && exit 3`, { timeoutSec: 10 });
  assert.match(r.text, /hi/);
  assert.equal(r.code, 3);
  assert.equal(workDir(), join(dir, 'src'));
  const t = await run('sleep 5', { timeoutSec: 1 });
  assert.ok(t.timedOut);
});

test('the log reads back into messages, from the latest summary, closing loose tool calls', () => {
  const lines = [
    mem.userRecord('old', '/x'), mem.assistantRecord('m', 'old answer'),
    mem.summaryRecord('did things'),
    mem.userRecord('fix it', '/home/u/p'),
    mem.assistantRecord('m', 'looking', [{ id: 'c1', name: 'Read', input: { file_path: 'a' } }]),
    mem.resultRecord('c1', 'contents'),
    mem.assistantRecord('m', '', [{ id: 'c2', name: 'Bash', input: { command: 'ls' } }])
  ].map((r) => JSON.stringify(r)).join('\n');
  const { messages, cwd } = mem.fromLog(lines);
  assert.equal(cwd, '/home/u/p');
  assert.deepEqual(messages.map((m) => m.role), ['user', 'user', 'assistant', 'tool', 'assistant', 'tool']);
  assert.ok(messages[0].content.startsWith(mem.SUMMARY_LEAD));
  assert.equal(messages[2].tool_calls[0].function.name, 'Read');
  assert.match(messages[5].content, /stopped/);
});

test('memory: old output shrinks first; the latest request stays whole when it fits', () => {
  const big = 'x'.repeat(5000);
  const msgs = [{ role: 'user', content: 'a' }, { role: 'tool', tool_call_id: '1', content: big }, ...Array(8).fill({ role: 'assistant', content: 'y' })];
  const s = mem.shrinkOld(msgs);
  assert.ok(s.saved > 3000 && s.messages[1].content.length < 1300);
  const split = mem.splitForSummary([{ role: 'user', content: 'first' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'second' }, { role: 'assistant', content: 'on it' }], 32768);
  assert.equal(split.fold.length, 2);
  assert.equal(split.keep[0].content, 'second');
});

test('web pages read as text; search results are pulled from DuckDuckGo\'s page', () => {
  const t = htmlToText('<html><head><title>Fw &amp; notes</title><style>x{}</style></head><body><nav>menu</nav><h2>Flash</h2><p>Use <a href="/doc">the doc</a>.</p><script>bad()</script><ul><li>one</li></ul></body></html>', 'https://e.com/a');
  assert.match(t, /^Title: Fw & notes/);
  assert.match(t, /## Flash/);
  assert.match(t, /\[the doc\]\(https:\/\/e\.com\/doc\)/);
  assert.doesNotMatch(t, /bad\(\)|menu/);
  const html = '<div class="result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fdocs.espressif.com%2Fx&amp;rut=1">Esptool <b>docs</b></a><a class="result__snippet" href="#">Erase the <b>flash</b> first.</a></div>';
  assert.deepEqual(parseResults(html), [{ title: 'Esptool docs', url: 'https://docs.espressif.com/x', snippet: 'Erase the flash first.' }]);
});

test('documents: Markdown becomes HTML; .md, .html and .csv are written directly', async () => {
  const h = markdownToHtml('# Title\n\nSome **bold** text.\n\n- a\n- b\n\n| k | v |\n|---|---|\n| 1 | 2 |\n\n```\ncode <x>\n```');
  assert.match(h, /<h1>Title<\/h1>/); assert.match(h, /<b>bold<\/b>/); assert.match(h, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.match(h, /<td>1<\/td><td>2<\/td>/); assert.match(h, /code &lt;x&gt;/);
  await makeDocument({ file_path: 'r.html', content: '# Hi' }, dir);
  assert.match(readFileSync(join(dir, 'r.html'), 'utf8'), /<h1>Hi<\/h1>/);
  await makeDocument({ file_path: 'rows.csv', content: JSON.stringify([{ a: 1, b: 'x,y' }]) }, dir);
  assert.equal(readFileSync(join(dir, 'rows.csv'), 'utf8'), 'a,b\n1,"x,y"\n');
  assert.match((await makeDocument({ file_path: 'x.exe', content: '' }, dir)).error, /Pick one of/);
});

test('the opening is Switchboard\'s own, with the owner\'s instructions and the folder\'s rules', () => {
  writeFileSync(join(dir, 'AGENTS.md'), 'Folder rule: be brief.');
  const p = systemPrompt({ cwd: dir, model: 'Qwen', instructions: 'These are my devices.' });
  assert.match(p, /These are my devices\./);
  assert.match(p, /Folder rule: be brief\./);
  assert.match(p, /Working folder: /);
  assert.doesNotMatch(p, /Anthropic|Claude Code/);
  assert.deepEqual(TOOLS.map((t) => t.function.name), ['Bash', 'BashOutput', 'KillShell', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'MakeDocument', 'TodoWrite', 'Note', 'SwitchboardFind', 'SwitchboardRun']);
});
