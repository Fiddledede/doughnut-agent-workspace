// Code projects (feature area, agreed with the maintainer 2026-11-24; design: design notes). Part of the
// app since a regression test (2026-11-24; first built as an add-on): a project's linked folder can be its code folder ("code": true
// on the link in project.json, with "run", the command its Run button runs). Agents started on that project start in the
// code folder (main/terminals.js); this file knows the folder, its Git state, what changed since a tab started, and the Run tab.
// New code folders go in "Doughnut Code Projects" next to the workspace, unless Settings > Code says elsewhere (codeHome).
// What changed comes from Git without touching the person's Git: a snapshot is written with a separate index file
// (GIT_INDEX_FILE), so their staging, branches and history stay as they were. A folder without Git gets a hidden store of
// its own in Doughnut Cache\code-git (Git's separate-folder mode), so nothing appears in the code folder.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { S } = require('./state');
const { pdir, projectList, readJson, toWin, writeJson } = require('./util');

const same = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase();
const linksOf = (pid) => { const l = (readJson(path.join(pdir(pid), 'project.json'), {}) || {}).links; return Array.isArray(l) ? l.filter((x) => x && typeof x.path === 'string') : []; };
const setting = (k, dflt) => { const v = (readJson(S.settingsFile, {}) || {})[k]; return v === undefined ? dflt : v; };
// The project's code folder, when it has one and the folder is there: { folder, name, run }, otherwise null.
function codeOf(pid) {
  if (!pid) return null;
  let l; try { l = linksOf(pid).find((x) => x.code); } catch { return null; }
  if (!l || !fs.existsSync(l.path)) return null;
  return { folder: path.resolve(l.path), name: l.name || path.basename(l.path), run: typeof l.run === 'string' ? l.run.trim() : '' };
}
// Every code folder in the workspace, for finding agents' saved conversations (they are filed by the folder they ran in).
const codeFolders = () => projectList().map((p) => codeOf(p.name)).filter(Boolean).map((c) => c.folder);
const cleanRun = (run) => String(run || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
// Marks a linked folder as the project's code folder (or none: folder null), and sets its Run command (run undefined keeps
// it). Switching code off keeps the link and its Run command, so switching it on again brings both back.
function setCode(pid, folder, run) {
  const f = path.join(pdir(pid), 'project.json'), j = readJson(f, null);
  if (!j) return { ok: false, msg: 'That project could not be read.' };
  const links = Array.isArray(j.links) ? j.links : [];
  if (folder && !links.some((x) => x && same(x.path, folder))) return { ok: false, msg: 'That folder is not linked to this project.' };
  j.links = links.map((x) => {
    if (!x || typeof x.path !== 'string') return x;
    const { code, ...rest } = x;   // eslint-disable-line no-unused-vars
    if (!(folder && same(x.path, folder))) return rest;
    const cmd = run === undefined ? cleanRun(x.run) : cleanRun(run);
    delete rest.run;
    return { ...rest, code: true, ...(cmd ? { run: cmd } : {}) };
  });
  writeJson(f, j);
  require('./rules').syncRules();
  return { ok: true };
}
// Where new code folders go: Settings > Code, or "Doughnut Code Projects" next to the workspace (the maintainer, 2026-11-24: a name
// that cannot be mistaken for the app's own code).
const codeHome = () => { const h = setting('codeHome', ''); return typeof h === 'string' && h.trim() ? path.resolve(h) : path.join(path.dirname(S.root), 'Doughnut Code Projects'); };
// A folder name from a project's title: Windows' forbidden characters out, and a number added if the name is taken.
function newFolderFor(title) {
  const base = String(title || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60) || 'Code';
  let p = path.join(codeHome(), base), i = 2;
  while (fs.existsSync(p)) p = path.join(codeHome(), `${base} ${i++}`);
  return p;
}
// Makes a project a code project: folder = a path (an existing folder, linked if it is not yet), or empty for a new folder
// named after the project in codeHome(). Keeps a Run command the folder already had. Gives { ok, folder } or { ok: false, msg }.
function makeCode(pid, folder, run) {
  const Files = require('./files');
  const j = readJson(path.join(pdir(pid), 'project.json'), null);
  if (!j) return { ok: false, msg: 'That project could not be read.' };
  let p = folder ? path.resolve(String(folder)) : '';
  const linked = p && linksOf(pid).find((x) => same(x.path, p));
  if (!linked) {
    if (!p) { p = newFolderFor(j.title); try { fs.mkdirSync(p, { recursive: true }); } catch (err) { return { ok: false, msg: `The folder could not be made: ${err.message}` }; } }
    const msg = Files.linkProblem(pid, p); if (msg) return { ok: false, msg };
    Files.saveLinks(pid, [...linksOf(pid), { name: path.basename(p) || p, path: p }]);
  }
  const r = setCode(pid, p, run);
  return r.ok ? { ok: true, folder: p } : r;
}

// ----- Git -----
// Git is a separate program the person installs (Git for Windows, GPL, never shipped with the app). Looked for once per run.
let gitWhere = null;
function git(args, cwd, env, input) {
  return new Promise((resolve) => {
    const c = execFile('git', args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...(env || {}) }, windowsHide: true, timeout: 60000, maxBuffer: 64e6, encoding: 'buffer' },
      (err, out, errOut) => resolve({ ok: !err, out: out || Buffer.alloc(0), text: String(out || '').trim(), err: String(errOut || (err && err.message) || '').trim() }));
    if (input !== undefined) c.stdin.end(input);
  });
}
async function gitFound() {
  if (gitWhere === null) { const r = await git(['--version']); gitWhere = r.ok ? r.text : ''; }
  return gitWhere;
}
const cacheDir = () => path.join(path.dirname(S.root), 'Doughnut Cache', 'code-git');
// Folders never copied into the hidden store (a folder without Git has no .gitignore of its own to say so)
const HIDDEN_SKIP = ['node_modules/', '.venv/', 'venv/', '__pycache__/', 'dist/', 'build/', 'out/', '.next/', '.cache/', '*.log', '.env', '.env.*'];
// How to reach the folder's Git: its own repository, or the app's hidden store for it.
async function gitFor(folder) {
  const inRepo = await git(['rev-parse', '--show-prefix'], folder);
  // inside another Git project that ignores this folder (a folder in a bigger project's ignored corner): not its own, so the hidden store
  if (inRepo.ok && !(await git(['check-ignore', '-q', '.'], folder)).ok) return { own: true, args: ['-C', folder], prefix: inRepo.text, folder };
  const store = path.join(cacheDir(), crypto.createHash('sha1').update(path.resolve(folder).toLowerCase()).digest('hex').slice(0, 16));
  const args = ['--git-dir', store, '--work-tree', folder];
  if (!fs.existsSync(path.join(store, 'HEAD'))) {
    fs.mkdirSync(store, { recursive: true });
    const r = await git(['--git-dir', store, 'init', '-q'], folder);
    if (!r.ok) throw new Error('Git could not set up its record of this folder: ' + r.err);
    fs.mkdirSync(path.join(store, 'info'), { recursive: true });
    fs.writeFileSync(path.join(store, 'info', 'exclude'), HIDDEN_SKIP.join('\n') + '\n');
    fs.writeFileSync(path.join(store, 'doughnut-folder.txt'), path.resolve(folder) + '\n');   // which folder this store is for
  }
  return { own: false, args, prefix: '', folder };
}
// A snapshot of the folder as it is now: Git's id for it. Written with a separate index file (seeded from the folder's own
// index, so unchanged files are not read again), so the person's own staging is never touched.
async function snapshot(folder) {
  const g = await gitFor(folder);
  fs.mkdirSync(cacheDir(), { recursive: true });
  const idx = path.join(cacheDir(), 'index-' + crypto.randomBytes(6).toString('hex'));
  try {
    if (g.own) { const own = await git([...g.args, 'rev-parse', '--git-path', 'index']); const f = own.ok ? path.resolve(folder, own.text) : ''; if (f && fs.existsSync(f)) fs.copyFileSync(f, idx); }
    const env = { GIT_INDEX_FILE: idx };
    const add = await git([...g.args, 'add', '-A', '--', '.'], folder, env);
    if (!add.ok) throw new Error(add.err.split('\n')[0] || 'Git could not read the folder');
    const t = await git([...g.args, 'write-tree'], folder, env);
    if (!t.ok) throw new Error(t.err.split('\n')[0] || 'Git could not record the folder');
    return t.text;
  } finally { try { fs.unlinkSync(idx); } catch { /* already gone */ } }
}
// The snapshot each tab started with: pty id -> { folder, tree, at } (or { error }), kept while the app runs.
const starts = new Map();
function noteStart(id, folder) {
  const rec = { folder, at: Date.now(), tree: null, error: '', ready: null };
  starts.set(id, rec);
  rec.ready = (async () => {
    if (!(await gitFound())) { rec.error = 'nogit'; return; }
    try { rec.tree = await snapshot(folder); } catch (err) { rec.error = err.message; }
  })();
  return rec.ready;
}
const forget = (id) => starts.delete(id);
// What changed in the folder since a tab started: [{ path, status: added | changed | deleted, add, rem, binary }].
async function changesSince(id) {
  const rec = starts.get(id);
  if (!rec) return { error: 'This tab did not start in a code folder.' };
  await rec.ready;
  if (rec.error === 'nogit') return { nogit: true };
  if (rec.error) return { error: rec.error };
  let now; try { now = await snapshot(rec.folder); } catch (err) { return { error: err.message }; }
  const g = await gitFor(rec.folder);
  const ns = await git([...g.args, 'diff', '--numstat', '-z', '--relative', '--no-renames', rec.tree, now], rec.folder);
  const st = await git([...g.args, 'diff', '--name-status', '-z', '--relative', '--no-renames', rec.tree, now], rec.folder);
  if (!ns.ok || !st.ok) return { error: (ns.err || st.err).split('\n')[0] };
  const kinds = new Map(), sp = st.out.toString('utf8').split('\0');
  for (let i = 0; i + 1 < sp.length; i += 2) kinds.set(sp[i + 1], { A: 'added', D: 'deleted' }[sp[i]] || 'changed');
  const files = [];
  for (const line of ns.out.toString('utf8').split('\0')) {
    const m = /^(-|\d+)\t(-|\d+)\t(.+)$/s.exec(line); if (!m) continue;
    files.push({ path: m[3], status: kinds.get(m[3]) || 'changed', add: m[1] === '-' ? 0 : Number(m[1]), rem: m[2] === '-' ? 0 : Number(m[2]), binary: m[1] === '-' });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { folder: rec.folder, since: rec.at, own: g.own, files, before: rec.tree, now };
}
// One file before (in the tab's snapshot) and now (on disk), for the side-by-side view. Text only, at most 2 MB a side.
async function fileBoth(id, rel) {
  const rec = starts.get(id);
  if (!rec || !rec.tree) return { error: 'No snapshot for this tab.' };
  const full = path.resolve(rec.folder, String(rel));
  if (!(full.toLowerCase() + path.sep).startsWith(path.resolve(rec.folder).toLowerCase() + path.sep)) return { error: 'That file is outside the code folder.' };
  const g = await gitFor(rec.folder);
  const old = await git([...g.args, 'cat-file', '-p', `${rec.tree}:${(g.prefix + String(rel)).replace(/\\/g, '/')}`], rec.folder);
  let now = null; try { if (fs.statSync(full).size <= 2e6) now = fs.readFileSync(full, 'utf8'); else return { error: 'That file is too big to compare here.' }; } catch { now = null; }
  if (old.ok && old.out.length > 2e6) return { error: 'That file is too big to compare here.' };
  const before = old.ok ? old.out.toString('utf8') : null;
  if ((before && before.includes('\0')) || (now && now.includes('\0'))) return { error: 'That file is not text, so it cannot be compared line by line.' };
  return { path: String(rel), added: before === null, deleted: now === null, rows: require('./diff').sideBySide(before || '', now || '') };
}
// The Git line: branch and files changed since the last commit (own Git), or that the app keeps its own record.
async function gitLine(folder) {
  if (!(await gitFound())) return { nogit: true };
  const g = await gitFor(folder).catch(() => null);
  if (!g) return { error: 'Git could not read this folder.' };
  if (!g.own) return { own: false };
  const b = await git([...g.args, 'symbolic-ref', '--short', '-q', 'HEAD']), head = await git([...g.args, 'rev-parse', '-q', '--verify', 'HEAD']);
  const s = await git([...g.args, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.']);
  const changed = s.ok ? s.out.toString('utf8').split('\0').filter((x) => /^.. /.test(x)).length : null;
  return { own: true, branch: b.ok ? b.text : '(no branch)', commits: head.ok, changed };
}

// ----- Run: a terminal tab per project that runs its command in the code folder -----
// pty id -> { pid, out: the last output, for agents, url: the first local web address it printed, open: open that address
// in the browser when it appears }; the tab itself is an ordinary terminal tab (main/terminals.js)
const runs = new Map();
const RUN_KEEP = 60000;   // characters of output kept for agents
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]/g;
// A web address on this PC, as dev servers print it ("Local: http://localhost:5173/"); 0.0.0.0 means "every address here".
// The port is required: the command line itself is echoed first, and "http://localhost:%PORT%" there is not the address.
const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):\d{2,5}(?:\/[^\s'"<>\x1b]*)?/i;
// open: the person pressed Run with "Open the app when I press Run" on (Settings > Code). Runs an agent starts never open
// the browser by themselves (it may run the app many times while checking its work); it asks with code_project's "open".
function noteRun(id, pid, open) { runs.set(id, { pid, out: '', url: '', open: !!open, tail: '' }); }
function runData(id, d) {
  const r = runs.get(id); if (!r) return;
  r.out += d; if (r.out.length > RUN_KEEP * 2) r.out = r.out.slice(-RUN_KEEP);
  if (r.url) return;
  r.tail = (r.tail + d).slice(-4000);   // the address can arrive split over two pieces of output
  clearTimeout(r.urlTimer);
  const text = r.tail.replace(ANSI, '');
  const m = LOCAL_URL.exec(text);
  if (!m) return;
  // A terminal can split the port or URL path across two reads. Wait briefly
  // for a delimiter before accepting an address at the end of a chunk.
  if (m.index + m[0].length === text.length) {
    r.urlTimer = setTimeout(() => { if (runs.get(id) === r && !r.url) publishRunUrl(r, m[0]); }, 150);
    return;
  }
  publishRunUrl(r, m[0]);
}
function publishRunUrl(r, address) {
  r.url = address.replace(/[.,;)\]]+$/, '').replace('0.0.0.0', 'localhost'); r.tail = '';
  if (r.open && setting('codeOpenRun', true)) module.exports.openUrl(r.url);   // through the export, so the test kit can stand in for the browser
  toWin('code-run-url', r.pid, r.url);
}
const openUrl = (u) => require('electron').shell.openExternal(u).catch(() => {});
// Run the command again in the same tab: what it started is ended first, and the address is looked for afresh.
async function rerun(id, cmd, open) {
  const proc = require('./terminals').ptys.get(Number(id)), r = runs.get(Number(id));
  if (!proc || !r) return false;
  await stopRun(proc);
  clearTimeout(r.urlTimer);
  Object.assign(r, { out: '', url: '', tail: '', open: !!open });
  proc.write(cmd + '\r');
  return true;
}
const runOf = (pid) => { for (const [id, r] of runs) if (r.pid === pid) return id; return 0; };
const runText = (id, n) => { const r = runs.get(id); return r ? r.out.replace(ANSI, '').replace(/\r\n?/g, '\n').split('\n').slice(-(n || 60)).join('\n').trim() : ''; };
// The programs the Run tab started (children of its cmd.exe), so Stop ends them all and leaves the tab open.
// cmd.exe's own console host (conhost.exe) is a child too, and is left alone.
function childPids(parent) {
  return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "ParentProcessId=${Number(parent)}" | ForEach-Object { '' + $_.ProcessId + ' ' + $_.Name }`],
    { windowsHide: true, timeout: 15000 }, (err, out) => resolve(String(out || '').split(/\r?\n/).map((l) => /^(\d+) (.+)$/.exec(l.trim())).filter((m) => m && !/^conhost\.exe$/i.test(m[2])).map((m) => Number(m[1])))));
}
async function stopRun(proc) {
  const kids = await childPids(proc.pid);
  for (const k of kids) await new Promise((r) => execFile('taskkill', ['/T', '/F', '/PID', String(k)], { windowsHide: true }, () => r()));
  return kids.length;
}
const isRunning = async (proc) => (await childPids(proc.pid)).length > 0;
// A free port for the app being run (passed as PORT), so it does not clash with something already on the usual one.
function freePort() {
  return new Promise((resolve) => { const s = require('net').createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', () => resolve(0)); });
}

// The programs code most often needs, looked for once per run, so agents in a code folder know what is there before
// reaching for it (a regression test, 2026-11-24: Claude Code tried Python, which was not installed). Python's Microsoft Store
// stand-in fails its --version, so it counts as missing, as it should.
let progsFound = null;
function programsFound() {
  if (!progsFound) {
    const ver = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { windowsHide: true, timeout: 10000, shell: cmd === 'npm' }, (err, out, errOut) => resolve(err ? '' : String(out || errOut || '').trim().split(/\r?\n/)[0])));
    progsFound = Promise.all([ver('git', ['--version']), ver('node', ['--version']), ver('npm', ['--version']), ver('python', ['--version']), ver('py', ['--version'])])
      .then(([g, n, npm, py, pyl]) => [['Git', g.replace(/^git version /, '')], ['Node.js', n.replace(/^v/, '')], ['npm', npm], ['Python', (py || pyl).replace(/^Python /, '')]]);
  }
  return progsFound;
}
async function programsLine() {
  const list = await programsFound(), have = list.filter((x) => x[1]), not = list.filter((x) => !x[1]);
  return (have.length ? `Installed on this PC: ${have.map(([n, v]) => `${n} ${v}`).join(', ')}.` : '') + (not.length ? ` Not installed: ${not.map((x) => x[0]).join(', ')} (ask before installing anything, and do not use it in the meantime).` : '');
}

ipcMain.handle('code-of', async (e, pid) => {
  const c = codeOf(pid); if (!c) return null;
  const id = runOf(pid);
  return { ...c, git: await gitLine(c.folder), running: !!id, url: id ? runs.get(id).url : '' };
});
ipcMain.handle('code-set', (e, pid, folder, run) => { try { return setCode(pid, folder, run); } catch (err) { return { ok: false, msg: err.message }; } });
ipcMain.handle('code-make', (e, pid, folder, run) => { try { return makeCode(pid, folder || '', run); } catch (err) { return { ok: false, msg: err.message }; } });
ipcMain.handle('code-pick', async () => {
  const r = await require('electron').dialog.showOpenDialog(S.win, { title: 'Choose the folder that holds the code (it stays where it is)', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? '' : path.resolve(r.filePaths[0]);
});
ipcMain.handle('code-info', async () => ({ home: codeHome(), git: await gitFound(), programs: await programsFound() }));
ipcMain.handle('code-rerun', (e, id, cmd, open) => rerun(Number(id), String(cmd || ''), open));
ipcMain.handle('code-open-url', (e, url) => { if (LOCAL_URL.test(String(url))) module.exports.openUrl(String(url)); });
ipcMain.handle('code-changes', (e, id) => changesSince(Number(id)));
ipcMain.handle('code-file', (e, id, rel) => fileBoth(Number(id), rel));
ipcMain.handle('code-stop', async (e, id) => { const p = require('./terminals').ptys.get(Number(id)); return p ? stopRun(p) : 0; });

Object.assign(module.exports, { codeHome, codeOf, codeFolders, setCode, makeCode, gitFound, noteStart, forget, changesSince, fileBoth, gitLine, noteRun, runData, rerun, runOf, runText, runs, openUrl, programsLine, setting, stopRun, isRunning, freePort, snapshot });
