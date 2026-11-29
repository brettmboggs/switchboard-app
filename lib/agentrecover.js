// Keeping the local agent going for hours (bin/localagent.mjs). Asked Nov 15
// 2026: "i need this model to run always. no matter what. if it needs to
// compact or reset context, whatever, it should be able to run for hours".
//
// A failed call to the model is one of three things: memory full (summarize,
// then ask again), a hiccup (the model reloading, Switchboard restarting, a
// dropped or stalled connection: wait and ask again, as long as it takes), or
// something asking again will not mend (no model on this computer, a request
// the model refuses as malformed: stop and say so).
// Pure functions, so test/agentrecover.test.js can check them.

// The waits between tries, in seconds: quick at first, then once a minute.
const WAITS = [2, 5, 10, 20, 30, 45, 60];
export const waitFor = (n) => WAITS[Math.min(n, WAITS.length - 1)];
export const GIVE_UP_MIN = 60;   // a model gone this long is not coming back by itself

// A model that has said nothing this long has stalled: the call is asked again.
// Before the first word it may be loading (up to 3 minutes) and reading a long
// conversation; after it, words come many times a second.
export const STALL_FIRST_MS = 6 * 60e3, STALL_MS = 3 * 60e3;

// The memory sizes the model can grow to (lib/engine.js CONTEXTS), the next one up.
export const SIZES = [32768, 65536, 131072];
export const nextSize = (ctx) => SIZES.find((c) => c > ctx) || null;

export function kind({ error, status, full }) {
  const e = String(error || '');
  if (full || /longer than the model'?s memory|exceed|context (length|size|window)|too long/i.test(e)) return 'full';
  if (/no model engine|no model downloaded|not downloaded|Install LM Studio/i.test(e)) return 'fatal';
  if (status && status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429) return 'bad';
  return 'hiccup';
}

// Did the conversation stop part way (Switchboard or the session ended mid-job),
// so a reopened session should carry on by itself? Not when the user stopped it,
// or when the model had answered.
export function unfinished(history) {
  const last = history[history.length - 1];
  if (!last) return false;
  if (last.role === 'assistant') return Array.isArray(last.tool_calls) && last.tool_calls.length > 0;
  if (last.role === 'tool') return !/^NOT RUN: the user/.test(String(last.content || ''));
  return last.role === 'user';
}
