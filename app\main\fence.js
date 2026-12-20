const { ipcMain } = require('electron');

// Picture windows (the hidden windows that draw a page for an agent's "page_picture" tool) run the app's own page code,
// but may only use these read-only actions. Anything else they ask for is answered with nothing, so a picture can never
// save, sync, watch or start anything. This wraps ipcMain before any action is registered below.
const shotWins = new Set();   // webContents ids of picture windows
const SHOT_OK = new Set(['load-settings', 'list-projects', 'load-pages', 'asset-info', 'read-asset', 'asset-text', 'workspace-info', 'list-plugins', 'addon-script', 'versions-list']);
{
  const handle = ipcMain.handle.bind(ipcMain), on = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (ch, fn) => handle(ch, (e, ...a) => (shotWins.has(e.sender.id) && !SHOT_OK.has(ch) ? null : fn(e, ...a)));
  ipcMain.on = (ch, fn) => on(ch, (e, ...a) => { if (!shotWins.has(e.sender.id)) fn(e, ...a); });
}

Object.assign(module.exports, { shotWins });
