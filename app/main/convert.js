// Convert to MP4 (media stage 4, the maintainer 2026-10-21): for videos the app cannot play (MOV, AVI…), the app runs FFmpeg itself.
// FFmpeg is free and open source (LGPL or GPL, depending on the build); it is never shipped with the app, only run from
// Doughnut Tools\ffmpeg next to the workspace, where an agent puts it when asked (the screen copies that request).
// The MP4 is made beside the original, which is kept, with notes saying where it came from. One file at a time.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { inside } = require('../backup');
const { S } = require('./state');
const { assetsDir, logProblem, noteSelf, safe, writeText } = require('./util');

const ffmpegHome = () => path.join(path.dirname(S.root), 'Doughnut Tools', 'ffmpeg');
const run = { spawn: (exe, args) => spawn(exe, args, { windowsHide: true }) };   // the test kit stands in here
// ffmpeg.exe in Doughnut Tools\ffmpeg, or a few folders down (the downloads unpack as "ffmpeg-<version>-…\bin\ffmpeg.exe")
function findFfmpeg() {
  const look = (dir, depth) => {
    const f = path.join(dir, 'ffmpeg.exe'); if (fs.existsSync(f)) return f;
    if (depth >= 3) return null;
    let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return null; }
    for (const d of list) { const r = look(path.join(dir, d.name), depth + 1); if (r) return r; }
    return null;
  };
  return fs.existsSync(ffmpegHome()) ? look(ffmpegHome(), 0) : null;
}
const output = (exe, args, onOut, onErr, onChild) => new Promise((resolve) => {
  let p; try { p = run.spawn(exe, args); } catch (err) { resolve({ code: -1, error: err.message }); return; }
  if (onChild) onChild(p);
  let out = '', err = '';
  p.stdout.on('data', (b) => { out += b; if (onOut) onOut(String(b)); });
  p.stderr.on('data', (b) => { err += b; if (onErr) onErr(String(b)); if (err.length > 200000) err = err.slice(-100000); });
  p.on('error', (e) => resolve({ code: -1, error: e.message, out, err }));
  p.on('close', (code) => resolve({ code, out, err }));
});

// The video encoder: H.264 where the build has one (plays everywhere), otherwise AV1 (the app plays it too).
const ENCODERS = [['libx264', ['-preset', 'medium', '-crf', '20']], ['h264_mf', ['-b:v', '8M']], ['libopenh264', ['-b:v', '8M']],
  ['libsvtav1', ['-preset', '8', '-crf', '32']], ['libaom-av1', ['-cpu-used', '6', '-crf', '32', '-b:v', '0']]];
async function pickEncoder(exe) {
  const r = await output(exe, ['-hide_banner', '-encoders']);
  return ENCODERS.find(([id]) => new RegExp('^\\s*V\\S*\\s+' + id.replace(/-/g, '\\-') + '\\s', 'm').test(r.out || '')) || null;
}
const freeName = (dir, base) => { let n = base + '.mp4'; for (let i = 2; fs.existsSync(path.join(dir, n)); i++) n = `${base}-${i}.mp4`; return n; };
const seconds = (h, m, s) => Number(h) * 3600 + Number(m) * 60 + Number(s);

ipcMain.handle('ffmpeg-find', () => ({ path: findFfmpeg(), home: ffmpegHome() }));

let busy = null;   // { pid, name, child, cancelled }
ipcMain.handle('convert-video', async (e, pid, name) => {
  if (busy) return { error: `Another file is being converted (${busy.name}). Try again when it has finished.` };
  const base = assetsDir(safe(pid)), src = path.join(base, safe(name));
  if (!inside(src, base) || !fs.existsSync(src)) return { error: 'The file was not found in the project\'s assets: ' + name };
  const exe = findFfmpeg(); if (!exe) return { missing: true, home: ffmpegHome() };
  const job = busy = { pid, name, child: null, cancelled: false };
  try {
    const enc = await pickEncoder(exe);
    if (!enc) return { error: 'This copy of FFmpeg has no video encoder the app can use (it looks for H.264 or AV1). A "full" or "essentials" build from ffmpeg.org\'s download page has one.' };
    const outName = freeName(base, path.basename(src).replace(/\.[^.]+$/, ''));
    const work = path.join(path.dirname(S.root), 'Doughnut Cache', 'converting'); fs.mkdirSync(work, { recursive: true });
    const tmp = path.join(work, Date.now() + '.mp4');
    const args = ['-hide_banner', '-nostdin', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', enc[0], ...enc[1],
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', tmp];
    let total = 0, last = -1;
    const tell = (pct) => { if (pct !== last && !e.sender.isDestroyed()) { last = pct; e.sender.send('convert-progress', { pid, name, pct }); } };
    const r = await output(exe, args, (s) => {
      const m = /out_time_us=(\d+)/.exec(s); if (m && total) tell(Math.min(99, Math.floor(Number(m[1]) / 1e6 / total * 100)));
    }, (s) => { const m = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(s); if (m && !total) total = seconds(m[1], m[2], m[3]); }, (p) => { job.child = p; });
    if (job.cancelled) { fs.rmSync(tmp, { force: true }); return { cancelled: true }; }
    if (r.code !== 0 || !fs.existsSync(tmp) || !fs.statSync(tmp).size) {
      fs.rmSync(tmp, { force: true });
      const why = String(r.error || r.err || '').trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' ');
      logProblem('Convert to MP4', `${name}: FFmpeg ended with code ${r.code}. ${why}`);
      return { error: `FFmpeg could not convert ${name}${r.code > 0 ? ` (code ${r.code}, see its message below)` : ''}.${why ? '\n\n' + why : ''}` };
    }
    noteSelf(path.join(base, outName));
    try { fs.renameSync(tmp, path.join(base, outName)); } catch { fs.copyFileSync(tmp, path.join(base, outName)); fs.rmSync(tmp, { force: true }); }
    const when = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    const had = fs.existsSync(src + '.md');
    writeText(path.join(base, outName + '.md'), `# ${outName.replace(/^\d+-/, '')}\n\nConverted from \`${path.basename(src)}\` by Doughnut Workspace with FFmpeg (${enc[0]}) on ${when}, so the app can play it.${had ? ` The original's notes are in \`${path.basename(src)}.md\`.` : ''}\n`);
    tell(100);
    return { ok: true, file: outName, encoder: enc[0] };
  } catch (err) { return { error: 'Could not convert ' + name + ': ' + err.message }; } finally { busy = null; }
});
ipcMain.handle('convert-cancel', () => { if (!busy) return { none: true }; busy.cancelled = true; try { busy.child && busy.child.kill(); } catch { /* gone */ } return { ok: true }; });
const stopConverting = () => { if (busy) { busy.cancelled = true; try { busy.child && busy.child.kill(); } catch { /* gone */ } } };
Object.assign(module.exports, { findFfmpeg, run, stopConverting });
