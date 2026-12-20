// Preview pictures for PDFs (the first page), .blend files (the picture Blender saved in them) and 3D models, kept in "Doughnut Cache\previews" next to the workspace:
// out of the projects and their backups, on the same drive, and safe to delete (they are made again when needed).
// A picture is named after the file's place, size and date, so a changed file gets a new one.
// PDFs are photographed here in a hidden, sandboxed window; 3D models are photographed by the screen (12a-models.js),
// which already has the 3D viewer, and handed over with preview-save.
const { BrowserWindow, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { inside } = require('../backup');
const { S } = require('./state');
const { assetsDir, safe } = require('./util');

const cacheDir = () => path.join(path.dirname(S.root), 'Doughnut Cache', 'previews');
const PREVIEW_MAX = 2000;            // pictures kept; the oldest go first
const failed = new Set();            // files that could not be photographed this run: not tried again until they change

function keyOf(pid, name) {
  const base = assetsDir(safe(pid)), rel = String(name).split(/[\\/]/).filter(Boolean);   // a .gltf may sit in its own folder
  if (!rel.length || rel.some((x) => x === '..' || x === '.')) return null;
  const f = path.join(base, ...rel); if (!inside(f, base) || !fs.existsSync(f)) return null;
  const st = fs.statSync(f); if (!st.isFile()) return null;
  return { file: f, key: crypto.createHash('sha1').update(f.toLowerCase() + '|' + st.size + '|' + Math.round(st.mtimeMs)).digest('hex') };
}
const cached = (key) => { const f = path.join(cacheDir(), key + '.png'); return fs.existsSync(f) ? 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') : null; };
function store(key, png) {
  fs.mkdirSync(cacheDir(), { recursive: true }); fs.writeFileSync(path.join(cacheDir(), key + '.png'), png);
  const all = fs.readdirSync(cacheDir()).filter((n) => n.endsWith('.png'));
  if (all.length > PREVIEW_MAX) all.map((n) => ({ n, t: fs.statSync(path.join(cacheDir(), n)).mtimeMs })).sort((a, b) => a.t - b.t)
    .slice(0, all.length - PREVIEW_MAX).forEach((x) => fs.rmSync(path.join(cacheDir(), x.n), { force: true }));
}

// The PDF's first page, in a hidden window that cannot reach the app or the internet (the same as the PDF window).
// Chrome's own PDF viewer draws it; the grey around the page is cut away, and the picture is made 360 pixels wide.
let pdfQueue = Promise.resolve();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function photographPdf(file) {
  const w = new BrowserWindow({ width: 600, height: 850, show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (ev) => ev.preventDefault());
  try {
    w.loadURL(pathToFileURL(file).href + '#toolbar=0&navpanes=0&view=FitH').catch(() => {});   // the PDF viewer never says "loaded"; the pictures below tell
    for (let i = 0; i < 16; i++) {
      await sleep(i ? 500 : 1200);
      const img = await w.capturePage(), { width, height } = img.getSize(), bm = img.toBitmap();
      // the page: everything clearly unlike the grey around it (the page's soft shadow is close to that grey, so it is left out)
      const far = (i) => Math.abs(bm[i] - bm[0]) + Math.abs(bm[i + 1] - bm[1]) + Math.abs(bm[i + 2] - bm[2]) > 90;
      let x0 = width, y0 = height, x1 = -1, y1 = -1;
      for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) if (far((y * width + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 - x0 < 40 || y1 - y0 < 40) continue;   // not drawn yet
      const page = img.crop({ x: x0 + 2, y: y0 + 2, width: x1 - x0 - 3, height: y1 - y0 - 3 });
      return page.resize({ width: Math.min(360, page.getSize().width) }).toPNG();
    }
    return null;
  } finally { w.destroy(); }
}

// The picture for a file, or { none: true }. make: PDFs are photographed now if there is no picture yet.
ipcMain.handle('preview-get', async (e, pid, name, make) => {
  try {
    const k = keyOf(pid, name); if (!k) return { none: true };
    const have = cached(k.key); if (have) return { url: have };
    if (make && /\.blend$/i.test(k.file) && !failed.has(k.key)) {   // the picture Blender saved inside the file (main/file-info.js)
      const png = await require('./file-info').blendPreview(k.file).catch(() => null);
      if (png) { store(k.key, png); return { url: cached(k.key) }; }
      failed.add(k.key); return { none: true };
    }
    if (!make || !/\.pdf$/i.test(k.file) || failed.has(k.key)) return { none: true };
    const png = await (pdfQueue = pdfQueue.then(() => (cached(k.key) ? null : photographPdf(k.file))).catch(() => null));
    if (png) store(k.key, png); else if (!cached(k.key)) { failed.add(k.key); return { none: true }; }
    return { url: cached(k.key) };
  } catch (err) { return { none: true, error: err.message }; }
});
// A picture the screen took (3D models): a PNG under 2 MB, for a file that is there.
ipcMain.handle('preview-save', (e, pid, name, dataUrl) => {
  try {
    const k = keyOf(pid, name); if (!k || !/\.(glb|gltf)$/i.test(k.file)) return { error: 'Previews are only kept for 3D models in the project\'s assets.' };
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || '')); if (!m) return { error: 'Not a PNG picture.' };
    const png = Buffer.from(m[1], 'base64'); if (png.length > 2 * 1048576 || nativeImage.createFromBuffer(png).isEmpty()) return { error: 'The picture is empty or too big.' };
    store(k.key, png); return { ok: true };
  } catch (err) { return { error: err.message }; }
});
