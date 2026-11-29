// Sessions run without tmux (Windows, a Mac without it): their screen is read
// through a headless terminal, so a question such as Claude's "trust this
// folder?" shows in the Chat view as buttons and is answered with the keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-direct-'));
process.env.SWITCHBOARD_SESSIONS = 'direct';
const { startTerm, screenText, pressKeys, closeTerm } = await import('../lib/terminals.js');
const { parseMenu, keysFor } = await import('../lib/agentmenu.js');

// A stand-in for Claude Code's first question in a new folder, drawn with
// colours and cursor moves the way a real one is, answered with arrow keys.
const FAKE = `
const out = (s) => process.stdout.write(s);
let sel = 0;
const opts = ['No, exit', 'Yes, I trust this folder'];
const draw = () => {
  out('\\x1b[H\\x1b[2J\\x1b[1mAccessing workspace:\\x1b[0m\\r\\n\\r\\n');
  out(' Quick safety check: Is this a project you created or one you trust?\\r\\n\\r\\n');
  opts.forEach((o, i) => out((i === sel ? ' \\x1b[36m❯\\x1b[0m ' : '   ') + o + '\\r\\n'));
  out('\\r\\n Enter to confirm · Esc to cancel\\r\\n');
};
process.stdin.setRawMode(true); process.stdin.resume();
process.stdin.on('data', (d) => {
  const k = d.toString();
  if (k === '\\x1b[B') sel = 1; else if (k === '\\x1b[A') sel = 0;
  else if (k === '\\r') { out('\\x1b[H\\x1b[2JPICKED ' + opts[sel] + '\\r\\n'); setTimeout(() => process.exit(0), 300); return; }
  draw();
});
draw();
`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await wait(100); } return v; }

test('a question in a session without tmux is read and answered', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-direct-cwd-'));
  writeFileSync(join(dir, 'fake.cjs'), FAKE);
  const id = await startTerm({ cwd: dir, agent: 'custom', command: `"${process.execPath}" fake.cjs` });
  try {
    const menu = await until(async () => parseMenu(await screenText(id)));
    assert.ok(menu, 'the question is read off the screen');
    assert.deepEqual(menu.options.map((o) => o.label), ['No, exit', 'Yes, I trust this folder']);
    await pressKeys(id, keysFor(menu, 1));
    const after = await until(async () => /PICKED/.test(await screenText(id) || '') && await screenText(id));
    assert.match(after, /PICKED Yes, I trust this folder/);
  } finally { try { await closeTerm(id); } catch {} }
});
