// The key store (feature area; agreed with the maintainer 2026-11-14, design notes E4): secrets
// the app uses on agents' behalf (a connected account's pass, later an API key), encrypted with Electron's safeStorage
// (Windows' own data protection, tied to your Windows account) and kept in the app's own data folder, outside the
// workspace, so backups, moves and the cloud backup never carry them. Agents never get a value: they ask the app to do
// the thing (main/accounts.js). Honest limit, said in Settings too: it stops a secret being read by accident (a file, a
// backup, a screenshot), not a program running as you that sets out to ask Windows for it.
const { app, ipcMain, safeStorage } = require('electron');
const path = require('path');
const { readJson, writeJson } = require('./util');

const FILE = () => path.join(app.getPath('userData'), 'keys.json');
const NAME = /^[a-z0-9][a-z0-9._-]{0,60}$/;
const load = () => { const j = readJson(FILE(), null); return j && typeof j.keys === 'object' && j.keys ? j.keys : {}; };
const save = (keys) => writeJson(FILE(), { note: 'Secrets kept by Doughnut Workspace, encrypted by Windows for this account. Not readable as text.', keys });
async function encrypt(text) {
  if (typeof safeStorage.encryptStringAsync === 'function') return Buffer.from(await safeStorage.encryptStringAsync(String(text))).toString('base64');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not protect it (encryption is not available).');
  return safeStorage.encryptString(String(text)).toString('base64');
}
async function decrypt(b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64');
  if (typeof safeStorage.decryptStringAsync === 'function') { const r = await safeStorage.decryptStringAsync(buf); return typeof r === 'string' ? r : r && typeof r.result === 'string' ? r.result : ''; }
  return safeStorage.decryptString(buf);
}
async function set(name, value, about) {
  if (!NAME.test(name)) throw new Error('not a name the key store takes');
  const keys = load(); keys[name] = { enc: await encrypt(value), about: String(about || '').slice(0, 200), added: (keys[name] && keys[name].added) || Date.now(), changed: Date.now(), used: (keys[name] && keys[name].used) || 0 };
  save(keys);
}
// The value, for the app's own use only. null when there is none, or when it cannot be read (a moved Windows account):
// the screen then says "needs entering again".
async function get(name) {
  const keys = load(), k = keys[name]; if (!k) return null;
  try { const v = await decrypt(k.enc); k.used = Date.now(); save(keys); return v; } catch { return null; }
}
function remove(name) { const keys = load(); if (!keys[name]) return false; delete keys[name]; save(keys); return true; }
const list = () => Object.entries(load()).map(([name, k]) => ({ name, about: k.about || '', added: k.added || 0, changed: k.changed || 0, used: k.used || 0 }));

ipcMain.handle('keys-list', () => list());
ipcMain.handle('keys-remove', (e, name) => { const n = String(name || ''); const ok = remove(n); if (ok && n.startsWith('account.')) require('./accounts').forgotten(n.slice(8)); return ok; });

module.exports = { get, list, remove, set, FILE };
