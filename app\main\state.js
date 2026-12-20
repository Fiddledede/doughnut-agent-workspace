// Shared state of the background process: where the workspace is, the window, and the few values several parts
// change. Every part reads and writes them as S.<name>.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { AF, PF } = require('../workspace-read');

// One object, so that every part sees a change at once (a plain exported value would be a copy).
const S = {
  APP: path.join(__dirname, '..'),   // the app's own folder (inside app.asar when installed)
  root: null,   // the workspace folder (applyRoot sets it and the next two)
  settingsFile: '',   // its settings.json
  briefFile: '',   // Agent files/brief.txt
  rootMissing: '',   // a saved workspace folder that was not found at start
  win: null,   // the main window
  assetProtocolOn: false,   // the dwa:// route for 3D models is available (main.js)
  settingUp: false,   // while the setup window is the only window, closing it must not count as "all windows closed"
  mcpPort: 0,   // the app's own MCP server: its port (0 = not running)
  mcpServer: null,   // its web server
  mcpError: '',   // why it could not start
  safeStart: false,   // this start runs with every plugin and add-on off (plugins.js)
  toolsQuietUntil: 0,   // the watchers ignore the app's own skill copies for a moment
};
// The installed program keeps its own small data folder, so it never shares location.json with the copy started by "npm start".
if (app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'Doughnut Workspace'));
// The workspace folder holds two tidy folders: "Project files" (one folder per project) and "Agent files" (rules and brief),
// plus settings.json. Where it lives is remembered outside it (in the app's own data folder), so it can be moved.
// "npm start" uses the folder next to the code; the installed program has no default and asks on first start (chooseWorkspace).
const defaultRoot = app.isPackaged ? null : path.join(S.APP, 'workspace');
const locFile = () => path.join(app.getPath('userData'), 'location.json');
function applyRoot(r) {
  S.root = r; S.settingsFile = path.join(r, 'settings.json'); S.briefFile = path.join(r, AF, 'brief.txt');
  fs.mkdirSync(path.join(r, PF), { recursive: true }); fs.mkdirSync(path.join(r, AF), { recursive: true });
}
function savedRoot() {
  try { const j = JSON.parse(fs.readFileSync(locFile(), 'utf8')); if (j && j.root) { if (fs.existsSync(j.root)) return j.root; S.rootMissing = j.root; } } catch { /* no saved location */ }
  return defaultRoot;
}
const startRoot = savedRoot();
if (startRoot) applyRoot(startRoot);

Object.assign(module.exports, { S, applyRoot, locFile });
