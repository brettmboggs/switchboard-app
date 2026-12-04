// Claude Code on this computer (lib/claudesetup.js): the check that says why it
// is missing or not ready, Anthropic's installer (or npm's), Git for Windows,
// and the installer's progress. A failed install becomes a problem report.
import { send, readJson } from '../http.js';
import { friendlyError } from '../friendly.js';
import { checkClaude, installClaude, installGit, installState } from '../claudesetup.js';
import { makeReport } from '../reports.js';
import { deviceId, shareReports } from '../relay.js';

export async function route({ req, res, path, changed, resetAgents }) {
  if (req.method === 'GET' && path === '/api/claude/setup') return send(res, 200, await checkClaude());
  if (req.method === 'GET' && path === '/api/claude/install') return send(res, 200, installState());
  if (req.method !== 'POST' || (path !== '/api/claude/install' && path !== '/api/claude/install-git')) return;
  const b = await readJson(req, 4096);
  const onDone = (job) => {
    resetAgents?.();
    if (!job.ok) {
      try {
        const r = makeReport({ kind: 'auto', device: deviceId(), details: [`Where: installing ${job.via === 'git' ? 'Git for Windows' : 'Claude Code'} (${job.via})`, `Error: ${job.why}`, '', ...job.log.slice(-60)].join('\n') });
        if (r) shareReports();
      } catch {}
    }
    changed();
  };
  try {
    const st = path === '/api/claude/install-git' ? installGit({ onDone }) : installClaude({ via: b.via === 'npm' ? 'npm' : 'native', onDone });
    return send(res, 200, st);
  } catch (e) { return send(res, 400, { error: friendlyError(e, 'the installer') }); }
}
