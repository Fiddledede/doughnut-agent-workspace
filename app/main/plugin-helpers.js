// Plugin helpers: each plugin's background part runs in its own process, so a crash or a hang cannot take the app down.
const { app, ipcMain, utilityProcess } = require('electron');
const path = require('path');
const { S } = require('./state');
const { logProblem, mcpAnswer, readJson, toWin } = require('./util');
const Plugins = require('./plugins');
const McpTools = require('./mcp-tools');
const Mcp = require('./mcp-server');

// ---------- plugin helpers: each plugin's background part runs in its own process ----------
// plugin-host.js runs the plugin's background.js in an Electron utilityProcess. If it crashes or hangs, only that helper
// dies: a tool call that takes longer than PLUGIN_CALL_MS is stopped (the helper is ended, since a stuck one cannot be
// interrupted), and the next call starts it again. After PLUGIN_MAX_FAILS crashes or stops in a row, the plugin's tools are
// switched off until the app restarts, with a pop-up. A tool that throws an error only answers the agent; it does not count.
// Plugin tools join the app's MCP tools (doughnut); agents see them in new sessions. They may look, or add to their own plugin
// data (the "data" doorway) where it waits for the person, as the Catalogue's reports do; never change projects, boards or pages.
const PLUGIN_CALL_MS = 30000, PLUGIN_START_MS = 10000, PLUGIN_MAX_FAILS = 3;
const helpers = new Map();   // plugin id -> { label, run (the current helper process and its waiting calls), ready, tools, fails, broken, reason, starts }
let helperSeq = 0;
const exitText = (code) => (code === 0 ? 'code 0 (it ended normally)' : `code ${code} (set by the plugin's own code; its maker can say what it means)`);
// An add-on's helper only starts while its files are still the ones you approved (checked at every start, not just once).
const addonOk = (l) => !l.addon || ((Plugins.loadApproved()[l.id] || {}).hash === Plugins.addonHash(l.dir));
function forkHelper(h) {
  const l = h.label, proc = utilityProcess.fork(path.join(S.APP, 'plugin-host.js'), [l.dir || path.join(Plugins.PLUGIN_DIR, l.id), l.id, JSON.stringify(l.adds), JSON.stringify(l.powers)],
    { serviceName: 'Doughnut plugin: ' + l.name, stdio: 'pipe' });
  const run = { proc, calls: new Map(), stopping: false, lastErr: '' };   // one run of the helper; a restart is a new run
  h.run = run; h.starts++;
  if (proc.stderr) proc.stderr.on('data', (d) => { run.lastErr = (run.lastErr + d).slice(-1500); });
  if (proc.stdout) proc.stdout.on('data', () => {});   // a plugin's own printing goes nowhere
  h.ready = new Promise((res) => {
    const t = setTimeout(() => res({ error: `it did not start within ${PLUGIN_START_MS / 1000} seconds` }), PLUGIN_START_MS);
    proc.on('message', (m) => { if (m && m.type === 'ready') { clearTimeout(t); res(m); } });
    proc.on('exit', (code) => { clearTimeout(t); res({ error: `its helper closed while starting, ${exitText(code)}` }); });
  });
  proc.on('message', (m) => {
    if (m && m.type === 'data' && l.adds.includes('data')) {   // the "data" doorway in a background part: its own file only, through the app
      let r; try { r = { value: m.op === 'save' ? Plugins.savePluginData(l.id, m.value) : Plugins.loadPluginData(l.id) }; } catch (err) { r = { error: err.message }; }
      try { proc.postMessage({ type: 'data-result', id: m.id, ...r }); } catch { /* the helper has gone */ }
      return;
    }
    if (m && m.type === 'progress') { const c = run.calls.get(m.id); if (c && c.progress) c.progress(m.value); return; }   // a screen call's progress (the "screen" doorway)
    if (!m || m.type !== 'result') return;
    const c = run.calls.get(m.id); if (c) { run.calls.delete(m.id); c.done(m); }
  });
  proc.on('exit', (code) => {
    const why = `${l.name} stopped working while answering (${exitText(code)})`;
    for (const [, c] of run.calls) c.done({ crashed: why });
    run.calls.clear();
    if (h.run === run) h.run = null;
    if (!run.stopping) helperFailed(h, `its helper closed, ${exitText(code)}` + (run.lastErr.trim() ? '. Last message: ' + run.lastErr.trim().split('\n').slice(-3).join(' | ') : ''));
  });
}
function helperFailed(h, reason) {
  h.fails++; logProblem('Plugins', `${h.label.name}: ${reason}`);
  if (h.fails >= PLUGIN_MAX_FAILS && !h.broken) {
    h.broken = true; h.reason = reason;
    if (S.mcpPort) Mcp.writeConnect(true);   // new agent sessions no longer see its tools
    toWin('plugin-broken', { id: h.label.id, name: h.label.name, reason, fails: h.fails });
  }
  toWin('plugin-status-changed');
}
// Ends the current run at once; the next call starts a fresh one. Calls still waiting on it get a plain answer.
function stopHelper(h, why) {
  const run = h.run; if (!run) return;
  h.run = null; run.stopping = true;
  for (const [, c] of run.calls) c.done({ crashed: why || `${h.label.name} was stopped` });
  run.calls.clear();
  try { run.proc.kill(); } catch { /* already gone */ }
}
// Start one plugin's helper and take its tools (names already used by the app or another plugin are left out).
async function launchHelper(h) {
  const l = h.label;
  toWin('plugin-status-changed');   // the screen shows "Starting <name>…" while it starts
  if (!addonOk(l)) { h.broken = true; h.reason = 'its files changed since you approved them, so it waits for your review'; return false; }
  forkHelper(h);
  const r = await h.ready;
  if (r.error) { h.broken = true; h.startError = true; h.reason = r.error; stopHelper(h); logProblem('Plugins', `${l.name} did not start: ${r.error}`); return false; }
  // A bundled tool keeps its name even when enabled after a faster add-on.
  const taken = new Set(McpTools.MCP_TOOLS.map((t) => t.name));
  const accept = (owner, tool) => {
    if (!taken.has(tool.name)) { taken.add(tool.name); return true; }
    logProblem('Plugins', `${owner.name}: its tool "${tool.name}" was left out, because another tool already has that name.`);
    return false;
  };
  for (const other of helpers.values()) {
    if (other !== h && (l.addon || !other.label.addon)) for (const tool of other.tools) taken.add(tool.name);
  }
  h.tools = r.tools.filter((tool) => accept(l, tool));
  if (!l.addon) {
    for (const other of helpers.values()) {
      if (other.label.addon) other.tools = other.tools.filter((tool) => accept(other.label, tool));
    }
  }
  h.started = true; toWin('plugin-status-changed');
  return true;
}
const switchedOff = new Map();   // tool name -> plugin name, for tools whose plugin was switched off since the app started
const newHelper = (l) => ({ label: l, run: null, ready: null, tools: [], fails: 0, broken: false, reason: '', starts: 0, startError: false });
// Start every plugin's helper, each after the ones it needs; then list their tools for agents.
async function startHelpers() {
  const { plugins } = Plugins.readPlugins(), off = new Set(((readJson(S.settingsFile, {}) || {}).pluginsOff) || []), waits = new Map();
  for (const l of plugins) {
    if (!l.background || off.has(l.id)) continue;
    const h = newHelper(l);
    helpers.set(l.id, h);
    waits.set(l.id, (async () => {
      // Only wait for earlier helpers in dependency order. A later one may depend on us.
      const bundled = l.addon ? plugins.filter((p) => !p.addon && waits.has(p.id)).map((p) => waits.get(p.id)) : [];
      const needs = await Promise.all(l.needs.map((n) => waits.get(n) || Promise.resolve(true)));
      if (l.blocked || needs.includes(false)) { h.broken = true; h.reason = l.blocked || 'a plugin it needs could not start'; return false; }   // the screen reports these
      // Resolve bundled names first so an add-on cannot briefly expose a conflicting tool.
      if (bundled.length) await Promise.all(bundled);
      return launchHelper(h);
    })());
  }
  await Promise.all(waits.values());
  const bad = [...helpers.values()].filter((h) => h.startError).map((h) => `${h.label.name}: ${h.reason}.`);
  if (bad.length) toWin('plugin-broken', { startup: true, text: bad.join('\n') });
  toWin('plugin-status-changed');
}
// Settings > Add-ons switch for a plugin with a background part (pluginsOff is already saved by the screen).
// Its tools come and go at once, and agents see the change in new sessions. A plugin that others need, or one whose own
// needs are not running, waits for a restart instead ({ restart: true }).
ipcMain.handle('plugin-switch', async (e, id, on) => {
  if (S.safeStart) return { restart: true };
  const { plugins } = Plugins.readPlugins(), l = plugins.find((x) => x.id === id);
  if (!l || !l.background) return { ok: true };
  const running = (x) => helpers.has(x) && !helpers.get(x).broken;
  if (!on) {
    if (plugins.some((x) => x.needs.includes(id) && running(x.id))) return { restart: true };
    const h = helpers.get(id); if (h) { h.tools.forEach((t) => switchedOff.set(t.name, l.name)); stopHelper(h); helpers.delete(id); }
  } else {
    if (running(id)) return { ok: true };
    if (l.blocked) return { error: l.blocked };
    if (l.needs.some((n) => { const q = plugins.find((x) => x.id === n); return q && q.background && !running(n); })) return { restart: true };
    const h = newHelper(l); helpers.set(id, h);
    for (const [t, n] of switchedOff) if (n === l.name) switchedOff.delete(t);
    if (!await launchHelper(h)) { toWin('plugin-status-changed'); return { error: h.reason }; }
  }
  if (S.mcpPort) Mcp.writeConnect(true);
  toWin('plugin-status-changed');
  return { ok: true };
});
// all: include plugins switched off for failing, so a call to one gets the plain reason (agents list only working ones)
const pluginTools = (all) => [...helpers.values()].filter((h) => all || !h.broken).flatMap((h) => h.tools.map((t) => ({ ...t, h })));
async function callPluginTool(h, name, args, who) {
  if (h.broken) throw mcpAnswer(`${name} is not available: ${h.label.name} was stopped because it kept failing. Carry on without it; restarting the app tries it again.`);
  if (!h.run) {
    if (!addonOk(h.label)) throw mcpAnswer(`${name} is not available: ${h.label.name} changed since it was approved, so it waits for the person's review. Carry on without it.`);
    forkHelper(h); const r = await h.ready;
    if (r.error) { stopHelper(h); helperFailed(h, 'it did not start again: ' + r.error); throw mcpAnswer(`${name} is not available right now: ${h.label.name} did not start. Carry on without it.`); }
  }
  const id = ++helperSeq, run = h.run;
  const m = await new Promise((done) => {
    const t = setTimeout(() => { run.calls.delete(id); done({ timeout: true }); }, PLUGIN_CALL_MS);
    run.calls.set(id, { done: (x) => { clearTimeout(t); done(x); } });
    run.proc.postMessage({ type: 'call', id, name, args, who: who || { label: 'An agent' }, root: S.root });
  });
  if (m.timeout) {
    if (h.run === run) stopHelper(h, `${h.label.name} was stopped because another of its tools got stuck`);
    helperFailed(h, `"${name}" took longer than ${PLUGIN_CALL_MS / 1000} seconds and was stopped`);
    throw mcpAnswer(`${name} took longer than ${PLUGIN_CALL_MS / 1000} seconds, so the app stopped it. Carry on without it, or try once more.`);
  }
  if (m.crashed) { throw mcpAnswer(`${m.crashed}. The app is fine; carry on without it, or try once more.`); }
  h.fails = 0;   // a good answer: crashes are counted in a row
  if (m.error) throw m.plain ? mcpAnswer(m.error) : new Error(m.error);
  return m.content ? { content: m.content } : m.text;
}
// The "screen" doorway (feature area): a plugin's screen part asks its own background part to do something (Voice: download
// its speech program, write down what you said). Long jobs are allowed (SCREEN_CALL_MS); progress goes to the screen as
// plugin-progress. A call that runs out of time stops the helper, as a stuck tool does, but a failure inside the plugin's own
// code only answers the screen. The helper is told where its own folders are: Doughnut Tools\<id> for programs it downloads,
// Doughnut Cache\<id> for work files, and where FFmpeg is, if the app has it.
const SCREEN_CALL_MS = 3 * 3600 * 1000;
ipcMain.handle('plugin-screen-call', async (e, pid, name, args, callId) => {
  const h = helpers.get(pid);
  if (!h || !h.label.adds.includes('screen')) return { error: 'that plugin has no background part running (is it switched on?)' };
  if (h.broken) return { error: `${h.label.name} was stopped because it kept failing; restarting the app tries it again` };
  if (!h.run) {
    if (!addonOk(h.label)) return { error: `${h.label.name} changed since you approved it, so it waits for your review` };
    forkHelper(h); const r = await h.ready;
    if (r.error) { stopHelper(h); helperFailed(h, 'it did not start again: ' + r.error); return { error: `${h.label.name} did not start: ${r.error}` }; }
  }
  const id = ++helperSeq, run = h.run, home = path.dirname(S.root);
  let ff = ''; try { ff = require('./file-info').tools.ffmpeg() || ''; } catch { /* no FFmpeg */ }
  const where = { root: S.root, tools: path.join(home, 'Doughnut Tools', h.label.id), cache: path.join(home, 'Doughnut Cache', h.label.id), ffmpeg: ff };
  const m = await new Promise((done) => {
    const t = setTimeout(() => { run.calls.delete(id); done({ timeout: true }); }, SCREEN_CALL_MS);
    run.calls.set(id, { done: (x) => { clearTimeout(t); done(x); }, progress: (v) => toWin('plugin-progress', callId, v) });
    run.proc.postMessage({ type: 'screen-call', id, name, args, where, root: S.root });
  });
  if (m.timeout) { if (h.run === run) stopHelper(h, `${h.label.name} was stopped because a job took too long`); helperFailed(h, `"${name}" took longer than ${SCREEN_CALL_MS / 3600000} hours and was stopped`); return { error: 'it took too long and was stopped' }; }
  if (m.crashed) return { error: m.crashed };
  h.fails = 0;
  return m.error ? { error: m.error } : { value: m.value };
});
ipcMain.handle('plugin-status', () => {
  // memory the helper uses on its own (Windows: private bytes; elsewhere the working set, which counts shared parts too)
  const mem = new Map(app.getAppMetrics().map((x) => [x.pid, x.memory && (x.memory.privateBytes || x.memory.workingSetSize)]));   // KB
  return Object.fromEntries([...helpers.values()].map((h) => [h.label.id, {
    state: h.broken ? 'broken' : h.run ? (h.started ? 'running' : 'starting') : 'idle', name: h.label.name, reason: h.reason, fails: h.fails, restarts: Math.max(0, h.starts - 1),
    tools: h.tools.map((t) => t.name), memoryMB: h.run && mem.get(h.run.proc.pid) ? Math.round(mem.get(h.run.proc.pid) / 1024) : 0 }]));
});

Object.assign(module.exports, { callPluginTool, helpers, pluginTools, startHelpers, stopHelper, switchedOff });
