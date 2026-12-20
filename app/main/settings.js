// Settings and the brief, web links, and the debug tools.
const { app, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { debugDir, logProblem, problemsFile, readJson, writeJson } = require('./util');
const Mcp = require('./mcp-server');

// ---------- settings, brief, links, misc ----------
ipcMain.handle('load-settings', () => readJson(S.settingsFile, { hue: 345 }));
ipcMain.handle('save-settings', (e, s) => { writeJson(S.settingsFile, s); if (S.mcpPort) Mcp.writeConnect(); return true; });   // the MCP connection file carries your name
ipcMain.handle('load-brief', () => { try { return fs.readFileSync(S.briefFile, 'utf8'); } catch { return ''; } });
ipcMain.handle('save-brief', (e, text) => { fs.mkdirSync(path.dirname(S.briefFile), { recursive: true }); fs.writeFileSync(S.briefFile, text, 'utf8'); return true; });
ipcMain.handle('set-zoom', (e, f) => { if (S.win) S.win.webContents.setZoomFactor(Math.min(1.6, Math.max(0.7, Number(f) || 1))); return true; });
ipcMain.handle('set-spellcheck', (e, on) => { if (S.win) S.win.webContents.session.setSpellCheckerEnabled(!!on); return true; });
ipcMain.handle('open-workspace', () => shell.openPath(S.root));

// ---------- Settings > Storage (stage 10e): every folder the app keeps things in, its size, and Open ----------
// The folders are fixed by the app (never a path sent from the screen), so Open can only open one of these.
const storageFolders = () => {
  const home = path.dirname(S.root), bk = (readJson(S.settingsFile, {}).backup || {}).dir;
  return [['workspace', 'Workspace', S.root], ['history', 'Page history', path.join(S.root, 'History')], ['backups', 'Backups', bk || ''],
    ['cache', 'Previews', path.join(home, 'Doughnut Cache')], ['tools', 'Tools (FFmpeg)', path.join(home, 'Doughnut Tools')], ['addons', 'Add-ons', path.join(home, 'Doughnut Add-ons')]];
};
// a folder's size, stopping after 200,000 files or 4 seconds so a huge folder never holds the app up (then "at least")
async function folderSize(dir) {
  let bytes = 0, files = 0, cut = false; const until = Date.now() + 4000, stack = [dir];
  while (stack.length) {
    if (files > 200000 || Date.now() > until) { cut = true; break; }
    const d = stack.pop(); let list = [];
    try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (const x of list) {
      const p = path.join(d, x.name);
      if (x.isDirectory()) stack.push(p);
      else if (x.isFile()) { files++; try { bytes += (await fs.promises.stat(p)).size; } catch { /* gone */ } }
    }
  }
  return { bytes, cut };
}
ipcMain.handle('storage-list', async () => Promise.all(storageFolders().map(async ([id, name, dir]) => {
  const exists = !!dir && fs.existsSync(dir);
  return { id, name, path: dir, exists, ...(exists ? await folderSize(dir) : { bytes: 0, cut: false }) };
})));
ipcMain.handle('storage-open', (e, id) => { const f = storageFolders().find((x) => x[0] === id); return f && f[2] && fs.existsSync(f[2]) ? shell.openPath(f[2]) : 'That folder does not exist yet.'; });
// Settings > About: the app's version, and the licences folder (the notices outside projects ask to travel with the app)
ipcMain.handle('app-about', () => ({ version: app.getVersion(), licences: fs.existsSync(path.join(__dirname, '..', 'licences')) }));
ipcMain.handle('licences-open', () => shell.openPath(path.join(__dirname, '..', 'licences')));
// Your own theme as a file to share (stage 10f): three colours and a name, saved where you choose; never ".theme" (Windows'
// desktop themes). Reading one back takes only those four fields, each checked, so a file cannot carry anything else in.
const HEX = /^#[0-9a-f]{6}$/i;
ipcMain.handle('theme-export', async (e, t) => {
  const name = String((t && t.name) || '').replace(/[^\w .-]/g, '').trim().slice(0, 40) || 'My theme';
  if (![t.bg, t.accent, t.second].every((c) => HEX.test(String(c)))) return null;
  const r = await dialog.showSaveDialog(S.win, { title: 'Save the theme as a file to share', defaultPath: path.join(app.getPath('documents'), name + '.doughnut-theme.json'), filters: [{ name: 'Doughnut Workspace theme', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, JSON.stringify({ app: 'Doughnut Workspace', kind: 'theme', name, bg: t.bg, accent: t.accent, second: t.second }, null, 2));
  return path.basename(r.filePath);
});
ipcMain.handle('theme-import', async (e, file) => {
  let f = typeof file === 'string' && /\.json$/i.test(file) ? file : '';
  if (!f) { const r = await dialog.showOpenDialog(S.win, { title: 'Add a theme from a file', properties: ['openFile'], filters: [{ name: 'Doughnut Workspace theme', extensions: ['json'] }] }); if (r.canceled || !r.filePaths[0]) return null; f = r.filePaths[0]; }
  try {
    if (fs.statSync(f).size > 20000) return { error: 'That file is too big to be a theme.' };
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!j || j.kind !== 'theme' || ![j.bg, j.accent, j.second].every((c) => HEX.test(String(c)))) return { error: 'That file is not a Doughnut Workspace theme (it needs a name and three colours).' };
    return { name: String(j.name || 'Shared theme').replace(/[^\w .-]/g, '').trim().slice(0, 40) || 'Shared theme', bg: j.bg, accent: j.accent, second: j.second };
  } catch (err) { return { error: 'That file could not be read as a theme: ' + err.message }; }
});

const BOT_CHECK = /^(just a moment|attention required|access denied|please wait|checking your browser|verify you are human|security check|one more step|ddos-guard|are you a robot)\b|\|\s*cloudflare\s*$/i;
ipcMain.handle('fetch-meta', async (e, url) => {
  try {
    if (!/^https?:\/\//i.test(String(url))) return { title: '', image: '' };
    if (/youtube\.com|youtu\.be/i.test(url)) {
      const res = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url));
      if (res.ok) { const j = await res.json(); return { title: j.title || '', image: j.thumbnail_url || '' }; }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    // the 6 seconds cover the whole download, and only the first 200 KB is read (the title is near the top)
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    let html = '';
    try {
      const dec = new TextDecoder();
      for await (const chunk of res.body) { html += dec.decode(chunk, { stream: true }); if (html.length >= 200000) break; }
    } finally { clearTimeout(timer); ctrl.abort(); }
    html = html.slice(0, 200000);
    const pick = (re) => { const m = html.match(re); return m ? m[1].trim() : ''; };
    const title = (pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || pick(/<title[^>]*>([^<]+)<\/title>/i)).replace(/&amp;/g, '&');
    let image = pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
    if (image) { try { image = new URL(image, url).href; } catch { image = ''; } }
    if (!/^https?:\/\//i.test(image)) image = '';   // a picture address only, never a script or file address
    // Sites behind a bot check (Cloudflare and others) answer the app with their check page, not the real one: its title
    // ("Just a moment...", "Attention Required! | Cloudflare") would be wrong on the card, so the address is shown instead.
    if (BOT_CHECK.test(title) || (res.status === 403 || res.status === 503) && /cloudflare|captcha|challenge/i.test(html)) return { title: '', image: '' };
    return { title, image };
  } catch { return { title: '', image: '' }; }
});
// a link to one of the app's own HTML pages (its old browser address) opens that page in the app; any other web link opens in
// the browser (a regression test 2026-11-07: an HTML page's links come here through the page's link script, and opened outside)
ipcMain.handle('open-url', (e, url) => {
  const pg = require('./html-pages').ownPageLink(url); if (pg) return void require('./util').toWin('open-html-link', pg);
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
});

// ---------- debug tools ----------
ipcMain.handle('get-system-info', () => ({
  app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
  node: process.versions.node, platform: process.platform, time: new Date().toISOString()
}));
ipcMain.handle('log-problem', (e, where, text) => { logProblem(where, text); return true; });
ipcMain.handle('read-problems', (e, n) => { try { return fs.readFileSync(problemsFile(), 'utf8').trim().split('\n').slice(-(Number(n) || 30)); } catch { return []; } });
ipcMain.handle('save-report', (e, text) => {
  fs.mkdirSync(debugDir(), { recursive: true });
  const file = path.join(debugDir(), 'report.txt');
  fs.writeFileSync(file, text, 'utf8');
  return file;
});
ipcMain.handle('save-screenshot', async () => {
  const image = await S.win.webContents.capturePage();
  fs.mkdirSync(debugDir(), { recursive: true });
  const file = path.join(debugDir(), 'screenshot.png');
  fs.writeFileSync(file, image.toPNG());
  return file;
});
