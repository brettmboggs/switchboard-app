// The local agent's conversation (bin/localagent.mjs): its log on disk and
// what fits in the model's memory.
//
// The log is in Claude Code's transcript shape (text, tool_use and
// tool_result blocks), so Switchboard's Chat view and the past-chats list read
// it as they read a Claude session, and Reopen carries it on from the file.
//
// The model holds 32k tokens. Two things keep a long job inside that: a
// command's or file's output is cut when it comes in (lib/agentshell.js,
// lib/agentfiles.js), and when the conversation nears the edge, older tool
// output is shortened, then, if that is not enough, everything before the
// latest request is folded into a summary the model writes itself. The
// summary goes into the log, so a reopened chat starts from it too.
import { randomUUID } from 'node:crypto';

// Roughly: a token is about 3.5 characters of English or code.
export const tokensOf = (messages) => Math.ceil(messages.reduce((n, m) => n + JSON.stringify(m.content ?? '').length + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0) + 12, 0) / 3.5);

// ---- the log
export const userRecord = (text, cwd) => ({ type: 'user', uuid: randomUUID(), timestamp: new Date().toISOString(), cwd, message: { role: 'user', content: text } });
export function assistantRecord(model, text, calls = []) {
  const content = [];
  if (text) content.push({ type: 'text', text });
  for (const c of calls) content.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input });
  return { type: 'assistant', uuid: randomUUID(), timestamp: new Date().toISOString(), message: { role: 'assistant', model, content } };
}
export const resultRecord = (id, text, isError = false) => ({ type: 'user', uuid: randomUUID(), timestamp: new Date().toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: isError }] } });
export const summaryRecord = (summary, note = '') => ({ type: 'summary', uuid: randomUUID(), timestamp: new Date().toISOString(), summary, ...(note ? { note } : {}) });

// ---- what every handoff carries word for word (Nov 15 2026: a protocol
// for when memory fills): the user's requests, the to-do list, and the notes the
// agent kept with its Note tool. All read back from the whole log, summaries or not.
export function pinsFromLog(text) {
  const requests = [], notes = [];
  let todos = [], handoffs = 0;
  for (const line of String(text || '').split('\n')) {
    let r; try { r = JSON.parse(line); } catch { continue; }
    if (r?.type === 'summary') { handoffs++; continue; }
    const c = r?.message?.content;
    if (r?.type === 'user' && typeof c === 'string' && c.trim()) requests.push(c.trim());
    if (r?.type === 'assistant' && Array.isArray(c)) for (const x of c) {
      if (x?.type !== 'tool_use') continue;
      if (x.name === 'Note' && x.input?.text) notes.push(String(x.input.text).trim());
      if (x.name === 'TodoWrite' && Array.isArray(x.input?.todos)) todos = x.input.todos;
    }
  }
  return { requests, todos, notes, handoffs };
}
const TICKS = { completed: '[x]', in_progress: '[>]', pending: '[ ]' };
// The handoff message: the summary, then the pinned parts, each cut to fit (newest kept).
export function handoffText(summary, { requests = [], todos = [], notes = [] } = {}, room = 24000) {
  const keepNewest = (list, max) => { const out = []; let n = 0; for (let i = list.length - 1; i >= 0; i--) { n += list[i].length + 3; if (n > max && out.length) { out.unshift(`(… ${i + 1} earlier not shown)`); break; } out.unshift(list[i]); } return out; };
  const parts = [SUMMARY_LEAD + String(summary || '').trim()];
  if (requests.length) {
    const first = requests[0].length > room / 4 ? requests[0].slice(0, room / 4) + ' …' : requests[0];
    const rest = keepNewest(requests.slice(1).map((r) => r.length > 3000 ? r.slice(0, 3000) + ' …' : r), room / 4);
    parts.push(`The user's requests in this session, word for word, oldest first:\n${[first, ...rest].map((r, i) => r.startsWith('(… ') ? r : `${i + 1}. ${r}`).join('\n')}`);
  }
  if (todos.length) parts.push(`Your to-do list as you last set it:\n${todos.map((t) => `${TICKS[t.status] || '[ ]'} ${t.content}`).join('\n')}`);
  if (notes.length) parts.push(`Your notes (kept with the Note tool; add to them as you learn more):\n${keepNewest(notes.map((n) => '- ' + n), room / 4).join('\n')}`);
  return parts.join('\n\n');
}
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

export const SUMMARY_LEAD = 'Earlier in this conversation (summarized to fit the model\'s memory):\n';

// The log back into chat messages (no system message), from its latest summary
// on. Tool calls left without a result (the session ended mid-step) get one.
// Also gives the last working folder recorded.
export function fromLog(text) {
  const recs = [];
  for (const line of String(text || '').split('\n')) { try { const r = JSON.parse(line); if (r && r.type) recs.push(r); } catch {} }
  let from = 0, cwd = null;
  recs.forEach((r, i) => { if (r.type === 'summary') from = i; if (r.cwd) cwd = r.cwd; });
  const msgs = [];
  const open = new Set();
  const closeOpen = () => { for (const id of open) msgs.push({ role: 'tool', tool_call_id: id, content: '(stopped: the session ended before this finished)' }); open.clear(); };
  for (const r of recs.slice(from)) {
    if (r.type === 'summary') { msgs.push({ role: 'user', content: r.summary.startsWith(SUMMARY_LEAD) ? r.summary : SUMMARY_LEAD + r.summary }); continue; }
    const c = r.message?.content;
    if (r.type === 'user') {
      if (Array.isArray(c) && c.some((x) => x.type === 'tool_result')) {
        for (const x of c) if (x.type === 'tool_result' && open.has(x.tool_use_id)) { open.delete(x.tool_use_id); msgs.push({ role: 'tool', tool_call_id: x.tool_use_id, content: typeof x.content === 'string' ? x.content : JSON.stringify(x.content) }); }
        continue;
      }
      closeOpen();
      const t = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text || '').join('') : '';
      if (t) msgs.push({ role: 'user', content: t });
    } else if (r.type === 'assistant' && Array.isArray(c)) {
      closeOpen();
      const text = c.filter((x) => x.type === 'text').map((x) => x.text).join('');
      const calls = c.filter((x) => x.type === 'tool_use').map((x) => ({ id: x.id, type: 'function', function: { name: x.name, arguments: JSON.stringify(x.input ?? {}) } }));
      calls.forEach((x) => open.add(x.id));
      msgs.push(calls.length ? { role: 'assistant', content: text, tool_calls: calls } : { role: 'assistant', content: text });
    }
  }
  closeOpen();
  return { messages: msgs, cwd };
}

// Step one when memory runs short: tool output older than the last few
// messages is cut to its start and end. The model has already used it.
export function shrinkOld(messages, keep = 8, max = 1200) {
  let saved = 0;
  const out = messages.map((m, i) => {
    if (i >= messages.length - keep || m.role !== 'tool' || typeof m.content !== 'string' || m.content.length <= max) return m;
    saved += m.content.length - max;
    return { ...m, content: `${m.content.slice(0, max / 2)}\n…[older output shortened]…\n${m.content.slice(-max / 2)}` };
  });
  return { messages: out, saved };
}

// Step two: the messages to fold into a summary, and the ones kept after it.
// The latest request and the work on it stay whole when they fit in a third
// of the memory; otherwise everything is folded in.
export function splitForSummary(messages, ctx) {
  let last = -1;
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user' && !String(messages[i].content).startsWith(SUMMARY_LEAD)) { last = i; break; }
  if (last > 0 && tokensOf(messages.slice(last)) < ctx / 3) return { fold: messages.slice(0, last), keep: messages.slice(last) };
  return { fold: messages, keep: [] };
}
export const SUMMARY_ASK = `Write a handoff note for yourself to carry on from: the conversation above is about to be dropped from your memory, and this note is what you will have instead. A step whose result says NOT RUN did not happen. If the conversation starts with an earlier note, build on it: keep everything from it that still matters, and add what happened since. Include: what has been done (files changed with their paths, commands that mattered, devices and their addresses, versions); what was learned (errors and their causes, decisions and why); where the work stands right now; and what is left to do, in order, starting with the very next step. The user's requests, your to-do list and your notes are carried over word for word separately, so do not copy them out. Be specific and complete but brief: plain text, no preamble.`;
// The folded messages as one text the model can summarize (tool calls in words, long output cut).
export function asTranscript(messages, maxChars = 60000) {
  return messages.map((m) => {
    if (m.role === 'tool') return `[result] ${String(m.content).slice(0, 1500)}`;
    const calls = (m.tool_calls || []).map((c) => `[${c.function.name}] ${String(c.function.arguments).slice(0, 400)}`).join('\n');
    const text = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((x) => x.text || '').join('') : '';
    return `${m.role === 'user' ? 'USER' : 'AGENT'}: ${text}${calls ? '\n' + calls : ''}`;
  }).join('\n\n').slice(-maxChars);
}
