// How full the local agent's memory is, and how fast the model works
// (bin/localagent.mjs): the status line under its prompt, the readout while
// it works, /usage, and what the session's card in Sessions shows. Asked Nov
// 15 2026: "right now im working blind".
//
// Memory is the model's context: everything it holds at once (its
// instructions, the tools' descriptions, the conversation, every tool's
// result). The sizes come from the agent's own estimate, kept true by the
// model server's real count after every step (calib). Speeds and the
// reused-from-last-step count are the server's own timings.
// Pure functions, so test/agentusage.test.js can check them.
import { tokensOf, SUMMARY_LEAD } from './agentmemory.js';

export const REPLY_ROOM = 8192 + 512;   // kept free for the reply, and a margin (fitMemory)
export const SUMMARY_AT = 0.85;         // of what is left: past this, it summarizes
export const summaryAt = (ctx) => Math.round((ctx - REPLY_ROOM) * SUMMARY_AT);

export const k = (n) => n >= 10000 ? `${Math.floor(n / 1024)}k` : n >= 1000 ? `${(n / 1024).toFixed(1)}k` : String(Math.round(n || 0));
const pct = (n, of) => of ? Math.round(n / of * 100) : 0;
export const bar = (part, width = 10) => { const f = Math.max(0, Math.min(width, Math.round(part * width))); return '▓'.repeat(f) + '░'.repeat(width - f); };

// What is in memory, by part, in tokens. history is the chat without the system message.
// total, when given, is the size the model server counted (memUsed): the parts are
// scaled to add up to it, so /usage and the status line say the same number.
export function breakdown({ system, tools, instructions = '', history = [], calib = 1, total = 0 }) {
  const t = (ms) => Math.round(tokensOf(ms) * calib);
  const parts = { instructions: t([system]), yours: instructions ? t([{ content: instructions }]) : 0, tools: Math.round(JSON.stringify(tools || []).length / 3.5 * calib),
    summary: 0, asked: 0, replies: 0, results: 0 };
  for (const m of history) {
    const n = t([m]);
    if (m.role === 'user' && typeof m.content === 'string' && m.content.startsWith(SUMMARY_LEAD)) parts.summary += n;
    else if (m.role === 'user') parts.asked += n;
    else if (m.role === 'assistant') parts.replies += n;
    else parts.results += n;
  }
  const KEYS = ['instructions', 'tools', 'summary', 'asked', 'replies', 'results'];
  const raw = KEYS.reduce((n, key) => n + parts[key], 0);
  if (total > 0 && raw > 0) { const f = total / raw; for (const key of [...KEYS, 'yours']) parts[key] = Math.round(parts[key] * f); }
  parts.total = KEYS.reduce((n, key) => n + parts[key], 0);
  return parts;
}

// One step's timings from the server (llama.cpp's timings, or the usage counts alone).
export function stepFrom(usage, timings) {
  const tm = timings || {};
  return {
    read: tm.prompt_n ?? usage?.prompt_tokens ?? 0,           // tokens it had to read this step
    reused: tm.cache_n ?? usage?.prompt_tokens_details?.cached_tokens ?? 0,   // kept from the step before
    wrote: tm.predicted_n ?? usage?.completion_tokens ?? 0,
    readMs: tm.prompt_ms || 0, writeMs: tm.predicted_ms || 0,
    readTps: tm.prompt_per_second || 0, writeTps: tm.predicted_per_second || 0
  };
}
export const emptyTotals = () => ({ steps: 0, read: 0, reused: 0, wrote: 0, readMs: 0, writeMs: 0, summaries: 0, since: Date.now() });
export function addStep(totals, s) {
  totals.steps++; totals.read += s.read; totals.reused += s.reused; totals.wrote += s.wrote; totals.readMs += s.readMs; totals.writeMs += s.writeMs;
  return totals;
}

// The status line: memory 3.9k / 32k ▓░░░░░░░░░ 12% · summarizes at 20k · writes 9/s · card 11.0/12.3 GB
export function meterLine({ used, ctx, last, card }, width = 100) {
  const parts = [`memory ${k(used)} / ${k(ctx)} ${bar(used / ctx)} ${pct(used, ctx)}%`, `summarizes at ${k(summaryAt(ctx))}`];
  if (last?.writeTps) parts.push(`writes ${Math.round(last.writeTps)} tokens/s`);
  if (last?.readTps && last.read >= 500) parts.push(`reads ${Math.round(last.readTps)}/s`);
  if (card?.totalMb) parts.push(`card ${(card.usedMb / 1024).toFixed(1)}/${(card.totalMb / 1024).toFixed(1)} GB`);
  let line = parts.join(' · ');
  while (line.length > width && parts.length > 1) { parts.pop(); line = parts.join(' · '); }
  return line.length > width ? line.slice(0, width - 1) + '…' : line;
}

const secs = (ms) => ms >= 60000 ? `${Math.floor(ms / 60000)} min ${Math.round(ms % 60000 / 1000)} s` : `${(ms / 1000).toFixed(1)} s`;
const rate = (n, ms) => ms ? `${Math.round(n / (ms / 1000))} tokens/s` : '–';

// /usage: what fills memory, the last step and the session, in plain lines.
export function usageReport({ parts, ctx, last, totals, card, model }) {
  const at = summaryAt(ctx), row = (name, n, note = '') => `  ${name.padEnd(22)}${k(n).padStart(6)}  ${String(pct(n, ctx)).padStart(3)}%${note ? '  ' + note : ''}`;
  const lines = [
    `Memory (context) of ${model || 'the model'}: ${k(parts.total)} of ${k(ctx)} tokens, ${pct(parts.total, ctx)}%  ${bar(parts.total / ctx, 20)}`,
    row('Instructions', parts.instructions, parts.yours ? `${k(parts.yours)} of them yours (Settings)` : ''),
    row('Tool descriptions', parts.tools),
    ...(parts.summary ? [row('Summary of earlier', parts.summary)] : []),
    row('Your messages', parts.asked),
    row('Its replies and calls', parts.replies),
    row('Tool results', parts.results, parts.results > parts.total / 2 ? 'the biggest part: old output shrinks first' : ''),
    row('Kept free for a reply', REPLY_ROOM),
    `  It summarizes the earlier conversation at ${k(at)} (${pct(parts.total, at)}% of the way there); /compact does it now.`,
    ''
  ];
  if (last) lines.push(`Last step: read ${k(last.read)} new tokens${last.reused ? ` (${k(last.reused)} reused from the step before)` : ''} in ${secs(last.readMs)} (${Math.round(last.readTps)} tokens/s), wrote ${k(last.wrote)} in ${secs(last.writeMs)} (${Math.round(last.writeTps)} tokens/s).`);
  else lines.push('Last step: none yet.');
  if (totals?.steps) lines.push(`This session: ${totals.steps} step${totals.steps === 1 ? '' : 's'} over ${secs(Date.now() - totals.since)}; read ${k(totals.read)} tokens (${rate(totals.read, totals.readMs)}), reused ${k(totals.reused)}, wrote ${k(totals.wrote)} (${rate(totals.wrote, totals.writeMs)})${totals.summaries ? `; summarized ${totals.summaries} time${totals.summaries === 1 ? '' : 's'}` : ''}.`);
  if (card?.totalMb) lines.push(`Graphics card: ${(card.usedMb / 1024).toFixed(1)} of ${(card.totalMb / 1024).toFixed(1)} GB used${card.usedMb / card.totalMb > 0.85 ? '. A model bigger than the card runs partly from ordinary memory, which is what slows writing' : ''}.`);
  return lines.join('\n');
}
