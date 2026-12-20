// The main window and the app menu.
const { BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const { S } = require('./state');
const { readJson } = require('./util');

function startBg() {
  // the theme's own background, saved by the screen (themeBg); Midnight's before any theme has been chosen
  const bg = String((readJson(S.settingsFile, {}) || {}).themeBg || '');
  return /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/]+\))$/i.test(bg) ? bg : '#101216';
}

// The microphone, for sound only: allowed while an add-on you approved that asks for the "microphone" power is switched on
// (Voice). Never in a safe start, never the camera or the screen.
function micAllowed(details) {
  const types = (details && (details.mediaTypes || (details.mediaType ? [details.mediaType] : []))) || [];
  if (S.safeStart || types.some((t) => t !== 'audio')) return false;
  try {
    const off = new Set(((readJson(S.settingsFile, {}) || {}).pluginsOff) || []);
    return require('./plugins').readPlugins().plugins.some((p) => p.powers.includes('microphone') && !off.has(p.id) && !p.blocked);
  } catch { return false; }
}

function createWindow() {
  S.win = new BrowserWindow({
    width: 1360, height: 840, minWidth: 720, minHeight: 480, backgroundColor: startBg(), title: 'Doughnut Workspace', icon: path.join(S.APP, 'build', 'icon.png'),
    webPreferences: { preload: path.join(S.APP, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  buildMenu();
  S.win.loadFile('index.html');
  // The window may only ever show this app. Links open in your normal browser, and nothing can open new windows or ask for the camera or location (the microphone: only for an approved add-on that asks for it, micAllowed).
  // A link to one of the app's own HTML pages opens it in the app, not the browser (a regression test 2026-11-07: a crew's page
  // linked to other projects' showcase pages, and they opened outside). Old links to the browser address still work.
  const ownPage = (url) => { const pg = require('./html-pages').ownPageLink(url); if (pg) require('./util').toWin('open-html-link', pg); return !!pg; };
  S.win.webContents.setWindowOpenHandler(({ url }) => { if (!ownPage(url) && /^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  S.win.webContents.on('will-navigate', (e, url) => { if (url !== S.win.webContents.getURL()) { e.preventDefault(); if (!ownPage(url) && /^https?:\/\//i.test(url)) shell.openExternal(url); } });
  // a link inside an HTML page's frame (no new window): another page opens in the app; a jump within the same page (#part) stays
  // Only a move the page itself starts (a link): the app loading a page into the frame is a navigation too, started by the window
  // (caught in the kit 2026-11-07: without this, no HTML page opened at all)
  S.win.webContents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame || !e.initiator || !e.frame || e.initiator.routingId !== e.frame.routingId || e.initiator.processId !== e.frame.processId) return;
    const strip = (u) => String(u || '').replace(/#.*$/, '');
    if (e.frame && strip(e.frame.url) === strip(e.url)) return;
    const pg = require('./html-pages').ownPageLink(e.url);
    if (pg) { e.preventDefault(); require('./util').toWin('open-html-link', pg); }
  });
  // only a video's full-screen button, and the microphone (sound only, never the camera) while a switched-on add-on you
  // approved asks for the "microphone" power (Voice, feature area)
  S.win.webContents.session.setPermissionRequestHandler((wc, perm, cb, details) => cb(wc === S.win.webContents && (perm === 'fullscreen' || (perm === 'media' && micAllowed(details)))));
  S.win.webContents.session.setPermissionCheckHandler((wc, perm, origin, details) => perm !== 'media' || (!!wc && wc === S.win.webContents && micAllowed(details)));   // other checks keep Electron's own answer (yes)
  S.win.setMenuBarVisibility(false);
  try {
    const ses = S.win.webContents.session;
    const langs = ['en-GB'].filter((l) => ses.availableSpellCheckerLanguages.includes(l));
    if (langs.length) ses.setSpellCheckerLanguages(langs);
  } catch (err) { /* spellcheck language is optional */ }
  S.win.webContents.on('context-menu', (e, params) => {
    const tpl = [];
    if (params.misspelledWord) {
      const sug = params.dictionarySuggestions || [];
      sug.slice(0, 6).forEach((w) => tpl.push({ label: w, click: () => S.win.webContents.replaceMisspelling(w) }));
      if (!sug.length) tpl.push({ label: 'No suggestions', enabled: false });
      tpl.push({ label: 'Add to dictionary', click: () => S.win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) }, { type: 'separator' });
    }
    if (params.isEditable) tpl.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' });
    else if (params.selectionText) tpl.push({ role: 'copy' });
    if (tpl.length) Menu.buildFromTemplate(tpl).popup({ window: S.win });
  });
}

// ---------- menu bar ----------
let menuState = { hasProject: false, agents: [], webChats: [] };   // from the screen: agents [{ id, name, found }], web chats [{ id, name }]
let appMenu = null;
ipcMain.on('show-menu', (e, x, y) => { if (appMenu && S.win) appMenu.popup({ window: S.win, x, y }); });
ipcMain.on('menu-state', (e, s) => {   // anything malformed is left out, so the menu can always be built
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && /^[a-z0-9-]{1,30}$/.test(x.id) && typeof x.name === 'string') : []);
  if (s && typeof s === 'object') menuState = { hasProject: !!s.hasProject, agents: list(s.agents), webChats: list(s.webChats) };
  buildMenu();
});

function buildMenu() {
  const send = (action) => () => { if (S.win) S.win.webContents.send('menu', action); };
  const edit = (fn) => () => { if (S.win) S.win.webContents[fn](); };
  // An agent is greyed out once the app has checked and could not find it on this computer.
  const agent = (a) => ({ label: `New ${a.name} Session` + (a.found === false ? ' (not installed)' : ''), enabled: a.found !== false, click: send('agent:' + a.id) });
  const chats = (menuState.webChats || []).map((w) => ({ label: `Open ${w.name} (web chat)`, click: send('open-chat:' + w.id) }));
  const template = [
    { label: 'File', submenu: [
      { label: 'New Project...', accelerator: 'CmdOrCtrl+N', click: send('new-project') },
      { label: 'New Board...', accelerator: 'CmdOrCtrl+Shift+N', enabled: !!menuState.hasProject, click: send('new-board') },
      { label: 'New Page...', enabled: !!menuState.hasProject, click: send('new-page') },
      { type: 'separator' },
      { label: 'Open Workspace Folder', click: () => shell.openPath(S.root) },
      { type: 'separator' },
      // Ctrl+, as in VS Code, Obsidian and most Windows tools (stage 10f); Ctrl+3 still opens it (the screen listens for it)
      { label: 'Settings...', accelerator: 'CmdOrCtrl+,', click: send('drawer:settings') },
      { type: 'separator' },
      { role: 'quit' }
    ] },
    { label: 'Edit', submenu: [
      { label: 'Undo', click: edit('undo') }, { label: 'Redo', click: edit('redo') }, { type: 'separator' },
      { label: 'Cut', click: edit('cut') }, { label: 'Copy', click: edit('copy') },
      { label: 'Paste', click: edit('paste') }, { label: 'Select All', click: edit('selectAll') }
    ] },
    { label: 'View', submenu: [
      // the names the screen uses (stage 10f); Ctrl+K is shown but left to the screen, which gives it to a terminal you type in
      { label: 'Jump to...', accelerator: 'CmdOrCtrl+K', registerAccelerator: false, click: send('jump') },
      { label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: send('home') },
      { type: 'separator' },
      { label: 'Files and Tools', accelerator: 'CmdOrCtrl+Shift+B', click: send('toggle-left') },
      { label: 'Side Panel', accelerator: 'CmdOrCtrl+Shift+D', click: send('toggle-drawer') },
      { type: 'separator' },
      { label: 'Agents', accelerator: 'CmdOrCtrl+1', click: send('drawer:agent') },
      { label: 'About You and Web Chats...', accelerator: 'CmdOrCtrl+2', click: send('settings:context') },
      { label: 'Activity Log', accelerator: 'CmdOrCtrl+4', click: send('drawer:activity') },
      { type: 'separator' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }
    ] },
    { label: 'Context', submenu: [
      { label: 'Copy Context Pack', accelerator: 'CmdOrCtrl+Shift+K', click: send('copy-pack') },
      { label: 'Edit Brief...', click: send('edit-brief') },
      { label: 'Save Session Summary...', click: send('save-summary') },
      ...(chats.length ? [{ type: 'separator' }, ...chats] : [])
    ] },
    { label: 'Agent', submenu: [
      { label: 'Open Agent Panel', click: send('drawer:agent') }, { type: 'separator' },
      ...(menuState.agents || []).map(agent),
      { label: 'New Terminal (PowerShell)', click: send('agent:shell') },
      { label: 'Custom Command...', click: send('agent:custom') }
    ] },
    { label: 'Window', submenu: [
      { role: 'minimize' }, { role: 'togglefullscreen' },
      { label: 'Always on Top', type: 'checkbox', checked: !!(S.win && S.win.isAlwaysOnTop()), click: (item) => { if (S.win) S.win.setAlwaysOnTop(item.checked); } }
    ] },
    // somewhere to find features and shortcuts without asking (stage 10f); developer tools out of the everyday menu
    { label: 'Help', submenu: [
      { label: 'What You Can Ask For', click: send('help-ask') },
      { label: 'Keyboard Shortcuts', click: send('help-keys') },
      { type: 'separator' },
      { label: 'Troubleshooting', submenu: [{ label: 'Settings: Troubleshooting', click: send('settings:trouble') }, { role: 'toggleDevTools', label: 'Developer Tools' }] },
      { type: 'separator' },
      { label: 'About Doughnut Workspace', click: send('settings:about') }
    ] }
  ];
  appMenu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(appMenu);
  if (S.win) S.win.setMenuBarVisibility(false);   // the menu opens from the hamburger button instead
}

Object.assign(module.exports, { createWindow, micAllowed, startBg });
