// Getting Claude Code onto a computer, and saying why it isn't there.
//
// Check finds Claude Code wherever it is (on the PATH, or where its installer
// or npm put it when the PATH Switchboard started with does not have it yet),
// and looks at what usually stops it, in order: Git for Windows (Claude Code on
// Windows needs its bash), whether Anthropic's download can be reached from
// here (no internet, a company firewall, a proxy, or a company certificate that
// inspects secure traffic), and whether it is signed in. Install runs
// Anthropic's own installer (the one claude.ai/install gives) with its output
// kept, and a failure is put into plain words and made into a problem report
// (lib/reports.js), so it reaches the account's other computers.
//
// Nothing here gets around a company's rules: the installer runs as the person,
// with their execution policy and their proxy. When the company blocks it, the
// check says so and what to ask for.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, statSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';

const WIN = process.platform === 'win32';
const HOME = homedir();
const INSTALL_URL = WIN ? 'https://claude.ai/install.ps1' : 'https://claude.ai/install.sh';
const NPM_URL = 'https://registry.npmjs.org/@anthropic-ai%2fclaude-code';

const which = (cmd) => {
  try { return String(execFileSync(WIN ? 'where' : 'which', [cmd], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true })).split(/\r?\n/)[0].trim() || null; }
  catch { return null; }
};
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };

// Where Claude Code's installers put it, for when the PATH does not say yet.
function candidates() {
  const env = process.env;
  if (WIN) return [
    join(HOME, '.local', 'bin', 'claude.exe'),
    env.APPDATA && join(env.APPDATA, 'npm', 'claude.cmd'),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'claude', 'claude.exe'),
    join(HOME, '.claude', 'local', 'claude.exe')
  ].filter(Boolean);
  return [
    join(HOME, '.local', 'bin', 'claude'),
    join(HOME, '.claude', 'local', 'claude'),
    join(HOME, '.npm-global', 'bin', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude'
  ];
}

// Claude Code's location, or null. One found off the PATH is put on this
// server's PATH, so new sessions and the "installed" check find it at once,
// without a restart or signing out of Windows.
export function findClaude() {
  const onPath = which('claude');
  if (onPath) return { path: onPath, onPath: true };
  const hit = candidates().find(isFile);
  if (!hit) return null;
  const dir = dirname(hit);
  const key = WIN ? (Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'Path') : 'PATH';
  if (!String(process.env[key] || '').split(delimiter).includes(dir)) process.env[key] = dir + delimiter + (process.env[key] || '');
  return { path: hit, onPath: false };
}

// Signed in: an account in Claude Code's settings (the installer makes the file
// before anyone signs in), its credentials file, or an API key in the environment.
export function claudeSignedIn() {
  if (process.env.ANTHROPIC_API_KEY || existsSync(join(HOME, '.claude', '.credentials.json'))) return true;
  try { return !!JSON.parse(readFileSync(join(HOME, '.claude.json'), 'utf8')).oauthAccount; } catch { return false; }
}

// Git for Windows' bash, which Claude Code on Windows runs its commands in.
function gitBash() {
  if (!WIN) return { ok: true };
  if (process.env.CLAUDE_CODE_GIT_BASH_PATH && isFile(process.env.CLAUDE_CODE_GIT_BASH_PATH)) return { ok: true, path: process.env.CLAUDE_CODE_GIT_BASH_PATH };
  const env = process.env;
  const spots = [env.ProgramFiles && join(env.ProgramFiles, 'Git', 'bin', 'bash.exe'), env['ProgramFiles(x86)'] && join(env['ProgramFiles(x86)'], 'Git', 'bin', 'bash.exe'), env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'Git', 'bin', 'bash.exe')].filter(Boolean);
  const hit = spots.find(isFile);
  if (hit) return { ok: true, path: hit };
  const git = which('git');
  if (git) { const b = join(dirname(dirname(git)), 'bin', 'bash.exe'); if (isFile(b)) return { ok: true, path: b }; }
  return { ok: false };
}

// What a failed download says, in plain words. Shared by the check and the installer's output.
export function netWords(msg) {
  const m = String(msg || '');
  if (/ENOTFOUND|getaddrinfo|could not be resolved|remote name could not be resolved|No such host/i.test(m)) return 'This computer could not look up Anthropic\'s address. Check the internet connection; on a company network, the network may block it.';
  if (/self[- ]signed|unable to (get|verify) (local )?issuer|UNABLE_TO_VERIFY|certificate|trust relationship|SSL\/TLS/i.test(m)) return 'The company network inspects secure connections with its own certificate, and the download did not trust it. Ask IT to allow claude.ai and downloads.claude.ai, or for the company certificate to be trusted for command-line tools.';
  if (/\b407\b|proxy/i.test(m)) return 'A proxy on this network wants a sign-in before the download can go through. Ask IT how command-line tools should get through the proxy, or to allow claude.ai.';
  if (/\b403\b|forbidden|blocked|denied by policy|web filter/i.test(m)) return 'The network refused the download (a company filter or firewall). Ask IT to allow claude.ai and downloads.claude.ai.';
  if (/ETIMEDOUT|timed? ?out|ECONNRESET|ECONNREFUSED|unable to connect|actively refused|closed the connection/i.test(m)) return 'The connection to Anthropic did not go through (a firewall or a slow network). Try again; on a company network, ask IT to allow claude.ai.';
  if (/execution polic|not digitally signed|cannot be loaded because running scripts/i.test(m)) return 'Windows\' script policy on this computer does not let the installer run. That is a company setting; ask IT to install Claude Code, or to allow it.';
  if (/group policy|AppLocker|blocked by your (system )?administrator|This program is blocked/i.test(m)) return 'The company has blocked new programs on this computer (group policy or AppLocker). Ask IT to install Claude Code or allow it.';
  if (/Access (to the path .* )?is denied|EACCES|EPERM|permission denied/i.test(m)) return 'Windows did not allow the files to be written (permission denied). Close any open Claude windows and try again; if it keeps happening, the company limits where programs can go: ask IT.';
  if (/ENOSPC|not enough space|disk full/i.test(m)) return 'The disk is full. Free some space and try again.';
  return '';
}

// Whether Anthropic's installer can be fetched from here. On Windows through
// PowerShell, which uses the system's proxy settings as the installer will.
function reach(url) {
  return new Promise((resolve) => {
    if (WIN) {
      const ps = `try { $r = Invoke-WebRequest -UseBasicParsing -Uri '${url}' -Method Head -TimeoutSec 15; 'OK ' + $r.StatusCode } catch { 'ERR ' + $_.Exception.Message }`;
      let out = '';
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
      const t = setTimeout(() => { try { p.kill(); } catch {} }, 25000);
      p.stdout.on('data', (d) => { out += d; });
      p.on('error', (e) => { clearTimeout(t); resolve({ ok: false, error: e.message }); });
      p.on('close', () => { clearTimeout(t); out = out.trim(); resolve(out.startsWith('OK') ? { ok: true } : { ok: false, error: out.replace(/^ERR\s*/, '') || 'PowerShell did not answer in time.' }); });
      return;
    }
    fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15000) })
      .then((r) => resolve(r.ok ? { ok: true } : { ok: false, error: `${r.status}` }))
      .catch((e) => resolve({ ok: false, error: String(e.cause?.code || e.cause?.message || e.message) }));
  });
}

// ---- the installer, one run at a time
let job = { running: false, at: null, done: null, ok: null, log: [], why: '' };
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r(?!\n)/g, '\n');
const pushLog = (d) => {
  for (const line of stripAnsi(String(d)).split(/\r?\n/)) if (line.trim()) job.log.push(line.slice(0, 400));
  if (job.log.length > 300) job.log.splice(0, job.log.length - 300);
};

// Runs Anthropic's installer. onDone(job) after it ends.
export function installClaude({ via = 'native', onDone = () => {} } = {}) {
  if (job.running) throw new Error('Claude Code is already being installed. Wait for it to finish.');
  let file, args;
  if (via === 'npm') {
    const npm = which(WIN ? 'npm.cmd' : 'npm') || which('npm');
    if (!npm) throw new Error('npm is not on this computer, so the npm way can\'t be used. Use Install, which needs nothing else.');
    [file, args] = WIN ? [process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'npm', 'install', '-g', '@anthropic-ai/claude-code']] : [npm, ['install', '-g', '@anthropic-ai/claude-code']];
  } else if (WIN) {
    // The command claude.ai gives for Windows, run as the person, under their own policy.
    [file, args] = ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `irm ${INSTALL_URL} | iex`]];
  } else {
    [file, args] = ['/bin/bash', ['-c', `curl -fsSL ${INSTALL_URL} | bash`]];
  }
  job = { running: true, at: Date.now(), done: null, ok: null, log: [`Running: ${via === 'npm' ? 'npm install -g @anthropic-ai/claude-code' : WIN ? `irm ${INSTALL_URL} | iex` : `curl -fsSL ${INSTALL_URL} | bash`}`], why: '', via };
  const p = spawn(file, args, { windowsHide: true, env: process.env });
  const timer = setTimeout(() => { pushLog('Stopped: it took more than 10 minutes.'); try { p.kill(); } catch {} }, 10 * 60e3);
  p.stdout.on('data', pushLog);
  p.stderr.on('data', pushLog);
  const finish = (code, err) => {
    clearTimeout(timer);
    if (!job.running) return;
    if (err) pushLog(err.message);
    const found = findClaude();
    job.running = false; job.done = Date.now();
    job.ok = !!found && (code === 0 || code === null);
    if (!job.ok) job.why = netWords(job.log.join('\n')) || (found ? 'The installer reported a problem, though Claude Code is on this computer. Press Check.' : `The installer stopped without installing Claude Code${code ? ` (exit code ${code})` : ''}. The installer's own words are below.`);
    onDone(job);
  };
  p.on('error', (e) => finish(1, e));
  p.on('close', (code) => finish(code));
  return installState();
}
export const installState = () => ({ running: job.running, at: job.at, done: job.done, ok: job.ok, why: job.why, via: job.via, log: job.log.slice(-80) });

// Every check, each with what it found and what to do.
export async function checkClaude() {
  const steps = [];
  const found = findClaude();
  steps.push(found
    ? { id: 'found', ok: true, label: 'Claude Code is on this computer', says: found.onPath ? found.path : `${found.path}. It was not on the PATH Switchboard started with (a new install only reaches new windows), so Switchboard now uses it from there.` }
    : { id: 'found', ok: false, label: 'Claude Code is not on this computer', says: 'Install gets it with Anthropic\'s own installer, the one claude.ai gives.', fix: 'install' });
  if (WIN) {
    const g = gitBash();
    steps.push(g.ok ? { id: 'git', ok: true, label: 'Git for Windows is here', says: g.path || 'Found.' }
      : { id: 'git', ok: false, label: 'Git for Windows is missing', says: 'Claude Code on Windows runs its commands in Git for Windows\' bash, and won\'t start without it. Install Git puts it in with winget (Windows\' own app installer); if winget is blocked, ask IT for "Git for Windows".', fix: 'git' });
  }
  if (!found) {
    const [net, npmNet] = await Promise.all([reach(INSTALL_URL), reach(NPM_URL)]);
    steps.push(net.ok ? { id: 'net', ok: true, label: 'Anthropic\'s download can be reached', says: INSTALL_URL }
      : { id: 'net', ok: false, label: 'Anthropic\'s download can\'t be reached', says: netWords(net.error) || `It answered: ${String(net.error).slice(0, 200)}` });
    if (!net.ok) steps.push(npmNet.ok ? { id: 'npm', ok: true, label: 'npm\'s registry can be reached', says: 'Install with npm may work where Anthropic\'s download is blocked.', fix: which('npm') ? 'npm' : null }
      : { id: 'npm', ok: false, label: 'npm\'s registry can\'t be reached either', says: netWords(npmNet.error) || 'Both ways out are closed on this network.' });
    const proxy = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy'].find((k) => process.env[k]);
    if (proxy) steps.push({ id: 'proxy', ok: true, label: 'A proxy is set', says: `${proxy} is set, so downloads go through the company proxy.` });
  } else {
    const signed = claudeSignedIn();
    steps.push(signed ? { id: 'signin', ok: true, label: 'Signed in', says: 'Claude Code has an account on this computer.' }
      : { id: 'signin', ok: false, label: 'Not signed in yet', says: 'Sign in opens Claude Code, which opens claude.ai in the browser to sign in.', fix: 'signin' });
  }
  return { ok: steps.every((s) => s.ok), os: process.platform, steps, install: installState() };
}

// Git for Windows through winget, as the person.
export function installGit({ onDone = () => {} } = {}) {
  if (!WIN) throw new Error('Git for Windows is only needed on Windows.');
  if (job.running) throw new Error('Something is already being installed. Wait for it to finish.');
  if (!which('winget')) throw new Error('winget (Windows\' app installer) is not on this computer. Get Git for Windows from git-scm.com, or ask IT for it.');
  job = { running: true, at: Date.now(), done: null, ok: null, log: ['Running: winget install --id Git.Git -e --source winget'], why: '', via: 'git' };
  const p = spawn('winget', ['install', '--id', 'Git.Git', '-e', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements', '--silent'], { windowsHide: true });
  p.stdout.on('data', pushLog); p.stderr.on('data', pushLog);
  const finish = (code, err) => {
    if (!job.running) return;
    if (err) pushLog(err.message);
    job.running = false; job.done = Date.now(); job.ok = gitBash().ok;
    if (!job.ok) job.why = netWords(job.log.join('\n')) || `winget did not install Git${code ? ` (exit code ${code})` : ''}. Its words are below; if the company blocks it, ask IT for Git for Windows.`;
    onDone(job);
  };
  p.on('error', (e) => finish(1, e));
  p.on('close', (code) => finish(code));
  return installState();
}
