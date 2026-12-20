// The background process of Doughnut Workspace. Its parts are in main/, one file per job; this file loads them in order
// (the picture-window fence first, so it wraps every action) and starts the app.
require('./main/fence');
require('./main/state');
require('./main/util');
require('./main/window');
require('./main/rules');
require('./main/plugins');
require('./main/tools');
require('./main/pins');
require('./main/skills');
require('./main/programs');
require('./main/terminals');
require('./main/code');
require('./main/plugin-helpers');
require('./main/addon-get');
require('./main/mcp-tools');
require('./main/mcp-server');
require('./main/files');
require('./main/deleted');
require('./main/activity');
require('./main/history');
require('./main/versions');
require('./main/comments');
require('./main/brief');
require('./main/agent-programs');
require('./main/keys');
require('./main/accounts');
require('./main/crews');
require('./main/notices');
require('./main/usage');
require('./main/conversation');
require('./main/agent-asks');
require('./main/handover');
require('./main/updates');
require('./main/previews');
require('./main/file-info');
require('./main/convert');
require('./main/html-pages');
require('./main/style-kit');
require('./main/workspace');
require('./main/settings');
const { app, dialog } = require('electron');
// Windows groups taskbar buttons by an app's identity; without one of its own the app borrows electron.exe's, and with it
// Electron's icon (the maintainer, 2026-10-27 and again 2026-11-07). The same id as the installed program (package.json build.appId).
// A first try at to-do "the app's icon is Electron's again" (docs/later.md): to be confirmed on the maintainer's taskbar.
if (process.platform === 'win32') app.setAppUserModelId('com.doughnut.workspace');
const electron = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { inside } = require('./backup');
const { S, applyRoot, locFile } = require('./main/state');
const { assetsDir, logProblem, writeJson } = require('./main/util');
const Win = require('./main/window');
const Plugins = require('./main/plugins');
const Terms = require('./main/terminals');
const Helpers = require('./main/plugin-helpers');
const Mcp = require('./main/mcp-server');
const Workspace = require('./main/workspace');

// A small private web address ("dwa://") that lets the 3D viewer read model files straight from a project's assets folder.
// If any part of this fails, the app carries on and the viewer falls back to the older, smaller route (.glb only).
try { electron.protocol.registerSchemesAsPrivileged([{ scheme: 'dwa', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  { scheme: 'dwh', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);   // dwh: HTML pages in their sealed box (main/html-pages.js)
} catch { /* old Electron: fallback route is used */ }

// Only one copy of the app may run, otherwise two copies could write the same files at once.
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => { if (S.win) { if (S.win.isMinimized()) S.win.restore(); S.win.focus(); } });

app.whenReady().then(async () => {
  try {
    if (typeof electron.protocol.handle === 'function' && electron.net && typeof electron.net.fetch === 'function') {
      const TYPES = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.aac': 'audio/aac',   // sound: read for waveforms
        '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ktx2': 'image/ktx2',
        '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' };   // fonts: read for their sample
      const reply = (status, body, type) => new Response(body, { status, headers: { 'Content-Type': type || 'text/plain', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
      electron.protocol.handle('dwa', async (req) => {
        try {
          const parts = new URL(req.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);   // /<project>/<path inside assets>
          if (parts.length < 2 || parts.some((x) => x === '..' || x === '.')) return reply(400, 'Bad address');
          const base = assetsDir(parts[0]); const type = TYPES[path.extname(parts[parts.length - 1]).toLowerCase()];
          if (!type) return reply(403, 'This kind of file is not served');
          const full = path.join(base, ...parts.slice(1));
          if (!fs.existsSync(full)) return reply(404, 'Not found');
          const real = fs.realpathSync(full), realBase = fs.realpathSync(base);
          if (!inside(real, realBase)) return reply(403, 'Outside the project assets');
          const r = await electron.net.fetch(pathToFileURL(real).href);
          return reply(200, r.body, type);
        } catch (err) { return reply(500, String(err && err.message || err)); }
      });
      S.assetProtocolOn = true;
      require('./main/html-pages').startHtmlProtocol(electron.protocol);
    }
  } catch { S.assetProtocolOn = false; }
  if (!S.root) {   // installed program: first start, or the saved folder has gone missing
    const picked = await Workspace.chooseWorkspace();
    // Quit in the first start (or the Program Files joke): nothing is saved yet. After Windows' folder picker had been open, the
    // process could stay running with no window (a regression test), so the app could not be started again: exit at once instead of the usual quit.
    if (!picked) { app.exit(0); return; }   // straight out: nothing has started yet (no MCP server, helpers or terminals)
    const chosen = picked.folder;
    fs.mkdirSync(path.dirname(locFile()), { recursive: true }); writeJson(locFile(), { root: chosen });
    applyRoot(chosen); S.rootMissing = '';
    try { fs.mkdirSync(chosen, { recursive: true }); Workspace.applyFirstPrefs(picked.prefs, S.settingsFile); } catch (err) { logProblem('First start', 'Your first-start answers could not be saved: ' + err.message); }
  } else if (S.rootMissing) {   // "npm start" copy: the saved folder has gone, carry on with the one next to the code
    const r = dialog.showMessageBoxSync({ type: 'warning', buttons: ['Quit', 'Use the built-in folder for now'], defaultId: 0, cancelId: 0, title: 'Workspace folder not found',
      message: 'Your workspace folder could not be found:\n' + S.rootMissing, detail: 'If it is on another drive, connect that drive and start the app again. Or carry on with the built-in folder, which will look empty.' });
    if (r === 0) { app.quit(); return; }
  }
  Plugins.checkLastStart();
  Mcp.startMcpServer();
  Win.createWindow(); S.settingUp = false;
  Helpers.startHelpers().then(() => { if (S.mcpPort) Mcp.writeConnect(true); }).catch((err) => logProblem('Plugins', 'Plugin helpers could not start: ' + err.message));   // their tools join the list once ready
  Plugins.watchAddons();
});
app.on('before-quit', () => { require('./main/convert').stopConverting(); Helpers.helpers.forEach((h) => Helpers.stopHelper(h)); Terms.ptys.forEach((p) => { try { p.kill(); } catch { /* ignore */ } }); if (S.mcpServer) { Mcp.writeConnect(false); try { S.mcpServer.close(); } catch { /* ignore */ } } });
app.on('window-all-closed', () => { if (!S.settingUp) app.quit(); });
