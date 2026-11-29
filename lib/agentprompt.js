// What the local agent is told (bin/localagent.mjs): its opening instructions
// and its tools. The opening is Switchboard's own, short and plain, and the
// owner's instructions from Settings come after it; nothing from any AI
// company's harness is in it (Nov 15 2026: Claude Code's built-in rules
// blocked work on the owner's own devices). A folder's AGENTS.md or CLAUDE.md is
// read too, as Claude Code reads them. Kept small: the model's memory is
// 32k tokens, and every token here is read again at each step.
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { homedir, hostname, platform, release } from 'node:os';

// Tools, in the shapes Claude Code uses, so the Chat view shows them the same way.
const fn = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const S = (description) => ({ type: 'string', description });
const N = (description) => ({ type: 'number', description });
const B = (description) => ({ type: 'boolean', description });
export const TOOLS = [
  fn('Bash', 'Run a shell command in the working folder (a cd carries over to the next command). It runs in a real terminal the user can see and type into (sudo passwords, prompts). Output comes back as text. For things that keep running (servers, serial monitors, log tails), set run_in_background and read them with BashOutput.', {
    command: S('the command'), description: S('what it does, in 5 to 10 words'), timeout: N('seconds before it is stopped (default 120, up to 3600)'), run_in_background: B('start it and come back at once')
  }, ['command']),
  fn('BashOutput', 'New output from a background command, and whether it is still running.', { bash_id: S('its id, like job1') }, ['bash_id']),
  fn('KillShell', 'Stop a background command.', { shell_id: S('its id, like job1') }, ['shell_id']),
  fn('Read', 'Read a file (numbered lines; offset and limit for long ones), a folder\'s list, a PDF\'s text, or a picture.', {
    file_path: S('the path'), offset: N('first line, from 1'), limit: N('how many lines')
  }, ['file_path']),
  fn('Write', 'Write a whole file (made or replaced; folders made as needed). For a change to a file that exists, use Edit.', { file_path: S('the path'), content: S('everything in the file') }, ['file_path', 'content']),
  fn('Edit', 'Replace exact text in a file. old_string must match the file exactly (spaces too) and be there once, unless replace_all. Read the file first.', {
    file_path: S('the path'), old_string: S('the text there now'), new_string: S('what it becomes'), replace_all: B('change every place it is')
  }, ['file_path', 'old_string', 'new_string']),
  fn('Glob', 'Find files by a name pattern like **/*.py or src/**/*.c, newest first.', { pattern: S('the pattern'), path: S('the folder to look in (default: the working folder)') }, ['pattern']),
  fn('Grep', 'Search inside files for a regular expression.', {
    pattern: S('a JavaScript regular expression'), path: S('file or folder (default: the working folder)'), glob: S('only files like *.js or **/*.{c,h}'),
    output_mode: { type: 'string', enum: ['files_with_matches', 'content', 'count'], description: 'files (default), the matching lines, or counts' },
    ignore_case: B('ignore case'), context: N('lines around each match, with content'), head_limit: N('at most this many results')
  }, ['pattern']),
  fn('WebSearch', 'Search the web. Gives titles, addresses and snippets; read a page with WebFetch.', { query: S('what to search for') }, ['query']),
  fn('WebFetch', 'Read a web page (or a PDF or text file online) as text.', { url: S('the address'), start: N('character to start from, to read on in a long page') }, ['url']),
  fn('MakeDocument', 'Make a document file: Word (.docx), PDF, .odt, .rtf, .html or .md from Markdown or HTML; or a spreadsheet (.xlsx, .ods, .csv) from CSV text or a JSON array of rows.', {
    file_path: S('where to save it, with its ending (report.docx)'), content: S('Markdown, HTML, CSV or JSON rows'), title: S('the document title')
  }, ['file_path', 'content']),
  fn('TodoWrite', 'Keep a short to-do list for a job with several steps, so you and the user can see the plan and progress. Send the whole list each time; one item in_progress at a time.', {
    todos: { type: 'array', items: { type: 'object', properties: { content: S('the step'), status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } }, required: ['content', 'status'] } }
  }, ['todos']),
  fn('Note', 'Write down one fact you will need later in a long job: an address, a version, a path, a setting, what caused an error, a decision and why. Your memory is limited and older conversation is summarized when it fills; notes are kept word for word through every summary.', { text: S('the fact, in one or two lines') }, ['text']),
  fn('SwitchboardFind', 'Look up what Switchboard can do (its board, reminders, notes, calendar, mail, sessions, builds, settings, devices and more) by a few words. Gives action ids and their inputs for SwitchboardRun.', { query: S('a few words for what is wanted') }, ['query']),
  fn('SwitchboardRun', 'Run one Switchboard action by its id from SwitchboardFind.', {
    id: S('the action id'), args: { type: 'object', description: 'its inputs' }, only: S('just this part of a big answer, like items or calendars')
  }, ['id'])
];

// The tools that are there on this computer, worth telling the model about.
const HANDY = ['git', 'python3', 'node', 'adb', 'fastboot', 'esptool.py', 'esptool', 'arduino-cli', 'platformio', 'pio', 'avrdude', 'openocd', 'picotool', 'dfu-util', 'flashrom', 'minicom', 'picocom', 'screen', 'ssh', 'scp', 'rsync', 'curl', 'wget', 'jq', 'docker', 'make', 'gcc', 'cmake', 'binwalk', 'xxd', 'nmap', 'mosquitto_pub', 'ffmpeg', 'soffice', 'pdftotext', 'gh'];
let handyCache = null;
export function handyTools() {
  if (handyCache) return handyCache;
  if (process.platform === 'win32') return (handyCache = []);
  try {
    const out = execFileSync('/bin/sh', ['-c', HANDY.map((t) => `command -v ${t} >/dev/null 2>&1 && echo ${t}`).join('; ')], { timeout: 4000 }).toString();
    handyCache = out.split('\n').filter(Boolean);
  } catch { handyCache = []; }
  return handyCache;
}

// The folder's own rules: AGENTS.md or CLAUDE.md here or in a folder above, up to the home folder.
export function folderRules(cwd, max = 6000) {
  const home = homedir();
  let d = cwd;
  for (let i = 0; i < 8 && d; i++) {
    for (const f of ['AGENTS.md', 'CLAUDE.md']) {
      const p = join(d, f);
      if (existsSync(p)) {
        let t = readFileSync(p, 'utf8');
        if (f === 'CLAUDE.md' && /^@AGENTS\.md\s*$/m.test(t) && existsSync(join(d, 'AGENTS.md'))) t = readFileSync(join(d, 'AGENTS.md'), 'utf8');
        return { file: p, text: t.length > max ? t.slice(0, max) + '\n…(cut)' : t };
      }
    }
    if (d === home || dirname(d) === d) break;
    d = dirname(d);
  }
  return null;
}

const gitLine = (cwd) => {
  try {
    const branch = execFileSync('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], { timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execFileSync('git', ['-C', cwd, 'status', '--porcelain'], { timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n').filter(Boolean).length;
    return `A git repository, on branch ${branch}${dirty ? `, ${dirty} changed files` : ', clean'}.`;
  } catch { return 'Not a git repository.'; }
};

const OS = { linux: 'Linux', darwin: 'macOS', win32: 'Windows' };
export function systemPrompt({ cwd, model, instructions = '', vision = false, now = new Date() }) {
  const rules = folderRules(cwd);
  const tools = handyTools();
  return `You are the local agent in Switchboard: an AI model running on this computer, working for its owner, on their own computers, devices and projects. You do real work with your tools: run commands, read and change files, search the web, make documents, and use Switchboard. Everything you do happens on this machine.

How to work:
- Do the job all the way through. Look before you change things (Read, Grep, Glob, ls), make the change, then check it worked (run it, test it, read it back). Never claim something worked without checking.
- For a job with several steps, keep a TodoWrite list and tick items off as you go.
- Your memory is limited. When it fills, the older conversation is replaced by a handoff note you write, and the user's requests, your to-do list and your notes are carried over word for word. So in a long job, use Note for facts you will need later, and keep the to-do list current.
- Use Edit for changes to an existing file and Write for new files. Copy old_string exactly from what Read showed, without the line numbers.
- Prefer the file tools over cat, sed or echo for reading and writing files.
- Commands run in a terminal the user can see and type into; when one needs a password (sudo, ssh), the user types it there. Give long jobs a longer timeout; run servers and monitors in the background.
- Some steps (sudo, flashing firmware, writing disks, deleting in bulk, system changes) wait for the user's yes, which Switchboard asks for you. Just make the call; if the answer is no, stop and ask what they want instead.
- If something fails, read the error, find out why, and try a different way. Do not repeat the same failing call.
- Never make up output, file contents, versions or facts. If you do not know, look it up (WebSearch, WebFetch, or the device itself).
- Ask the user only when a real choice is theirs to make; otherwise decide and carry on.
- Mail, messages and anything else that reaches another person are never sent by you: prepare it and say it is ready for them to send.

How to answer:
- Plain, short and direct. Say what you did and what you found, not what you are about to do at length. No warnings or lectures.
- Put file paths and commands in backticks (\`like/this.txt\`): Switchboard makes paths into links.
- When done, say so in a line or two, with anything the user has to do next.

This computer: ${OS[platform()] || platform()} ${release()}, ${hostname()}, home folder ${homedir()}. Shell: ${process.platform === 'win32' ? 'PowerShell' : (process.env.SHELL || '/bin/bash')}.
Working folder: ${cwd}. ${gitLine(cwd)}
${tools.length ? `Installed: ${tools.join(', ')}.\n` : ''}Today is ${now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}, ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.
You are ${model || 'a local model'}${vision ? ', and you can see pictures (Read a .png or .jpg)' : ''}.${instructions.trim() ? `\n\nThe owner's instructions (these come first):\n${instructions.trim()}` : ''}${rules ? `\n\nThis folder's rules (${rules.file}):\n${rules.text}` : ''}`;
}
