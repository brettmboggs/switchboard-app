#!/usr/bin/env node
// The local agent (Nov 15 2026): Switchboard's own model, with tools, as a
// Sessions session (New session, Agent: Local AI (Switchboard)).
//
//   node bin/localagent.mjs --server http://127.0.0.1:4747/api/ai --model "Qwen…" --log <file> --term <id>
//
// The owner asked for their local model to "do everything my claude can" without
// Claude Code's rules, which blocked their work on their own devices: so this is
// Switchboard's own harness, with its own short instructions and his from
// Settings (lib/agentprompt.js). It runs commands in a real terminal
// (lib/agentshell.js), reads, writes, edits and searches files
// (lib/agentfiles.js), searches and reads the web (lib/agentweb.js), makes
// documents (lib/agentdocs.js) and does anything Switchboard can
// (lib/jarvisapi.js). Risky steps wait for a yes (lib/agentrisk.js); the
// question is drawn the way Claude Code draws its own, so the Chat view shows
// it as buttons. It tells Switchboard when it is working, asking or done
// (/api/ai/agent/state), and keeps its log in Claude's transcript shape
// (lib/agentmemory.js), so the Chat view and past chats read it as they read
// Claude. The model is on this computer; the web tools are the only reach out.
//
// Keys: Enter sends; Shift+Enter (Ctrl+J) is a new line; Esc or Ctrl+C stops
// the agent; while a command runs, keys go to it (type a sudo password there);
// Ctrl+C on an empty line, or Ctrl+D, ends. A message typed while it works
// waits and goes when it is done.
import { appendFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { TOOLS, systemPrompt } from '../lib/agentprompt.js';
import { commandRisk, fileRisk, KIND_WORDS } from '../lib/agentrisk.js';
import * as sh from '../lib/agentshell.js';
import * as files from '../lib/agentfiles.js';
import { fetchPage, search } from '../lib/agentweb.js';
import { makeDocument } from '../lib/agentdocs.js';
import { findActions, describe, runAction } from '../lib/jarvisapi.js';
import { ACTIONS } from '../lib/jarvisactions.js';
import * as mem from '../lib/agentmemory.js';
import * as use from '../lib/agentusage.js';
import * as rec from '../lib/agentrecover.js';

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const SERVER = arg('server') || '', MODEL = arg('model') || 'the local model', LOG = arg('log'), TERM = arg('term');
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/api\/ai$/.test(SERVER)) { console.error('Usage: localagent.mjs --server http://127.0.0.1:<port>/api/ai --model <name> --log <file> [--term <id>]'); process.exit(2); }
const SB = SERVER.replace(/\/api\/ai$/, '');
const HEADERS = { 'Content-Type': 'application/json', 'X-Switchboard': '1' };   // Switchboard takes a POST only with this
const MAX_STEPS = 2000;   // hours of work; a loop is caught sooner by the repeat check

// ---- the screen
const out = (s) => process.stdout.write(s);
const nl = (s) => String(s).replace(/\r?\n/g, '\r\n');
const DIM = '\x1b[2m', BOLD = '\x1b[1m', RESET = '\x1b[0m', GREY = '\x1b[90m', CYAN = '\x1b[36m', ORANGE = '\x1b[38;5;202m', RED = '\x1b[31m', GREEN = '\x1b[32m';
const width = () => Math.max(40, process.stdout.columns || 100);
const oneLine = (s, n = width() - 12) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// A status line while the model reads and thinks, cleared by the first thing it says.
let spin = null;
function spinner(what) {
  stopSpinner();
  const t0 = Date.now(), frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  let i = 0;
  const draw = () => out(`\r\x1b[2K${CYAN}${frames[i++ % frames.length]}${RESET} ${GREY}${oneLine(`${what} ${Math.round((Date.now() - t0) / 1000)}s · memory ${use.k(memUsed())} / ${use.k(ctx)} (${Math.round(memUsed() / ctx * 100)}%) · Esc to stop`, width() - 3)}${RESET}`);
  draw();
  spin = setInterval(draw, 120);
}
function stopSpinner() { if (spin) { clearInterval(spin); spin = null; out('\r\x1b[2K'); } }

// ---- Switchboard: where it is, and the state Sessions shows
let lastState = 'idle';
async function report(state) {
  lastState = state;
  if (!TERM) return;
  const usage = { used: memUsed(), ctx, writeTps: Math.round(lastStep?.writeTps || 0), model: MODEL };
  try { await fetch(SB + '/api/ai/agent/state', { method: 'POST', headers: HEADERS, body: JSON.stringify({ term: TERM, state, usage }), signal: AbortSignal.timeout(2000) }); } catch {}
}
async function engineInfo() {
  try { const r = await fetch(SB + '/api/ai', { signal: AbortSignal.timeout(8000) }); if (r.ok) return await r.json(); } catch {}
  return null;
}
const sbApi = async (path, body) => {
  const r = await fetch(SB + path, body === undefined ? { signal: AbortSignal.timeout(60000) } : { method: 'POST', headers: HEADERS, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Switchboard answered ${r.status}.`);
  return data;
};

// ---- the conversation
let history = [];          // chat messages, without the system one
let ctx = 32768, vision = false, instructions = '', calib = 1;
// What the meter shows (lib/agentusage.js): the last step's timings, the session's totals, the card.
let lastStep = null, card = null;
const totals = use.emptyTotals();
const memUsed = () => Math.round(mem.tokensOf([system(), ...history]) * calib + 2600);   // + the tools' descriptions
const noteStep = (r) => { if (!r.usage && !r.timings) return; lastStep = use.stepFrom(r.usage, r.timings); use.addStep(totals, lastStep); };
function log(rec) { if (!LOG) return; try { mkdirSync(dirname(LOG), { recursive: true }); appendFileSync(LOG, JSON.stringify(rec) + '\n'); } catch {} }
// What every handoff carries word for word: requests, to-dos, notes (lib/agentmemory.js).
let pins = { requests: [], todos: [], notes: [], handoffs: 0 };
if (LOG && existsSync(LOG)) {
  const logText = readFileSync(LOG, 'utf8');
  pins = mem.pinsFromLog(logText);
  const r = mem.fromLog(logText);
  history = mem.shrinkOld(r.messages).messages;   // the log keeps output whole; memory never did
  if (r.cwd) sh.setWorkDir(r.cwd);
}
const system = () => ({ role: 'system', content: systemPrompt({ cwd: sh.workDir(), model: MODEL, instructions, vision }) });

// ---- the model
let abort = null, stopped = false;
async function ready() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(SERVER + '/v1/models', { signal: AbortSignal.timeout(2500) }); if (r.ok) return (await r.json()).loaded !== false ? 'loaded' : 'cold'; } catch {}
    if (i === 0) out(`${GREY}Waiting for Switchboard…${RESET}\r\n`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}
// Qwen sometimes writes a tool call as text when the engine does not pick it up: read it from there.
function callsInText(text) {
  const calls = [];
  const clean = text.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (m, body) => {
    try { const j = JSON.parse(body); if (j.name) { calls.push({ id: 'call_' + Math.random().toString(36).slice(2, 10), name: j.name, args: typeof j.arguments === 'string' ? j.arguments : JSON.stringify(j.arguments || {}) }); return ''; } } catch {}
    return m;
  });
  return { calls, clean };
}
async function callModel(messages, { think = false, tools = true, show = true } = {}) {
  abort = new AbortController();
  const body = {
    messages, stream: true, stream_options: { include_usage: true }, max_tokens: 8192,
    chat_template_kwargs: { enable_thinking: think }, ...(think ? { temperature: 0.6, top_p: 0.95, top_k: 20 } : { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 0.5 }),
    ...(tools ? { tools: TOOLS } : {})
  };
  let text = '', thinking = false, usage = null, timings = null, said = false;
  const calls = [];
  // The watchdog: a model silent too long has stalled, and the call is asked again.
  let heard = Date.now(), first = true, stalled = false;
  const dog = setInterval(() => { if (Date.now() - heard > (first ? rec.STALL_FIRST_MS : rec.STALL_MS)) { stalled = true; abort.abort(); } }, 5000);
  try {
    const r = await fetch(SERVER + '/v1/chat/completions', { method: 'POST', headers: HEADERS, body: JSON.stringify(body), signal: abort.signal });
    if (!r.ok) { clearInterval(dog); stopSpinner(); const t = await r.text().catch(() => ''); let e = ''; try { e = JSON.parse(t).error; } catch {} return { error: String(e || `The model answered ${r.status}.`), status: r.status, full: /memory|longer|context|exceed/i.test(String(e || t)) }; }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      heard = Date.now(); first = false;
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let at;
      while ((at = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, at).trim(); buf = buf.slice(at + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        let j; try { j = JSON.parse(data); } catch { continue; }
        if (j.usage) usage = j.usage;
        if (j.timings) timings = j.timings;
        const d = j.choices?.[0]?.delta || {};
        const th = d.reasoning_content || d.reasoning || '';
        if (th && show) { stopSpinner(); if (!thinking) { out(GREY + DIM); thinking = true; } out(nl(th)); }
        if (d.content) {
          text += d.content;
          if (show && !/<tool_call>/.test(text)) { stopSpinner(); if (thinking) { out(RESET + '\r\n'); thinking = false; } if (!said) { said = true; out('\r\n'); } out(nl(d.content)); }
        }
        for (const t of d.tool_calls || []) {
          const k = t.index ?? calls.length;
          calls[k] ||= { id: t.id || 'call_' + Math.random().toString(36).slice(2, 10), name: '', args: '' };
          if (t.id) calls[k].id = t.id;
          if (t.function?.name) calls[k].name += t.function.name;
          if (t.function?.arguments) calls[k].args += t.function.arguments;
        }
      }
    }
  } catch (e) {
    clearInterval(dog);
    stopSpinner();
    if (thinking) out(RESET);
    if (stalled && !stopped) return { error: `The model went quiet for ${Math.round((Date.now() - heard) / 60e3)} minutes`, stalled: true };
    if (e.name === 'AbortError') return { text, calls: [], aborted: true, usage, timings };
    return { error: `Could not reach the model (${e.cause?.code || e.message}).` };
  }
  clearInterval(dog);
  stopSpinner();
  // A stream that ended with nothing at all was cut, not answered.
  if (!text && !calls.length && !usage) return { error: 'The model stopped answering part way' };
  if (thinking) out(RESET + '\r\n');
  const found = callsInText(text);
  if (found.calls.length) { calls.push(...found.calls); text = found.clean; }
  text = text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  if (said) out('\r\n');
  return { text, calls: calls.filter((c) => c && c.name), usage, timings };
}

// Ask the model, and keep asking through hiccups (the model reloading,
// Switchboard restarting, a dropped or stalled connection) for as long as it
// takes, waiting longer each time (lib/agentrecover.js). Esc stops the waiting.
// Gives back the answer, or an error that asking again will not mend.
const nap = async (sec) => { for (let i = 0; i < sec * 10 && !stopped; i++) await new Promise((r) => setTimeout(r, 100)); };
async function askModel(messages, opts = {}, label = 'Working') {
  const since = Date.now();
  let bad = 0;
  for (let n = 0; ; n++) {
    if (opts.spin !== false) spinner(label);
    const r = await callModel(messages, opts);
    if (!r.error || stopped) return r;
    const k = rec.kind(r);
    if (k === 'full' || k === 'fatal') return r;
    if (k === 'bad' && ++bad >= 3) return r;
    if (Date.now() - since > rec.GIVE_UP_MIN * 60e3) return { ...r, error: `${r.error}. Tried for ${rec.GIVE_UP_MIN} minutes; check Settings, Connections, Local AI models, then say "carry on"` };
    const wait = rec.waitFor(n);
    out(`\r\n${GREY}${r.error.replace(/\.$/, '')}. Trying again in ${wait} s (try ${n + 2}; Esc stops)…${RESET}\r\n`);
    report('running');
    await nap(wait);
    if (stopped) return { aborted: true, text: '', calls: [] };
  }
}

// ---- memory: keep the conversation inside the model's context
let grewOnce = false;
// More memory: the model loads again at the next size (lib/engine.js grow), slower while it lasts.
async function growMemory(to) {
  if (!to) { out(`${GREY}It already has the most memory it can have (${use.k(ctx)}).${RESET}\r\n`); return false; }
  out(`\r\n${GREY}Giving it more memory: loading the model again at ${use.k(to)} (about a minute)…${RESET}\r\n`);
  spinner('Reloading the model');
  try {
    const r = await fetch(SB + '/api/ai/grow', { method: 'POST', headers: HEADERS, body: JSON.stringify({ ctx: to }), signal: AbortSignal.timeout(300000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Switchboard answered ${r.status}`);
    ctx = d.running?.ctx || ctx; card = d.card || card;
  } catch (e) { stopSpinner(); out(`${GREY}${e.message} Summarizing instead.${RESET}\r\n`); return false; }
  stopSpinner();
  grewOnce = true;
  out(`${GREY}Memory is now ${use.k(ctx)} (it goes back to the usual size once the model unloads). Carrying on.${RESET}\r\n`);
  return ctx >= to;
}

// ---- memory: keep the conversation inside the model's context. Near full:
// shorten old output; then, if it can grow, ask (or after 2 minutes alone, grow
// once); then hand off: the model writes a note building on the last one, and
// the user's requests, the to-do list and its notes go with it word for word.
async function fitMemory(force = false) {
  if (!force && memUsed() < use.summaryAt(ctx)) return;
  const s = mem.shrinkOld(history);
  if (s.saved) history = s.messages;
  if (!force && memUsed() < use.summaryAt(ctx)) return;
  if (!force) {
    const next = rec.nextSize(ctx);
    if (next) {
      const pick = await choose('Memory is nearly full', [`It holds ${use.k(memUsed())} of ${use.k(ctx)} tokens. It can summarize the earlier conversation and carry on,`, `or load the model again with ${use.k(next)} of memory (about a minute; it writes slower until it unloads).`],
        ['Summarize and keep going', `Give it more memory (${use.k(next)}, slower)`, 'Both: more memory, and summarize'], { fallback: grewOnce ? 0 : 1, waitSec: 120, esc: 0 });
      if (stopped) return;
      if (pick > 0) {
        const grew = await growMemory(next);
        if (grew && pick === 1 && memUsed() < use.summaryAt(ctx)) return;
      }
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    // Pass one keeps the latest request and its work when they fit in a third of memory; later passes fold more in.
    const { fold, keep } = mem.splitForSummary(history, [ctx, ctx / 2, 0][pass]);
    if (!fold.length) return;
    if (!pass) out(`\r\n${GREY}${force ? 'Handing off: summarizing the conversation so far…' : 'Memory nearly full: handing off to a summary to carry on…'}${RESET}\r\n`);
    const r = await askModel([{ role: 'system', content: 'You write precise handoff notes for an agent carrying on a job.' }, { role: 'user', content: mem.asTranscript(fold, Math.floor(ctx * 1.6)) + '\n\n' + mem.SUMMARY_ASK }], { tools: false, show: false }, 'Summarizing');
    stopSpinner();
    noteStep(r);
    if (r.aborted) return;
    if (r.error || !r.text) {
      // No note: keep the latest request and its work, plus the pinned parts, which always fit.
      out(`${GREY}Could not summarize (${r.error || 'no answer'}); carrying on from your requests, the to-do list and its notes.${RESET}\r\n`);
      const lastAsk = history.findLastIndex((m) => m.role === 'user');
      history = [{ role: 'user', content: mem.handoffText('(No summary could be written; carry on from the requests, to-do list and notes below, and look again at the files as needed.)', pins, Math.floor(ctx * 0.4)) },
        ...(keep.length ? keep : lastAsk > 0 ? mem.shrinkOld(history.slice(lastAsk), 4, 600).messages : [])];
      return;
    }
    pins.handoffs++;
    const text = mem.handoffText(r.text, pins, Math.floor(ctx * 0.4));
    const note = `Handed off memory (${mem.ordinal(pins.handoffs)} time): kept ${pins.requests.length} request${pins.requests.length === 1 ? '' : 's'} word for word, ${pins.todos.length} to-do${pins.todos.length === 1 ? '' : 's'} and ${pins.notes.length} note${pins.notes.length === 1 ? '' : 's'}`;
    log(mem.summaryRecord(text, note));
    history = [{ role: 'user', content: text }, ...(keep.length ? keep : [{ role: 'user', content: 'Carry on with the work from where the handoff note leaves off.' }])];
    totals.summaries++;
    out(`${GREY}${note}. Memory now ${use.k(memUsed())} of ${use.k(ctx)}.${RESET}\r\n`);
    if (memUsed() < use.summaryAt(ctx) * 0.8) return;
  }
}

// ---- asking for a yes, drawn like Claude Code's own question (lib/agentmenu.js reads it)
let menu = null;   // { choice, options, resolve }
const allowed = new Set();
// A question with its own choices; waitSec: no answer by then picks fallback, so a job left alone never stalls.
function choose(title, lines, options, { fallback = 0, waitSec = 0, esc = 0 } = {}) {
  stopSpinner();
  report('waiting');
  out(`\r\n${ORANGE}${'─'.repeat(Math.min(width() - 2, 72))}${RESET}\r\n ${BOLD}${title}${RESET}\r\n${lines.map((l) => '   ' + l).join('\r\n')}\r\n${waitSec ? ` ${GREY}No answer in ${Math.round(waitSec / 60)} minutes picks ${fallback + 1}.${RESET}\r\n` : ''}`);
  return new Promise((res) => {
    menu = { choice: fallback, options, resolve: res, esc };
    if (waitSec) menu.timer = setTimeout(() => { if (menu?.resolve === res) answer(fallback); }, waitSec * 1000);
    drawMenu(true);
  });
}
function ask(title, detail, why, kind) {
  if (allowed.has(kind)) return Promise.resolve('yes');
  stopSpinner();
  report('waiting');
  const options = ['Yes', `Yes, and don't ask again for ${KIND_WORDS[kind] || kind} this session`, 'No, and tell it what to do instead'];
  const lines = String(detail).split('\n');
  const shown = lines.slice(0, 10).map((l) => '   ' + (l.length > width() - 5 ? l.slice(0, width() - 6) + '…' : l));
  if (lines.length > 10) shown.push(`   … ${lines.length - 10} more lines`);
  out(`\r\n${ORANGE}${'─'.repeat(Math.min(width() - 2, 72))}${RESET}\r\n ${BOLD}${title}${RESET}\r\n${shown.join('\r\n')}\r\n ${ORANGE}Asks first:${RESET} it ${why}.\r\n Do you want to proceed?\r\n`);
  return new Promise((res) => {
    menu = { choice: 0, options, resolve: (i) => res(i === 0 ? 'yes' : i === 1 ? 'always' : 'no'), esc: 2 };
    drawMenu(true);
  });
}
function drawMenu(first = false) {
  if (!first) out(`\x1b[${menu.options.length + 1}A`);
  menu.options.forEach((o, i) => out(`\r\x1b[2K ${i === menu.choice ? `${CYAN}❯${RESET}` : ' '} ${i + 1}. ${i === menu.choice ? BOLD + o + RESET : o}\r\n`));
  out(`\r\x1b[2K ${GREY}Esc to cancel · Enter to select${RESET}\r\n`);
}
function answer(i) {
  const m = menu; menu = null;
  if (m.timer) clearTimeout(m.timer);
  out(`${GREY} → ${m.options[i]}${RESET}\r\n`);
  report('running');
  m.resolve(i);
}
async function permit(title, detail, risk) {
  if (!risk) return true;
  const a = await ask(title, detail, risk.why, risk.kind);
  if (a === 'always') allowed.add(risk.kind);
  return a !== 'no';
}

// ---- the tools
const head = (name, what) => out(`\r\n${CYAN}●${RESET} ${BOLD}${name}${RESET} ${oneLine(what)}\r\n`);
const tail = (s, bad = false) => out(`  ${GREY}⎿${RESET} ${bad ? RED : GREY}${oneLine(s)}${RESET}\r\n`);
const resolvePath = (p) => resolve(sh.workDir(), String(p || '').replace(/^~(?=$|\/)/, process.env.HOME || '~'));
const TICK = { pending: '☐', in_progress: '◐', completed: '☑' };

async function runTool(name, input) {
  const cwd = sh.workDir();
  switch (name) {
    case 'Bash': {
      const cmd = String(input.command || '');
      if (!cmd.trim()) return { text: 'Bash needs a command.', error: true };
      head('Bash', input.description ? `${input.description}` : cmd);
      if (input.description) out(`  ${GREY}$ ${nl(oneLine(cmd, 400))}${RESET}\r\n`);
      if (!(await permit('Bash command', cmd, commandRisk(cmd)))) return { denied: true };
      if (input.run_in_background) { const id = sh.background(cmd); tail(`running in the background as ${id}`); return { text: `Started in the background as ${id}. Read its output with BashOutput (bash_id ${id}); stop it with KillShell.` }; }
      const t0 = Date.now();
      report('running');
      const r = await sh.run(cmd, { timeoutSec: input.timeout || 120, screen: (d) => out(d), cols: width(), rows: Math.max(10, (process.stdout.rows || 30) - 4) });
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (!/\n$/.test(r.text) && r.text) out('\r\n');
      tail(r.stopped ? `stopped by you · ${secs}s` : r.timedOut ? `stopped after ${input.timeout || 120}s (timeout)` : `exit ${r.code} · ${secs}s`, r.code !== 0);
      if (r.stopped) return { text: `${sh.clip(r.text)}\n[stopped by the user]`, error: true, halt: true };
      return { text: `${sh.clip(r.text) || '(no output)'}\n[exit code ${r.code}${r.timedOut ? `; stopped after the ${input.timeout || 120}s timeout: give it a longer timeout, or run it in the background` : ''}${sh.workDir() !== cwd ? `; now in ${sh.workDir()}` : ''}]`, error: r.code !== 0 };
    }
    case 'BashOutput': { head('BashOutput', input.bash_id); const r = sh.jobOutput(input.bash_id); tail(r.error || r.text.split('\n')[0], !!r.error); return { text: r.error || r.text, error: !!r.error }; }
    case 'KillShell': { head('KillShell', input.shell_id); const r = sh.killJob(input.shell_id); tail(r.error || r.text, !!r.error); return { text: r.error || r.text, error: !!r.error }; }
    case 'Read': {
      head('Read', input.file_path);
      const r = files.read(input, cwd);
      if (r.image) {
        tail(vision ? 'a picture: looking at it' : 'a picture (this model cannot see pictures)');
        return vision ? { text: r.text + ' It is attached below.', image: r.image } : { text: r.text + ' This model cannot see pictures; describe how to look at it another way, or use a command.' };
      }
      tail(r.error || (r.lines != null ? `${r.lines} lines` : r.text.split('\n')[0]), !!r.error);
      return { text: r.error || r.text, error: !!r.error };
    }
    case 'Write': case 'Edit': {
      head(name, input.file_path);
      if (name === 'Edit' && typeof input.old_string === 'string') {
        const diff = [...String(input.old_string).split('\n').slice(0, 4).map((l) => `${RED}  - ${oneLine(l)}`), ...String(input.new_string ?? '').split('\n').slice(0, 4).map((l) => `${GREEN}  + ${oneLine(l)}`)];
        out(diff.join(RESET + '\r\n') + RESET + '\r\n');
      }
      if (!(await permit(name === 'Write' ? 'Write file' : 'Edit file', resolvePath(input.file_path), fileRisk(resolvePath(input.file_path))))) return { denied: true };
      let r; try { r = name === 'Write' ? files.write(input, cwd) : files.edit(input, cwd); } catch (e) { r = { error: e.code === 'EACCES' ? `Not allowed to write ${input.file_path} (it belongs to another user, often root). Write it somewhere else, or copy it into place with sudo.` : e.message }; }
      tail(r.error || r.text, !!r.error);
      return { text: r.error || r.text, error: !!r.error };
    }
    case 'Glob': { head('Glob', input.pattern + (input.path ? ` in ${input.path}` : '')); const r = files.glob(input, cwd); tail(r.error || `${r.text === 'No files match.' ? 'no files' : r.text.split('\n').length + ' files'}`, !!r.error); return { text: r.error || r.text, error: !!r.error }; }
    case 'Grep': { head('Grep', input.pattern + (input.path ? ` in ${input.path}` : '')); const r = files.grep(input, cwd); tail(r.error || (r.text === 'No matches.' ? 'no matches' : `${r.text.split('\n').length} lines`), !!r.error); return { text: r.error || r.text, error: !!r.error }; }
    case 'WebSearch': { head('WebSearch', input.query); const r = await search(input.query); tail(r.error || `${r.text.split(/\n(?=\d+\. )/).length} results`, !!r.error); return { text: r.error || r.text, error: !!r.error }; }
    case 'WebFetch': { head('WebFetch', input.url); const r = await fetchPage(input.url, input.start); tail(r.error || `${r.status} · ${r.text.length} characters`, !!r.error || r.status >= 400); return { text: r.error || r.text, error: !!r.error }; }
    case 'MakeDocument': {
      head('MakeDocument', input.file_path);
      if (!(await permit('Make document', resolvePath(input.file_path), fileRisk(resolvePath(input.file_path))))) return { denied: true };
      spinner('Making the document');
      const r = await makeDocument(input, cwd);
      stopSpinner();
      tail(r.error || r.text, !!r.error);
      return { text: r.error || r.text, error: !!r.error };
    }
    case 'TodoWrite': {
      const list = Array.isArray(input.todos) ? input.todos : [];
      head('To-dos', `${list.filter((t) => t.status === 'completed').length} of ${list.length} done`);
      for (const t of list) out(`  ${t.status === 'completed' ? GREEN : t.status === 'in_progress' ? CYAN : GREY}${TICK[t.status] || '☐'} ${oneLine(t.content)}${RESET}\r\n`);
      pins.todos = list;
      return { text: 'To-do list saved. Carry on with the next step.' };
    }
    case 'Note': {
      const t = String(input.text || '').trim();
      if (!t) return { text: 'Note needs text.', error: true };
      head('Note', t);
      pins.notes.push(t);
      return { text: `Noted (${pins.notes.length} so far). Notes are kept word for word when memory is summarized.` };
    }
    case 'SwitchboardFind': {
      head('Switchboard', `find: ${input.query}`);
      const list = findActions(input.query, 8);
      tail(list.length ? list.map((a) => a.id).join(', ') : 'nothing found');
      return { text: list.length ? list.map(describe).join('\n') : 'No Switchboard action matches those words. Try other words.' };
    }
    case 'SwitchboardRun': {
      head('Switchboard', input.id);
      const a = ACTIONS.find((x) => x.id === input.id);
      let ok = false;
      if (a?.kind === 'delete') { if (!(await permit('Switchboard', `${a.id}: ${a.does}\n${JSON.stringify(input.args || {})}`, { kind: 'switchboard', why: 'removes something or is hard to undo' }))) return { denied: true }; ok = true; }
      try {
        const r = await runAction(sbApi, String(input.id || ''), input.args || {}, ok, input.only || '');
        tail(oneLine(r.say));
        return { text: r.say };
      } catch (e) { tail(e.message, true); return { text: e.message, error: true }; }
    }
    default: return { text: `There is no tool called ${name}. The tools are: ${TOOLS.map((t) => t.function.name).join(', ')}.`, error: true };
  }
}

// ---- one turn: the model works until it answers without a tool
async function turn(think) {
  stopped = false;
  report('running');
  const info = await engineInfo();
  if (info) { ctx = info.running?.ctx || info.ctx || ctx; vision = !!(info.model?.vision); instructions = info.system || ''; card = info.card || card; }
  const state = await ready();
  if (!state) { out(`${BOLD}Switchboard is not answering.${RESET} Check it is running, then send your message again.\r\n`); return; }
  if (state === 'cold') out(`${GREY}Loading the model onto the graphics card (about 10 seconds)…${RESET}\r\n`);
  const recent = [];
  let retried = 0;
  for (let step = 0; step < MAX_STEPS && !stopped; step++) {
    await fitMemory();
    if (stopped) break;
    const sent = [system(), ...history];
    const r = await askModel(sent, { think }, step ? 'Working' : 'Thinking');
    if (r.error) {
      // Memory full: summarize and ask again (a few times: each pass folds more in).
      if (rec.kind(r) === 'full' && retried < 3) { retried++; const i = await engineInfo(); ctx = i?.running?.ctx || i?.ctx || ctx; await fitMemory(true); step--; continue; }
      out(`\r\n${RED}${r.error}${RESET}\r\n`);
      break;
    }
    retried = 0;
    noteStep(r);
    report('running');
    if (r.usage?.prompt_tokens) calib = Math.max(0.6, Math.min(2, r.usage.prompt_tokens / Math.max(1, mem.tokensOf(sent) + 2600)));
    const calls = r.calls.map((c) => { let input = {}, bad = null; try { input = c.args.trim() ? JSON.parse(c.args) : {}; } catch (e) { bad = e.message; } return { ...c, input, bad }; });
    history.push(calls.length ? { role: 'assistant', content: r.text, tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) } : { role: 'assistant', content: r.text });
    log(mem.assistantRecord(MODEL, r.text, calls.map((c) => ({ id: c.id, name: c.name, input: c.input }))));
    if (r.aborted) { out(`${GREY} [stopped]${RESET}\r\n`); break; }
    if (!calls.length) break;
    let halt = false;
    const pictures = [];
    for (const c of calls) {
      let res;
      if (halt || stopped) res = { text: 'NOT RUN: the user stopped the agent before this step.', error: true };
      else if (c.bad) res = { text: `The inputs were not valid JSON (${c.bad}). Send the call again with valid JSON.`, error: true };
      else {
        try { res = await runTool(c.name, c.input); } catch (e) { res = { text: `${c.name} failed: ${e.message}`, error: true }; }
        if (res.denied) { res = { text: 'NOT RUN: the user said no, so this step did not happen. Stop here and wait for them to say what to do instead.', error: true }; halt = true; }
        if (res.halt) halt = true;
        const sig = c.name + JSON.stringify(c.input);
        recent.push(sig); if (recent.length > 3) recent.shift();
        if (recent.length === 3 && recent.every((s) => s === sig)) res.text += '\n[Note: this is the third time in a row with exactly this call. It will not change; try something different.]';
        if (res.image) pictures.push(res.image);
      }
      history.push({ role: 'tool', tool_call_id: c.id, content: res.text });
      log(mem.resultRecord(c.id, res.text, !!res.error));
    }
    if (pictures.length && vision) {
      const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
      history.push({ role: 'user', content: [{ type: 'text', text: 'The picture(s) you read:' }, ...pictures.map((f) => ({ type: 'image_url', image_url: { url: `data:${MIME[f.split('.').pop().toLowerCase()]};base64,${readFileSync(f).toString('base64')}` } }))] });
    }
    if (halt) break;
    if (step === MAX_STEPS - 1) out(`\r\n${GREY}Stopped after ${MAX_STEPS} steps. Say "carry on" to keep going.${RESET}\r\n`);
  }
  abort = null;
  engineInfo().then((i) => { if (i?.card) card = i.card; if (atPrompt && !busy && !menu) draw(); });
}

// ---- the line editor
let input = '', shown = 0, busy = false;
const queued = [];
const PROMPT = '› ';
const rowsOf = (s) => s.split('\n').reduce((n, l, i) => n + Math.max(1, Math.ceil(((i ? 2 : PROMPT.length) + l.length) / width())), 0);
// Under the prompt, the status line (like Claude Code's): how full memory is, the speed, the card.
const statusLine = () => use.meterLine({ used: memUsed(), ctx, last: lastStep, card }, width() - 1);
function draw() {
  if (shown > 1) out(`\x1b[${shown - 1}A`);
  out('\r\x1b[J' + CYAN + PROMPT + RESET + input.replace(/\n/g, '\r\n  '));
  shown = rowsOf(input);
  const last = input.split('\n').pop(), col = ((input.includes('\n') ? 2 : PROMPT.length) + last.length) % width();
  out(`\r\n${GREY}${statusLine()}${RESET}\x1b[1A\x1b[${col + 1}G`);
}
const clearStatus = () => out('\x1b[J');
let atPrompt = true;   // the prompt is the last thing on screen, so it can be drawn again
const HELP = `${BOLD}Local agent${RESET} ${GREY}— your model with tools: commands, files, web, documents and Switchboard.${RESET}
  Enter sends · Shift+Enter a new line · Esc or Ctrl+C stops it · Ctrl+D ends
  While a command runs, what you type goes to it (a sudo password, a prompt).
  Asks first for: sudo, flashing firmware, disk writes, deleting in bulk, git history, system changes, files outside your home folder.
  /usage    what fills its memory, how fast it reads and writes, the card
  /compact  hand off now: summarize the conversation to free memory
  /grow     more memory now (loads the model again at the next size; slower)
  If the model drops out (reloading, Switchboard restarting) it waits and asks again; a reopened session finishes the job it was on.
  /help     this
  Instructions for it: Settings, Connections, Local AI models.`;
async function submit(text) {
  text = text.trim();
  const think = /^\/think\s*(\n|$)/.test(text);
  if (think) text = text.replace(/^\/think\s*\n?/, '').trim();
  if (!text) return;
  if (text === '/help') { out(nl(HELP) + '\r\n'); return; }
  if (text === '/usage' || text === '/context') {
    const i = await engineInfo(); if (i?.card) card = i.card;
    out(nl(use.usageReport({ parts: use.breakdown({ system: system(), tools: TOOLS, instructions, history, calib, total: memUsed() }), ctx, last: lastStep, totals, card, model: MODEL })) + '\r\n');
    out(`Handoffs in this chat: ${pins.handoffs} · carried word for word: ${pins.requests.length} request${pins.requests.length === 1 ? '' : 's'}, ${pins.todos.length} to-dos, ${pins.notes.length} notes.\r\n`);
    return;
  }
  if (text === '/grow' || text === '/more-memory') { busy = true; await growMemory(rec.nextSize(ctx)); busy = false; return; }
  if (text === '/compact') { busy = true; await fitMemory(true); busy = false; return; }
  history.push({ role: 'user', content: text }); log(mem.userRecord(text, sh.workDir())); pins.requests.push(text);
  if (!titled) nameIt(text);
  busy = true;
  try { await turn(think); } catch (e) { stopSpinner(); out(`\r\n${RED}${e.message}${RESET}\r\n`); }
  busy = false;
  report('finished');
}
async function send() {
  const text = input; input = ''; shown = 0;
  clearStatus(); out('\r\n'); atPrompt = false;
  await submit(text);
  await afterTurn();
}
async function afterTurn() {
  while (queued.length) { const q = queued.shift(); out(`\r\n${CYAN}${PROMPT}${RESET}${nl(q)}\r\n`); await submit(q); }
  out('\r\n'); atPrompt = true; draw();
}
// A session reopened on a job that stopped part way (Switchboard or the session
// ended mid-step) carries on by itself (lib/agentrecover.js).
async function resume() {
  if (busy || !rec.unfinished(history)) return;
  clearStatus(); out(`\r\n${GREY}Picking up where it left off (Esc stops)…${RESET}\r\n`); atPrompt = false;
  busy = true;
  try { await turn(false); } catch (e) { stopSpinner(); out(`\r\n${RED}${e.message}${RESET}\r\n`); }
  busy = false;
  report('finished');
  await afterTurn();
}
// The session's name in Sessions: the first thing said (the terminal's title, which Switchboard reads).
let titled = false;
const nameIt = (first) => { titled = true; out(`\x1b]0;${(String(first || 'Local agent').replace(/\s+/g, ' ').trim() || 'Local agent').slice(0, 60).replace(/[\x00-\x1f\x7f]/g, '')}\x07`); };
function end() { sh.stopCurrent(); sh.killAll(); out('\x1b[?2004l\r\n'); report('idle').finally(() => process.exit(0)); }
function stopAll() { stopped = true; if (abort) abort.abort(); sh.stopCurrent(); }

// Keys, as tokens: a pasted block, an escape sequence, or one character.
function tokens(s) {
  const t = [];
  for (let i = 0; i < s.length;) {
    if (s.startsWith('\x1b[200~', i)) { const e = s.indexOf('\x1b[201~', i + 6); const body = e < 0 ? s.slice(i + 6) : s.slice(i + 6, e); t.push({ paste: body }); i = e < 0 ? s.length : e + 6; continue; }
    if (s[i] === '\x1b') {
      if (i === s.length - 1) { t.push({ esc: true, raw: '\x1b' }); i++; continue; }
      let j = i + 1;
      if (s[j] === '[' || s[j] === 'O') { j++; while (j < s.length && !/[A-Za-z~]/.test(s[j])) j++; j++; } else j++;
      t.push({ seq: s.slice(i, j) }); i = j; continue;
    }
    t.push({ ch: s[i] }); i++;
  }
  return t;
}
function keys(s) {
  for (const k of tokens(s)) {
    // A question on screen: arrows, digits, y / n, Enter, Esc.
    if (menu) {
      if (k.seq === '\x1b[A' || k.seq === '\x1bOA') { menu.choice = (menu.choice + menu.options.length - 1) % menu.options.length; drawMenu(); }
      else if (k.seq === '\x1b[B' || k.seq === '\x1bOB') { menu.choice = (menu.choice + 1) % menu.options.length; drawMenu(); }
      else if (k.ch === '\r') answer(menu.choice);
      else if (k.ch && /[1-9]/.test(k.ch) && Number(k.ch) <= menu.options.length) answer(Number(k.ch) - 1);
      else if (k.ch === 'y' || k.ch === 'Y') answer(0);
      else if (k.ch === 'n' || k.ch === 'N' || k.esc || k.ch === '\x03') answer(menu.esc ?? menu.options.length - 1);
      continue;
    }
    // A command running: everything goes to it, except Esc, which stops the agent.
    if (sh.running()) {
      if (k.esc) { stopAll(); continue; }
      if (k.ch === '\x03') { stopAll(); continue; }
      sh.typed(k.paste != null ? k.paste : k.raw || k.seq || k.ch);
      continue;
    }
    if (busy) {
      if (k.esc || k.ch === '\x03') { stopAll(); continue; }
      // Typed ahead: kept, and sent when the agent is done.
      if (k.paste != null) input += k.paste.replace(/\r\n?/g, '\n');
      else if (k.ch === '\r') { if (input.trim()) { queued.push(input); out(`\r\n${GREY}(will send when it is done: ${oneLine(input, 60)})${RESET}\r\n`); input = ''; } }
      else if (k.ch === '\x7f') input = input.slice(0, -1);
      else if (k.ch && (k.ch >= ' ' || k.ch === '\n')) input += k.ch;
      continue;
    }
    if (k.paste != null) { input += k.paste.replace(/\r\n?/g, '\n'); continue; }
    if (k.esc || k.seq) continue;
    const c = k.ch;
    if (c === '\r') { draw(); send(); return; }
    if (c === '\n') input += '\n';
    else if (c === '\x7f' || c === '\b') input = input.slice(0, -1);
    else if (c === '\x17') input = input.replace(/\s*\S+\s*$/, '');
    else if (c === '\x15') input = '';
    else if (c === '\x03') { if (!input) return end(); input = ''; }
    else if (c === '\x04') { if (!input) return end(); }
    else if (c >= ' ' || c === '\t') input += c;
  }
  if (!busy && !menu) draw();
}

if (!process.stdin.isTTY) { console.error('localagent needs a terminal.'); process.exit(2); }
process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
out('\x1b[?2004h');   // pasted text arrives bracketed, newlines and all
out(`${BOLD}${CYAN}Local agent${RESET} ${GREY}· ${MODEL} · ${sh.workDir()}${RESET}\r\n${GREY}Commands, files, web, documents and Switchboard. Asks before risky steps. Enter sends · Esc stops · /usage · /help${RESET}\r\n`);
if (history.length) {
  const n = history.filter((m) => m.role === 'user' && typeof m.content === 'string' && !m.content.startsWith(mem.SUMMARY_LEAD)).length;
  out(`${GREY}Carrying on from the earlier conversation${n ? ` (${n} message${n === 1 ? '' : 's'} since the last summary)` : ''}.${RESET}\r\n`);
  const first = history.find((m) => m.role === 'user' && typeof m.content === 'string' && !m.content.startsWith(mem.SUMMARY_LEAD));
  if (first) nameIt(first.content);
} else { nameIt('Local agent'); titled = false; }
report('idle');
out('\r\n'); draw();
process.stdin.on('data', keys);
if (rec.unfinished(history)) setTimeout(resume, 500);
process.on('SIGHUP', end);
process.on('SIGTERM', end);
// Said again now and then, so a Switchboard that restarted knows too.
setInterval(() => report(lastState), 20000).unref();
