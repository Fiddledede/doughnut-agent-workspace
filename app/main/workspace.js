// The workspace folder: automatic backup, moving or switching it, and the installed program's first-start window.
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { runBackup, copyTree, treeStats, same, inside } = require('../backup');
const { S, applyRoot, locFile } = require('./state');
const { logProblem, PF, readJson, writeJson } = require('./util');
const Rules = require('./rules');
const Plugins = require('./plugins');
const Tools = require('./tools');
const Terms = require('./terminals');
const Helpers = require('./plugin-helpers');
const Mcp = require('./mcp-server');
const Files = require('./files');

// ---------- automatic backup of the workspace folder ----------
let backupBusy = false, lastBackupAt = 0;
async function backupTick(force) {
  if (backupBusy) return { ok: false, error: 'A backup is already running.' };
  const b = (readJson(S.settingsFile, {}).backup) || {};
  if (!force) {
    if (!b.on || !b.dir) return null;
    const every = Math.max(5, Number(b.minutes) || 30) * 60000;
    if (Date.now() - (lastBackupAt || b.last || 0) < every) return null;
  }
  backupBusy = true;
  try {
    const res = await runBackup(S.root, b.dir, Number(b.keepDays) || 14);
    const out = { ...res, at: Date.now() };
    if (res.ok) lastBackupAt = out.at;
    if (S.win && !S.win.isDestroyed()) S.win.webContents.send('backup-status', out);
    return out;
  } finally { backupBusy = false; }
}
setInterval(() => { backupTick(false).catch(() => {}); }, 60000);
setTimeout(() => { backupTick(false).catch(() => {}); }, 20000);
ipcMain.handle('backup-now', () => backupTick(true));
ipcMain.handle('pick-folder', async (e, title) => {
  const r = await dialog.showOpenDialog(S.win, { title: title || 'Choose a folder', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
ipcMain.handle('workspace-info', () => ({ root: S.root }));

// ---------- moving the workspace, or switching to another one ----------
function switchRoot(newRoot) {
  Terms.ptys.forEach((p) => { try { p.kill(); } catch { /* already closed */ } }); Terms.ptys.clear();
  Files.stopWorkspaceWatchers(); Tools.stopToolsWatchers();
  Mcp.writeConnect(false);   // the old workspace's agents get "the app isn't open"; the new one is written by the next tools sync
  applyRoot(newRoot);
  fs.mkdirSync(path.dirname(locFile()), { recursive: true });
  writeJson(locFile(), { root: newRoot });
  Rules.forgetRules(); lastBackupAt = 0;
  Helpers.helpers.forEach((h) => Helpers.stopHelper(h)); Helpers.helpers.clear();   // its plugin switches may differ
  Plugins.watchAddons();   // its add-ons folder sits next to it
  Helpers.startHelpers().then(() => { if (S.mcpPort) Mcp.writeConnect(true); }).catch((err) => logProblem('Plugins', 'Plugin helpers could not start: ' + err.message));
  if (S.win && !S.win.isDestroyed()) S.win.webContents.reload();
}
// Step 1: choose a place and check it is sensible. Nothing is changed yet.
let lastPlan = null;   // step 2 only accepts the place step 1 checked, never one sent straight from the screen
ipcMain.handle('plan-workspace', async (e, mode) => {
  lastPlan = null;
  const r = await dialog.showOpenDialog(S.win, { title: mode === 'use' ? 'Choose an existing workspace folder' : 'Choose where the workspace folder should go', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { cancelled: true };
  const chosen = r.filePaths[0];
  if (mode === 'use') {
    const bad = badWorkspacePlace(chosen); if (bad) return { error: bad };
    if (same(chosen, S.root)) return { error: 'That is the workspace folder you are already using.' };
    if (!isWorkspace(chosen)) return { error: 'That folder does not look like a workspace (it has no "Project files" folder).' };
    lastPlan = { mode, target: chosen }; return { ok: true, mode, target: chosen, from: S.root };
  }
  const target = path.join(chosen, 'Doughnut Workspace');
  const bad = badWorkspacePlace(target); if (bad) return { error: bad };
  if (same(target, S.root)) return { error: 'The workspace is already there.' };
  if (inside(target, S.root) || inside(S.root, target)) return { error: 'The new place cannot be inside the current workspace folder, or the other way round.' };
  if (fs.existsSync(target) && fs.readdirSync(target).length) return { error: 'A folder called "Doughnut Workspace" already exists there and is not empty. Choose another place, or use "Switch to another workspace" to use it.' };
  lastPlan = { mode, target }; return { ok: true, mode, target, from: S.root };
});
// Step 2: after you confirm. Copies, checks the copy, then switches. The old folder is left alone.
ipcMain.handle('do-workspace', async (e, mode, target) => {
  if (!lastPlan || lastPlan.mode !== mode || lastPlan.target !== target) return { error: 'That place was not checked first. Choose it again.' };
  lastPlan = null;
  if (backupBusy) return { error: 'A backup is running. Try again in a minute.' };
  backupBusy = true;
  try {
    if (mode === 'move') {
      await copyTree(S.root, target);
      const a = await treeStats(S.root), b = await treeStats(target);
      if (a.files !== b.files || a.bytes !== b.bytes) return { error: `The copy did not match the original (${b.files} of ${a.files} files). Nothing was changed. The copy was left at ${target} and can be deleted.` };
    }
    const from = S.root; switchRoot(target);
    return { ok: true, from, to: target };
  } catch (err) { return { error: String(err && err.message || err) }; }
  finally { backupBusy = false; }
});

// ---------- installed program: choosing where the workspace lives (first start, or when the saved folder has gone) ----------
const isWorkspace = (p) => fs.existsSync(path.join(p, PF)) || fs.existsSync(path.join(p, 'settings.json'));
// A reason the folder is a bad home for the workspace, or '' when it is fine. Also used by Settings (move / switch workspace).
function inProgramFiles(p) {   // any "Program Files" folder on any drive, plus Windows' own (which can have another name in other languages)
  const env = process.env, full = path.resolve(p);
  const progDirs = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(Boolean);
  return full.split(/[\\/]/).some((s) => /^program files( \(x86\))?$/i.test(s)) || progDirs.some((d) => same(full, d) || inside(full, d));
}
function badWorkspacePlace(p) {
  const env = process.env, full = path.resolve(p);
  if (inProgramFiles(full))
    return 'That is inside Program Files, where the app cannot save without administrator rights, and updates can wipe it. Choose a folder of your own.';
  if (app.isPackaged) { const inst = path.dirname(process.execPath); if (same(full, inst) || inside(full, inst)) return 'That is inside the program\'s own folder, which updates replace. Choose a folder of your own.'; }
  if (env.SystemRoot && (same(full, env.SystemRoot) || inside(full, env.SystemRoot))) return 'That is inside the Windows folder. Choose a folder of your own.';
  return '';
}
function canWrite(dir) {   // makes the folder if needed and tries a tiny file; '' when it works
  const existed = fs.existsSync(dir);
  try { fs.mkdirSync(dir, { recursive: true }); const t = path.join(dir, '.write-test'); fs.writeFileSync(t, 'ok'); fs.unlinkSync(t); return ''; } catch (err) {
    if (!existed) { try { fs.rmdirSync(dir); } catch { /* not ours to remove */ } }
    return err && (err.code === 'EPERM' || err.code === 'EACCES') ? 'Windows would not let the app save there (no permission).' : 'The app could not save there (' + String(err && err.message || err) + ').';
  }
}
// A chosen folder: an existing workspace is used as it is, an empty folder becomes one, anything else gets a "Doughnut Workspace" folder inside.
function workspaceTarget(chosen) {
  try {
    if (isWorkspace(chosen)) return { target: chosen };
    if (!fs.readdirSync(chosen).length && path.parse(path.resolve(chosen)).root !== path.resolve(chosen)) return { target: chosen };
    const sub = path.join(chosen, 'Doughnut Workspace');
    if (fs.existsSync(sub) && !isWorkspace(sub) && fs.readdirSync(sub).length) return { error: 'A folder called "Doughnut Workspace" is already there and has other things in it. Choose another place.' };
    return { target: sub };
  } catch (err) { return { error: 'The app could not look inside that folder (' + String(err && err.message || err) + ').' }; }
}
// The first-start window (setup.html, in the app's style; feature area, the maintainer 2026-11-17): where your work lives, about you
// (all optional), your agents, and a look (its own step since step 14, stage 3). Resolves with { folder, prefs }, or null to quit. When the saved
// folder has gone missing, only the folder step shows.
// Problems (Program Files, no permission) show as a red line in the window; only the folder picker is Windows' own.
function chooseWorkspace() {
  return new Promise((resolve) => {
    S.settingUp = true;
    const missing = S.rootMissing;
    const w = new BrowserWindow({ width: missing ? 540 : 900, height: missing ? 340 : 700, resizable: false, maximizable: false, minimizable: false, frame: false, show: false,
      backgroundColor: '#14151a', title: 'Doughnut Workspace', icon: path.join(S.APP, 'build', 'icon.png'),
      webPreferences: { preload: path.join(S.APP, 'setup-preload.js'), contextIsolation: true, nodeIntegration: false } });
    w.setMenu(null);
    let done = false;
    const finish = (val) => {
      if (done) return; done = true;
      ['setup-info', 'setup-browse', 'setup-check', 'setup-agents', 'setup-start', 'setup-quit'].forEach((c) => ipcMain.removeHandler(c));      resolve(val); if (!w.isDestroyed()) w.close();
    };
    ipcMain.handle('setup-info', () => ({ folder: missing || path.join(app.getPath('documents'), 'Doughnut Workspace'), missing: !!missing }));
    ipcMain.handle('setup-browse', async () => {
      const pick = await dialog.showOpenDialog(w, { title: 'Choose a folder for your workspace', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
      if (pick.canceled || !pick.filePaths[0]) return {};
      const t = workspaceTarget(pick.filePaths[0]);
      if (t.error) return t;
      const bad = badWorkspacePlace(t.target);   // said straight away, before Start
      return bad ? { error: bad, programFiles: inProgramFiles(t.target) } : { folder: t.target };   // programFiles: the window counts strikes
    });
    const check = (folder) => {
      folder = String(folder || '');
      if (missing && same(folder, missing) && !fs.existsSync(folder)) return { error: 'Still not found. Connect the drive it is on, or choose another folder.' };
      if (fs.existsSync(folder) && !isWorkspace(folder) && fs.readdirSync(folder).length) return { error: 'That folder already has other things in it. Choose another folder.' };
      const bad = badWorkspacePlace(folder) || canWrite(folder);
      return bad ? { error: bad } : { ok: true, existing: isWorkspace(folder) };
    };
    ipcMain.handle('setup-check', (e, folder) => check(folder));   // the folder step's Next: checked before the other steps
    // the agents the app knows (their profiles), whether each is on this PC, and whether npm is (Codex and OpenCode install with it)
    ipcMain.handle('setup-agents', async () => {
      const { execFile } = require('child_process'), env = Terms.freshEnv({ ...process.env });
      const where = (c) => new Promise((res) => (/^[\w.-]+$/.test(c) ? execFile('where.exe', [c], { windowsHide: true, timeout: 5000, env }, (err) => res(!err)) : res(false)));
      // the built-in agent profiles, read straight from the app (no workspace yet, so no add-ons folder to read)
      const base = path.join(S.APP, 'plugins'), list = fs.readdirSync(base).filter((d) => /^agent-/.test(d)).map((d) => readJson(path.join(base, d, 'agent.json'), null)).filter((a) => a && a.cmd && a.name).sort((x, y) => (x.order || 99) - (y.order || 99));
      const offer = localOffer().catch(() => null), found = await Promise.all(list.map((a) => where(a.cmd)));
      return { npm: await where('npm'), local: await offer, agents: list.map((a, i) => ({ id: a.id, name: a.name, cost: a.cost || '', found: found[i], install: !!a.install, npm: /^npm /.test(a.install || ''), first: a.id === 'opencode' })) };
    });
    ipcMain.handle('setup-start', async (e, data) => {
      const d = typeof data === 'string' ? { folder: data } : data || {}, r = check(d.folder);
      if (!r.ok) return r;
      // Local AI chosen: the add-on is fetched and approved now, while the window says so, so the app opens with it ready and
      // no review pop-up (a regression test). If it cannot be had (offline), the app says so once it opens.
      const inst = d.prefs && Array.isArray(d.prefs.installAfter) ? d.prefs.installAfter : [];
      if (inst.includes('local-ai')) await require('./addon-get').firstStartAddon('local-ai', d.folder);
      finish({ folder: d.folder, prefs: d.prefs && typeof d.prefs === 'object' ? d.prefs : {} }); return { ok: true };
    });
    ipcMain.handle('setup-quit', () => finish(null));
    w.on('closed', () => finish(null));
    w.once('ready-to-show', () => w.show());
    w.loadFile(path.join(S.APP, 'setup.html'));
  });
}

// ---------- the first start's local agent (feature area; design notes) ----------
// "OpenCode on this PC" is offered only when this PC's graphics card can run a model, with the model picked for the card: the
// biggest main model that fits on the card alone (an agent needs the strongest it can get). The Local AI add-on is not part of
// the app, so these mirror it: its models.json (names and sizes), fit() and the hardware check in its background.js, and its
// engine's size. The test kit checks they still match (16zl-local-ai).
const LOCAL_PICKS = [['gemma4:12b', 'Gemma 4 12B', 8021618699], ['qwen3.5:9b', 'Qwen 3.5 9B', 6550825373], ['qwen3.5:4b', 'Qwen 3.5 4B', 3324173757]];
const OLLAMA_BYTES = 1618244995;
const HW_SCRIPT = String.raw`$k = 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
$g = @(Get-ChildItem $k -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\d{4}$' } | ForEach-Object { $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue; if ($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize') { @{ name = [string]$p.DriverDesc; vram = [int64]$p.'HardwareInformation.qwMemorySize' } } })
@{ gpus = $g } | ConvertTo-Json -Compress -Depth 3`;
function graphicsCards() {
  const kit = process.env.DOUGHNUT_LOCALAI_TEST_HARDWARE;   // the test kit's stand-in PC
  if (kit) { try { return Promise.resolve(JSON.parse(kit).gpus || []); } catch { return Promise.resolve([]); } }
  const { execFile } = require('child_process'), ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve) => execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', HW_SCRIPT], { windowsHide: true, timeout: 20000 }, (e, out) => {
    let j = null; try { j = JSON.parse(String(out || '').trim()); } catch { /* unknown */ }
    resolve(j && j.gpus ? [].concat(j.gpus).filter((g) => g && g.vram > 0) : []);
  }));
}
function ollamaOnPc() {   // as the add-on looks: on the PATH, or where Ollama's own installer puts it
  if (process.env.DOUGHNUT_LOCALAI_TEST_SOURCES) return !!process.env.DOUGHNUT_LOCALAI_TEST_THEIRS;   // the kit never looks at the real PC
  const has = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
  return String(process.env.PATH || '').split(';').filter(Boolean).some((d) => has(path.join(d, 'ollama.exe'))) || has(path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe'));
}
// { gpu, model, title, bytes } (bytes: everything it downloads), or null when no card here can run one
async function localOffer() {
  const gpus = await graphicsCards(), g = gpus.sort((a, b) => b.vram - a.vram)[0];
  if (!g) return null;
  const pick = LOCAL_PICKS.find(([, , bytes]) => bytes * 1.15 + 0.8e9 <= g.vram);   // fit() in the add-on: "fits" on the card alone
  if (!pick) return null;
  const engine = ollamaOnPc();
  return { gpu: String(g.name).slice(0, 80), model: pick[0], title: pick[1], bytes: pick[2] + (engine ? 0 : OLLAMA_BYTES), engineFound: engine };
}

// The first start's answers go into the new workspace's settings; a setting already there (an existing workspace) is kept.
const PREF_KEYS = { userName: 60, userPronouns: 40, userCountry: 8, userExperience: 10, userBudget: 10, theme: 40 };
function applyFirstPrefs(prefs, settingsFile) {
  const s = readJson(settingsFile, {}) || {}; let changed = false;
  for (const [k, max] of Object.entries(PREF_KEYS)) { const v = prefs && prefs[k]; if (typeof v === 'string' && v.trim() && s[k] === undefined) { s[k] = v.trim().slice(0, max); changed = true; } }
  const inst = Array.isArray(prefs && prefs.installAfter) ? prefs.installAfter.filter((x) => /^[a-z0-9-]{1,40}$/.test(String(x))) : [];
  if (inst.length) { s.firstInstall = inst; changed = true; }   // installed by the screen once it opens, each asking first (10k-agent-programs.js)
  // the local agent's model, picked for this PC's card by localOffer: a model name as Ollama writes it, nothing else
  if (inst.includes('local-ai') && /^[a-z0-9][a-z0-9._-]{0,60}(:[a-z0-9._-]{1,40})?$/.test(String(prefs.localModel || ''))) { s.firstLocalModel = prefs.localModel; changed = true; }
  if (changed) writeJson(settingsFile, s);
}
Object.assign(module.exports, { chooseWorkspace, applyFirstPrefs, localOffer, LOCAL_PICKS, OLLAMA_BYTES });
