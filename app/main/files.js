// Projects, boards, pages and asset files, linked folders, and watching the workspace for changes.
const { BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { same, inside } = require('../backup');
const { S } = require('./state');
const { assetsDir, boardFile, boardsDir, freeProjectId, listPages, noteSelf, pageFile, pageId, pagesDir, pageTitle, pdir, projectList, projectsDir, readJson, safe, selfWrote, slug, uniqueName, writeJson, writeText } = require('./util');
const Rules = require('./rules');
const Mcp = require('./mcp-server');
const Deleted = require('./deleted');


// ---------- projects and boards ----------
ipcMain.handle('list-projects', () => {
  const out = [];
  for (const e of projectList()) {
    const dir = e.dir;
    const metaFile = path.join(dir, 'project.json');
    const meta = readJson(metaFile, null);
    if (!meta) continue;
    let edited = fs.statSync(metaFile).mtimeMs, items = 0;
    const boards = []; let cover = null, coverT = -1, lastBoard = null, lastT = -1;
    const bd = path.join(dir, 'boards');
    if (fs.existsSync(bd)) {
      for (const f of fs.readdirSync(bd)) {
        if (!f.endsWith('.json')) continue;
        const fp = path.join(bd, f);
        const b = readJson(fp, {});
        const mt = fs.statSync(fp).mtimeMs; edited = Math.max(edited, mt);
        if (mt > lastT) { lastT = mt; lastBoard = f.slice(0, -5); }
        for (const it of (b.items || [])) if (it.type === 'image' && it.file && (it.created || 0) > coverT) { coverT = it.created || 0; cover = it.file; }
        items += (b.items || []).length;
        boards.push({ id: f.slice(0, -5), title: b.title || f, type: b.type || 'cards', created: b.created || 0 });
      }
    }
    boards.sort((a, b) => a.created - b.created);
    const pages = listPages(e.name); for (const pg of pages) edited = Math.max(edited, pg.mtime);
    const pick = meta.coverPick;
    if (pick === 'none') cover = null;
    else if (typeof pick === 'string' && pick !== 'auto' && fs.existsSync(path.join(assetsDir(e.name), pick))) cover = pick;
    const links = (Array.isArray(meta.links) ? meta.links : []).filter((x) => x && typeof x.path === 'string').map((x) => ({ name: String(x.name || path.basename(x.path)), path: x.path, missing: !fs.existsSync(x.path), ...(x.code ? { code: true, run: typeof x.run === 'string' ? x.run : '' } : {}) }));   // code: the project's code folder (step 17)
    const htmlPages = require('./html-pages').listHtmlPages(e.name); for (const pg of htmlPages) edited = Math.max(edited, pg.mtime);
    const look = require('./style-kit').projectLook(e.name);   // the project's own kit.css, for its markdown pages
    out.push({ id: e.name, ...meta, links, edited, items, boards, pages, htmlPages, look, cover, lastBoard, assetsUrl: pathToFileURL(assetsDir(e.name)).href + '/' });
  }
  return out;
});

// ---------- linked folders (a folder somewhere else on the computer that belongs to a project; it is never moved or copied) ----------
const linksOf = (pid) => { const l = readJson(path.join(pdir(pid), 'project.json'), {}).links; return Array.isArray(l) ? l.filter((x) => x && typeof x.path === 'string') : []; };
const saveLinks = (pid, links) => { const f = path.join(pdir(pid), 'project.json'); const next = readJson(f, null); if (!next) return false; next.links = links; writeJson(f, next); return true; };
// Why a folder cannot be linked to a project ('' = it can). replace: the link it would take the place of. Also used for
// code folders (main/code.js).
function linkProblem(pid, p, replace) {
  let st; try { st = fs.statSync(p); } catch { return 'That folder could not be read.'; }
  if (!st.isDirectory()) return 'Choose a folder, not a file.';
  if (path.parse(p).root === p) return 'A whole drive is too broad. Choose the project folder itself.';
  if (same(p, require('os').homedir())) return 'Your whole user folder is too broad. Choose the project folder itself.';
  if (same(p, S.root) || inside(p, S.root) || inside(S.root, p)) return 'That folder is part of the workspace (or contains it). Link a folder from somewhere else.';
  const links = linksOf(pid).filter((x) => !(replace && same(x.path, replace)));
  if (links.some((x) => same(x.path, p) || inside(p, x.path) || inside(x.path, p))) return 'That folder, or one overlapping it, is already linked.';
  return '';
}
ipcMain.handle('link-folder', async (e, pid, replace) => {
  if (!fs.existsSync(pdir(pid))) return { ok: false, msg: 'Open a project first.' };
  const r = await dialog.showOpenDialog(S.win, { title: 'Choose the folder to link to this project (it stays where it is)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
  const p = path.resolve(r.filePaths[0]);
  const msg = linkProblem(pid, p, replace); if (msg) return { ok: false, msg };
  const links = linksOf(pid).filter((x) => !(replace && same(x.path, replace)));   // choosing a new place for a link replaces the old one
  const at = replace ? linksOf(pid).findIndex((x) => same(x.path, replace)) : -1;
  const old = at >= 0 ? linksOf(pid)[at] : null;   // a moved code folder stays the code folder (step 17)
  const entry = { name: path.basename(p) || p, path: p, ...(old && old.code ? { code: true, ...(old.run ? { run: old.run } : {}) } : {}) };
  if (at >= 0) links.splice(at, 0, entry); else links.push(entry);
  saveLinks(pid, links); Rules.syncRules();
  return { ok: true, name: path.basename(p) };
});
// A quick look at whether linked folders are still where they were, so a rename or move in Explorer shows up without restarting.
ipcMain.handle('links-status', () => { const out = {}; for (const e of projectList()) for (const l of linksOf(e.name)) out[l.path] = fs.existsSync(l.path); return out; });
ipcMain.handle('unlink-folder', (e, pid, p) => { saveLinks(pid, linksOf(pid).filter((x) => !same(x.path, p))); return true; });   // only forgets the link, the folder is untouched
ipcMain.handle('open-linked', async (e, pid, p) => {
  if (!linksOf(pid).some((x) => same(x.path, p))) return { ok: false, msg: 'That folder is not linked to this project.' };
  if (!fs.existsSync(p)) return { ok: false, msg: 'That folder is missing. It may have been moved, renamed, or be on a drive that is not connected.' };
  const err = await shell.openPath(p);
  return err ? { ok: false, msg: err } : { ok: true };
});

// A new project: its folders and project.json. Boards and pages are chosen from the project overview.
function createProject(title, description, category) {
  const id = freeProjectId(slug(title));
  fs.mkdirSync(path.join(pdir(id), 'boards'), { recursive: true });
  fs.mkdirSync(assetsDir(id), { recursive: true });
  const now = Date.now();
  // toolsTip: the first agent to look at it suggests a few approved MCP servers for it, once (stage 10f, main/brief.js)
  writeJson(path.join(pdir(id), 'project.json'), { title, description: description || '', category: category || 'General', pinned: false, created: now, toolsTip: true });
  Rules.writeRules(pdir(id));
  return id;
}
ipcMain.handle('create-project', (e, title, description, category) => createProject(title, description, category));

ipcMain.handle('set-pinned', (e, id, pinned) => {
  const f = path.join(pdir(id), 'project.json');
  writeJson(f, { ...readJson(f, {}), pinned: !!pinned });
  return true;
});

ipcMain.handle('update-project', (e, id, patch) => {
  const f = path.join(pdir(id), 'project.json'); const next = { ...readJson(f, {}) };
  for (const k of ['title', 'description', 'category']) if (patch && typeof patch[k] === 'string') next[k] = patch[k].trim();
  if (patch && 'coverCrop' in patch) {
    const c = patch.coverCrop;
    if (c && typeof c.file === 'string' && [c.cx, c.cy, c.vw].every(Number.isFinite)) next.coverCrop = { file: c.file, cx: Math.max(0, Math.min(1, c.cx)), cy: Math.max(0, Math.min(1, c.cy)), vw: Math.max(0.05, Math.min(10, c.vw)) };
    else delete next.coverCrop;
  }
  if (patch && typeof patch.coverPick === 'string') { if (patch.coverPick === 'auto') delete next.coverPick; else next.coverPick = patch.coverPick; }
  if (patch && typeof patch.archived === 'boolean') { next.archived = patch.archived; if (patch.archived) next.pinned = false; }
  if (!next.title) return false;
  writeJson(f, next); return true;
});

ipcMain.handle('project-images', (e, pid) => {
  const found = []; const bd = boardsDir(pid);
  if (fs.existsSync(bd)) for (const f of fs.readdirSync(bd)) {
    if (!f.endsWith('.json')) continue;
    for (const it of (readJson(path.join(bd, f), {}).items || [])) if (it.type === 'image' && it.file && fs.existsSync(path.join(assetsDir(pid), it.file))) found.push(it);
  }
  return [...new Set(found.sort((a, b) => (b.created || 0) - (a.created || 0)).map((i) => i.file))];
});

ipcMain.handle('load-pages', (e, pid) => {
  const res = {}; const dir = pagesDir(pid); if (!fs.existsSync(dir)) return res;
  for (const f of fs.readdirSync(dir)) if (/\.md$/i.test(f)) { try { res[f.replace(/\.md$/i, '')] = fs.readFileSync(path.join(dir, f), 'utf8'); } catch {} }
  return res;
});
ipcMain.handle('save-page', (e, pid, id, text) => { writeText(pageFile(pid, id), String(text)); return true; });
ipcMain.handle('create-page', (e, pid, title, text) => {
  fs.mkdirSync(pagesDir(pid), { recursive: true });
  const id = uniqueName(pagesDir(pid), slug(title), '.md');
  writeText(pageFile(pid, id), typeof text === 'string' ? text : `# ${title}\n\n`);
  return id;
});
ipcMain.handle('rename-page', (e, pid, id, newTitle) => {
  const oldFile = pageFile(pid, id); if (!fs.existsSync(oldFile)) return null;
  const text = fs.readFileSync(oldFile, 'utf8'); const oldTitle = pageTitle(text, pageId(id));
  const newId = slug(newTitle) === pageId(id) ? pageId(id) : uniqueName(pagesDir(pid), slug(newTitle), '.md');
  let next = /^#[ \t]+.+$/m.test(text) ? text.replace(/^#[ \t]+.+$/m, '# ' + newTitle) : `# ${newTitle}\n\n` + text;
  writeText(pageFile(pid, newId), next);
  if (newId !== pageId(id)) { fs.unlinkSync(oldFile); require('./comments').moved(pid, 'page', pageId(id), newId); }   // its comments go with it
  const re = new RegExp('\\[\\[\\s*(?:' + esc(oldTitle) + '|' + esc(pageId(id)) + ')\\s*\\]\\]', 'gi');
  for (const f of fs.readdirSync(pagesDir(pid))) {
    if (!/\.md$/i.test(f)) continue; const fp = path.join(pagesDir(pid), f);
    const t = fs.readFileSync(fp, 'utf8'); const r = t.replace(re, '[[' + newTitle + ']]'); if (r !== t) writeText(fp, r);
  }
  return newId;
});
ipcMain.handle('delete-page', (e, pid, id, label) => { return Deleted.hold([{ pid, kind: 'page', id, label }], null).batch || true; });   // to Recently deleted; the app's own action, so no "changed" dot
// Files an agent or page might point at: documents, images and models open normally; programs and scripts never launch from here.
// Also shortcuts (.lnk, .url) and disk images (.iso, .vhd), which can lead to a program, and Windows' own setting and
// search files. Windows ignores dots and spaces at the end of a name ("x.exe." runs x.exe), so those are taken off first.
const BLOCKED_OPEN = /\.(exe|com|bat|cmd|ps1|ps1xml|ps2|ps2xml|psc1|psc2|psm1|msh|mshxml|vb|vbs|vbe|js|jse|ws|wsc|wsf|wsh|sct|msi|msp|mst|scr|pif|lnk|url|website|hta|cpl|msc|inf|ins|isp|reg|jar|dll|xll|appx|appxbundle|msix|msixbundle|application|appref-ms|xbap|gadget|chm|mht|mhtml|iso|img|vhd|vhdx|settingcontent-ms|library-ms|search-ms|searchconnector-ms|diagcab|diagcfg|diagpkg|job)$/i;
ipcMain.handle('open-file', (e, pid, kind, name) => {
  const f = kind === 'page' ? pageFile(pid, name) : path.join(assetsDir(pid), safe(name));
  if (BLOCKED_OPEN.test(f.replace(/[. ]+$/, '')) || f.includes(':', 2)) return 'Blocked: this app will not launch programs, scripts or shortcuts.';   // ':' after the drive: a hidden "stream" inside a file
  return shell.openPath(f);
});
// Hands a 3D model (.glb) to the page viewer. Only .glb files from a project's assets folder, up to 250 MB. If the viewer already has this version, only the date is sent back.
ipcMain.handle('asset-info', (e, pid, name) => {   // does the model exist, and is the direct route available?
  try {
    const base = assetsDir(pid); const rel = String(name).split(/[\\/]/).filter(Boolean);
    if (!rel.length || rel.some((x) => x === '..')) return { error: 'Bad file name.' };
    const f = path.join(base, ...rel);
    if (!fs.existsSync(f)) return { missing: true, error: 'Missing file: ' + rel.join('/') + '. It was deleted or moved outside the app. Put it back in the assets folder to show it again.' };
    return { direct: S.assetProtocolOn, size: fs.statSync(f).size, mtime: fs.statSync(f).mtimeMs };
  } catch (err) { return { error: 'Could not check the model: ' + err.message }; }
});
ipcMain.handle('read-asset', (e, pid, name, knownMtime) => {
  try {
    if (!/\.glb$/i.test(String(name))) return { error: 'Only .glb models can be shown here.' };
    const f = path.join(assetsDir(pid), safe(name));
    if (!inside(f, assetsDir(pid))) return { error: 'That file is outside the project assets.' };
    if (!fs.existsSync(f)) return { error: 'The model file was not found in the assets folder: ' + path.basename(f) };
    const st = fs.statSync(f);
    if (st.size > 250 * 1024 * 1024) return { error: 'This model is over 250 MB, too big to preview here.' };
    if (knownMtime && knownMtime === st.mtimeMs) return { same: true, mtime: st.mtimeMs };
    return { mtime: st.mtimeMs, data: fs.readFileSync(f) };
  } catch (err) { return { error: 'Could not read the model: ' + err.message }; }
});
// The start of a text file in assets (code and data cards): at most 1 MB, and nothing for a file that is not text.
ipcMain.handle('asset-text', (e, pid, name, max) => {
  try {
    const base = assetsDir(safe(pid)), rel = String(name).split(/[\\/]/).filter(Boolean);
    if (!rel.length || rel.some((x) => x === '..' || x === '.')) return { error: 'Bad file name.' };
    const f = path.join(base, ...rel); if (!inside(f, base)) return { error: 'That file is outside the project assets.' };
    if (!fs.existsSync(f)) return { missing: true };
    const size = fs.statSync(f).size, want = Math.min(size, Math.max(1, Math.min(Number(max) || 65536, 1048576)));
    const buf = Buffer.alloc(want), fd = fs.openSync(f, 'r');
    try { fs.readSync(fd, buf, 0, want, 0); } finally { fs.closeSync(fd); }
    if (buf.subarray(0, 8000).includes(0)) return { binary: true, size };
    return { text: buf.toString('utf8').replace(/^﻿/, '').replace(/�$/, ''), size, cut: size > want };
  } catch (err) { return { error: 'Could not read the file: ' + err.message }; }
});
ipcMain.handle('show-in-folder', (e, pid, kind, name) => {
  const f = kind === 'page' && /\.html$/i.test(name) ? require('./html-pages').htmlFile(pid, name) : kind === 'page' ? pageFile(pid, name) : kind === 'project' ? pdir(pid) : path.join(assetsDir(pid), safe(name));
  if (kind === 'project') shell.openPath(f); else shell.showItemInFolder(f);
  return true;
});
// Watches every project folder, so boards and pages that an agent creates or changes show up straight away.
// It can tell WHAT changed (a board, a page, an asset) but not WHO changed it or when the agent has finished.
let rootWatcher = null, rootTimer = null;
 const rootPending = new Map();
ipcMain.handle('watch-workspace', () => {
  Deleted.expireOld().catch(() => {});   // anything held longer than 30 days goes on to the Recycle Bin
  require('./terminals').tidyAgentTemp();   // agents' temporary files older than a week
  require('./activity').tidy();   // the activity log keeps three months
  require('./history').scan();   // page history catches up with changes made while the app was closed
  if (rootWatcher) { try { rootWatcher.close(); } catch {} rootWatcher = null; }
  try {
    fs.mkdirSync(projectsDir(), { recursive: true });
    rootWatcher = fs.watch(projectsDir(), { recursive: true, persistent: false }, (ev, fn) => {
      if (!fn) return;
      const rel = String(fn).replace(/\\/g, '/'), parts = rel.split('/');
      if ((parts.length < 3 && !(parts.length === 2 && parts[1].toLowerCase() === 'kit.css')) || /\.tmp$/i.test(rel)) return;
      const [pid, sub] = parts, file = parts.slice(2).join('/');
      let kind = null, id = null;
      if (parts.length === 2) { kind = 'kit'; id = 'kit'; }   // the project's own look (main/style-kit.js)
      if (sub === 'boards' && /\.json$/i.test(file)) { kind = 'board'; id = file.replace(/\.json$/i, ''); }
      else if (sub === 'pages' && /\.md$/i.test(file)) { kind = 'page'; id = file.replace(/\.md$/i, ''); }
      else if (sub === 'pages' && /\.html$/i.test(file)) { kind = 'html'; id = file.replace(/\.html$/i, ''); }   // an HTML page (main/html-pages.js)
      else if (sub === 'assets') { kind = 'asset'; id = parts[2]; }
      if (!kind) return;
      const full = path.resolve(projectsDir(), rel), t = selfWrote.get(full);
      const self = !!(t && Date.now() - t < 4000);
      const key = pid + '|' + kind + '|' + id, old = rootPending.get(key), aw = Mcp.agentWrote.get(full);
      const who = aw && Date.now() - aw.t < 5000 ? aw.who : (old && old.who) || '';   // an agent working through the app's tools
      rootPending.set(key, { pid, kind, id, self: self && (!old || old.self), exists: fs.existsSync(full), who, full: kind === 'asset' ? path.resolve(projectsDir(), pid, 'assets', id) : full });
      clearTimeout(rootTimer);
      rootTimer = setTimeout(() => {
        // Windows also tells the watcher when a file is only read (a listing, the "i" side working out "used in"), so a file
        // still there counts only if it was written, made or moved in lately (a regression test 2026-11-06: reading the boards for
        // "used in" redrew the open board and jumped it to the top; the activity log had the same check since 2026-10-27)
        const fresh = (c) => { if (!c.exists || c.self || c.who) return true; try { const st = fs.statSync(c.full); return Date.now() - Math.max(st.mtimeMs, st.ctimeMs, st.birthtimeMs) < 15000; } catch { return true; } };
        const list = [...rootPending.values()].filter(fresh); rootPending.clear();
        if (!list.length) return;
        require('./activity').fromOutside(list.filter((c) => !c.self && !c.who && c.kind !== 'kit'));   // nobody the app knows: "who is unknown"
        require('./history').seen(list);   // every version is kept, whoever made it (main/history.js)
        if (S.win && !S.win.isDestroyed() && list.length) S.win.webContents.send('workspace-changed', list);
      }, 450);
    });
  } catch { /* watching is a convenience only; the app still works without it */ }
  return true;
});
let pageWatcher = null, pageWatchTimer = null;
ipcMain.handle('watch-pages', (e, pid) => {
  if (pageWatcher) { try { pageWatcher.close(); } catch {} pageWatcher = null; }
  fs.mkdirSync(pagesDir(pid), { recursive: true });
  try {
    pageWatcher = fs.watch(pagesDir(pid), { persistent: false }, () => {
      clearTimeout(pageWatchTimer);
      pageWatchTimer = setTimeout(() => { if (S.win && !S.win.isDestroyed()) S.win.webContents.send('pages-changed', pid); }, 300);
    });
  } catch { /* watching is a convenience only */ }
  return true;
});
function stopWorkspaceWatchers() {   // switching workspace: the next ones are started by the screen for the new one
  if (pageWatcher) { try { pageWatcher.close(); } catch { /* already closed */ } pageWatcher = null; }
  if (rootWatcher) { try { rootWatcher.close(); } catch { /* already closed */ } rootWatcher = null; }
}

ipcMain.handle('delete-project', (e, id) => { const r = Deleted.hold([{ pid: id, kind: 'project', id }], null); if (r.failed.length) throw new Error('the project folder could not be moved (perhaps a file in it is open in another program)'); return r.batch || true; });

ipcMain.handle('create-board', (e, pid, title) => {
  fs.mkdirSync(boardsDir(pid), { recursive: true });
  const id = uniqueName(boardsDir(pid), slug(title), '.json');
  writeJson(boardFile(pid, id), { title, type: 'cards', created: Date.now(), items: [] });
  return id;
});

ipcMain.handle('load-board', (e, pid, bid) => {
  Mcp.boardLoaded.set(pid + '|' + bid, Date.now());
  return { board: readJson(boardFile(pid, bid), { title: bid, type: 'cards', items: [] }), assetsUrl: pathToFileURL(assetsDir(pid)).href + '/' };
});

ipcMain.handle('save-board', (e, pid, bid, board) => {
  // the screen may still hold the board from before an agent added a card: keep those cards (agentCards, above the MCP tools)
  const key = pid + '|' + bid, since = Mcp.boardLoaded.get(key) || 0, newer = (Mcp.agentCards.get(key) || []).filter((x) => x.t > since);
  if (newer.length && board && Array.isArray(board.items)) {
    const have = new Set(board.items.map((it) => it.id)), disk = (readJson(boardFile(pid, bid), {}) || {}).items || [];
    for (const c of newer) { const it = disk.find((x) => x.id === c.id); if (it && !have.has(it.id)) board.items.push(it); }
  }
  writeJson(boardFile(pid, bid), board); return true;
});
ipcMain.handle('delete-board', (e, pid, bid) => { return Deleted.hold([{ pid, kind: 'board', id: bid }], null).batch || true; });

ipcMain.handle('save-asset', (e, pid, name, buffer) => {
  const dir = assetsDir(pid); fs.mkdirSync(dir, { recursive: true });
  const buf = Buffer.from(buffer);
  // If an identical file is already in assets (same bytes, whatever its name), use that one instead of making a copy.
  try {
    let hash = null; const sha = (b) => require('crypto').createHash('sha1').update(b).digest('hex');
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!f.isFile()) continue; const fp = path.join(dir, f.name);
      if (fs.statSync(fp).size !== buf.length) continue;
      hash = hash || sha(buf);
      if (sha(fs.readFileSync(fp)) === hash) return f.name;
    }
  } catch { /* could not compare: just save it */ }
  const unique = Date.now() + '-' + path.basename(name || 'image.png').replace(/[^\w.\-]+/g, '_');
  noteSelf(path.join(dir, unique)); fs.writeFileSync(path.join(dir, unique), buf);
  return unique;
});
// Saves a model made of several files (a .gltf with its .bin and textures) into one folder, keeping the original file names so the .gltf can find its parts.
ipcMain.handle('save-asset-group', (e, pid, group, files) => {
  const folder = Date.now() + '-' + safe(group).replace(/\.[^.]+$/, '').replace(/[^\w.\-]+/g, '_');
  const dir = path.join(assetsDir(pid), folder); fs.mkdirSync(dir, { recursive: true });
  for (const f of files) { noteSelf(path.join(dir, safe(f.name))); fs.writeFileSync(path.join(dir, safe(f.name)), Buffer.from(f.buffer)); }
  return folder;
});
// The + Add menu's file chooser, starting in the project's assets folder so a file already there can be used again.
// Each file comes back with its bytes (models already in assets without them), plus its name there when it is inside assets
// (so it is used as it is, not copied).
const PICK_KINDS = { image: { name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'] }, model: { name: '3D models (with a .gltf, also pick its .bin and textures)', extensions: ['glb', 'gltf', 'bin', 'png', 'jpg', 'jpeg', 'webp', 'ktx2'] } };
ipcMain.handle('pick-files', async (e, pid, kind) => {
  const k = PICK_KINDS[kind]; if (!k && kind !== 'file') throw new Error('unknown kind of file: ' + kind);
  const base = assetsDir(pid); fs.mkdirSync(base, { recursive: true });
  const r = await dialog.showOpenDialog(S.win, { title: kind === 'model' ? 'Add a 3D model' : kind === 'file' ? 'Add files' : 'Add pictures', defaultPath: base, properties: ['openFile', 'multiSelections'], filters: [...(k ? [k] : []), { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return [];
  const out = [];
  for (const f of r.filePaths) {
    const asset = inside(f, base) ? path.relative(base, f).split(path.sep).join('/') : null;
    if (kind === 'file') out.push({ name: path.basename(f), asset: asset || await importAsset(pid, f) });   // any file: copied in here, never through the screen
    else out.push({ name: path.basename(f), asset, data: asset && kind === 'model' ? null : fs.readFileSync(f) });
  }
  return out;
});
// A file from elsewhere on the PC copied into a project's assets by its path, so a large video never passes through the
// screen. An identical file already there (same size, same contents) is used instead of a second copy.
const sha1File = (f) => new Promise((res, rej) => { const h = require('crypto').createHash('sha1'); fs.createReadStream(f).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
async function importAsset(pid, src) {
  const st = fs.statSync(src); if (!st.isFile()) throw new Error('Only files can be added, not folders: ' + path.basename(src));
  const dir = assetsDir(pid); fs.mkdirSync(dir, { recursive: true });
  let hash = null;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!f.isFile() || fs.statSync(path.join(dir, f.name)).size !== st.size) continue;
    hash = hash || await sha1File(src);
    if (await sha1File(path.join(dir, f.name)) === hash) return f.name;
  }
  const name = Date.now() + '-' + path.basename(src).replace(/[^\w.\-]+/g, '_');
  noteSelf(path.join(dir, name)); await fs.promises.copyFile(src, path.join(dir, name)); noteSelf(path.join(dir, name));   // again after: a big copy outlasts the watcher's few seconds
  return name;
}
ipcMain.handle('import-asset', (e, pid, src) => importAsset(pid, String(src)));
// PDFs open in a window of their own with Electron's built-in viewer: no access to the app, nothing else loads in it.
ipcMain.handle('open-pdf', (e, pid, name) => {
  const f = path.join(assetsDir(pid), safe(name));
  if (!/\.pdf$/i.test(f) || !inside(f, assetsDir(pid))) return { error: 'Only PDF files from the project\'s assets open here.' };
  if (!fs.existsSync(f)) return { error: 'The file was not found in the assets folder: ' + path.basename(f) };
  const w = new BrowserWindow({ width: 1000, height: 1100, title: path.basename(f), autoHideMenuBar: true, backgroundColor: '#525659',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (ev, url) => { if (url !== w.webContents.getURL()) { ev.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); } });
  w.loadFile(f);
  return { ok: true };
});
// Deleting: pages, boards, files and projects are held in Recently deleted (main/deleted.js) for 30 days, not sent straight to the Recycle Bin.
// Is this file (or folder) still used by a card, a page or the project cover? Several cards can share one file, so it is only removed when nothing else uses it.
function assetInUse(pid, name) { const enc = encodeURIComponent(name); return projectMentions(pid, (t) => t.includes(name) || t.includes(enc)) || inGroups(pid, name).length > 0; }
// The version groups a file is part of (main/versions.js), by name: deleting it would leave a gap in them
const inGroups = (pid, name) => { try { return require('./versions').groups(pid).filter((g) => g.list.some((v) => v.file === name)).map((g) => g.name); } catch { return []; } };
// Does the project's own text (project.json, boards, pages) contain a match? test(text) decides what counts.
function projectMentions(pid, test) {
  const has = (file) => { try { return test(fs.readFileSync(file, 'utf8')); } catch { return false; } };
  const scan = (dir, ext) => { try { return fs.readdirSync(dir).some((f) => f.toLowerCase().endsWith(ext) && has(path.join(dir, f))); } catch { return false; } };
  return has(path.join(pdir(pid), 'project.json')) || scan(boardsDir(pid), '.json') || scan(pagesDir(pid), '.md');
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');   // a text taken literally inside a regular expression
// Everything in a project's assets folder, with where each file is used (for the left panel).
// ----- the text side: every file in assets may have a notes file beside it, "<file>.md" (dragon.png -> dragon.png.md) -----
// Its description, notes and credits, written by you or by an agent when asked (never by an automatic AI call). Agents
// read it directly; cards show it on their back, and the Files tab marks files that have one.
const isNotesFor = (name, names) => /\.md$/i.test(name) && names.has(name.slice(0, -3)) && !/\.md$/i.test(name.slice(0, -3));
function notesFile(pid, name) {   // name may sit in a folder (a .gltf with its parts); never outside assets
  const base = assetsDir(pid), rel = String(name || '').split(/[\\/]/).filter(Boolean);
  if (!rel.length || rel.some((x) => x === '..' || x === '.')) throw new Error('Bad file name.');
  const f = path.join(base, ...rel) + '.md';
  if (!inside(f, base)) throw new Error('That file is outside the project assets.');
  return f;
}
// Jump to: words inside pages, cards, notes and file names (workspace-read.js, searchWords; the same search as the agents' find).
// The words only, at most 60 hits, every word in any order; reading only.
ipcMain.handle('search-words', (e, q) => require('./util').searchWords(String(q || '').slice(0, 200), { limit: 60 }));
ipcMain.handle('asset-notes', (e, pid, name) => { const f = notesFile(pid, name); try { return fs.readFileSync(f, 'utf8'); } catch { return null; } });
ipcMain.handle('save-asset-notes', async (e, pid, name, text) => {
  const f = notesFile(pid, name), t = String(text == null ? '' : text);
  if (t.length > 1000000) throw new Error('Notes must be under 1 MB.');
  if (!t.trim()) { if (fs.existsSync(f)) { noteSelf(f); await shell.trashItem(f); } return true; }   // emptied: the notes file goes to the Recycle Bin
  writeText(f, t); return true;
});
ipcMain.handle('notes-list', (e, pid) => {   // the files in assets (top level and model folders) that have notes
  const base = assetsDir(pid), out = [];
  const walk = (dir, pre, depth) => { let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } const names = new Set(ents.map((x) => x.name));
    for (const x of ents) { if (x.isDirectory() && depth < 1) walk(path.join(dir, x.name), pre + x.name + '/', depth + 1); else if (x.isFile() && isNotesFor(x.name, names)) out.push(pre + x.name.slice(0, -3)); } };
  walk(base, '', 0); return out;
});
ipcMain.handle('project-files', (e, pid) => {
  try {
    const base = assetsDir(pid); if (!fs.existsSync(base)) return { assets: [] };
    const pageTexts = {};
    try { for (const f of fs.readdirSync(pagesDir(pid))) if (/\.md$/i.test(f)) pageTexts[f.replace(/\.md$/i, '')] = fs.readFileSync(path.join(pagesDir(pid), f), 'utf8'); } catch {}
    const jsons = [], boardTexts = {};
    try { jsons.push(fs.readFileSync(path.join(pdir(pid), 'project.json'), 'utf8')); } catch {}
    try { for (const f of fs.readdirSync(boardsDir(pid))) if (f.endsWith('.json')) { const t = fs.readFileSync(path.join(boardsDir(pid), f), 'utf8'); jsons.push(t); boardTexts[f.replace(/\.json$/, '')] = t; } } catch {}
    const mentions = (t, name, isDir) => { const enc = encodeURIComponent(name); return isDir ? (t.includes(name + '/') || t.includes(enc + '%2F') || t.includes(enc + '/')) : (t.includes(name) || t.includes(enc)); };
    const out = [], all = fs.readdirSync(base, { withFileTypes: true }).slice(0, 500), names = new Set(all.map((x) => x.name));
    const groupsOf = new Map();   // file -> the version groups it is in, read once for the whole list
    try { for (const g of require('./versions').groups(pid)) for (const v of g.list) groupsOf.set(v.file, [...(groupsOf.get(v.file) || []), { id: g.id, name: g.name }]); } catch { /* none */ }
    for (const ent of all) {
      const isDir = ent.isDirectory(), name = ent.name;
      if (!isDir && isNotesFor(name, names)) continue;   // a file's notes show as a mark on that file, not as a row of their own
      const pages = Object.keys(pageTexts).filter((id) => mentions(pageTexts[id], name, isDir));
      const board = jsons.some((t) => mentions(t, name, isDir));
      let kind = 'file';
      if (isDir) kind = 'model'; else if (/\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(name)) kind = 'image'; else if (/\.(glb|gltf)$/i.test(name)) kind = 'model';
      const boards = Object.keys(boardTexts).filter((id) => mentions(boardTexts[id], name, isDir));   // which boards, for the "still in use" warning
      out.push({ name, kind, dir: isDir, pages, board, boards, groups: isDir ? [] : groupsOf.get(name) || [], notes: !isDir && names.has(name + '.md') });
    }
    out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { assets: out };
  } catch (err) { return { assets: [], error: err.message }; }
});
// Is this exact file name used somewhere? Unlike assetInUse, "aurora.png" does not count as a match for "1791909511344-aurora.png".
function usedExactly(pid, name) {
  const re = new RegExp('(^|[^\\w.\\-%])(' + esc(name) + '|' + esc(encodeURIComponent(name)) + ')(?![\\w.\\-])');
  return projectMentions(pid, (t) => re.test(t)) || inGroups(pid, name).length > 0;   // a version group needs it too
}
// Put a missing file back: you pick it, and it goes in under the exact name the cards and pages use, so every link works again.
ipcMain.handle('relink-asset', async (e, pid, name) => {
  try {
    const rel = String(name).split(/[\\/]/).filter(Boolean);
    if (rel.length !== 1) return { error: 'This model was saved as a folder of several files (a .gltf with its parts). Put that folder back in the project\'s assets folder by hand.' };
    const dir = assetsDir(pid), target = path.join(dir, safe(name)), ext = path.extname(name).slice(1);
    const r = await dialog.showOpenDialog(S.win, { title: 'Find the missing file: ' + name, defaultPath: dir, properties: ['openFile'],
      filters: [...(ext ? [{ name: ext.toUpperCase() + ' files', extensions: [ext] }] : []), { name: 'All files', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const src = path.resolve(r.filePaths[0]); fs.mkdirSync(dir, { recursive: true });
    if (src.toLowerCase() === path.resolve(target).toLowerCase()) return { ok: true };
    // A loose copy in this same assets folder that nothing else uses (like a file put back by hand) is renamed, so no duplicate is left behind.
    const loose = path.dirname(src).toLowerCase() === path.resolve(dir).toLowerCase() && !usedExactly(pid, path.basename(src));
    noteSelf(target); if (loose) { noteSelf(src); fs.renameSync(src, target); } else fs.copyFileSync(src, target);
    return { ok: true, moved: loose };
  } catch (err) { return { error: err.message }; }
});
// force = delete even if something still uses it (the person was warned; a "Missing file" placeholder shows instead).
ipcMain.handle('delete-asset', async (e, pid, name, force) => {
  // 'used' = kept because something still uses it, 'failed' = could not be moved (e.g. open in another program)
  let file; try { file = path.join(assetsDir(pid), safe(name)); } catch { return 'failed'; }
  if (!force && assetInUse(pid, safe(name))) return 'used';
  if (!fs.existsSync(file)) return true;   // already gone is fine
  return Deleted.hold([{ pid, kind: 'asset', id: safe(name) }], null).failed.length ? 'failed' : true;   // with its text side, to Recently deleted
});

Object.assign(module.exports, { BLOCKED_OPEN, createProject, linkProblem, linksOf, saveLinks, stopWorkspaceWatchers });
