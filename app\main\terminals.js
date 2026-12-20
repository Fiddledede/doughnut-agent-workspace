// Terminals and agent sessions (node-pty): starting agents with their settings and tools, session files, and finding
// saved conversations to resume.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { S } = require('./state');
const { agentDir, logProblem, pdir, readJson, safe, toWin, writeJson } = require('./util');
const Plugins = require('./plugins');
const Tools = require('./tools');
const Files = require('./files');
const Code = require('./code');

// Codex's tools go on its start command: -c "mcp_servers.<name>.command='...'" and so on (checked in `codex mcp list` 0.163,
// 2026-10-19). Values are TOML literal strings ('...', backslashes kept as they are). The line is typed into cmd.exe, so a
// value holding ' " % or a line break cannot be passed safely and that tool is left out (and logged).
// The app's own server also gets the session's file (DOUGHNUT_SESSION), so changes can be labelled with the session.
function codexMcpFlags(id, pid) {
  const lit = (v) => { v = String(v); if (/['"%\r\n]/.test(v)) throw new Error('it contains a character that cannot be passed on the command line: ' + v); return "'" + v + "'"; };
  let out = '';
  for (const t of Tools.loadTools().mcp) {
    if (!Tools.usable(t, pid) || !(t.agents || []).includes('codex') || !/^[a-z0-9_-]+$/i.test(t.name)) continue;
    try {
      const env = { ...(t.env || {}), ...(t.builtin ? { DOUGHNUT_SESSION: sessFile(id) } : {}) };
      const key = 'mcp_servers.' + t.name;
      out += ` -c "${key}.command=${lit(t.command)}" -c "${key}.args=[${(t.args || []).map(lit).join(', ')}]"` +
        (Object.keys(env).length ? ` -c "${key}.env={${Object.entries(env).map(([k, v]) => k + '=' + lit(v)).join(', ')}}"` : '') +
        (t.builtin ? ` -c "${key}.tool_timeout_sec=660"` : '');   // Codex gives up on a tool after 60 s by default; an Ask pop-up may wait 10 minutes
    } catch (err) { logProblem('Codex tools', `${t.label} was not given to Codex: ${err.message}`); }
  }
  return out;
}
// Goose (feature area, checked with 1.60.2 on 2026-11-24): each server as one --with-extension "name:ENV=value command args"
// on its start line, values with spaces in double quotes (Goose splits the text like a shell; a quoted path with spaces
// worked, and all 25 of the app's tools were listed). Typed into cmd.exe, so a value holding " % & | < > ^ or a line break
// cannot be passed safely and that tool is left out (and logged).
function gooseMcpFlags(id, pid) {
  const q = (v) => { v = String(v); if (/["%&|<>^\r\n]/.test(v)) throw new Error('it contains a character that cannot be passed on the command line: ' + v); return /\s/.test(v) ? '\\"' + v + '\\"' : v; };
  let out = '';
  for (const t of Tools.loadTools().mcp) {
    if (!Tools.usable(t, pid) || !(t.agents || []).includes('goose') || !/^[a-z0-9_-]+$/i.test(t.name)) continue;
    try {
      const env = { ...(t.env || {}), ...(t.builtin ? { DOUGHNUT_SESSION: sessFile(id) } : {}) };
      out += ` --with-extension "${t.name}:${Object.entries(env).map(([k, v]) => k + '=' + q(v)).concat([t.command, ...(t.args || [])].map(q)).join(' ')}"`;
    } catch (err) { logProblem('Goose tools', `${t.label} was not given to Goose: ${err.message}`); }
  }
  return out;
}
// Settings an agent takes from the environment when its tab starts: a trust level given as {"env": {...}} in its profile, and
// for "mcp": {"env": "<variable>", "format": "opencode"} its tools as OpenCode's inline config (OPENCODE_CONFIG_CONTENT), with
// the trust level's permission rules merged in. Nothing is written to the agent's own config files.
// OpenCode 2 (checked with 2.2.7, 2026-11-14; docs/agents.md): its servers sit under mcp.servers, each with codemode off so
// its tools are listed by name (by default they hide inside one "execute" tool), and its permission rules
// ({ action, resource, effect }, the last match wins) go in the same config: it no longer reads OPENCODE_PERMISSION, and its
// own agent allows everything, so without them every tab ran as if on Full bypass. The profile keeps the rules in
// OPENCODE_PERMISSION (which OpenCode ignores) and they are moved into the config here. Its tabs run --standalone (each its
// own server), because a shared background server keeps the settings of whichever tab started it.
// A profile's own "env" is given every time; "{home}" in it is a folder for that agent's data next to the workspace
// ("Agent homes/<id>"), so an agent whose own default is on C: (OpenCode) keeps its data with your other work.
const agentHome = (id) => { const d = path.join(path.dirname(S.root), 'Agent homes', safe(id)); fs.mkdirSync(d, { recursive: true }); return d; };
const profileEnv = (prof) => Object.fromEntries(Object.entries((prof && prof.env) || {}).map(([k, v]) => [k, String(v).includes('{home}') ? String(v).replace(/\{home\}/g, agentHome(prof.id)) : String(v)]));
// The project folders an agent may work in besides Agent files ("workDirs" in its profile): a start option such as
// "--add-dir {dir}" (Codex, Antigravity), or {"permission": "<variable>"} for OpenCode, whose permission settings get them
// as allowed "external_directory" patterns. Claude Code is told in its settings file (main/rules.js).
// "workDirsSkip": the trust levels that start without them. Codex at Ask runs read-only, and 0.165.0 then stops at once
// with "Error adding directories: Ignoring --add-dir ... effective permissions do not allow additional writable roots"
// (a regression test, 2026-11-12); read-only, it can still read the projects.
// extra: more folders (Agent files, for a tab that starts in a code folder, step 17)
function workDirFlags(prof, trust, extra) {
  if (!prof || typeof prof.workDirs !== 'string' || !prof.workDirs.includes('{dir}')) return '';
  if (Array.isArray(prof.workDirsSkip) && prof.workDirsSkip.includes(String(trust || ''))) return '';
  return [...(extra || []), ...require('./rules').agentWorkDirs()].filter((d) => !/["%\r\n]/.test(d)).map((d) => ' ' + prof.workDirs.replace('{dir}', '"' + d.replace(/\\$/, '') + '"')).join('');
}
// A first message the agent starts with (the app's "design a project style" request): "startPrompt" in its profile says how
// it takes one ("{text}" last on the line for Claude Code and Codex, "-i {text}" for Antigravity, "--prompt {text}" for
// OpenCode). The line is typed into cmd.exe, so the message goes in double quotes without quotes, % or line breaks.
function startPrompt(prof, text) {
  if (!prof || typeof prof.startPrompt !== 'string' || !prof.startPrompt.includes('{text}') || !text) return '';
  const t = String(text).replace(/[\r\n]+/g, ' ').replace(/["%]/g, '').trim().slice(0, 1500);
  return t ? ' ' + prof.startPrompt.replace('{text}', '"' + t + '"') : '';
}
// Antigravity's settings for that session only (its --settings takes a file of settings.json keys, never saved; the maintainer's yes
// 2026-11-14): written next to the session file and named on the start line. Its own settings file is not touched.
// - Its status line. Antigravity runs the command with no shell, split at spaces, quotes and all (a regression test 2026-11-14: "-File
//   '"C:/Users/the maintainer/Projects/Workspace' failed", 30 times, then it switched it off), so the script is named inside an encoded
//   command (base64 of UTF-16 text, PowerShell's own way), which has no spaces.
// - The app's own tools allowed (permissions.allow, "mcp(doughnut/<tool>)"): it asked before every one, even on Auto, which
//   the app's own trust level already covers (an Ask tab still gets the app's pop-up for a change). Tested with agy -p
//   (1.5.9): with the file, read_page ran; without it, "auto-denied".
function statusFlag(prof, id, pid) {
  if (!prof || prof.statusLine !== 'settings') return '';
  try {
    const ps1 = require('./notices').notifyCommand('agy-status')[6];
    const enc = Buffer.from(`$ProgressPreference = 'SilentlyContinue'; & '${ps1.replace(/'/g, "''")}' agy-status`, 'utf16le').toString('base64');   // no progress noise in its line
    const doughnut = Tools.loadTools().mcp.find((t) => t.builtin);
    const allow = doughnut && Tools.usable(doughnut, pid) && (doughnut.agents || []).includes(prof.id)
      ? [...require('./mcp-tools').MCP_TOOLS, ...require('./plugin-helpers').pluginTools()].map((t) => `mcp(${doughnut.name}/${t.name})`) : [];
    const f = sessFile(id).replace(/\.txt$/i, '.status.json');
    fs.writeFileSync(f, JSON.stringify({ statusLine: { type: 'command', command: `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${enc}`, stack_with_default: true },
      ...(allow.length ? { permissions: { allow } } : {}) }, null, 2));
    return ` --settings "${f}"`;
  } catch { return ''; }
}
// A reminder as the first message of a new conversation (profile "startReminder"; Antigravity, the maintainer's yes 2026-11-14: a new
// session often misses the app's tools until reminded). Not for a resumed one; with a first message of the app's own (a
// hand over, a style request) it goes after it. It starts with "(Doughnut Workspace", so the conversation view leaves it out.
// The start line and its first message. Goose takes a first message only in its "run" form ("promptArgs"; checked with
// 1.60.2 on 2026-11-24: `goose run --interactive -t "…"` answers, then stays open as a normal conversation), so its start words
// ("args", "session") are swapped when there is a message to start with; a resumed conversation starts with none.
function startCommand(prof, command, first) {
  command = String(command || '');
  if (!prof || typeof prof.promptArgs !== 'string' || typeof prof.args !== 'string') return { command, firstArg: startPrompt(prof, first) };
  const was = prof.cmd + ' ' + prof.args;
  if (!first || !command.startsWith(was) || /(^|\s)(-r|--resume)\b/.test(command)) return { command, firstArg: '' };
  return { command: prof.cmd + ' ' + prof.promptArgs + command.slice(was.length), firstArg: startPrompt(prof, first) };
}
function withReminder(prof, command, prompt) {
  const r = prof && typeof prof.startReminder === 'string' ? prof.startReminder : '';
  const resumed = prof && prof.resume && [prof.resume.open, prof.resume.last].filter(Boolean).some((x) => String(command).includes(String(x).split(' ')[0]));
  if (!r || resumed) return prompt || '';
  return prompt ? `${prompt} ${r.replace(/ Reply only: Ready\.$/, '')}` : r;
}
// Tools per project (feature area): an agent whose profile has "mcp": { "session": "... {file} ..." } (Claude Code:
// "--mcp-config {file} --strict-mcp-config", checked 2.1.312 on 2026-10-28) gets a file of its own per session with only its
// project's servers, in place of the shared one in Agent files. That file still decides for Claude Code started outside the
// app, and a "no" you gave Claude Code about a server still applies (checked the same day).
const sessMcpFile = (id) => sessFile(id).replace(/\.txt$/, '.mcp.json');
function sessionMcp(prof, id, pid) {
  if (!prof || !prof.mcp || !prof.mcp.session) return '';
  const f = sessMcpFile(id);
  if (/["%\r\n]/.test(f)) { logProblem('Agent tools', `${prof.name} got the shared tools file instead of its project's: the workspace path holds a character that cannot go on the command line.`); return ''; }
  try { fs.writeFileSync(f, JSON.stringify({ mcpServers: Tools.sessionServers(prof.id, pid, prof.mcp.format) }, null, 2)); }
  catch (err) { logProblem('Agent tools', `${prof.name} got the shared tools file instead of its project's: ${err.message}`); return ''; }
  return ' ' + prof.mcp.session.replace('{file}', '"' + f + '"');
}
// local: a model on this PC (step 14, the Local AI add-on), { model, host, context }, checked here again. A profile's "local"
// may name it in the agent's settings ("model": OpenCode's "ollama/<name>") or give it settings in the environment ("env":
// Claude Code's server address and working memory), with {model}, {host} and {context} filled in (checked 2026-11-18, docs/agents.md).
const LOCAL_MODEL = /^[a-z0-9][a-z0-9._-]{0,60}(:[a-z0-9._-]{1,40})?$/;
const cleanLocal = (l) => (l && typeof l === 'object' && LOCAL_MODEL.test(String(l.model)) && /^127\.0\.0\.1:\d{2,5}$/.test(String(l.host)) && Number.isInteger(l.context) && l.context >= 4096 && l.context <= 1048576 ? l : null);
const fillLocal = (s, l) => String(s).replace(/\{model\}/g, l.model).replace(/\{host\}/g, l.host).replace(/\{context\}/g, String(l.context));
function agentEnv(prof, trust, id, pid, localIn, extraDirs) {
  const local = cleanLocal(localIn);
  if (!prof) return {};
  const lv = prof.trust && trust ? prof.trust[trust] : null, env = profileEnv(prof);
  Object.assign(env, (lv && typeof lv === 'object' && lv.env) || {});
  const wp = prof.workDirs && typeof prof.workDirs === 'object' && prof.workDirs.permission;
  let rules = null;
  if (wp && env[wp]) {   // OpenCode: the trust level's rules; where outside folders are asked about, the work folders are allowed after (the last match wins)
    try {
      rules = JSON.parse(env[wp]); if (!Array.isArray(rules)) rules = null;
      if (rules && rules.some((r) => r && r.action === 'external_directory' && r.effect !== 'allow')) {
        for (const d of [...(extraDirs || []), ...require('./rules').agentWorkDirs()]) rules.push({ action: 'external_directory', resource: d.replace(/\\/g, '/') + '/*', effect: 'allow' }, { action: 'external_directory', resource: d + '\\*', effect: 'allow' });
      }
    } catch { rules = null; }
    delete env[wp];
  }
  if (prof.mcp && prof.mcp.format === 'opencode') {
    let conf = {}; try { conf = env[prof.mcp.env] ? JSON.parse(env[prof.mcp.env]) : {}; } catch { conf = {}; }
    conf.mcp = { servers: {} };
    for (const t of Tools.loadTools().mcp) {
      if (!Tools.usable(t, pid) || !(t.agents || []).includes(prof.id)) continue;
      conf.mcp.servers[t.name] = { type: 'local', command: [t.command, ...(t.args || [])], codemode: false, environment: { ...(t.env || {}), ...(t.builtin ? { DOUGHNUT_SESSION: sessFile(id) } : {}) },
        ...(t.builtin ? { timeout: { execution: 660000 } } : {}) };   // an Ask pop-up may wait 10 minutes
    }
    if (rules && rules.length) conf.permissions = [...(Array.isArray(conf.permissions) ? conf.permissions : []), ...rules];
    if (local && prof.local && typeof prof.local.model === 'string') conf.model = fillLocal(prof.local.model, local);
    env[prof.mcp.env] = JSON.stringify(conf);
  }
  if (local && prof.local && prof.local.env && typeof prof.local.env === 'object') for (const [k, v] of Object.entries(prof.local.env)) env[k] = fillLocal(v, local);
  return env;
}

// ---------- agents: real terminals (node-pty) ----------
let nodePty = null;
try { nodePty = require('node-pty'); } catch { /* reported to the user when they open a terminal */ }
const ptys = new Map();
let ptyCount = 0;

// Windows only hands new or changed settings (PATH, CODEX_HOME, ...) to programs started after the change, so an app
// started from an older terminal would not find an agent installed since, or would send Codex to the wrong folder.
// So terminals and the agent check get your current settings, read from the registry: missing variables are added and
// new PATH folders are put in front (nothing the app was started with is removed).
function regValues(key) {
  const out = {};
  try {
    const txt = require('child_process').execFileSync('reg.exe', ['query', key], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
    for (const ln of txt.split(/\r?\n/)) { const m = /^ {4}(\S+) {4}(REG_SZ|REG_EXPAND_SZ) {4}(.*)$/.exec(ln); if (m) out[m[1]] = { v: m[3], expand: m[2] === 'REG_EXPAND_SZ' }; }
  } catch { /* cannot read it: keep what the app started with */ }
  return out;
}
function freshEnv(env) {
  const keyOf = (name) => Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  const expand = (x) => (x.expand ? x.v.replace(/%([^%]+)%/g, (m, n) => { const k = keyOf(n); return k ? env[k] : m; }) : x.v);
  const sys = regValues('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), user = regValues('HKCU\\Environment');
  for (const vars of [sys, user]) for (const [n, x] of Object.entries(vars)) if (n.toLowerCase() !== 'path' && !keyOf(n)) env[n] = expand(x);
  const pk = keyOf('Path') || 'Path', seen = new Set(), parts = [];
  for (const p of [sys.Path || sys.PATH, user.Path || user.PATH].filter(Boolean).flatMap((x) => expand(x).split(';')).concat(String(env[pk] || '').split(';'))) {
    const t = p.trim(); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); parts.push(t); }
  }
  env[pk] = parts.join(';');
  return env;
}
// Codex's own folder: CODEX_HOME if set, otherwise ~/.codex (the maintainer's pointed at A: until 2026-11-07, removed when A: failed). The same one Codex in the app's terminals uses.
function codexHome() { const e = freshEnv({ ...process.env }), k = Object.keys(e).find((x) => x.toUpperCase() === 'CODEX_HOME'); return (k && e[k]) || path.join(require('os').homedir(), '.codex'); }
ipcMain.handle('detect-agents', async (e, cmds) => {
  const out = {}, env = freshEnv({ ...process.env });
  await Promise.all((cmds || []).filter((c) => /^[\w.-]+$/.test(c)).map((c) => new Promise((resolve) => {
    execFile('where.exe', [c], { windowsHide: true, timeout: 5000, env }, (err) => { out[c] = !err; resolve(); });
  })));
  return out;
});
// Is this agent signed in? Its profile's "signedIn" says what to add to its command (Codex: "login status", which ends with
// code 0 only when signed in). true, false, or null when it has no such check or the check did not answer in 10 s. The
// crew setup reads it (a regression test 2026-11-07: two signed-out Codex tabs were recommended and never checked in).
ipcMain.handle('agent-signed-in', (e, id) => {
  const prof = Plugins.allAgents().find((a) => a.id === id);
  if (!prof || !prof.signedIn) return null;
  return new Promise((resolve) => {
    execFile('cmd.exe', ['/d', '/s', '/c', `${prof.cmd} ${prof.signedIn}`], { windowsHide: true, timeout: 10000, env: freshEnv({ ...process.env }) }, (err, out) => {
      // signedInKey: the answer is a JSON field in what it prints (Claude Code: auth status, "loggedIn"; stage 10b)
      if (prof.signedInKey) { try { const j = JSON.parse(String(out || '').trim()); return resolve(typeof j[prof.signedInKey] === 'boolean' ? j[prof.signedInKey] : null); } catch { return resolve(null); } }
      resolve(!err ? true : (err.killed || err.code === 'ENOENT' || typeof err.code !== 'number') ? null : false);
    });
  });
});

// Windows PowerShell can fail to load PSReadLine when it inherits PowerShell 7's module paths
// from the terminal that launched the app, so those paths are dropped for new terminals.
// Agents put downloads and scratch files in the temporary folder, which Windows keeps on C: (a regression test 2026-10-23: Claude
// Code fetched an asset there first). Their terminals get one next to the workspace instead ("Doughnut Cache\agent-temp"),
// for Windows programs (TEMP, TMP) and Unix-style tools such as Git Bash (TMPDIR). Files older than a week go at each start.
const AGENT_TEMP_DAYS = 7;
const agentTempDir = () => path.join(path.dirname(S.root), 'Doughnut Cache', 'agent-temp');
function agentTemp() {
  const d = agentTempDir();
  try { fs.mkdirSync(d, { recursive: true }); } catch { return {}; }   // cannot be made: the usual temporary folder is used
  return { TEMP: d, TMP: d, TMPDIR: d };
}
function tidyAgentTemp() {
  const d = agentTempDir(), old = Date.now() - AGENT_TEMP_DAYS * 86400000;
  let names = []; try { names = fs.readdirSync(d); } catch { return; }
  for (const n of names) { const f = path.join(d, n); try { if (fs.statSync(f).mtimeMs < old) fs.rmSync(f, { recursive: true, force: true }); } catch { /* in use: next time */ } }
}
function cleanEnv() {
  const env = freshEnv({ ...process.env });
  for (const k of Object.keys(env)) if (/^psmodulepath$/i.test(k)) delete env[k];
  // When the app itself was started from inside a Claude Code session, that session's markers would be passed on and
  // Claude Code in the app would think it is a helper of that session (it then turns off saving its conversations, so
  // nothing can be resumed). Settings you chose yourself, such as CLAUDE_CONFIG_DIR or ANTHROPIC_ ones, are kept.
  // Claude Code also sets NO_COLOR=1 for the commands it runs, so an app started by an agent gave every tab colourless
  // agents (a regression test 2026-11-07); dropped only then, so a NO_COLOR you set yourself in Windows is kept.
  if (process.env.CLAUDECODE && !regValues('HKCU\\Environment').NO_COLOR) for (const k of Object.keys(env)) if (/^no_color$/i.test(k)) delete env[k];
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SSE_PORT', 'CLAUDE_CODE_SESSION_ATTENDED',
    'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_PID', 'CLAUDE_EFFORT']) delete env[k];
  return env;
}

const sessDir = () => path.join(agentDir(), 'Sessions');
const sessFile = (id) => {   // ids are the app's own counter; anything else from the screen could point the name elsewhere
  if (!/^\d{1,9}$/.test(String(id))) throw new Error('not a session number: ' + String(id).slice(0, 40));
  return path.join(sessDir(), 'session-' + id + '.txt');
};
function readSessions() {
  const out = {};
  try {
    for (const f of fs.readdirSync(sessDir())) {
      const mt = /^session-(\d+)\.txt$/.exec(f); if (!mt) continue;
      const first = (fs.readFileSync(path.join(sessDir(), f), 'utf8').split(/\r?\n/)[0] || '');
      const v = first.replace(/^\s*project\s*:\s*/i, '').trim();
      out[mt[1]] = /^(none|no project.*)?$/i.test(v) ? '' : v.slice(0, 60);
    }
  } catch { /* none yet */ }
  return out;
}
let sessWatcher = null, sessTimer = null;
function watchSessions() {
  if (sessWatcher) return;
  try {
    sessWatcher = fs.watch(sessDir(), { persistent: false }, () => {
      clearTimeout(sessTimer);
      sessTimer = setTimeout(() => { if (S.win && !S.win.isDestroyed()) S.win.webContents.send('sessions-changed', readSessions()); }, 250);
    });
  } catch { /* the label just stays as it was */ }
}
// The small file each session reads to know its project. Its first line also decides which group the session tab sits in.
function writeSessFile(id, pid) {
  let proj = '';
  if (pid && fs.existsSync(pdir(pid))) proj = String(readJson(path.join(pdir(pid), 'project.json'), {}).title || pid);
  fs.writeFileSync(sessFile(id), 'Project: ' + (proj || 'none') + '\n' + (proj ? 'Folder: ../Project files/' + path.basename(pdir(pid)) + '\n' + Files.linksOf(pid).map((x) => 'Linked folder: ' + x.path + '\n').join('') : '') +
    (sessTools.get(id) || '') + '\n(This file belongs to one agent session. Its first line feeds the label on the session tab in the app.)\n');
  return proj;
}
// Tools per project (feature area, the maintainer's concern 2026-10-28: a project may never get a server it needs because nobody knew
// to switch it on). The session file lists the installed servers this tab did not get, so the agent can ask for one with
// ask_for_tool instead of struggling without it. Worked out for the project the tab started in (servers load at start), and
// kept when the tab moves. An agent that reads one list for the whole workspace (Antigravity) only misses switched-off ones.
const sessTools = new Map();
function offTools(prof, pid) {
  if (!prof || !prof.mcp) return '';
  const scope = prof.mcp.file && !prof.mcp.session ? null : pid;
  const off = Tools.loadTools().mcp.filter((t) => !t.builtin && !t.held && Tools.found(t) && (t.agents || []).includes(prof.id) && !Tools.usable(t, scope));
  return off.length ? 'MCP servers installed but off for this session (ask_for_tool asks me to switch one on):\n' + off.map((t) => `- ${t.label} ("${t.name}")` + (t.about ? ': ' + String(t.about).slice(0, 120) : '') + '\n').join('') : '';
}
// Moving a session tab to another project tells the agent too, through its session file.
ipcMain.handle('pty-project', (e, id, pid) => { try { return writeSessFile(id, pid || null); } catch (err) { return { error: err.message }; } });
// Code projects (feature area, main/code.js): an agent tab on a project with a code folder starts in that folder, as
// every coding tool does, and gets the app's rules and tools on its start line instead (checked live with each agent on
// 2026-11-24, docs/agents.md). Its profile's "code" says how: "args" ({rules} = this tab's rules file, {agents} = Agent
// files, {pointer} = a sentence pointing to the rules file), "env" (also {rulesFwd}, the path with forward slashes) and
// "config" (merged into its config text, OpenCode). An agent without "code" (Antigravity, which reads its rules and tools
// only from the folder it starts in) starts in Agent files as before. A plain terminal and a custom command start there too.
// The tab's rules file says where everything is, then holds the agent's rules file from Agent files.
function codeRules(id, prof, pid, code, programs) {
  const f = sessFile(id).replace(/\.txt$/, '.rules.md');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  let rules = ''; try { rules = fs.readFileSync(path.join(agentDir(), (prof && prof.rules) || 'AGENTS.md'), 'utf8'); } catch { /* written at the next start */ }
  const title = String((readJson(path.join(pdir(pid), 'project.json'), {}) || {}).title || pid);
  fs.writeFileSync(f, [
    '# Doughnut Workspace: this tab is in a code project',
    `You started in the code folder of the project "${title}": ${code.folder}. Work on the code here; the folder's own rules files (AGENTS.md, CLAUDE.md) apply too.`,
    `Doughnut Workspace's own folders are elsewhere: Agent files (these rules, Guides/, Hand overs/) is ${agentDir()}, and the projects are in ${require('./util').projectsDir()}. Where the rules below give a path such as \`Guides/…\` or \`../Project files/…\`, it is relative to Agent files.`,
    'The code_project tool runs the project the way its Run button does (and reads the output), opens it in my browser to show me, lists what changed in this folder since this tab started, and sets its Run command.',
    code.run ? `Its Run command: \`${code.run}\`. If you change how the project starts, set the new command with code_project (setup).`
      : 'It has no Run command yet. Once there is something to run, work out the command that starts it (installing what it needs first, if anything) and set it with code_project (setup), so my Run button works.',
    ...(programs ? [programs] : []),
    '', '---', '', rules].join('\n'));
  return f;
}
const quoteArg = (v) => '"' + String(v).replace(/["%\r\n]/g, '') + '"';
function codeFlags(prof, rulesFile) {
  const c = prof && prof.code; if (!c || typeof c.args !== 'string') return '';
  const pointer = `This tab belongs to Doughnut Workspace. Before anything else, read its rules in the file ${rulesFile} and follow them.`.replace(/['"%\r\n]/g, '');
  return ' ' + c.args.replace(/\{rules\}/g, quoteArg(rulesFile)).replace(/\{agents(?:\/([^}]*))?\}/g, (m, sub) => quoteArg(sub ? path.join(agentDir(), ...sub.split('/')) : agentDir())).replace(/\{pointer\}/g, pointer);
}
function codeEnv(prof, rulesFile, env) {
  const c = prof && prof.code; if (!c) return env;
  const fill = (v) => String(v).replace(/\{rules\}/g, rulesFile).replace(/\{rulesFwd\}/g, rulesFile.replace(/\\/g, '/')).replace(/\{agents\}/g, agentDir());
  if (c.env && typeof c.env === 'object') for (const [k, v] of Object.entries(c.env)) env[k] = fill(v);
  if (c.config && typeof c.config === 'object' && prof.mcp && prof.mcp.env) {   // OpenCode: lists in its config text are added to
    let conf = {}; try { conf = env[prof.mcp.env] ? JSON.parse(env[prof.mcp.env]) : {}; } catch { conf = {}; }
    for (const [k, v] of Object.entries(c.config)) conf[k] = Array.isArray(v) ? [...(Array.isArray(conf[k]) ? conf[k] : []), ...v.map(fill)] : typeof v === 'string' ? fill(v) : v;
    env[prof.mcp.env] = JSON.stringify(conf);
  }
  return env;
}
ipcMain.handle('pty-create', async (e, o) => {
  if (!nodePty) throw new Error('node-pty is not installed. Run: npm install node-pty');
  // Each session gets its own small file. It starts with the project open on screen, and the agent changes the first line if it moves to another project.
  const id = ++ptyCount;
  let proj = '';
  const asCmd = !!o.command;   // agents run inside cmd.exe, the plain terminal is PowerShell
  // which agent this is: the profile the screen named, or (for a custom command such as "codex …") the one whose program it starts
  const cmd0 = String(o.command || '').trim().split(/\s+/)[0], prof = (o.agentId && Plugins.agentById(o.agentId)) || (cmd0 && Plugins.allAgents().find((a) => a.cmd.toLowerCase() === cmd0.toLowerCase())) || null;
  const find = prof && prof.resume ? prof.resume.find : '';
  const pid = o.pid && fs.existsSync(pdir(o.pid)) ? o.pid : null;   // the project the tab starts in: its tools (feature area)
  // every agent starts in Agent files, so they all find the rules and can reach every project; in a code project, in its code folder (above)
  const code = Code.codeOf(pid), inCode = !!code && (o.run || (prof ? !!prof.code : true));
  const cwd = inCode ? code.folder : agentDir();
  try { const off = offTools(prof, pid); if (off) sessTools.set(id, off); } catch { /* the list is a help, not essential */ }
  try {
    fs.mkdirSync(sessDir(), { recursive: true });
    if (!ptys.size) for (const f of fs.readdirSync(sessDir())) { try { fs.unlinkSync(path.join(sessDir(), f)); } catch {} }   // leftovers from an earlier run
    proj = writeSessFile(id, o.pid);
    watchSessions();
  } catch { /* not essential */ }
  const rulesFile = inCode && prof && prof.code ? codeRules(id, prof, pid, code, await Code.programsLine().catch(() => '')) : '';
  const env = { ...cleanEnv(), ...agentTemp(), DOUGHNUT_SESSION: sessFile(id), DOUGHNUT_CONNECT: require('./mcp-server').connectFile(), ...codeEnv(rulesFile ? prof : null, rulesFile, agentEnv(prof, o.trust, id, pid, o.local, inCode ? [agentDir()] : [])) };
  if (o.run && inCode) { const port = await Code.freePort(); if (port) env.PORT = String(port); }   // the Run tab: a free port for the app it runs
  const proc = nodePty.spawn(asCmd ? 'cmd.exe' : 'powershell.exe', asCmd ? [] : ['-NoLogo'], { name: 'xterm-256color', cols: o.cols || 80, rows: o.rows || 24, cwd, env });
  if (inCode) { Code.noteStart(id, code.folder).catch(() => {}); if (o.run) Code.noteRun(id, pid, !!o.runOpen); }
  proc.agentCmd = cmd0;   // which agent this is, used to say who probably added a tool
  proc.agentId = prof ? prof.id : ''; proc.toolsPid = pid;   // for ask_for_tool: whose tools, loaded for which project
  proc.agentName = prof ? prof.name : asCmd ? 'A custom command' : 'PowerShell';   // for "checked by" labels (ptyLabel)
  if (find === 'antigravity' && !/--conversation\b/.test(o.command)) {   // to find which conversation this session becomes
    // --continue picks up the folder's most recent conversation, which Antigravity notes in its own file (not documented; may change)
    const last = /(^|\s)(-c|--continue)\b/.test(o.command) ? readJson(path.join(path.dirname(agyConvDir()), 'cache', 'last_conversations.json'), {})[cwd] || null : null;
    agyWatch.set(id, { seen: new Set(agyConvFiles()), conv: last });
  }
  if (find === 'opencode') {   // OpenCode: found later in its own session list; --continue is the newest one here now
    if (!/--session\b/.test(o.command)) agyWatch.set(id, /(^|\s)(-c|--continue)\b/.test(o.command) ? { conv: null, opencodeLast: true } : { opencodeSince: Date.now() - 5000, conv: null });
    if (/(^|\s)(-c|--continue)\b/.test(o.command)) opencodeSessions().then((l) => { const w = agyWatch.get(id); const n = l.sort((a, b) => b.updated - a.updated)[0]; if (w && n) w.conv = n.id; });
  }
  if (find === 'codex') {   // Codex: a new session is found later in its database; "resume --last" is the newest one here now
    const m = /^codex\s+resume\s+(--last|\S+)/.exec(String(o.command).trim());
    if (!m) agyWatch.set(id, { codexSince: Date.now() - 5000, conv: null });
    else if (m[1] === '--last') agyWatch.set(id, { conv: (codexThreads().sort((a, b) => b.updated - a.updated)[0] || {}).id || null });
  }
  if (find === 'goose') {   // Goose: a new conversation is found later in its database; "--resume" alone is its newest one here now
    if (!/--session-id\b/.test(o.command)) agyWatch.set(id, /(^|\s)(-r|--resume)\b/.test(o.command) ? { conv: (gooseSessions().sort((a, b) => b.updated - a.updated)[0] || {}).id || null } : { gooseSince: Date.now() - 5000, conv: null });
  }
  ptys.set(id, proc);
  const osc = prof && prof.notices === 'codex' ? require('./notices').oscSignal : null;   // Codex's own "waiting for approval" signal (main/notices.js)
  const gooseState = prof && prof.notices === 'goose' ? require('./notices').gooseSignal : null;   // Goose's own state on the terminal (main/notices.js)
  const tasks = require('./crews');   // signs of life keep an agent's task claims (feature area)
  const isRun = !!(o.run && inCode);
  proc.onData((d) => { toWin('pty-data', id, d); tasks.seen(id); if (isRun) Code.runData(id, d); if (osc && d.includes('\x1b]9;')) osc(id, d); if (gooseState && d.includes('\x1b]7501;')) gooseState(id, d); });
  proc.onExit(({ exitCode }) => { ptys.delete(id); sessTools.delete(id); Code.forget(id); Code.runs.delete(id); toWin('pty-exit', id, exitCode); for (const f of [sessFile(id), sessMcpFile(id), sessFile(id).replace(/.txt$/i, '.status.json'), sessFile(id).replace(/.txt$/i, '.rules.md')]) { try { fs.unlinkSync(f); } catch {} } });
  const { command, firstArg } = startCommand(prof, o.command, withReminder(prof, o.command, o.prompt));
  if (asCmd) proc.write(command + (prof && prof.mcp && prof.mcp.flags === 'codex' ? codexMcpFlags(id, pid) : '') + (prof && prof.mcp && prof.mcp.flags === 'goose' ? gooseMcpFlags(id, pid) : '') + sessionMcp(prof, id, pid) + (prof && prof.notices === 'codex' ? require('./notices').codexNotifyFlag() : '') + workDirFlags(prof, o.trust, inCode ? [agentDir()] : []) + (rulesFile ? codeFlags(prof, rulesFile) : '') + statusFlag(prof, id, pid) + firstArg + '\r');
  return { id, cwd, project: proj, code: inCode ? code.folder : '', run: isRun };
});
// ----- remembering sessions -----
// The session list (open tabs and History) lives in workspace/sessions.json, so it moves with the workspace.
ipcMain.handle('sessions-load', () => readJson(path.join(S.root, 'sessions.json'), { open: [], history: [] }));
ipcMain.handle('sessions-save', (e, d, titles) => { writeJson(path.join(S.root, 'sessions.json'), d); require('./activity').setTitles(titles); return true; });
// Is there a saved conversation to resume? Claude Code keeps one file per conversation in a folder named after the
// folder it ran in (every character that is not a letter or digit becomes "-"): Agent files, or a code folder (step 17).
const claudeDir = (dir) => path.join(require('os').homedir(), '.claude', 'projects', dir.replace(/[^A-Za-z0-9]/g, '-'));
const claudeDirs = () => [agentDir(), ...Code.codeFolders()].map(claudeDir);
const claudeConvFile = (id) => { const all = claudeDirs().map((d) => path.join(d, id + '.jsonl')); return all.find((f) => fs.existsSync(f)) || all[0]; };
// Antigravity has no flag to choose a conversation's ID up front, so the app notes which conversation files exist when a
// session starts and takes the first new one that appears. These are Antigravity's own files, not a documented feature,
// so this can break with an Antigravity update (it then just starts a fresh conversation).
const agyConvDir = () => path.join(require('os').homedir(), '.gemini', 'antigravity-cli', 'conversations');
const agyConvFiles = () => { try { return fs.readdirSync(agyConvDir()).filter((f) => /^[0-9a-f-]{36}\.db$/i.test(f)).map((f) => f.slice(0, 36)); } catch { return []; } };
const agyWatch = new Map();   // session id -> { seen: the files there at the start (or codexSince for Codex), conv: the one it became }
// Codex keeps its conversations ("threads") in a database, ~/.codex/state_<n>.sqlite. The app only reads it, never writes.
// Like Antigravity's files this is Codex's own, undocumented layout (checked with Codex 0.163), so an update can break it;
// then Codex sessions simply start fresh. Only threads that ran in Agent files are used. "used" = has a first message
// (its has_user_event column stayed 0 after a message in 0.163).
function codexThreads() {
  const dir = codexHome();
  let f; try { f = fs.readdirSync(dir).filter((x) => /^state_\d+\.sqlite$/.test(x)).sort((a, b) => parseInt(b.slice(6), 10) - parseInt(a.slice(6), 10))[0]; } catch { /* no Codex */ }
  if (!f) return [];
  let db;
  try {
    db = new (require('node:sqlite').DatabaseSync)(path.join(dir, f), { readOnly: true });
    const here = startDirs();
    return db.prepare('SELECT * FROM threads WHERE archived = 0').all()
      .filter((t) => here.has(path.resolve(String(t.cwd || '').replace(/^\\\\\?\\/, '')).toLowerCase()))
      .map((t) => ({ id: String(t.id), created: Number(t.created_at_ms) || Number(t.created_at) * 1000, updated: Number(t.updated_at_ms) || Number(t.updated_at) * 1000,
        used: !!(t.has_user_event || t.first_user_message), title: String(t.name || t.title || t.first_user_message || '').replace(/\s+/g, ' ').slice(0, 90) }));
  } catch { return []; } finally { try { db && db.close(); } catch { /* already closed */ } }
}
// OpenCode cannot be given a conversation ID either, but it lists its own conversations in a documented format
// (`opencode session list --format json`, checked with 1.19.3 on 2026-10-20): run with the same folders as its tabs, and
// only those that ran in Agent files are used. About a second per run, so it runs in the background and is kept for 10 s.
let ocCache = { t: 0, list: [] };
function opencodeSessions() {
  if (Date.now() - ocCache.t < 10000) return Promise.resolve(ocCache.list);
  // The test kit never runs a real agent. Once OpenCode 2 was installed (2026-11-12) this command started its real background
  // service, which kept a file open in the test copy and stalled the whole run. (OpenCode 2.2.7 lists them in the same shape;
  // --standalone keeps it off the shared background server, 2026-11-14.)
  if (globalThis.__kit) return Promise.resolve([]);
  const prof = Plugins.allAgents().find((a) => a.resume && a.resume.find === 'opencode');
  if (!prof) return Promise.resolve([]);
  // It lists a Git folder's conversations only when asked from that folder (checked 2026-11-24 with 2.3.2), so a code
  // folder is asked from itself; the lists are put together.
  const here = startDirs();
  const one = (dir) => new Promise((resolve) => {
    execFile('cmd.exe', ['/d', '/c', prof.cmd + ' --standalone session list --format json -n 60'], { cwd: dir, env: { ...cleanEnv(), ...profileEnv(prof) }, timeout: 15000, windowsHide: true, maxBuffer: 4e6 }, (err, out) => {
      let list = []; try { list = JSON.parse(String(out || '').trim() || '[]'); } catch { list = []; }
      resolve((Array.isArray(list) ? list : []).filter((x) => x && x.id && here.has(path.resolve(String(x.directory || '')).toLowerCase())));
    });
  });
  return Promise.all([agentDir(), ...Code.codeFolders()].map(one)).then((lists) => {
    const seen = new Set(), list = [];
    for (const x of lists.flat()) if (!seen.has(String(x.id))) { seen.add(String(x.id)); list.push({ id: String(x.id), created: Number(x.created) || 0, updated: Number(x.updated) || 0, title: String(x.title || '').replace(/\s+/g, ' ').slice(0, 90) }); }
    ocCache = { t: Date.now(), list }; return list;
  });
}
// The folders agents start in: Agent files, and every code folder (code projects, feature area), lower case.
const startDirs = () => new Set([agentDir(), ...Code.codeFolders()].map((d) => path.resolve(d).toLowerCase()));
// Goose keeps its conversations in a database in its home (GOOSE_PATH_ROOT, "Agent homes/goose": data/sessions/sessions.db,
// a "sessions" table with id like 20261124_3, name, working_dir, created_at and updated_at in UTC; checked with 1.60.2 on
// 2026-11-24). Read only, and only conversations that ran in Agent files are used. Its own layout, not a promised format.
const GOOSE_ID = /^\d{8}_\d{1,6}$/;
const gooseDb = () => path.join(path.dirname(S.root), 'Agent homes', 'goose', 'data', 'sessions', 'sessions.db');
const gooseTime = (s) => { const t = Date.parse(String(s || '').replace(' ', 'T') + 'Z'); return Number.isFinite(t) ? t : 0; };
function gooseSessions() {
  if (!fs.existsSync(gooseDb())) return [];
  let db;
  try {
    db = new (require('node:sqlite').DatabaseSync)(gooseDb(), { readOnly: true });
    const here = startDirs();
    return db.prepare("SELECT s.id, s.name, s.working_dir, s.created_at, s.updated_at, (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id AND m.role = 'user') AS n FROM sessions s WHERE s.archived_at IS NULL").all()
      .filter((s) => GOOSE_ID.test(String(s.id)) && here.has(path.resolve(String(s.working_dir || '')).toLowerCase()))
      .map((s) => ({ id: String(s.id), created: gooseTime(s.created_at), updated: gooseTime(s.updated_at), used: Number(s.n) > 0, title: String(s.name || '').replace(/\s+/g, ' ').slice(0, 90) }));
  } catch { return []; } finally { try { db && db.close(); } catch { /* already closed */ } }
}
ipcMain.handle('pty-conv', async (e, id) => {
  const ow = agyWatch.get(id);
  if (ow && !ow.conv && ow.opencodeSince) {   // OpenCode: the first new conversation since the tab started that no other tab has
    ocCache.t = 0;
    const taken = new Set([...agyWatch.values()].map((x) => x.conv).filter(Boolean));
    const t = (await opencodeSessions()).filter((x) => x.created >= ow.opencodeSince && !taken.has(x.id)).sort((a, b) => a.created - b.created)[0];
    if (t) ow.conv = t.id;
    return ow.conv;
  }
  if (ow && ow.opencodeLast) return ow.conv;   // set when its list arrives (pty-create); never the Antigravity look-up below
  const w = agyWatch.get(id); if (!w) return null;
  if (!w.conv && w.gooseSince) {   // Goose: the first new conversation here since the tab started that no other tab has
    const taken = new Set([...agyWatch.values()].map((x) => x.conv).filter(Boolean));
    const t = gooseSessions().filter((x) => x.created >= w.gooseSince && !taken.has(x.id)).sort((a, b) => a.created - b.created)[0];
    if (t) w.conv = t.id;
    return w.conv;
  }
  if (!w.conv && w.codexSince) {
    const taken = new Set([...agyWatch.values()].map((x) => x.conv).filter(Boolean));
    const t = codexThreads().filter((x) => x.created >= w.codexSince && !taken.has(x.id)).sort((a, b) => a.created - b.created)[0];
    if (t) w.conv = t.id;
  } else if (!w.conv) {
    const taken = new Set([...agyWatch.values()].map((x) => x.conv).filter(Boolean));
    const fresh = agyConvFiles().filter((f) => !w.seen.has(f) && !taken.has(f))
      .map((f) => ({ f, t: (() => { try { const st = fs.statSync(path.join(agyConvDir(), f + '.db')); return st.birthtimeMs || st.mtimeMs; } catch { return 0; } })() }))
      .sort((x, y) => x.t - y.t);
    if (fresh.length) w.conv = fresh[0].f;
  }
  return w.conv;
});
// Claude Code conversations that ran in Agent files, newest first, for "Resume an earlier conversation" in the chooser.
// Title: Claude's own short title for it if there is one, otherwise the first thing you typed. Only the start and end of each file are read.
ipcMain.handle('agent-convs', async (e, agent) => {
  const list = ((Plugins.agentById(agent) || {}).resume || {}).list;
  if (list === 'opencode') return (await opencodeSessions()).filter((t) => t.title).sort((a, b) => b.updated - a.updated).slice(0, 40).map((t) => ({ id: t.id, when: t.updated, title: t.title }));
  if (list === 'codex') return codexThreads().filter((t) => t.used && t.title).sort((a, b) => b.updated - a.updated).slice(0, 40).map((t) => ({ id: t.id, when: t.updated, title: t.title }));
  if (list === 'goose') return gooseSessions().filter((t) => t.used && t.title).sort((a, b) => b.updated - a.updated).slice(0, 40).map((t) => ({ id: t.id, when: t.updated, title: t.title }));
  if (list !== 'claude') return [];
  const out = [];
  let files = [];
  for (const d of claudeDirs()) { try { files.push(...fs.readdirSync(d).filter((f) => /^[0-9a-f-]{36}\.jsonl$/i.test(f)).map((f) => ({ f, dir: d, t: fs.statSync(path.join(d, f)).mtimeMs }))); } catch { /* none there yet */ } }
  files = files.sort((a, b) => b.t - a.t).slice(0, 40);
  const chunk = (fd, size, at) => { const b = Buffer.alloc(Math.min(65536, size)); fs.readSync(fd, b, 0, b.length, at); return b.toString('utf8'); };
  for (const { f, dir, t } of files) {
    let title = '', first = '';
    try {
      const fd = fs.openSync(path.join(dir, f), 'r'), size = fs.fstatSync(fd).size;
      const text = chunk(fd, size, 0) + '\n' + (size > 65536 ? chunk(fd, size, size - 65536) : ''); fs.closeSync(fd);
      for (const line of text.split('\n')) {
        if (!line.startsWith('{')) continue;
        let j; try { j = JSON.parse(line); } catch { continue; }
        if (j.type === 'ai-title' && j.aiTitle) title = j.aiTitle;
        if (!first && j.type === 'user' && j.message) {
          const c = j.message.content, s = typeof c === 'string' ? c : Array.isArray(c) ? (c.find((x) => x && x.type === 'text') || {}).text || '' : '';
          if (s && !s.startsWith('<')) first = s.replace(/\s+/g, ' ').slice(0, 90);
        }
      }
    } catch { /* unreadable: skip */ }
    if (title || first) out.push({ id: f.slice(0, 36), when: t, title: title || first });
  }
  return out;
});
ipcMain.handle('conv-exists', async (e, agent, id) => {
  const find = ((Plugins.agentById(agent) || {}).resume || {}).find;   // how this agent's conversations are found (app code per agent)
  if (find === 'opencode') { ocCache.t = 0; return /^ses_[A-Za-z0-9]{10,60}$/.test(String(id || '')) && (await opencodeSessions()).some((t) => t.id === id); }
  if (find === 'goose') return GOOSE_ID.test(String(id || '')) && gooseSessions().some((t) => t.id === id && t.used);
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return false;
  if (find === 'claude') return fs.existsSync(claudeConvFile(id));
  if (find === 'antigravity') return fs.existsSync(path.join(agyConvDir(), id + '.db'));
  if (find === 'codex') return codexThreads().some((t) => t.id === id && t.used);
  return false;
});
ipcMain.on('pty-write', (e, id, data) => { const p = ptys.get(id); if (p) p.write(data); });
ipcMain.on('pty-resize', (e, id, cols, rows) => { const p = ptys.get(id); if (p && cols > 0 && rows > 0) { try { p.resize(cols, rows); } catch { /* already closed */ } } });
ipcMain.on('pty-kill', (e, id) => { const p = ptys.get(id); if (p) { try { p.kill(); } catch { /* already closed */ } ptys.delete(id); } for (const f of [sessFile(id), sessFile(id).replace(/.txt$/i, '.status.json')]) { try { fs.unlinkSync(f); } catch {} } });

// Who an MCP call came from, in words: the agent and its session number in the app, or an agent outside the app.
const ptyAgent = (id) => (ptys.get(Number(id)) || {}).agentName || '';
const ptyLabel = (id) => { const p = ptys.get(Number(id)); return p ? `${p.agentName}, session ${id} in the app` : 'An agent outside the app'; };
// The app typing a message into an agent's tab as if the person had (offer_choices answers): one line, then Enter a moment
// later, so the agent's screen takes the text as typing and the Enter as sending it.
function typeInto(id, text) {
  const p = ptys.get(Number(id)); if (!p) return false;
  p.write(String(text).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim());
  setTimeout(() => { const q = ptys.get(Number(id)); if (q) q.write('\r'); }, 400);
  return true;
}
// The conversation a tab is on, when its agent says so itself (Antigravity's status line, main/usage.js)
function noteConv(pty, conv) { const w = agyWatch.get(pty); if (w) { if (w.conv !== conv) { w.conv = conv; } } else agyWatch.set(pty, { conv }); }
Object.assign(module.exports, { agentEnv, agentTemp, claudeConvFile, codeEnv, codeFlags, codeRules, codexHome, freshEnv, gooseDb, gooseMcpFlags, gooseSessions, startCommand, noteConv, statusFlag, ptyAgent, ptyLabel, ptys, tidyAgentTemp, typeInto, workDirFlags });
