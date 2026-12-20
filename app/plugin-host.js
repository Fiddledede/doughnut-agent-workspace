// The helper process for one plugin's background part. The app (main/plugin-helpers.js) starts one per plugin with Electron's
// utilityProcess, so a plugin that crashes or hangs takes down only its own helper, never the app or its agent terminals.
// It loads the plugin's background.js, which calls
//   doughnut.register('<its id>', (d) => { d.tools.add({ name, description, inputSchema, run(args, who) { return 'text'; } }); });
// tells the app which tools it added, then runs the tool calls the app passes on. Plain Node, no packages.
// The app stays the referee: it decides who may call a tool, and stops a helper that takes too long.
// Powers a plugin's label asks for ("powers") give it extra helpers in d: "read-workspace" (d.workspace) and "download"
// (d.downloads: fetch a file whose fingerprint it names, and unpack it; download.js).
// The "screen" doorway (feature area) lets the plugin's own screen part ask this helper for work:
//   d.screen.handle('name', async (args, job) => result)   job: { tools, cache, ffmpeg, root, progress(value) }
'use strict';
const path = require('path');
const parent = process.parentPort;
const [dir, pluginId, addsJson, powersJson] = process.argv.slice(2);
const list = (j) => { try { const v = JSON.parse(j || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const adds = list(addsJson), powers = list(powersJson);
// The power "read-workspace" gives d.workspace: the app's own read-only helpers (workspace-read.js). The workspace folder
// comes with every call, so a moved or switched workspace is followed.
const WR = require('./workspace-read');
let root = '';
const workspace = Object.freeze({ ...WR.makeReader(() => root), answer: WR.answer, readJson: WR.readJson, pageTitle: WR.pageTitle });
const tools = new Map();
let registered = false, error = '';

function addTool(t) {
  const bad = !t || typeof t.name !== 'string' || !/^[a-z][a-z0-9_]{1,40}$/.test(t.name) ? 'it has no valid name (small letters, numbers and _ only)'
    : tools.has(t.name) ? `it adds "${t.name}" twice` : typeof t.description !== 'string' || !t.description.trim() ? `"${t.name}" has no description`
      : t.description.length > 300 ? `"${t.name}" has a description over 300 characters (every description is loaded into every agent session)`
        : typeof t.run !== 'function' ? `"${t.name}" has no run function` : '';
  if (bad) throw new Error('tool not added: ' + bad);
  tools.set(t.name, { name: t.name, description: t.description.trim(), inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} }, run: t.run });
}
// The "data" doorway: the plugin's own saved data (workspace/Plugin data/<id>.json), read and written by the app for it.
let dataSeq = 0;
const dataWait = new Map();
const askData = (op, value) => new Promise((resolve, reject) => { const id = ++dataSeq; dataWait.set(id, { resolve, reject }); parent.postMessage({ type: 'data', id, op, value }); });
// The "screen" doorway: jobs the plugin's own screen part asks for (main/plugin-helpers.js, plugin-screen-call)
const handlers = new Map();
const addHandler = (name, fn) => {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9-]{0,40}$/.test(name)) throw new Error('a screen job needs a plain name (small letters, numbers and -)');
  if (typeof fn !== 'function') throw new Error(`the screen job "${name}" has no function`);
  handlers.set(name, fn);
};
const DOORWAYS = { tool: { prop: 'tools', make: () => Object.freeze({ add: addTool }) },
  screen: { prop: 'screen', make: () => Object.freeze({ handle: addHandler }) },
  data: { prop: 'data', make: () => Object.freeze({ load: () => askData('load'), save: (v) => askData('save', v) }) } };
global.doughnut = Object.freeze({
  register(id, fn) {
    if (id !== pluginId) { error = `it registered as "${id}", not as its own id`; return; }
    if (registered) { error = 'it registered twice'; return; }
    registered = true;
    const d = {};
    if (powers.includes('read-workspace')) d.workspace = workspace;
    if (powers.includes('download')) { const D = require('./download'); d.downloads = Object.freeze({ download: D.download, unpack: D.unpack }); }
    for (const [word, w] of Object.entries(DOORWAYS)) {
      if (adds.includes(word)) d[w.prop] = w.make();
      else Object.defineProperty(d, w.prop, { get() { throw new Error(`it uses the "${word}" doorway, which its label does not list in "adds"`); } });
    }
    try { fn(Object.freeze(d)); } catch (err) { error = err.message; }
  }
});

try { require(path.join(dir, 'background.js')); } catch (err) { error = error || 'its background code failed: ' + err.message; }
if (!error && !registered) error = 'its background code never called doughnut.register';
parent.postMessage({ type: 'ready', error, tools: error ? [] : [...tools.values()].map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });

parent.on('message', async (e) => {
  const m = e.data || {};
  if (m.type === 'data-result') { const w = dataWait.get(m.id); if (w) { dataWait.delete(m.id); if (m.error) w.reject(new Error(m.error)); else w.resolve(m.value); } return; }
  if (m.type === 'screen-call') {
    root = m.root || root;
    const fn = handlers.get(m.name);
    if (!fn) return parent.postMessage({ type: 'result', id: m.id, error: `this plugin has no screen job called "${m.name}"` });
    const w = m.where || {}, job = Object.freeze({ root: w.root || root, tools: w.tools || '', cache: w.cache || '', ffmpeg: w.ffmpeg || '', progress: (value) => { try { parent.postMessage({ type: 'progress', id: m.id, value }); } catch { /* not something that can be sent */ } } });
    try { parent.postMessage({ type: 'result', id: m.id, value: await fn(m.args, job) }); } catch (err) { parent.postMessage({ type: 'result', id: m.id, error: String((err && err.message) || err) }); }
    return;
  }
  if (m.type !== 'call') return;
  root = m.root || root;
  const t = tools.get(m.name);
  if (!t) return parent.postMessage({ type: 'result', id: m.id, error: `this plugin has no tool called "${m.name}"` });
  try {
    const out = await t.run(m.args || {}, Object.freeze({ label: String((m.who && m.who.label) || 'An agent') }));   // who: which agent asked, in words
    if (out && Array.isArray(out.content)) parent.postMessage({ type: 'result', id: m.id, content: out.content });   // text and pictures
    else parent.postMessage({ type: 'result', id: m.id, text: out == null ? '' : typeof out === 'string' ? out : JSON.stringify(out) });
  } catch (err) { parent.postMessage({ type: 'result', id: m.id, error: String((err && err.message) || err), plain: !!(err && err.plain) }); }   // plain: an expected "no" (d.workspace.answer)
});
