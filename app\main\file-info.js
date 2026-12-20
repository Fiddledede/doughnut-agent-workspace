// What a file is (feature area, agreed with the maintainer 2026-11-06): the details agents read with file_info and the "i" side
// shows. Pictures, 3D models (.glb, .gltf) and .blend files are read by our own few lines (their formats are public);
// video and sound by ffprobe, which comes with FFmpeg in Doughnut Tools (found as main/convert.js finds FFmpeg), and
// FFmpeg's volumedetect says whether there is anything to hear. A .blend file's preview is the small picture Blender saves
// inside it (its "TEST" block, bottom row first), made into a PNG here, so a .blend card shows the scene without Blender.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { execFile } = require('child_process');
const { inside } = require('../backup');
const { assetsDir, safe } = require('./util');

const tools = { ffmpeg: () => require('./convert').findFfmpeg() };   // the test kit points this at a real FFmpeg
const MB = 1048576;
// What the app's own players play (Chromium in Electron): file endings with a player card (plugins/media), and the codecs
const PLAY_EXT = { video: ['mp4', 'm4v', 'webm', 'mkv'], sound: ['mp3', 'wav', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac'] };
const PLAY_CODEC = /^(h264|vp8|vp9|av1|aac|mp3|opus|vorbis|flac|pcm_\w+|alac)$/;
const CODEC_NAME = { h264: 'H.264', hevc: 'H.265 (HEVC)', vp8: 'VP8', vp9: 'VP9', av1: 'AV1', prores: 'ProRes', mpeg4: 'MPEG-4', aac: 'AAC', mp3: 'MP3', opus: 'Opus', vorbis: 'Vorbis', flac: 'FLAC', alac: 'ALAC', ac3: 'AC-3', eac3: 'E-AC-3', dts: 'DTS' };
const codecName = (c) => CODEC_NAME[c] || (/^pcm_/.test(c) ? 'PCM (uncompressed)' : String(c || 'unknown').toUpperCase());
const num = (n) => Number(n).toLocaleString('en-GB');
const clock = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const sizeText = (b) => (b >= MB ? `${(b / MB).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} bytes`);
function readStart(file, n) { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(n), got = fs.readSync(fd, b, 0, n, 0); return b.subarray(0, got); } finally { fs.closeSync(fd); } }
function readAt(fd, at, n) { const b = Buffer.alloc(n), got = fs.readSync(fd, b, 0, n, at); return b.subarray(0, got); }

// ----- pictures: width and height from the file's own header -----
function picSize(b) {
  const t = (a, z) => b.toString('latin1', a, z);
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504E47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length >= 10 && t(0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length >= 26 && t(0, 2) === 'BM') return { w: b.readInt32LE(18), h: Math.abs(b.readInt32LE(22)) };
  if (b.length >= 30 && t(0, 4) === 'RIFF' && t(8, 12) === 'WEBP') {
    const k = t(12, 16);
    if (k === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (k === 'VP8L') { const x = b.readUInt32LE(21); return { w: (x & 0x3FFF) + 1, h: ((x >>> 14) & 0x3FFF) + 1 }; }
    if (k === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3FFF, h: b.readUInt16LE(28) & 0x3FFF };
  }
  if (b[0] === 0xFF && b[1] === 0xD8) {   // JPEG: the first "start of frame" marker holds the size
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1]; if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7) || m === 0xFF) { i += m === 0xFF ? 1 : 2; continue; }
      if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  const ispe = t(4, 12) === 'ftypavif' || t(4, 12) === 'ftypavis' ? b.indexOf('ispe') : -1;   // AVIF: the "ispe" box
  if (ispe > 0 && ispe + 16 <= b.length) return { w: b.readUInt32BE(ispe + 8), h: b.readUInt32BE(ispe + 12) };
  if (/<svg[\s>]/i.test(t(0, 4096))) {
    const tag = (/<svg[^>]*>/i.exec(t(0, 4096)) || [''])[0], at = (n) => { const m = new RegExp(`\\s${n}\\s*=\\s*["']([\\d.]+)(px)?["']`, 'i').exec(tag); return m ? Number(m[1]) : 0; };
    const vb = /viewBox\s*=\s*["'][-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
    const w = at('width') || (vb ? Number(vb[1]) : 0), h = at('height') || (vb ? Number(vb[2]) : 0);
    return w && h ? { w: Math.round(w), h: Math.round(h), svg: true } : { svg: true };
  }
  return null;
}

// ----- 3D models: the counts in a glTF's JSON, and the size of each picture inside it -----
function gltfInfo(file, base) {
  let json, fd = null, binAt = 0;
  try {
    if (/\.glb$/i.test(file)) {
      fd = fs.openSync(file, 'r'); const head = readAt(fd, 0, 20);
      if (head.length < 20 || head.readUInt32LE(0) !== 0x46546C67 || head.readUInt32LE(16) !== 0x4E4F534A) return { error: 'not a valid .glb file' };
      const jl = head.readUInt32LE(12); json = JSON.parse(readAt(fd, 20, jl).toString('utf8')); binAt = 20 + jl + 8;
    } else json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const acc = json.accessors || [], prims = (json.meshes || []).flatMap((m) => m.primitives || []);
    let verts = 0, tris = 0;
    for (const p of prims) {
      const n = ((acc[(p.attributes || {}).POSITION] || {}).count) || 0; verts += n;
      if (p.mode === undefined || p.mode === 4) tris += Math.floor((p.indices !== undefined ? (acc[p.indices] || {}).count || 0 : n) / 3);
    }
    const pics = (json.images || []).map((im, i) => {
      let b = null;
      try {
        if (im.bufferView !== undefined && fd !== null) { const bv = json.bufferViews[im.bufferView]; b = readAt(fd, binAt + (bv.byteOffset || 0), Math.min(bv.byteLength, 262144)); }
        else if (/^data:/.test(im.uri || '')) b = Buffer.from(String(im.uri).split(',')[1] || '', 'base64');
        else if (im.uri) { const f = path.resolve(path.dirname(file), decodeURIComponent(im.uri)); if (inside(f, base) && fs.existsSync(f)) b = readStart(f, 262144); }
      } catch { /* a picture that cannot be read: named without its size */ }
      const s = b && picSize(b), kind = (im.mimeType || im.uri || '').match(/png|jpe?g|webp|ktx2/i);
      return `${s && s.w ? `${s.w} × ${s.h}` : `picture ${i + 1}`}${kind ? ' ' + kind[0].toUpperCase().replace('JPEG', 'JPG') : ''}`;
    });
    return { meshes: (json.meshes || []).length, verts, tris, materials: (json.materials || []).length, pics,
      anims: (json.animations || []).map((a, i) => a.name || `animation ${i + 1}`), skins: (json.skins || []).length, ext: json.extensionsUsed || [] };
  } catch (err) { return { error: 'could not be read (' + err.message + ')' }; } finally { if (fd !== null) fs.closeSync(fd); }
}

// ----- .blend files: the Blender version that saved it, and its preview picture -----
// Compressed files (zstd since Blender 3.0, gzip before) are unpacked only as far as needed: the picture is near the start.
function blendStart(file, need = 400000) {
  const magic = readStart(file, 4), zstd = magic.length === 4 && magic.readUInt32LE(0) === 0xFD2FB528, gz = magic[0] === 0x1F && magic[1] === 0x8B;
  if (!zstd && !gz) return Promise.resolve({ head: readStart(file, need), packed: false });
  return new Promise((resolve) => {
    const out = []; let n = 0, done = false;
    const src = fs.createReadStream(file), un = zstd ? zlib.createZstdDecompress() : zlib.createGunzip();
    const finish = () => { if (done) return; done = true; src.destroy(); un.destroy(); resolve({ head: Buffer.concat(out), packed: true }); };
    un.on('data', (d) => { out.push(d); n += d.length; if (n >= need) finish(); });
    un.on('end', finish); un.on('error', finish); src.on('error', finish);
    src.pipe(un);
  });
}
function blendRead(head) {
  const h = head.toString('latin1', 0, 17);
  let m = /^BLENDER(\d\d)-(\d\d)v(\d\d)(\d\d)/.exec(h), at, block, version;   // Blender 5 and later: "BLENDER17-01v0502"
  if (m) { at = Number(m[1]); version = `${Number(m[3])}.${Number(m[4])}`; block = (i) => ({ code: head.toString('latin1', i, i + 4), len: Number(head.readBigInt64LE(i + 16)), size: 32 }); }
  else if ((m = /^BLENDER([-_])([vV])(\d)(\d\d)/.exec(h))) {   // before: "BLENDER-v402" (8-byte pointers, little-endian)
    if (m[2] === 'V') return { version: `${m[3]}.${Number(m[4])}` };   // big-endian: very old PowerPC Macs, no picture read
    at = 12; version = `${m[3]}.${Number(m[4])}`; const hs = m[1] === '-' ? 24 : 20;
    block = (i) => ({ code: head.toString('latin1', i, i + 4), len: head.readInt32LE(i + 4), size: hs });
  } else return null;
  while (at + 32 <= head.length) {
    const b = block(at), code = b.code.replace(/\0+$/, '');
    if (code === 'TEST') {
      const d = at + b.size; if (d + 8 > head.length) break;
      const w = head.readInt32LE(d), ht = head.readInt32LE(d + 4);
      if (!(w > 0 && ht > 0 && w <= 4096 && ht <= 4096) || b.len - 8 !== w * ht * 4 || d + 8 + w * ht * 4 > head.length) break;
      return { version, thumb: { w, h: ht, rgba: head.subarray(d + 8, d + 8 + w * ht * 4) } };
    }
    if (code === 'ENDB' || code === 'DNA1' || b.len < 0) break;
    at += b.size + b.len;
  }
  return { version };
}
// A PNG from RGBA rows stored bottom first (as Blender keeps them)
function pngFromBottomUp(w, h, rgba) {
  const crc = (x) => { let c = ~0; for (const v of x) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, (h - 1 - y) * w * 4, (h - y) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
async function blendPreview(file) { const r = blendRead((await blendStart(file)).head); return r && r.thumb ? pngFromBottomUp(r.thumb.w, r.thumb.h, r.thumb.rgba) : null; }

// ----- video and sound: ffprobe, and FFmpeg's volumedetect for whether there is anything to hear -----
const run = (exe, args, ms) => new Promise((resolve) => {
  execFile(exe, args, { windowsHide: true, timeout: ms, maxBuffer: 8 * MB }, (err, out, errOut) => resolve({ ok: !err, out: String(out || ''), err: String(errOut || ''), why: err ? (err.killed ? 'took too long' : err.message) : '' }));
});
async function probe(file) {
  const ff = tools.ffmpeg(); if (!ff) return { none: true };
  const exe = path.join(path.dirname(ff), 'ffprobe.exe'); if (!fs.existsSync(exe)) return { none: true };
  const r = await run(exe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], 20000);
  if (!r.ok) return { error: r.why.split('\n')[0].slice(0, 200) };
  try { return JSON.parse(r.out); } catch { return { error: 'ffprobe gave an answer the app could not read' }; }
}
async function loudness(file) {
  const ff = tools.ffmpeg(); if (!ff) return null;
  const r = await run(ff, ['-hide_banner', '-nostats', '-t', '600', '-i', file, '-vn', '-sn', '-dn', '-af', 'volumedetect', '-f', 'null', '-'], 90000);
  const max = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(r.err), mean = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(r.err);
  return max ? { max: max[1] === '-inf' ? -Infinity : Number(max[1]), mean: mean && mean[1] !== '-inf' ? Number(mean[1]) : -Infinity } : null;
}

// ----- everything about one file in a project's assets: { kind, facts: [[label, text]], short, plays } -----
const cache = new Map();   // file|size|time|deep -> details, while the app runs
async function info(pid, name, deep) {
  const base = assetsDir(safe(pid)), rel = String(name || '').replace(/^assets[\\/]/i, '').split(/[\\/]/).filter(Boolean);
  const f = path.join(base, ...rel);
  if (!rel.length || rel.some((x) => x === '..') || !inside(f, base) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return null;
  const st = fs.statSync(f), key = `${f.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}|${deep ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);
  const ext = path.extname(f).slice(1).toLowerCase(), facts = [], short = [];
  let kind = 'file', plays = null;
  const add = (label, text, brief) => { facts.push([label, text]); if (brief) short.push(brief); };
  if (/^(png|jpe?g|gif|webp|bmp|svg|avif)$/.test(ext)) {
    kind = 'picture'; const s = picSize(readStart(f, 262144));
    if (s && s.w) add('Size', `${s.w} × ${s.h} px` + (s.svg ? ' (drawn in lines, so it scales)' : ''), `${s.w} × ${s.h}`); else add('Size', s && s.svg ? 'drawn in lines (no fixed size)' : 'unknown (the file\'s header could not be read)');
    plays = true;
  } else if (ext === 'glb' || ext === 'gltf') {
    kind = 'model'; const g = gltfInfo(f, base);
    if (g.error) add('Model', g.error);
    else {
      add('Meshes', `${num(g.meshes)} (${num(g.verts)} vertices, ${num(g.tris)} triangles)`, `${num(g.verts)} vertices`);
      add('Materials', num(g.materials));
      add('Textures', g.pics.length ? `${g.pics.length}: ${g.pics.join(', ')}` : 'none', g.pics.length ? `${g.pics.length} texture${g.pics.length === 1 ? '' : 's'}` : '');
      add('Animations', g.anims.length ? `${g.anims.length}: ${g.anims.slice(0, 12).join(', ')}${g.anims.length > 12 ? '…' : ''}` : 'none', g.anims.length ? `${g.anims.length} animation${g.anims.length === 1 ? '' : 's'}` : '');
      if (g.skins) add('Rigged', `yes (${g.skins} skeleton${g.skins === 1 ? '' : 's'})`);
      if (g.ext.length) add('Extensions', g.ext.join(', '));
    }
    plays = !g.error;
  } else if (ext === 'blend') {
    kind = 'blend'; const { head, packed } = await blendStart(f), r = blendRead(head);
    if (!r) add('Blender file', 'not recognised (the start of the file is not a Blender file)');
    else {
      add('Saved by', `Blender ${r.version}`, `Blender ${r.version}`); add('Compressed', packed ? 'yes' : 'no');
      add('Preview picture', r.thumb ? `${r.thumb.w} × ${r.thumb.h}, saved by Blender` : 'none (saved without one)');
      add('Inside', 'objects, materials and scenes: only Blender reads those (Blender MCP)');
    }
  } else if (PLAY_EXT.video.includes(ext) || PLAY_EXT.sound.includes(ext) || /^(mov|avi|wmv|flv|mpg|mpeg|3gp|ts|mts|m2ts|aif|aiff|wma|mka|weba)$/.test(ext)) {
    const p = await probe(f), vids = ((p && p.streams) || []).filter((s) => s.codec_type === 'video' && !(s.disposition || {}).attached_pic), auds = ((p && p.streams) || []).filter((s) => s.codec_type === 'audio');
    kind = vids.length || (!p.streams && !PLAY_EXT.sound.includes(ext) && /^(mp4|m4v|webm|mkv|mov|avi|wmv|flv|mpg|mpeg|3gp|ts|mts|m2ts)$/.test(ext)) ? 'video' : 'sound';
    if (p.none) add('Details', 'need FFmpeg (Doughnut Tools\\ffmpeg; the app asks for it on "Convert to MP4")');
    else if (p.error) add('Details', 'could not be read: ' + p.error);
    else {
      const len = Number((p.format || {}).duration);
      if (len > 0) add('Length', `${clock(len)} (${len.toFixed(1)} s)`, clock(len));
      for (const v of vids.slice(0, 2)) {
        const fr = String(v.avg_frame_rate || v.r_frame_rate || '').split('/'), fps = fr[1] > 0 ? Number(fr[0]) / Number(fr[1]) : 0;
        add('Picture', `${v.width} × ${v.height}, ${codecName(v.codec_name)}${fps ? `, ${Math.round(fps * 100) / 100} fps` : ''}`, `${v.width} × ${v.height}`);
      }
      if (auds.length) {
        const a = auds[0], ch = { 1: 'mono', 2: 'stereo', 6: '5.1' }[a.channels] || `${a.channels} channels`;
        add('Sound', `${codecName(a.codec_name)}, ${ch}${a.sample_rate ? `, ${Math.round(a.sample_rate / 100) / 10} kHz` : ''}${auds.length > 1 ? ` (${auds.length} sound tracks)` : ''}`, vids.length ? 'has sound' : '');
        if (deep) {
          const l = await loudness(f);
          if (l) add('Loudness', l.max <= -60 ? `silent: the sound track has nothing to hear (loudest ${l.max === -Infinity ? 'nothing' : l.max + ' dB'})` : `loudest ${l.max} dB, average ${l.mean} dB${len > 600 ? ' (first 10 minutes)' : ''}`);
        }
      } else add('Sound', 'none (no sound track)', vids.length ? 'no sound' : '');
      const codecs = [...vids, ...auds].map((s) => s.codec_name), bad = codecs.filter((c) => !PLAY_CODEC.test(c));
      const playsExt = PLAY_EXT[kind].includes(ext);
      plays = playsExt && !bad.length;
      add('Plays in the app', plays ? 'yes' : !playsExt ? `no (.${ext} files show as a plain card${kind === 'video' ? '; "Convert to MP4" makes a copy that plays' : ''})` : `no (${bad.map(codecName).join(', ')} cannot be played here${kind === 'video' ? '; "Convert to MP4" makes a copy that plays' : ''})`, plays ? '' : 'does not play here');
    }
  }
  const out = { kind, size: st.size, mtime: st.mtimeMs, facts, short: short.filter(Boolean).join(' · '), plays };
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(key, out); return out;
}

ipcMain.handle('file-info', async (e, pid, name) => { try { return await info(pid, name, false); } catch (err) { return { error: err.message }; } });
Object.assign(module.exports, { blendPreview, info, picSize, sizeText, tools });
