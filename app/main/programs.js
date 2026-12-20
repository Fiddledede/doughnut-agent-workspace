// Programs the app may open, and the clipboard.
const { ipcMain, dialog } = require('electron');
const electron = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { S } = require('./state');
const { readJson } = require('./util');

// ---------- programs the app may open (your approved list) ----------
ipcMain.handle('pick-program', async () => {
  const r = await dialog.showOpenDialog(S.win, { title: 'Choose a program the app may open', properties: ['openFile'], filters: [{ name: 'Programs', extensions: ['exe'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0]; const n = path.basename(p, '.exe');
  return { name: n.charAt(0).toUpperCase() + n.slice(1), path: p };
});
ipcMain.handle('launch-program', async (e, name) => {
  const cfg = readJson(S.settingsFile, {}); const list = Array.isArray(cfg.programs) ? cfg.programs : [];
  const perm = cfg.perm || {}; const n = String(name).trim();
  let prog = list.find((x) => String(x.name).toLowerCase() === n.toLowerCase());
  // A program that is not on the approved list can only be opened if you allowed it, by its full path, and you are asked every single time.
  if (!prog && perm.otherPrograms && /^[a-z]:[\\/]/i.test(n) && /\.exe$/i.test(n) && fs.existsSync(n)) prog = { name: path.basename(n), path: n, other: true };
  if (!prog) return { ok: false, msg: `"${n}" is not on your approved programs list (Settings, Agents).` };
  if (!/\.exe$/i.test(String(prog.path)) || !fs.existsSync(prog.path)) return { ok: false, msg: `${prog.name} was not found where it was saved. Add it again in Settings.` };
  if (prog.other || !perm.openPrograms) {
    const r = await dialog.showMessageBox(S.win, { type: prog.other ? 'warning' : 'question', buttons: ['Open', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Open program?', message: `Open ${prog.name}?`, detail: prog.path + (prog.other ? '\n\nThis program is NOT on your approved list.' : '') });
    if (r.response !== 0) return { ok: false, msg: 'Cancelled' };
  }
  try { const c = spawn(prog.path, [], { detached: true, stdio: 'ignore' }); c.on('error', () => {}); c.unref(); return { ok: true, msg: `${prog.name} is opening` }; }
  catch (err) { return { ok: false, msg: err.message }; }
});

ipcMain.handle('clipboard-write', (e, t) => { try { electron.clipboard.writeText(String(t || '')); return true; } catch { return false; } });
ipcMain.handle('clipboard-read', () => { try { return electron.clipboard.readText() || ''; } catch { return ''; } });

