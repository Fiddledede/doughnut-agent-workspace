// Tool pinning (feature area, agreed with the maintainer 2026-10-28): the app starts each approved MCP server itself, asks for its
// tool list and keeps what it said: every tool exactly as the server sent it, plus the server's own instructions to agents
// (both are read by agents as instructions). It looks again when you approve a server, when its program changes, once a
// day, and on "Check now". A new or changed tool, or changed instructions, holds the server: new agent sessions do not get
// it until you approve the new version in the Tools tab. A tool that is only removed is noted, not held (losing a tool
// cannot make an agent do something new); a new version number alone changes nothing. Honest limit: a server could answer
// the app differently from an agent, and one may change its list during a session, which the app cannot see.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const { S } = require('./state');
const { agentDir, logProblem, readJson, toWin, writeJson } = require('./util');
const Tools = require('./tools');
const Terms = require('./terminals');

const DAY_MS = 86400000, RETRY_MS = 3600000;   // look once a day; a server that could not be checked is tried again after an hour
const PIN_WAIT_MS = 45000;                      // a first run of a command like npx may download first
const PIN_MAX_BYTES = 5 * 1048576, PIN_MAX_PAGES = 20;
const dir = () => path.join(S.root, 'Tool pins');
const fileOf = (name) => path.join(dir(), name + '.json');
const readPin = (name) => readJson(fileOf(name), null) || {};
const savePin = (name, p) => { fs.mkdirSync(dir(), { recursive: true }); writeJson(fileOf(name), p); };
const forget = (name) => { try { fs.rmSync(fileOf(name), { force: true }); } catch { /* not there */ } };
const rename = (from, to) => { try { if (fs.existsSync(fileOf(from))) fs.renameSync(fileOf(from), fileOf(to)); } catch { /* it is looked at afresh */ } };
// what the server runs: a different program or settings means a look straight away
const runsKey = (t) => JSON.stringify([t.command || '', t.args || [], t.env || {}]);
const checkable = (t) => !!t && !t.builtin && Tools.found(t);   // the app's own server is part of the app; add-on tools are fingerprinted when approved
// The same text in any key order gives the same fingerprint
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v);
const hash = (v) => require('crypto').createHash('sha256').update(canon(v)).digest('hex');
// about how much an agent reads before it does anything (a token is roughly four characters of text)
const tokens = (look) => Math.round((canon(look.tools).length + (look.instructions || '').length) / 4 / 100) * 100;

// Start the server, say hello the MCP way, list its tools (all pages), then stop it with everything it started.
function probe(t) {
  return new Promise((resolve, reject) => {
    const env = { ...Terms.freshEnv({ ...process.env }), ...(t.env || {}), ...Terms.agentTemp() };
    delete env.ELECTRON_RUN_AS_NODE; Object.assign(env, t.env || {});   // the app's own setting must not leak in, but a tool may ask for it
    const shell = /\.(cmd|bat)$/i.test(t.command);   // a .cmd program (npx, say) only runs through cmd.exe
    let c;
    try {
      c = shell ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '"' + [t.command, ...(t.args || [])].map((x) => '"' + String(x).replace(/"/g, '') + '"').join(' ') + '"'], { cwd: agentDir(), env, windowsHide: true, windowsVerbatimArguments: true })
        : spawn(t.command, t.args || [], { cwd: agentDir(), env, windowsHide: true });
    } catch (err) { return reject(new Error('it could not be started (' + err.message + ')')); }
    let buf = '', size = 0, n = 0, done = false, errText = '';
    const wait = new Map();
    const stop = () => { try { execFile('taskkill.exe', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true }, () => {}); } catch { /* already gone */ } };
    const end = (err, r) => { if (done) return; done = true; clearTimeout(timer); stop(); if (err) reject(err); else resolve(r); };
    const timer = setTimeout(() => end(new Error(`it did not answer within ${PIN_WAIT_MS / 1000} seconds`)), PIN_WAIT_MS);
    c.on('error', (err) => end(new Error('it could not be started (' + err.message + ')')));
    c.on('exit', (code) => end(new Error('it stopped before answering (code ' + code + ')' + (errText.trim() ? ': ' + errText.trim().split(/\r?\n/).pop().slice(0, 200) : ''))));
    c.stderr.on('data', (d) => { errText = (errText + d).slice(-2000); });
    c.stdout.on('data', (d) => {
      size += d.length; if (size > PIN_MAX_BYTES) return end(new Error('it sent far more than a tool list'));
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }   // anything else it prints is not ours to read
        if (m && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); if (m.error) end(new Error('it answered with an error: ' + String(m.error.message || m.error.code).slice(0, 200))); else w(m.result || {}); }
      }
    });
    const send = (msg) => { try { c.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n'); } catch { /* it has gone: exit says why */ } };
    const ask = (method, params) => new Promise((r) => { const id = ++n; wait.set(id, r); send({ id, method, params }); });
    (async () => {
      const hello = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'doughnut-workspace-pins', version: '1' } });
      send({ method: 'notifications/initialized' });
      const tools = []; let cursor;
      for (let page = 0; page < PIN_MAX_PAGES; page++) {
        const r = await ask('tools/list', cursor ? { cursor } : {});
        if (Array.isArray(r.tools)) tools.push(...r.tools.filter((x) => x && typeof x === 'object' && typeof x.name === 'string'));
        cursor = r.nextCursor; if (!cursor) break;
      }
      end(null, { at: Date.now(), version: String((hello.serverInfo && hello.serverInfo.version) || ''), instructions: typeof hello.instructions === 'string' ? hello.instructions : '', tools });
    })();
  });
}

// What changed between the approved look and a new one: tools added, removed or changed (and which parts), and the instructions
function compare(a, b) {
  const old = new Map((a.tools || []).map((x) => [x.name, x])), now = new Map((b.tools || []).map((x) => [x.name, x]));
  const added = [...now.keys()].filter((k) => !old.has(k)), removed = [...old.keys()].filter((k) => !now.has(k));
  const changed = [...now.keys()].filter((k) => old.has(k) && hash(old.get(k)) !== hash(now.get(k)))
    .map((k) => ({ name: k, parts: [...new Set([...Object.keys(old.get(k)), ...Object.keys(now.get(k))])].filter((p) => canon(old.get(k)[p]) !== canon(now.get(k)[p])) }));
  return { added, removed, changed, instructions: (a.instructions || '') !== (b.instructions || '') };
}
const holds = (d) => !!(d.added.length || d.changed.length || d.instructions);

const setHeld = (name, held) => Tools.editTools((T) => { const t = T.mcp.find((x) => x.name === name); if (t && !!t.held !== held) { if (held) t.held = true; else delete t.held; } });
const busy = new Set();
// Look at one server now. Returns what happened, for "Check now"; tells the screen when it holds one.
async function check(name) {
  const t = Tools.loadTools().mcp.find((x) => x.name === name);
  if (!checkable(t) || busy.has(name)) return { skipped: true };
  busy.add(name);
  try {
    let look;
    try { look = await probe(t); }
    catch (err) { const p = readPin(name); savePin(name, { ...p, tried: Date.now(), error: err.message, runs: runsKey(t) }); return { error: err.message }; }
    const p = readPin(name), note = [];
    Object.assign(p, { checked: look.at, tried: look.at, error: '', runs: runsKey(t), cost: tokens(look), count: look.tools.length });
    if (!p.approved) { p.approved = look; savePin(name, p); return { first: true }; }   // the first look: you approved this server as it is now
    const d = compare(p.approved, look);
    if (!holds(d)) {   // the same as approved, or only tools taken away: nothing new for agents to read
      if (d.removed.length) note.push(`${t.label} no longer offers ${d.removed.length === 1 ? 'the tool ' + d.removed[0] : 'these tools: ' + d.removed.join(', ')}. Nothing to check: agents simply lose ${d.removed.length === 1 ? 'it' : 'them'}.`);
      if (p.seen && note.length === 0 && t.held) note.push(`${t.label} has gone back to the tools you approved, so it is no longer held.`);
      p.approved = { ...look, at: p.approved.at }; delete p.seen;
      savePin(name, p); if (t.held) setHeld(name, false);
      if (note.length) toWin('tools-changed', { ...Tools.toolsReply(), notes: note });
      return { same: !d.removed.length, removed: d.removed };
    }
    const fresh = !p.seen || hash(p.seen.tools) !== hash(look.tools) || p.seen.instructions !== look.instructions;
    p.seen = look; savePin(name, p);
    if (!t.held) setHeld(name, true);
    if (fresh) {
      logProblem('Tool pinning', `${t.label} was held: ${d.added.length} new, ${d.changed.length} changed tool(s)${d.instructions ? ', changed instructions' : ''}${d.removed.length ? ', ' + d.removed.length + ' removed' : ''}.`);
      toWin('tools-changed', Tools.toolsReply());
    }
    return { held: true, ...d };
  } finally { busy.delete(name); }
}
// Every server that is on and due: never looked at, a day since the last look, or its program changed. One at a time.
// Asked again while a round runs (a tool switched on meanwhile, say): one more round follows, so nothing is missed.
let running = null, again = false, timer = null;
async function round() {
  for (const t of Tools.loadTools().mcp) {
    if (!t.on || !checkable(t)) continue;
    const p = readPin(t.name), now = Date.now();
    const due = p.runs !== runsKey(t) || !p.checked || now - p.checked > DAY_MS;
    if (due && !(p.runs === runsKey(t) && p.error && now - (p.tried || 0) < RETRY_MS)) await check(t.name);
  }
}
function checkDue() {
  if (running) { again = true; return running; }
  running = (async () => {
    do { again = false; try { await round(); } catch (err) { logProblem('Tool pinning', 'The daily look at MCP servers stopped: ' + err.message); } } while (again);
  })().finally(() => { running = null; });   // set after the round ends, never before it starts (a round with nothing to do ends at once)
  return running;
}
// Started with the Tools tab's watchers (at start-up and after a workspace switch); the first look waits for a quiet moment
function start() {
  clearInterval(timer); clearTimeout(start.first);
  start.first = setTimeout(checkDue, 20000); start.first.unref();
  timer = setInterval(checkDue, RETRY_MS); timer.unref();
}
const soon = () => setTimeout(checkDue, 500).unref();

// A summary for the Tools tab (small: the full lists are only read for the review pop-up)
function summary(t) {
  if (t.builtin) return null;
  const p = readPin(t.name);
  return { checked: p.checked || 0, tried: p.tried || 0, error: p.error || '', cost: p.cost || 0, count: p.count || 0, approvedAt: (p.approved && p.approved.at) || 0,
    instr: ((p.seen || p.approved || {}).instructions || '').length,
    since: p.seen ? p.seen.at : 0, stale: !!p.runs && p.runs !== runsKey(t) };
}

ipcMain.handle('tool-pin-check', async (e, name) => ({ ...(await check(String(name))), ...Tools.toolsReply() }));
// Both looks, for the review pop-up: the one approved and the new one that holds it
ipcMain.handle('tool-pin-diff', (e, name) => {
  const p = readPin(String(name)); if (!p.approved || !p.seen) return null;
  return { approved: p.approved, seen: p.seen, ...compare(p.approved, p.seen) };
});
// approve: the new look becomes the approved one. off: switched off, still held (switching it on looks again).
ipcMain.handle('tool-pin-decide', (e, name, choice) => {
  name = String(name); const p = readPin(name);
  if (choice === 'approve' && p.seen) { p.approved = { ...p.seen, at: Date.now() }; delete p.seen; savePin(name, p); setHeld(name, false); }
  if (choice === 'off') Tools.editTools((T) => { const t = T.mcp.find((x) => x.name === name); if (t) t.on = false; });
  return Tools.toolsReply();
});

Object.assign(module.exports, { canon, check, checkDue, compare, forget, hash, probe, readPin, rename, soon, start, summary });
