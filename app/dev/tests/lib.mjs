// Shared helpers for the test kit (run.mjs): a fresh copy of the sample workspace, starting and stopping a separate copy of
// the app on it, talking to its screen through Electron's inspection port, and to its MCP server as an agent would.
// Nothing here touches the maintainer's own workspace or the app's own data folder.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

export const APP = path.resolve(import.meta.dirname, '..', '..');
export const FIXTURE = path.join(import.meta.dirname, 'fixture');
export const GOLDEN = path.join(import.meta.dirname, 'golden');
// On A:, git-ignored, never C: (the maintainer's rule). Rebuilt from the fixture at every run.
export const RUN = path.join(APP, 'dist', 'test-run');
export const ROOT = path.join(RUN, 'workspace');
export const USER = path.join(RUN, 'userdata');
export const ADDONS = path.join(RUN, 'Doughnut Add-ons');   // next to the workspace, where the app looks (addonsDir)
const PORT = 9339, MAIN_PORT = 9340;   // the screen's and the background process's inspection ports
export const TRASH = path.join(RUN, 'Recycle Bin');   // where the test copy's "Recycle Bin" goes (see stand-ins below)
// --coverage: which functions ran, for finding what the kit never tests (dev/tests/coverage.mjs reads it)
export const COVERAGE = process.env.KIT_COVERAGE || '';
let covRun = 0;   // not 9229, so a copy the maintainer started for dev/drive.mjs is never touched
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function freshRun() {
  fs.rmSync(RUN, { recursive: true, force: true });
  fs.cpSync(path.join(FIXTURE, 'workspace'), ROOT, { recursive: true });
  fs.mkdirSync(ADDONS, { recursive: true });
  fs.mkdirSync(USER, { recursive: true });
  fs.writeFileSync(path.join(USER, 'location.json'), JSON.stringify({ root: ROOT }));   // the app's "where is the workspace" record
}
export const putAddon = (id) => fs.cpSync(path.join(FIXTURE, 'addons', id), path.join(ADDONS, id), { recursive: true });

// ---------- the app ----------
let proc = null, page = null;
export let main = null;   // the background process: main.ev('…') runs there (process.mainModule.require gives its modules)
const electronExe = createRequire(import.meta.url)(path.join(APP, 'node_modules', 'electron'));
// --packed: the trial-packed program (npm run trial-pack) instead of "electron ." on the code
export const PACKED = process.env.KIT_EXE ? path.resolve(APP, process.env.KIT_EXE) : '';
function launch(extra, user) {
  const env = { ...process.env, CLAUDECODE: '1', NO_COLOR: '1' }; delete env.ELECTRON_RUN_AS_NODE;   // as if started from inside Claude Code: agents must not inherit it
  // Voice (feature area): its downloads and speech program are stand-ins (checks/16zk-voice.mjs makes the files)
  Object.assign(env, { DOUGHNUT_VOICE_TEST_SOURCES: path.join(RUN, 'voice-sources.json'), DOUGHNUT_VOICE_TEST_ENGINE: path.join(FIXTURE, 'voice-engine.cjs'), DOUGHNUT_VOICE_TEST_LOG: path.join(RUN, 'voice-engine.log') });
  // Local AI (step 14): a stand-in Ollama on its own port, a stand-in PC (one 12 GB card, 32 GB RAM); checks/16zl-local-ai.mjs makes the files
  Object.assign(env, { DOUGHNUT_LOCALAI_TEST_SOURCES: path.join(RUN, 'localai-sources.json'), DOUGHNUT_LOCALAI_TEST_ENGINE: path.join(FIXTURE, 'fake-ollama.cjs'), DOUGHNUT_LOCALAI_TEST_LOG: path.join(RUN, 'localai.log'),
    DOUGHNUT_LOCALAI_TEST_PORT: '11534', DOUGHNUT_LOCALAI_TEST_HARDWARE: JSON.stringify({ gpus: [{ name: 'Kit Graphics 12 GB', vram: 12884901888 }], ram: 34359738368 }) });
  if (COVERAGE) env.NODE_V8_COVERAGE = path.join(COVERAGE, 'node');   // the background process writes it when it quits
  proc = spawn(PACKED || electronExe, [...(PACKED ? [] : ['.']), `--remote-debugging-port=${PORT}`, `--inspect=${MAIN_PORT}`, `--user-data-dir=${user}`, ...extra], { cwd: PACKED ? path.dirname(PACKED) : APP, env, stdio: 'ignore' });
}
export async function startApp(extra = [], user = USER) { launch(extra, user); return waitStarted(user); }
// The installed program's first-start window (no workspace chosen yet in this data folder): its page, and the background
// process with the stand-ins in place; waitMain() then follows the main window it opens.
export async function startSetup(user) {
  launch([], user);
  let target = null;
  for (let t = 0; t < 40000 && !target; t += 250) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('setup.html')); } catch { /* not up yet */ } }
  if (!target) throw new Error('The first-start window did not open within 40 s.');
  const setup = await connect(target.webSocketDebuggerUrl);
  await connectMain();
  return setup;
}
export async function waitMain(user) { try { main && main.close(); } catch { /* gone */ } main = null; return waitStarted(user); }
async function waitStarted(user = USER) {
  const marker = path.join(user, 'starting.json');
  // the window that is not a page picture (those are hidden windows on index.html?shot=1)
  let target = null;
  for (let t = 0; t < 40000 && !target; t += 250) {
    await sleep(250);
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('index.html') && !x.url.includes('shot=1')); } catch { /* not up yet */ }
  }
  if (!target) throw new Error('The app did not open its window within 40 s.');
  page = await connect(target.webSocketDebuggerUrl);
  if (COVERAGE) {   // started before the page's own start-up code runs again (a reload), so start-up counts too
    await page.send('Profiler.enable'); await page.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    for (let t = 0; t < 30000 && fs.existsSync(marker); t += 200) await sleep(200);
    await page.send('Page.reload'); await sleep(1000);
  }
  // started = the screen removed the start-up marker (startup-done) after drawing everything
  for (let t = 0; t < 30000; t += 200) {
    await sleep(200);
    if (!fs.existsSync(marker) && await page.ev(`typeof state === 'object' && Array.isArray(state.projects)`).catch(() => false)) { await sleep(1500); await connectMain(); return page; }
  }
  throw new Error('The app opened but did not finish starting within 30 s.');
}
// The app restarted itself (Restart in Settings): the old process quits and a new one starts with the same switches.
export async function reattach() {
  for (let t = 0; t < 20000 && proc.exitCode === null; t += 200) await sleep(200);
  try { page && page.close(); } catch { /* gone */ } try { main && main.close(); } catch { /* gone */ }
  page = null; main = null; proc = null;   // a new process: its number is only known once connected
  await waitStarted();
  const pid = await main.ev('process.pid');
  proc = { pid, get exitCode() { try { process.kill(pid, 0); return null; } catch { return 0; } } };
  return page;
}
export async function stopApp() {
  if (!proc) return;
  const p = proc; proc = null;
  if (COVERAGE && page) {
    try { const c = await page.send('Profiler.takePreciseCoverage'); fs.mkdirSync(path.join(COVERAGE, 'screen'), { recursive: true }); fs.writeFileSync(path.join(COVERAGE, 'screen', `run-${++covRun}.json`), JSON.stringify(c.result)); } catch { /* app gone */ }
  }
  try { page && page.close(); } catch { /* gone */ }
  try { main && main.close(); } catch { /* gone */ }
  page = null; main = null;
  try { const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); const b = await connect(v.webSocketDebuggerUrl); b.send('Browser.close').catch(() => {}); } catch { /* gone */ }
  for (let t = 0; t < 8000 && p.exitCode === null; t += 200) await sleep(200);
  if (p.exitCode === null) { try { execFileSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already gone */ } await sleep(800); }
  // gone means its inspection ports are free too, so the next start cannot be mistaken for this one
  const up = async (port) => { try { await fetch(`http://127.0.0.1:${port}/json/version`); return true; } catch { return false; } };
  for (let t = 0; t < 10000 && (await up(PORT) || await up(MAIN_PORT)); t += 250) await sleep(250);
}

// The background process, through its own inspection port. Windows' dialogs and anything that opens on the person's
// screen cannot be pressed or should not happen in a test, so they are stood in for: folder and file pickers answer from
// main.ev('__kit.picks.push(…)') (nothing queued = Cancel), message boxes from __kit.answers (button index; nothing queued =
// the Cancel button), "open" actions (Explorer, the browser, a file's own program) are only written down in __kit.opened,
// the Recycle Bin is a folder in the test copy (TRASH), and the clipboard is a variable, so the person's own is untouched.
async function connectMain() {
  let t = null;
  for (let i = 0; i < 40 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${MAIN_PORT}/json/list`)).json())[0]; } catch { await sleep(250); } }
  if (!t) throw new Error('Could not reach the inspection port of the background process.');
  main = await connect(t.webSocketDebuggerUrl);
  // the stand-ins must go into the process just started, never one still closing (a real picker would then open on screen)
  const pid = await main.ev('process.pid');
  if (proc && proc.pid && pid !== proc.pid) { main.close(); main = null; throw new Error(`The background inspection port belongs to another process (${pid}, not ${proc.pid}).`); }
  await main.ev(`(() => {
    const R = process.mainModule.require, e = R('electron'), fs = R('fs'), path = R('path');
    const K = globalThis.__kit = { picks: [], answers: [], opened: [], clip: '', errors: [], trash: ${JSON.stringify(TRASH)} };
    // an uncaught error in the background would otherwise open Electron's error box, which nobody answers, and the run would hang
    if (!globalThis.__kitErrHook) globalThis.__kitErrHook = process.on('uncaughtException', (err) => globalThis.__kit.errors.push(String((err && err.stack) || err).split(String.fromCharCode(10)).slice(0, 3).join(' ')));
    const set = (o, k, fn) => Object.defineProperty(o, k, { value: fn, writable: true, configurable: true });
    set(e.dialog, 'showOpenDialog', async (...a) => { const o = a[a.length - 1] || {}; K.opened.push(['picker', o.title || '', o.defaultPath || '']); const p = K.picks.shift(); return p ? { canceled: false, filePaths: [].concat(p) } : { canceled: true, filePaths: [] }; });
    set(e.dialog, 'showSaveDialog', async (...a) => { const o = a[a.length - 1] || {}; K.opened.push(['save picker', o.title || '']); const p = K.picks.shift(); return p ? { canceled: false, filePath: p } : { canceled: true }; });
    set(e.dialog, 'showMessageBox', async (...a) => { const o = a[a.length - 1] || {}; K.opened.push(['message', o.message || '']); return { response: K.answers.length ? K.answers.shift() : (o.cancelId ?? 0) }; });
    set(e.shell, 'openPath', async (p) => { K.opened.push(['openPath', p]); return ''; });
    set(e.shell, 'openExternal', async (u) => { K.opened.push(['openExternal', u]); });
    set(e.shell, 'showItemInFolder', (p) => { K.opened.push(['showItemInFolder', p]); });
    set(e.shell, 'trashItem', async (p) => { if (!fs.existsSync(p)) throw new Error('not found: ' + p); fs.mkdirSync(K.trash, { recursive: true }); fs.renameSync(p, path.join(K.trash, Date.now() + '-' + Math.random().toString(36).slice(2, 6) + '-' + path.basename(p))); K.opened.push(['trash', p]); });
    set(e.clipboard, 'writeText', (s) => { K.clip = String(s); });
    set(e.clipboard, 'readText', () => K.clip);
    set(e.Menu.prototype, 'popup', function () { K.opened.push(['menu', this.items.map((x) => x.label).join(',')]); });
    return true;
  })()`);
}

// ---------- the inspection port ----------
async function connect(url) {
  const ws = new WebSocket(url); let id = 0; const wait = new Map(), events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method) events.push(d); };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('Could not connect to the app\'s inspection port.')); });
  // a window that closes (or an app that quits) answers whatever was still waiting, so nothing hangs
  let closed = false;
  ws.onclose = () => { closed = true; for (const r of wait.values()) r({ error: { message: 'the window closed' } }); wait.clear(); };
  const send = (method, params = {}) => new Promise((r) => { if (closed) return r({ error: { message: 'the window closed' } }); const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  // runs in the screen; a thrown error comes back as a thrown error here
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error(r.error.message);
    if (r.result.exceptionDetails) throw new Error('In the screen: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n')[0]);
    return r.result.result.value;
  };
  return { send, ev, events, close: () => ws.close() };
}

// ---------- an agent talking to the app's MCP server ----------
// Started exactly as an agent starts it: the command in Agent files/.mcp.json, plus a session file name if given.
export function agent(session, root = ROOT) {   // root: the workspace whose Agent files the agent starts in
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'Agent files', '.mcp.json'), 'utf8')).mcpServers.doughnut;
  const env = { ...process.env, ...cfg.env }; if (session) env.DOUGHNUT_SESSION = session;
  if (COVERAGE) env.NODE_V8_COVERAGE = path.join(COVERAGE, 'node');
  const p = spawn(cfg.command, cfg.args, { env });
  let out = '', err = '', id = 0, gone = ''; const got = new Map();
  p.stdout.on('data', (d) => { out += d; let i; while ((i = out.indexOf('\n')) >= 0) { const l = out.slice(0, i); out = out.slice(i + 1); try { const m = JSON.parse(l); if (got.has(m.id)) { got.get(m.id).ok(m); got.delete(m.id); } } catch { /* not ours */ } } });
  p.stderr.on('data', (d) => { err += d; });
  // a program that ends, or a call with no answer in time, fails the check instead of hanging the kit
  p.on('exit', (code) => { gone = `the MCP program ended (code ${code})${err ? ': ' + err.trim().slice(0, 300) : ''}`; for (const w of got.values()) w.no(new Error(gone)); got.clear(); });
  const rpc = (method, params, ms = 60000) => new Promise((ok, no) => {
    if (gone) return no(new Error(gone));
    const i = ++id, timer = setTimeout(() => { got.delete(i); no(new Error(`no answer to ${params?.name || method} within ${ms / 1000} s`)); }, ms);
    got.set(i, { ok: (m) => { clearTimeout(timer); ok(m); }, no: (e) => { clearTimeout(timer); no(e); } });
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n');
  });
  const ready = rpc('initialize', { protocolVersion: '2025-06-18' });
  return {
    tools: async () => { await ready; return (await rpc('tools/list')).result.tools.map((t) => t.name); },
    // { text, error, content }: text joins the text parts, error is the MCP isError flag
    call: async (name, args = {}) => {
      await ready; const m = await rpc('tools/call', { name, arguments: args }); const r = m.result || { isError: true, content: [{ type: 'text', text: JSON.stringify(m.error) }] };
      return { text: r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), error: !!r.isError, content: r.content };
    },
    end: () => p.stdin.end()
  };
}

// ---------- the screen's pop-ups ----------
export const ui = (pg) => ({
  // text of the open pop-up (#dlg), or '' when none is open
  dlg: () => pg.ev(`$('#dlg').open ? $('#dlg').innerText.replace(/\\s*\\n+\\s*/g, ' | ') : ''`),
  waitDlg: async (has = '', ms = 8000) => {
    for (let t = 0; t < ms; t += 200) { const s = await pg.ev(`$('#dlg').open ? $('#dlg').innerText : ''`); if (s && s.includes(has)) return true; await sleep(200); }
    return false;
  },
  // presses a button in the open pop-up by its exact label
  press: async (label) => {
    const click = (l) => pg.ev(`(() => { const b = [...$('#dlg').querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(l)} && x.offsetParent); if (!b) return false; b.click(); return true; })()`);
    // a button that opens a second step ("Deny…" then "Deny", stage 10b's Ask pop-ups) is pressed through both
    let ok = await click(label); if (!ok && await click(label + '…')) { await sleep(200); ok = await click(label); }
    if (!ok) throw new Error(`No "${label}" button in the pop-up: ` + await pg.ev(`$('#dlg').open ? $('#dlg').innerText.slice(0, 200) : '(no pop-up)'`));
    await sleep(600);
  },
  // waits for a pop-up containing the text, closing any others the queue shows first (e.g. start-up notices)
  waitFor: async (has, ms = 10000) => {
    for (let t = 0; t < ms; t += 200) {
      const s = await pg.ev(`$('#dlg').open ? $('#dlg').innerText : ''`);
      if (s.includes(has)) return true;
      if (s) await pg.ev(`$('#dlg').close()`);
      await sleep(200);
    }
    return false;
  },
  // closes pop-ups one by one as the queue shows them, and returns their texts
  drain: async (ms = 1500) => {
    const seen = [];
    for (;;) {
      let open = false; for (let t = 0; t < ms && !open; t += 150) { open = await pg.ev(`$('#dlg').open`); if (!open) await sleep(150); }
      if (!open) return seen;
      seen.push(await pg.ev(`$('#dlg').innerText.replace(/\\s*\\n+\\s*/g, ' | ')`)); await pg.ev(`$('#dlg').close()`); await sleep(200);
    }
  },
  closeAll: () => pg.ev(`(() => { let n = 0; for (const d of document.querySelectorAll('dialog[open]')) { d.close(); n++; } return n; })()`),
  // a Settings > Add-ons row's text, and its switch
  row: (name) => pg.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === ${JSON.stringify(name)}); return r ? r.innerText.replace(/\\s*\\n+\\s*/g, ' | ') : ''; })()`),
  toggle: async (name) => {
    const ok = await pg.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === ${JSON.stringify(name)}); const c = r && r.querySelector('.stoggle'); if (!c) return false; c.click(); return true; })()`);
    if (!ok) throw new Error(`No switch for "${name}" in Settings > Add-ons`);
    await sleep(900);
  }
});
