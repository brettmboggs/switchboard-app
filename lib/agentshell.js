// The local agent's commands (bin/localagent.mjs: Bash, BashOutput, KillShell).
//
// A command runs in a real terminal of its own (node-pty), shown live in the
// session: a sudo password, an ssh host key question or a serial console all
// work, since what the person types goes to the command while it runs. What it
// printed goes back to the model as plain text, cut to what fits. The working
// folder carries over from one command to the next (a cd sticks), as in
// Claude Code; other shell state does not.
//
// A long-running one (a server, a serial monitor, a log tail) runs in the
// background instead: its output is kept, read with BashOutput, and it is
// stopped with KillShell or when the session ends.
import pty from 'node-pty';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WIN = process.platform === 'win32';
const SHELL = WIN ? 'powershell.exe' : (process.env.SHELL && !/fish$/.test(process.env.SHELL) ? process.env.SHELL : '/bin/bash');
export const OUT_MAX = 12000;   // characters of output handed to the model

// What a terminal printed, as text: colours and cursor moves gone, a line
// redrawn with \r (a progress bar) kept as its last state.
export function plain(s) {
  return String(s)
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[@-Z\\-_]/g, '')
    .replace(/\r\n/g, '\n')
    .split('\n').map((l) => { const parts = l.split('\r').filter((p) => p !== ''); return parts.length ? parts[parts.length - 1] : ''; }).join('\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}
// Long output: the start and the end, which is where the answer and the error usually are.
export function clip(s, max = OUT_MAX) {
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.3), tail = max - head;
  return `${s.slice(0, head)}\n\n…[${s.length - max} characters cut from the middle]…\n\n${s.slice(-tail)}`;
}

let cwd = process.cwd();
export const workDir = () => cwd;
export const setWorkDir = (d) => { if (d && existsSync(d)) cwd = d; };

// Bash: runs in the foreground. screen: where the live output goes; the caller
// sends keys with typed(). Resolves { text, code, timedOut, stopped }.
let current = null;
export function typed(keys) { if (current) current.write(keys); }
export const running = () => !!current;
export function stopCurrent() { if (current) current.stop(); }

export function run(command, { timeoutSec = 120, screen = () => {}, cols = 100, rows = 30 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sb-agent-')), pwdFile = join(dir, 'pwd');
  // The command, then where it ended up, written aside so it never shows on screen.
  const script = WIN ? `${command}\n(Get-Location).Path | Out-File -Encoding utf8 '${pwdFile}'`
    : `trap 'pwd > "${pwdFile}" 2>/dev/null' EXIT\n${command}`;
  const args = WIN ? ['-NoProfile', '-Command', script] : ['-c', script];
  return new Promise((res) => {
    let out = '', done = false, timedOut = false, stopped = false;
    let p;
    try { p = pty.spawn(SHELL, args, { name: 'xterm-256color', cols, rows, cwd, env: { ...process.env, TERM: 'xterm-256color', PAGER: 'cat', GIT_PAGER: 'cat', SYSTEMD_PAGER: '' } }); }
    catch (e) { rmSync(dir, { recursive: true, force: true }); return res({ text: `The command could not start: ${e.message}`, code: -1 }); }
    const finish = (code) => {
      if (done) return; done = true; current = null;
      clearTimeout(timer);
      try { const d = readFileSync(pwdFile, 'utf8').trim(); if (d) setWorkDir(d); } catch {}
      rmSync(dir, { recursive: true, force: true });
      res({ text: plain(out), code, timedOut, stopped });
    };
    const timer = setTimeout(() => { timedOut = true; try { p.kill(); } catch {} setTimeout(() => finish(124), 500); }, Math.max(1, Math.min(Number(timeoutSec) || 120, 3600)) * 1000);
    p.onData((d) => { out += d; if (out.length > 4e6) out = out.slice(-2e6); screen(d); });
    p.onExit(({ exitCode }) => finish(exitCode));
    current = { write: (k) => { try { p.write(k); } catch {} }, stop: () => { stopped = true; try { p.write('\x03'); } catch {} setTimeout(() => { if (!done) { try { p.kill(); } catch {} } }, 1500); setTimeout(() => finish(130), 2500); } };
  });
}

// ---- background commands
const jobs = new Map();   // id -> { child, out, read, code, command, started }
let nextJob = 1;
export function background(command) {
  const id = 'job' + nextJob++;
  const child = spawn(SHELL, WIN ? ['-NoProfile', '-Command', command] : ['-c', command], { cwd, env: { ...process.env, PAGER: 'cat' }, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
  const j = { child, out: '', read: 0, code: null, command, started: Date.now() };
  const take = (d) => { j.out += d; if (j.out.length > 2e6) { const cut = j.out.length - 1e6; j.out = j.out.slice(cut); j.read = Math.max(0, j.read - cut); } };
  child.stdout.on('data', take); child.stderr.on('data', take);
  child.on('exit', (code, sig) => { j.code = code ?? (sig ? 128 : -1); });
  child.on('error', (e) => { j.out += `\n${e.message}`; j.code = -1; });
  jobs.set(id, j);
  return id;
}
export function jobOutput(id) {
  const j = jobs.get(String(id || ''));
  if (!j) return { error: `There is no background command ${id}. Running: ${[...jobs.keys()].join(', ') || 'none'}.` };
  const fresh = plain(j.out.slice(j.read)); j.read = j.out.length;
  return { text: `${j.code == null ? 'Still running' : `Finished with exit code ${j.code}`}.\n${clip(fresh) || '(no new output)'}` };
}
export function killJob(id) {
  const j = jobs.get(String(id || ''));
  if (!j) return { error: `There is no background command ${id}.` };
  if (j.code == null) { try { WIN ? j.child.kill() : process.kill(-j.child.pid, 'SIGTERM'); } catch { try { j.child.kill(); } catch {} } }
  jobs.delete(String(id));
  return { text: `Stopped ${id} (${j.command.slice(0, 80)}).` };
}
export function killAll() { for (const id of [...jobs.keys()]) killJob(id); }
export const jobList = () => [...jobs.entries()].map(([id, j]) => ({ id, command: j.command, running: j.code == null }));
