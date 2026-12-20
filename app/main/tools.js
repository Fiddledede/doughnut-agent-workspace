// Agent tools (MCP servers): the master list, each agent's config, outside changes held for approval, and watching
// those files.
const { ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { inside } = require('../backup');
const { S } = require('./state');
const { agentDir, projectList, readJson, selfWrote, toWin, writeJson } = require('./util');
const Plugins = require('./plugins');
const Skills = require('./skills');
const Terms = require('./terminals');
const Mcp = require('./mcp-server');
const Pins = require('./pins');

// ---------- agent tools (MCP servers) ----------
// One master list, tools.json next to settings.json, that only the app writes. From it the app writes each agent's own
// config file inside "Agent files" (see mcpTargets), so everything stays in the workspace and nothing is written to C:.
// Anything someone else puts in one of those files (an agent, or a command typed in a terminal) is taken out straight away and
// held in "pending" until you approve or reject it in the app. Entries the app manages are put back if changed from outside.
const toolsFile = () => path.join(S.root, 'tools.json');
const mcpFile = () => path.join(agentDir(), '.mcp.json');
// Names you just removed or renamed in the Tools tab: their old entries in agents' settings are the app's own, not new tools to review.
const dropped = new Set();
// Where each agent reads MCP servers from, inside "Agent files": from its profile (plugins/agent-<id>/agent.json, "mcp").
// "file" = a config file the app writes (format "claude": Claude Code's .mcp.json; "mcpServers": the same without "type", as
// Antigravity reads it). "flags": "codex" = given on Codex's start command instead (codexMcpFlags), so Codex outside the app is
// untouched. "env" = given in an environment variable when the tab starts (agentEnv), e.g. OpenCode's OPENCODE_CONFIG_CONTENT.
const MCP_FORMATS = {
  claude: (t) => ({ type: 'stdio', command: t.command, args: t.args || [], env: t.env || {} }),
  mcpServers: (t) => ({ command: t.command, args: t.args || [], env: t.env || {} })
};
function mcpTargets() {
  return Plugins.liveAgents().filter((a) => a.mcp).map((a) => (a.mcp.file
    ? { id: a.id, label: a.name, file: () => path.join(agentDir(), ...a.mcp.file.split('/')), show: a.mcp.file.replace(/\//g, '\\'), entry: MCP_FORMATS[a.mcp.format] }
    : { id: a.id, label: a.name, flags: true }));
}
// Ways to find a tool's program by itself, so the list never depends on a username or a path that an update can change.
// Outside programs agents use (MCP servers such as Blender MCP) can live in "Doughnut Tools" next to the workspace, apart from
// add-ons (which change the app) and never inside the app: they are not ours (Blender MCP is GPL) and are only started, not shipped.
const toolsHome = () => path.join(path.dirname(S.root), 'Doughnut Tools');
const DETECTORS = {
  // Blender Lab's MCP server: its own copy in Doughnut Tools first (Doughnut Tools/blender-mcp/.venv), otherwise the one
  // Claude Desktop's Blender extension installed (Microsoft Store or normal install). The key keeps its old name (tools.json uses it).
  'claude-desktop-blender': () => {
    const own = path.join(toolsHome(), 'blender-mcp', '.venv', 'Scripts', 'python.exe');
    if (fs.existsSync(own)) return own;
    const ext = path.join('Claude Extensions', 'ant.dir.gh.blender.blender-mcp', '.venv', 'Scripts', 'python.exe');
    const local = process.env.LOCALAPPDATA, roam = process.env.APPDATA, tries = [];
    if (local) { try { for (const d of fs.readdirSync(path.join(local, 'Packages'))) if (/^AnthropicPBC\.Claude_/i.test(d)) tries.push(path.join(local, 'Packages', d, 'LocalCache', 'Roaming', 'Claude', ext)); } catch { /* no Store apps */ } }
    if (roam) tries.push(path.join(roam, 'Claude', ext));
    return tries.find((p) => fs.existsSync(p)) || '';
  }
};
const BLENDER_TOOL = { name: 'blender', label: 'Blender MCP', app: 'Blender', on: false, detect: 'claude-desktop-blender', command: '', args: ['-c', 'from blmcp import main; main()'], env: {}, agents: ['claude'],
  port: 9876, info: 'https://www.blender.org/lab/mcp-server/', about: 'Lets an agent work inside Blender through its Python API. Needs Blender open with the Blender Lab MCP add-on running.' };
const isBlender = (s) => (s.args || []).join(' ').includes('blmcp');
const hasBlenderDetector = (s) => isBlender(s) && (found(s) || !!DETECTORS[BLENDER_TOOL.detect]());
// Claude Code asks once before using a server from .mcp.json and writes the answer here. The app only reads it, and may only
// take a name OFF the "no" list when you click "Ask me again" (never add to the "yes" list: that answer is yours, in Claude Code).
const claudeLocal = () => path.join(agentDir(), '.claude', 'settings.local.json');
// Switching a server off with /mcp is saved elsewhere: in your personal ~/.claude.json, under the folder Claude Code counts as
// the project (Agent files, or the top of a Git project around it, as with "npm start"). The app only reads that file.
const claudeJson = () => path.join(require('os').homedir(), '.claude.json');
function claudePersonal() {   // the entries in ~/.claude.json that apply to Agent files
  const j = readJson(claudeJson(), null), here = agentDir().replace(/\\/g, '/').toLowerCase();
  return Object.entries((j && j.projects) || {}).filter(([k]) => { k = k.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); return here === k || here.startsWith(k + '/'); }).map(([, v]) => v || {});
}
// 'on', 'off' (you said no to the first question), 'off-mcp' (switched off with /mcp) or 'unasked' (Claude Code asks next session)
function claudeChoice(name) {
  const j = readJson(claudeLocal(), {}) || {}, mine = claudePersonal();
  if ((j.disabledMcpjsonServers || []).includes(name)) return 'off';
  if (mine.some((v) => (v.disabledMcpServers || []).includes(name) || (v.disabledMcpjsonServers || []).includes(name))) return 'off-mcp';
  return j.enableAllProjectMcpServers === true || (j.enabledMcpjsonServers || []).includes(name) || mine.some((v) => (v.enabledMcpjsonServers || []).includes(name)) ? 'on' : 'unasked';
}
// The app's own MCP server (see "the app's own MCP server" below). It is part of the app: on by default, cannot be removed or
// edited, and its command is worked out afresh at every start (the exe differs between "npm start" and the installed program).
const DOUGHNUT_TOOL = { name: 'doughnut', label: 'Doughnut Workspace MCP', builtin: true, on: true, agents: ['claude', 'antigravity'],
  about: 'The app\'s own tools for agents: look at projects, boards and pages (more to come). Agents reach the app through it while the app is open.' };
const doughnutEntry = () => ({
  command: process.execPath,   // the app's own exe runs the small program as plain Node (ELECTRON_RUN_AS_NODE), so no Node install is needed
  args: [path.join(S.APP, 'mcp', 'doughnut-mcp.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')],
  env: { ELECTRON_RUN_AS_NODE: '1', DOUGHNUT_CONNECT: Mcp.connectFile() }
});
const found = (t) => !!(t.command && fs.existsSync(t.command));
const usable = (t, pid) => !!(t.on && !t.held && found(t) && forProject(t, pid));   // held: its tools changed since you approved them (main/pins.js)
// Tools per project (feature area): "projects" lists the projects a server is for; without it, every project. A session
// gets the set for the project its tab starts in (a session with no project gets every switched-on server). The app's own is in every one.
const forProject = (t, pid) => t.builtin || !pid || !Array.isArray(t.projects) || t.projects.includes(pid);
// The servers an agent started by the app gets, in the given format, for a session in project pid
const sessionServers = (agentId, pid, format) => Object.fromEntries(loadTools().mcp.filter((t) => usable(t, pid) && (t.agents || []).includes(agentId)).map((t) => [t.name, MCP_FORMATS[format](t)]));
const runningAgents = () => [...Terms.ptys.values()].map((p) => p.agentCmd).filter(Boolean);
const sameEntry = (a, b) => !!a && !!b && a.command === b.command && JSON.stringify(a.args || []) === JSON.stringify(b.args || []) && JSON.stringify(a.env || {}) === JSON.stringify(b.env || {});
const cleanAgents = (list, fallback) => { const ids = Plugins.agentIds(); const a = (Array.isArray(list) ? list : []).filter((x) => ids.includes(x)); return a.length || !fallback ? a : fallback; };

// ----- how much room a tool's program takes on C: (you keep C: light, so the app shows it) -----
const sizeCache = new Map();
function dirSize(d) {
  if (sizeCache.has(d)) return sizeCache.get(d);
  let n = 0;
  const walk = (x) => { let es; try { es = fs.readdirSync(x, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(x, e.name); if (e.isDirectory()) walk(p); else if (e.isFile()) { try { n += Math.ceil(fs.statSync(p).size / 4096) * 4096; } catch { /* skip */ } } } };   // rounded up to 4 KB blocks, as Windows stores files, so it matches the space really used
  walk(d); sizeCache.set(d, n); return n;
}
function footprint(cmd) {   // null when the app cannot tell (for example a command like npx)
  cmd = String(cmd || '');
  if (!/^[a-z]:[\\/]/i.test(cmd) || !fs.existsSync(cmd)) return null;
  if (!/^c:/i.test(cmd)) return { onC: false };
  const venv = cmd.match(/^(.*?)[\\/](\.?venv)[\\/]/i);   // a Python tool in its own venv: measure the folder that holds the venv
  let folder = venv ? venv[1] : path.dirname(cmd);
  if (!venv) for (let d = path.dirname(cmd), i = 0; i < 3; i++, d = path.dirname(d)) if (['package.json', 'pyproject.toml', 'manifest.json'].some((f) => fs.existsSync(path.join(d, f)))) { folder = d; break; }
  if (folder.split(/[\\/]/).filter(Boolean).length < 4) { let b = 0; try { b = fs.statSync(cmd).size; } catch { /* ignore */ } return { onC: true, bytes: b, folder: cmd, sharedBytes: 0 }; }   // never measure a big shared folder such as Program Files
  let sharedBytes = 0, sharedFolder = '';
  if (venv) { try { const h = fs.readFileSync(path.join(venv[1], venv[2], 'pyvenv.cfg'), 'utf8').match(/^home\s*=\s*(.+)$/m); if (h && /^c:/i.test(h[1].trim()) && fs.existsSync(h[1].trim())) { sharedFolder = h[1].trim(); sharedBytes = dirSize(sharedFolder); } } catch { /* no venv info */ } }
  return { onC: true, bytes: dirSize(folder), folder, sharedBytes, sharedFolder };
}
const mb = (b) => (b >= 1048576 * 1024 ? (b / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB');
const sizeText = (f, cmd) => {
  if (!f && /^https?:\/\//i.test(String(cmd || ''))) return 'Nothing on C: (it is a web service, reached over the internet).';
  if (!f) return /^[a-z]:[\\/]/i.test(String(cmd || '')) ? 'Unknown (the program was not found).' : `Unknown: "${cmd || '?'}" is a command, not a file. Commands like npx download what they run into a cache, usually on C:.`;
  if (!f.onC) return 'Nothing on C: (the program is on another drive).';
  return `About ${mb(f.bytes)} on C:` + (f.sharedBytes ? `, plus about ${mb(f.sharedBytes)} for the shared Python it runs on (other tools may use it too)` : '') + '.';
};

function loadTools() {
  const T = readJson(toolsFile(), null) || {};
  for (const k of ['mcp', 'pending', 'skills', 'skillPending', 'outsideSeen']) if (!Array.isArray(T[k])) T[k] = [];
  // Older workspaces got a dormant Blender MCP row on every start, even when it was not installed. Keep a real configured
  // copy, but retire that old seed when neither its saved program nor a known installation exists.
  const staleBlender = T.mcp.filter((t) => t.detect === BLENDER_TOOL.detect && !found(t) && !DETECTORS[BLENDER_TOOL.detect]());
  if (staleBlender.length) {
    const staleNames = new Set(staleBlender.map((t) => t.name));
    T.mcp = T.mcp.filter((t) => !staleNames.has(t.name));
    staleBlender.forEach((t) => dropped.add(t.name));
  }
  // on from the start, for every agent that takes tools (2026-11-14: the list once named only Claude Code and Antigravity, so a
  // new install gave Codex and OpenCode none of the app's tools)
  if (!T.mcp.some((t) => t.builtin)) T.mcp.unshift({ ...DOUGHNUT_TOOL, agents: Plugins.allAgents().filter((a) => a.mcp).map((a) => a.id) });
  const bt = T.mcp.find((t) => t.builtin);
  // A new agent (a new profile) gets the app's own tools once; if you untick it later, it stays unticked.
  if (!Array.isArray(bt.offered)) bt.offered = [];
  for (const a of Plugins.allAgents()) if (a.mcp && !bt.offered.includes(a.id)) { bt.offered.push(a.id); bt.agents = [...new Set([...(bt.agents || []), a.id])]; }
  // Blender MCP's "for_cli" tools run Blender without its window (so they work while Blender is closed), but only if
  // BLENDER_PATH says where blender.exe is (blmcp/tools_helpers/blender_cli.py). The app knows from your approved programs,
  // so it says so itself (a regression test 2026-10-28: Claude Code could not tell the Blender version with Blender closed).
  // A BLENDER_PATH you set yourself in the tool's settings wins.
  const blenderExe = (() => { const p = ((readJson(S.settingsFile, {}) || {}).programs || []).find((x) => x && /blender/i.test(String(x.name || '')) && /\.exe$/i.test(String(x.path || ''))); return p && fs.existsSync(p.path) ? p.path : ''; })();
  for (const t of T.mcp) {
    if (t.builtin) { Object.assign(t, { name: DOUGHNUT_TOOL.name, label: DOUGHNUT_TOOL.label, about: DOUGHNUT_TOOL.about }, doughnutEntry()); }
    if (t.detect === BLENDER_TOOL.detect && blenderExe && (!t.env || !t.env.BLENDER_PATH || t.blenderPathAuto)) { t.env = { ...(t.env || {}), BLENDER_PATH: blenderExe }; t.blenderPathAuto = true; }
    t.agents = cleanAgents(t.agents, ['claude']);
  }
  for (const s of T.skills) {
    if (!Array.isArray(s.agents)) s.agents = Plugins.agentIds(); else s.agents = cleanAgents(s.agents);
    if (!s.copies) s.copies = {};
  }
  return T;
}
function syncTools() {
  const T = loadTools(), problems = [], notes = [];
  for (const t of T.mcp) {   // self-repair: the program moved (for example Claude Desktop updated), so look for it again
    if (!t.detect || !DETECTORS[t.detect]) continue;
    const p = DETECTORS[t.detect](), own = p && inside(path.resolve(p), path.resolve(toolsHome())) && !inside(path.resolve(t.command || '.'), path.resolve(toolsHome()));
    if (p && p !== t.command && (!found(t) || own)) { t.command = p; if (own) notes.push(`${t.label} now uses its own copy in Doughnut Tools.`); }   // its own copy wins over Claude Desktop's
  }
  const targets = mcpTargets();
  for (const tg of targets) {
    if (tg.flags) continue;   // Codex: nothing to write (codexMcpFlags)
    const f = tg.file(); const cur = readJson(f, null);
    if (!cur && fs.existsSync(f) && fs.statSync(f).size > 0) { problems.push(`${tg.show} in "Agent files" (${tg.label}) could not be read (it may have a typing mistake), so it was left as it is.`); continue; }
    const servers = { ...((cur && cur.mcpServers) || {}) };
    for (const [name, s] of Object.entries(servers)) {
      const t = T.mcp.find((x) => x.name === name);
      if (t) {
        if (t.builtin) continue;   // the app's own server is simply rewritten below (its exe differs between "npm start" and the installed copy)
        const want = t.on && !t.held && t.command && t.agents.includes(tg.id);
        if (t.held && t.on && t.agents.includes(tg.id)) notes.push(`${t.label} was put back into ${tg.label}'s settings from outside the app, but it is held because its tools changed. It has been taken out again; review it in the Tools tab.`);
        else if (!want) notes.push(`${t.label} was switched on for ${tg.label} from outside the app. It has been switched off again; use the Tools tab to switch it on.`);
        else if (!sameEntry(s, tg.entry(t))) notes.push(`${t.label}'s settings for ${tg.label} were changed outside the app, so they have been put back.`);
        continue;
      }
      if (dropped.has(name)) { delete servers[name]; continue; }
      // not on the list: hold it until you decide
      const id = tg.id + ':' + name;
      if (s && typeof s === 'object' && !T.pending.some((p) => p.id === id && sameEntry(p, s)))
        T.pending = T.pending.filter((p) => p.id !== id).concat({ id, name, target: tg.id, command: String(s.command || s.url || s.serverUrl || ''), args: Array.isArray(s.args) ? s.args.map(String) : [], env: s.env && typeof s.env === 'object' ? s.env : {}, raw: s, seen: Date.now(), who: runningAgents() });
      delete servers[name];
    }
    for (const t of T.mcp) {
      if (t.on && !t.held && t.command && t.agents.includes(tg.id)) servers[t.name] = tg.entry(t);
      else delete servers[t.name];
    }
    const next = { ...(cur || {}), mcpServers: servers };
    if (!cur && !Object.keys(servers).length) continue;   // nothing to say to this agent, so do not create its file
    if (JSON.stringify(next) !== JSON.stringify(cur)) { fs.mkdirSync(path.dirname(f), { recursive: true }); writeJson(f, next); }
  }
  dropped.clear();
  try { Skills.syncSkills(T, notes); } catch (err) { problems.push('Skills could not be updated: ' + err.message); }
  Mcp.writeConnect();   // the workspace may have changed, so tell the app's MCP server where it is now
  const outside = outsideServers();
  const fresh = outside.filter((o) => !T.outsideSeen.includes(o.id));
  if (fresh.length) {
    notes.push('Found MCP servers set up outside the app, in personal settings files on C:. The app only reads these files and never changes them:\n\n' +
      fresh.map((o) => `• ${o.name} (${o.agent}, for ${o.scope}, in ${o.file}). ${sizeText(o.size, o.command)}`).join('\n') +
      '\n\nThey are listed in the Tools tab under "Set up outside the app".');
    T.outsideSeen = [...new Set([...T.outsideSeen, ...fresh.map((o) => o.id)])];
  }
  if (JSON.stringify(T) !== JSON.stringify(readJson(toolsFile(), null))) writeJson(toolsFile(), T);
  for (const t of T.mcp) if (t.on && !found(t))
    problems.push(`${t.label} is switched on, but its program was not found${t.detect === BLENDER_TOOL.detect ? ' (it comes with the Blender extension in Claude Desktop: is that installed?)' : ': ' + (t.command || 'no path set')}.`);
  return {
    tools: T.mcp.map((t) => ({ ...t, found: found(t), pin: Pins.summary(t), size: sizeText(footprint(t.command), t.command), claudeChoice: t.agents.includes('claude') ? claudeChoice(t.name) : null })),
    pending: T.pending.map((p) => ({ ...p, targetLabel: (Plugins.allAgents().find((x) => x.id === p.target) || {}).name || p.target, blender: isBlender(p), found: found(p), size: sizeText(footprint(p.command), p.command) })),
    outside: outside.map((o) => ({ ...o, size: sizeText(o.size, o.command) })),
    agents: Plugins.allAgents().filter((a) => a.mcp).map((x) => ({ id: x.id, label: x.name, appOnly: !x.mcp.file })),   // appOnly: gets its tools only when the app starts it
    skillAgents: Skills.skillTargets().map((x) => ({ id: x.id, label: x.label })),
    ...Skills.skillsOut(T), problems, notes
  };
}
// MCP servers in the agents' personal settings files on C:. Read only: these are your files, not the app's.
function outsideServers() {
  const home = require('os').homedir(), out = [];
  const add = (agent, file, scope, name, s) => { s = s || {}; out.push({ id: file + '|' + scope + '|' + name, agent, file, scope, name, command: String(s.command || s.url || s.serverUrl || s.httpUrl || ''), args: Array.isArray(s.args) ? s.args.map(String) : [], size: footprint(s.command) }); };
  const the maintainer = readJson(path.join(home, '.claude.json'), null);
  if (the maintainer) {
    for (const [n, s] of Object.entries(the maintainer.mcpServers || {})) add('Claude Code', '~\\.claude.json', 'every folder', n, s);
    for (const [p, v] of Object.entries(the maintainer.projects || {})) for (const [n, s] of Object.entries((v && v.mcpServers) || {})) add('Claude Code', '~\\.claude.json', 'the folder ' + p, n, s);
  }
  const ag = readJson(path.join(home, '.gemini', 'config', 'mcp_config.json'), null);
  if (ag) for (const [n, s] of Object.entries(ag.mcpServers || {})) add('Antigravity', '~\\.gemini\\config\\mcp_config.json', 'every folder', n, s);
  try { const cf = path.join(Terms.codexHome(), 'config.toml'), t = fs.readFileSync(cf, 'utf8'); for (const m of t.matchAll(/^\[mcp_servers\.("?)([^\]".]+)\1\]/gm)) add('Codex', cf, 'every folder', m[2], {}); } catch { /* no Codex */ }
  return out;
}
const toolsReply = () => { try { return syncTools(); } catch (err) { return { tools: [], pending: [], outside: [], agents: [], skills: [], skillPending: [], problems: ['Agent tools could not be updated: ' + err.message], notes: [] }; } };
const editTools = (fn) => { const T = loadTools(); const r = fn(T); writeJson(toolsFile(), T); return r === false ? { ...toolsReply(), error: 'Not found' } : toolsReply(); };
const cleanTool = (t) => {
  const name = String(t.name || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!name) throw new Error('A tool needs a short name');
  const env = {}; for (const [k, v] of Object.entries(t.env || {})) if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) env[k] = String(v);
  return { name, label: String(t.label || name).slice(0, 60), command: String(t.command || '').trim(), args: (Array.isArray(t.args) ? t.args : []).map(String), env, about: String(t.about || '').slice(0, 500), info: /^https?:\/\//i.test(t.info || '') ? String(t.info) : '' };
};
const toolVersion = (t) => JSON.stringify([t.name, t.label, t.command, t.args || [], t.env || {}, t.about || '', t.info || '', !!t.on, t.agents || [], t.projects, !!t.held, t.detect || '']);
function saveTool(t, oldName, opts = {}) {
  return editTools((T) => {
    const c = cleanTool(t), blender = hasBlenderDetector(c);
    if (!oldName) {
      if (T.mcp.some((x) => x.name === c.name)) throw new Error('A tool called ' + c.name + ' already exists');
      const extra = blender ? { detect: BLENDER_TOOL.detect, app: 'Blender', port: BLENDER_TOOL.port, about: c.about || BLENDER_TOOL.about, info: c.info || BLENDER_TOOL.info } : {};
      const added = { ...c, ...extra, on: opts.on === undefined ? true : !!opts.on, agents: cleanAgents(opts.agents, ['claude']) };
      if (Array.isArray(opts.projects)) {
        const ids = new Set(projectList().map((x) => x.name));
        added.projects = [...new Set(opts.projects.map(String))].filter((x) => ids.has(x));
      }
      T.mcp.push(added); Pins.forget(c.name); Pins.soon(); return;
    }
    const i = T.mcp.findIndex((x) => x.name === oldName); if (i < 0) return false;
    if (opts.expected && toolVersion(T.mcp[i]) !== opts.expected) throw new Error('This MCP server changed while you were deciding. Look again and try the edit again.');
    if (c.name !== oldName && T.mcp.some((x) => x.name === c.name)) throw new Error('A tool called ' + c.name + ' already exists');
    const current = T.mcp[i], runs = (x) => JSON.stringify([x.command, x.args || [], x.env || {}]), newProgram = runs(c) !== runs(current);
    if (c.name !== oldName) { Pins.rename(oldName, c.name); dropped.add(oldName); }
    const ownBlenderPath = c.env.BLENDER_PATH !== (current.env || {}).BLENDER_PATH;
    const detect = blender ? BLENDER_TOOL.detect : current.detect && c.command === current.command ? current.detect : undefined;
    T.mcp[i] = { ...current, ...c, detect };
    if (blender) Object.assign(T.mcp[i], { app: 'Blender', port: BLENDER_TOOL.port, about: c.about || BLENDER_TOOL.about, info: c.info || BLENDER_TOOL.info });
    if (ownBlenderPath) delete T.mcp[i].blenderPathAuto;
    if (newProgram) { Pins.forget(c.name); delete T.mcp[i].held; Pins.soon(); }
  });
}
ipcMain.handle('sync-tools', () => toolsReply());
ipcMain.handle('tool-save', (e, t, oldName) => saveTool(t, oldName));
ipcMain.handle('tool-switch', (e, name, on) => editTools((T) => { const t = T.mcp.find((x) => x.name === name); if (!t) return false; t.on = !!on; if (on) Pins.soon(); }));
ipcMain.handle('tool-agents', (e, kind, name, agents) => editTools((T) => { const t = (kind === 'skill' ? T.skills : T.mcp).find((x) => x.name === name); if (!t) return false; t.agents = cleanAgents(agents); }));
// null: every project (new ones too); a list: only those projects (ids looked up, so a project that has gone drops out)
ipcMain.handle('tool-projects', (e, name, list) => editTools((T) => {
  const t = T.mcp.find((x) => x.name === name); if (!t || t.builtin) return false;
  if (!Array.isArray(list)) { delete t.projects; return; }
  const ids = new Set(projectList().map((x) => x.name)); t.projects = [...new Set(list.map(String))].filter((x) => ids.has(x));
}));
ipcMain.handle('tools-switch-many', (e, list) => editTools((T) => {   // multi-select in the Tools tab: switch several MCP servers and skills at once
  for (const x of Array.isArray(list) ? list : []) { const t = (x.kind === 'skill' ? T.skills : T.mcp).find((y) => y.name === x.name); if (t) t.on = !!x.on; }
  Pins.soon();
}));
ipcMain.handle('tool-remove', (e, name) => editTools((T) => { const n = T.mcp.length; T.mcp = T.mcp.filter((x) => x.name !== name || x.builtin); if (T.mcp.length === n) return false; Pins.forget(name); dropped.add(name); }));
// opts (Catalogue set-up, 2026-10-22): off keeps it switched off; all gives it to every agent that takes MCP servers
// (the agent that set it up wrote it into Claude Code's file only as the way in).
ipcMain.handle('tool-approve', (e, id, opts = {}) => editTools((T) => {
  const p = T.pending.find((x) => x.id === id); if (!p) return false;
  T.pending = T.pending.filter((x) => x.id !== id);
  const want = opts && opts.all ? Plugins.allAgents().filter((a) => a.mcp).map((a) => a.id) : [p.target], on = !(opts && opts.off);
  const addAgent = (t) => { t.agents = [...new Set([...(t.agents || []), ...want])]; };
  Pins.soon();   // you approved it as it is now: its first look (below, when it is new) is what later looks are compared with
  const blender = isBlender(p), c = cleanTool({ name: p.name, label: opts && opts.label ? String(opts.label).slice(0, 80) : p.name.charAt(0).toUpperCase() + p.name.slice(1), command: p.command, args: p.args, env: p.env,
    about: blender ? BLENDER_TOOL.about : '', info: blender ? BLENDER_TOOL.info : '' });
  const same = T.mcp.find((x) => x.name === c.name && sameEntry(x, c));
  if (same) { same.on = on || same.on; addAgent(same); return; }   // the same tool, now also wanted by another agent
  Pins.forget(c.name); const extra = hasBlenderDetector(c) ? { detect: BLENDER_TOOL.detect, app: 'Blender', port: BLENDER_TOOL.port } : {};
  T.mcp = T.mcp.filter((x) => x.name !== c.name).concat({ ...c, ...extra, on, agents: want });
}));
// "Ask me again": only takes the name off Claude Code's "no" list, so Claude Code asks you again in its next session.
ipcMain.handle('claude-ask-again', (e, name) => {
  const j = readJson(claudeLocal(), null);
  if (j && Array.isArray(j.disabledMcpjsonServers)) {
    j.disabledMcpjsonServers = j.disabledMcpjsonServers.filter((x) => x !== name);
    if (!j.disabledMcpjsonServers.length) delete j.disabledMcpjsonServers;
    writeJson(claudeLocal(), j);
  }
  return toolsReply();
});
ipcMain.handle('tool-reject',(e, id) => editTools((T) => { const n = T.pending.length; T.pending = T.pending.filter((x) => x.id !== id); if (T.pending.length === n) return false; }));
ipcMain.handle('tool-browse', async () => {
  const r = await dialog.showOpenDialog(S.win, { title: 'Choose the program that runs this tool', properties: ['openFile'], filters: [{ name: 'Programs', extensions: ['exe', 'cmd', 'bat'] }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
// Test: is the program there, and (for tools with a port, like Blender) is the other side listening right now?
ipcMain.handle('tool-test', (e, name) => new Promise((resolve) => {
  const t = loadTools().mcp.find((x) => x.name === name);
  if (!t) return resolve({ ok: false, msg: 'That tool is not on the list.' });
  if (!found(t)) return resolve({ ok: false, msg: 'Its program was not found' + (t.command ? ': ' + t.command : ' (no path set).') });
  if (t.builtin) return resolve(S.mcpServer && S.mcpPort ? { ok: true, msg: `The app's own server is listening on this PC only (port ${S.mcpPort}). Ready to use.` } : { ok: false, msg: 'The app\'s own server did not start' + (S.mcpError ? ' (' + S.mcpError + ')' : '') + '. Restarting the app may fix it.' });
  if (!t.port) return resolve({ ok: true, msg: 'The program is there. The app cannot test more than that for this tool; an agent will show if it fails to start.' });
  const sock = require('net').connect({ host: '127.0.0.1', port: t.port });
  const done = (ok, msg) => { sock.destroy(); resolve({ ok, msg }); };
  sock.setTimeout(1500, () => done(false, `The program is there, but nothing answered on port ${t.port}. Is ${t.app || t.label} open with its add-on running?`));
  sock.on('connect', () => done(true, `The program is there and ${t.app || t.label} is listening on port ${t.port}. Ready to use.`));
  sock.on('error', () => done(false, `The program is there, but nothing answered on port ${t.port}. Is ${t.app || t.label} open with its add-on running?`));
}));

// Watch the agents' config files and skills folders, so an outside change is caught (and held for approval) straight away.
let toolsWatchers = [], toolsTimer = null;
function stopToolsWatchers() { toolsWatchers.forEach((w) => { try { w.close(); } catch { /* already closed */ } }); toolsWatchers = []; }
ipcMain.handle('watch-tools', () => {
  stopToolsWatchers(); Pins.start();
  // A change seen just after the app wrote these files itself is most likely its own, but it may be someone else's made in
  // the same moment, so it is looked at once that moment has passed (a look finds nothing to do when it was the app's own).
  const later = (until = 0) => { clearTimeout(toolsTimer); toolsTimer = setTimeout(() => toWin('tools-changed', toolsReply()), Math.max(700, until - Date.now() + 300)); };
  const selfUntil = (f) => { const t = selfWrote.get(path.resolve(f)); return t && Date.now() - t < 2000 ? t + 2000 : 0; };
  try {
    toolsWatchers.push(fs.watch(agentDir(), { persistent: false }, (ev, fn) => { if (String(fn) === '.mcp.json') later(selfUntil(mcpFile())); }));
  } catch { /* convenience only: the check at start-up still runs */ }
  try {   // Claude Code's answer to "use this server?", so a "no" is spotted straight away
    fs.mkdirSync(path.dirname(claudeLocal()), { recursive: true });
    toolsWatchers.push(fs.watch(path.dirname(claudeLocal()), { persistent: false }, (ev, fn) => { if (String(fn) === 'settings.local.json') later(selfUntil(claudeLocal())); }));
  } catch { /* as above */ }
  try {   // ~/.claude.json (read only) changes all the time while Claude Code runs, so react only when an answer actually changes
    let last = JSON.stringify(loadTools().mcp.map((t) => claudeChoice(t.name))), t2 = null;
    toolsWatchers.push(fs.watch(path.dirname(claudeJson()), { persistent: false }, (ev, fn) => {
      if (String(fn) !== '.claude.json') return;
      clearTimeout(t2); t2 = setTimeout(() => { const now = JSON.stringify(loadTools().mcp.map((t) => claudeChoice(t.name))); if (now !== last) { last = now; later(); } }, 500);
    }));
  } catch { /* as above */ }
  for (const d of [Skills.skillsDir(), path.join(agentDir(), '.claude', 'skills'), path.join(agentDir(), '.agents')]) {
    try {
      fs.mkdirSync(d, { recursive: true });
      toolsWatchers.push(fs.watch(d, { recursive: true, persistent: false }, (ev, fn) => {
        const rel = String(fn || '');
        if (/^\.held([\\/]|$)/.test(rel) || /\.tmp$/i.test(rel)) return;
        if (/^mcp_config\.json$/i.test(rel)) { later(selfUntil(path.join(d, rel))); return; }
        later(S.toolsQuietUntil);   // after the app's own skill copies settle
      }));
    } catch { /* as above */ }
  }
  return true;
});

Object.assign(module.exports, { MCP_FORMATS, cleanTool, editTools, forProject, found, loadTools, runningAgents, saveTool, sessionServers, stopToolsWatchers, toolVersion, toolsFile, toolsReply, usable });
