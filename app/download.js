// Downloading and unpacking, shared by the app (main/addon-get.js: Get add-ons) and plugin helpers (plugin-host.js: the
// "download" power, used by Voice for its speech program and models). Plain Node, no packages.
// download(): https only (file: only when the caller allows it, for the test kit's stand-in list), follows GitHub's
// redirects, writes to "<name>.part" while it works out the SHA-256 fingerprint, and keeps the file only when the
// fingerprint matches the one the caller expected. A cancel (an AbortSignal) or a failure leaves nothing behind.
// unpack(): Windows' own tar.exe (bsdtar, in Windows since 2018) for .zip and .tar.bz2. It refuses entries that would land
// outside the folder ("..", absolute paths), and the folder is checked again afterwards.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { fileURLToPath } = require('url');

const plain = (msg) => Object.assign(new Error(msg), { plain: true });
const MAX_REDIRECTS = 5;

function get(url, signal, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > MAX_REDIRECTS) return reject(plain('the download moved too many times'));
    let u; try { u = new URL(url); } catch { return reject(plain('the download address is not valid')); }
    if (u.protocol !== 'https:') return reject(plain('only https downloads are allowed'));
    const req = https.get(u, { headers: { 'User-Agent': 'Doughnut-Workspace' }, signal }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { res.resume(); return resolve(get(new URL(res.headers.location, u).href, signal, hops + 1)); }
      if (res.statusCode === 404) { res.resume(); return reject(plain('it is not published yet (the server said 404, not found)')); }
      if (res.statusCode !== 200) { res.resume(); return reject(plain(`the server answered ${res.statusCode} (${res.statusMessage || 'not a normal answer'})`)); }
      resolve(res);
    });
    req.on('error', (err) => reject(err.name === 'AbortError' ? plain('cancelled') : plain('the download failed: ' + err.message)));
  });
}

// opts: { sha256 (required), size (expected bytes, for the progress), onProgress({ got, total }), signal, allowFile }
async function download(url, dest, opts = {}) {
  const want = String(opts.sha256 || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) throw plain('no fingerprint (SHA-256) was given, so it was not downloaded');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = dest + '.part', hash = crypto.createHash('sha256');
  let src, total = opts.size || 0;
  if (opts.allowFile && /^file:/i.test(url)) { const f = fileURLToPath(url); total = fs.statSync(f).size; src = fs.createReadStream(f); }
  else { src = await get(url, opts.signal); total = Number(src.headers['content-length']) || total; }
  let got = 0, last = 0;
  try {
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(part);
      const fail = (err) => { src.destroy(); out.destroy(); reject(err); };
      if (opts.signal) { if (opts.signal.aborted) return fail(plain('cancelled')); opts.signal.addEventListener('abort', () => fail(plain('cancelled')), { once: true }); }
      src.on('data', (b) => {
        hash.update(b); got += b.length;
        if (opts.onProgress && (Date.now() - last > 250 || got === total)) { last = Date.now(); try { opts.onProgress({ got, total }); } catch { /* the caller's own problem */ } }
      });
      src.on('error', (err) => fail(err.plain ? err : plain('the download stopped: ' + err.message)));
      out.on('error', (err) => fail(plain('it could not be saved: ' + err.message)));
      out.on('finish', resolve);
      src.pipe(out);
    });
  } catch (err) { try { fs.rmSync(part, { force: true }); } catch { /* fine */ } throw err; }
  const have = hash.digest('hex');
  if (have !== want) { try { fs.rmSync(part, { force: true }); } catch { /* fine */ } throw plain('its fingerprint did not match, so it was thrown away (the file was changed, or the download was damaged)'); }
  fs.rmSync(dest, { force: true }); fs.renameSync(part, dest);
  return { file: dest, size: got, sha256: have };
}

const TAR = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
function walk(dir, out = []) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isSymbolicLink()) out.push({ f, link: true }); else if (e.isDirectory()) walk(f, out); else out.push({ f }); } return out; }
// Unpacks archive into dir (made empty first). Resolves with the list of files; rejects with a plain reason.
function unpack(archive, dir, signal) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  return new Promise((resolve, reject) => {
    let err = '';
    const p = spawn(TAR(), ['-xf', archive, '-C', dir], { windowsHide: true, signal });
    p.stderr.on('data', (d) => { err = (err + d).slice(-600); });
    p.on('error', (e) => reject(e.name === 'AbortError' ? plain('cancelled') : plain('Windows\' unpacking program (tar.exe) could not start: ' + e.message)));
    p.on('close', (code) => {
      if (code !== 0) return reject(plain(`it could not be unpacked: tar.exe ended with code ${code} (${err.trim().split('\n').pop() || 'no reason given'})`));
      const root = fs.realpathSync(dir) + path.sep, files = walk(dir);
      if (files.some((x) => x.link || !(fs.realpathSync(x.f) + '').startsWith(root))) { fs.rmSync(dir, { recursive: true, force: true }); return reject(plain('it held a link or a file outside its own folder, so it was removed')); }
      resolve(files.map((x) => x.f));
    });
  });
}

module.exports = { download, unpack, plain };
