// Get add-ons (feature area, agreed with the maintainer 2026-11-17): official add-ons downloaded from inside the app. The list ships
// with the app (main/official-addons.json), each with its download address and SHA-256 fingerprint, so a download that was
// changed on the way, or replaced on the server, is thrown away before anything is unpacked. A good download is unpacked into
// the Doughnut Add-ons folder, where the usual review pop-up (main/plugins.js) asks before it runs, as for any add-on.
// Official add-ons are published with the app's releases in the public repository (design notes).
// Until a release exists, the test kit stands in with its own list (__kit.officialAddons), and the builder can point the
// app at one with DOUGHNUT_OFFICIAL_ADDONS (a JSON file, for a test before the public repository exists); only those lists
// may use file: addresses.
const { ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { logProblem, readJson, safe, toWin } = require('./util');
const Plugins = require('./plugins');
const { download, unpack } = require('../download');

const OFFICIAL = path.join(__dirname, 'official-addons.json');
function officialList() {
  const kit = globalThis.__kit && globalThis.__kit.officialAddons, envFile = process.env.DOUGHNUT_OFFICIAL_ADDONS;
  const raw = kit || (envFile ? readJson(envFile, null) : null) || readJson(OFFICIAL, {}) || {}, standIn = !!(kit || (envFile && raw !== null));
  const ok = (a) => a && typeof a === 'object' && /^[a-z0-9-]{1,40}$/.test(a.id) && typeof a.name === 'string' && /^[0-9a-f]{64}$/i.test(a.sha256 || '') && typeof a.url === 'string';
  return { addons: (Array.isArray(raw.addons) ? raw.addons : []).filter(ok), coming: Array.isArray(raw.coming) ? raw.coming : [], standIn };
}
const busy = new Map();   // id -> AbortController, while it downloads

// Download, check against the list's fingerprint, unpack, and put it in the add-ons folder (base: next to the workspace).
// Resolves with { dir, version }; throws a plain reason. The review pop-up, or the first start's approval, comes after.
async function fetchOfficial(a, root, signal, onProgress, standIn) {
  const downloads = path.join(path.dirname(root), 'Doughnut Cache', 'downloads'), base = path.join(path.dirname(root), 'Doughnut Add-ons');
  fs.mkdirSync(downloads, { recursive: true });
  const zip = path.join(downloads, safe(a.id) + '.zip'), tmp = path.join(downloads, safe(a.id) + '-unpacked');
  try {
    await download(a.url, zip, { sha256: a.sha256, size: a.size, signal, allowFile: standIn, onProgress });
    await unpack(zip, tmp, signal);
    // the add-on's folder is the archive's top level, or its one folder named after it
    const top = fs.existsSync(path.join(tmp, 'plugin.json')) ? tmp : path.join(tmp, safe(a.id));
    const label = readJson(path.join(top, 'plugin.json'), null);
    if (!label || label.id !== a.id) throw Object.assign(new Error('the download did not hold the add-on it should (its label names another one, or none)'), { plain: true });
    const dest = path.join(base, safe(a.id));
    Plugins.quietAddons(3000);
    if (fs.existsSync(dest)) await shell.trashItem(dest);   // an update: the old files go to the Recycle Bin; the review shows what changed
    fs.mkdirSync(base, { recursive: true });
    fs.cpSync(top, dest, { recursive: true });
    return { dir: dest, base, version: String(label.version || '') };
  } finally {
    try { fs.rmSync(zip, { force: true }); fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* the cache is tidied anyway */ }
  }
}

ipcMain.handle('addons-official', () => {
  const { addons, coming, standIn } = officialList(), A = Plugins.loadApproved();
  return { standIn, coming, addons: addons.map((a) => {
    const label = readJson(path.join(Plugins.addonsDir(), safe(a.id), 'plugin.json'), null);
    return { id: a.id, name: a.name, version: a.version || '', tier: a.tier || 'power', icon: a.icon || 'plug', tags: Array.isArray(a.tags) ? a.tags : [], description: a.description || '', sizeNote: a.sizeNote || '', size: a.size || 0, licence: a.licence || '',
      installed: label ? String(label.version || '') : '', approved: !!A[a.id], busy: busy.has(a.id) };
  }) };
});
ipcMain.handle('addon-get-cancel', (e, id) => { const c = busy.get(id); if (c) c.abort(); return !!c; });
// Download, check, unpack, and put it in the add-ons folder. Its review pop-up follows (the folder watcher, and a nudge here).
ipcMain.handle('addon-get', async (e, id) => {
  const { addons, standIn } = officialList(), a = addons.find((x) => x.id === id);
  if (!a) return { error: 'it is not on the list of official add-ons' };
  if (busy.has(id)) return { error: 'it is already downloading' };
  const ctl = new AbortController(); busy.set(id, ctl);
  try {
    const got = await fetchOfficial(a, S.root, ctl.signal, (p) => toWin('addon-get-progress', id, p), standIn);
    Plugins.markOfficial(id, Plugins.addonHash(got.dir));
    toWin('addons-changed');
    return { ok: true, version: got.version };
  } catch (err) {
    if (!err.plain) logProblem('Add-ons', `${id}: Get add-ons failed: ${err.message}`);
    return { error: err.message, cancelled: err.message === 'cancelled' };
  } finally { busy.delete(id); }
});

// An official add-on chosen in the first start (Local AI, feature area): fetched and approved before the app opens.
// a regression test (2026-11-23): its review pop-up, and Settings opening by itself, made a confusing first sight of the app. Pressing
// "Chosen" is the yes the review would ask for, and the download is checked against the app's own list as Get add-ons does.
// root: the new workspace (not in use yet). Resolves with { ok } or { error }; given up after 90 seconds (offline, say).
async function firstStartAddon(id, root) {
  const { addons, standIn } = officialList(), a = addons.find((x) => x.id === id);
  if (!a) return { error: 'it is not on the list of official add-ons' };
  const ctl = new AbortController(), stop = setTimeout(() => ctl.abort(), 90000);
  try {
    const got = await fetchOfficial(a, root, ctl.signal, null, standIn);
    const r = Plugins.approveAddon(id, Plugins.addonHash(got.dir), got.base);
    return r.ok ? { ok: true, version: got.version } : { error: r.error || 'it changed while it was being set up' };
  } catch (err) {
    logProblem('First start', `${id} could not be added before the app opened: ${err.message}`);
    return { error: err.message };
  } finally { clearTimeout(stop); }
}

Object.assign(module.exports, { officialList, firstStartAddon });
