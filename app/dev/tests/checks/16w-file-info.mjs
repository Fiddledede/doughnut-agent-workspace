// What a file is (feature area, the maintainer 2026-11-06): the file_info tool agents use (a regression test 2026-10-23: Claude Code could
// not check a video or a sound), the same details on the "i" side, the preview picture Blender saves inside a .blend, and
// handing a file to an agent (dropped on its tab or terminal, or "Send to agent…"), typed as its path without Enter.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { APP } from '../lib.mjs';
export const title = 'File details and handing files to agents';
export const needsApp = true;
function png(w, h) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x80); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function wav(seconds, level) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 220) * level), 44 + i * 2);
  return b;
}
function glb() {   // one triangle (as in 16b-screen-sessions)
  const bin = Buffer.alloc(36); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  let json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', max: [1, 1, 0], min: [0, 0, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }], animations: [{ name: 'Wave', channels: [], samplers: [] }] });
  while (json.length % 4) json += ' ';
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8), jb = Buffer.from(json);
  jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4E4F534A, 4); bh.writeUInt32LE(36, 0); bh.writeUInt32LE(0x004E4942, 4);
  head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + 36, 8);
  return Buffer.concat([head, jh, jb, bh, bin]);
}
// A .blend as Blender 5 writes it ("BLENDER17-01v0502", 32-byte block heads) or as before ("BLENDER-v402", 24-byte heads),
// with a 4 x 2 preview picture stored bottom row first: bottom red, top blue (checked against a real Blender 5.2 file)
function blend(large) {
  const pic = Buffer.alloc(8 + 4 * 2 * 4); pic.writeInt32LE(4, 0); pic.writeInt32LE(2, 4);
  for (let i = 0; i < 8; i++) Buffer.from(i < 4 ? [220, 30, 30, 255] : [30, 30, 220, 255]).copy(pic, 8 + i * 4);
  const block = (code, data) => {
    const h = Buffer.alloc(large ? 32 : 24); h.write(code, 0, 'latin1');
    if (large) { h.writeBigInt64LE(BigInt(data.length), 16); h.writeBigInt64LE(1n, 24); } else { h.writeInt32LE(data.length, 4); h.writeInt32LE(1, 20); }
    return Buffer.concat([h, data]);
  };
  return Buffer.concat([Buffer.from(large ? 'BLENDER17-01v0502' : 'BLENDER-v402', 'latin1'), block('REND', Buffer.alloc(72)), block('TEST', pic), block('GLOB', Buffer.alloc(64)), block('ENDB', Buffer.alloc(0))]);
}
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'finfo'), D = (...a) => path.join(dir, ...a), A = (f) => D('assets', f);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Finfo', created: Date.now() }));
  fs.writeFileSync(A('tall.png'), png(60, 3000));
  fs.writeFileSync(A('logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80"/></svg>');
  fs.writeFileSync(A('dot.gif'), Buffer.from('R0lGODlhAwACAIAAAP///wAAACwAAAAAAwACAAACAoRRADs=', 'base64'));
  fs.writeFileSync(A('tri.glb'), glb());
  fs.writeFileSync(A('tone.wav'), wav(3, 6000)); fs.writeFileSync(A('quiet.wav'), wav(2, 0));
  fs.writeFileSync(A('tone.wav.md'), 'made from: C:\\Renders\\dragon.blend\n\nA test tone.\n');
  fs.writeFileSync(A('scene.blend'), zlib.zstdCompressSync(blend(true))); fs.writeFileSync(A('old.blend'), blend(false));
  fs.writeFileSync(A('Tones.versions.md'), '# Tones\npick: 1\n\n1. tone.wav: first\n2. quiet.wav: second\n');
  for (const [f, type] of [['jpg', 'image/jpeg'], ['webp', 'image/webp']]) {
    const data = await p.ev(`(() => { const c = document.createElement('canvas'); c.width = 37; c.height = 21; c.getContext('2d').fillRect(0, 0, 37, 21); return c.toDataURL(${J(type)}).split(',')[1]; })()`);
    fs.writeFileSync(A('pic.' + f), Buffer.from(data, 'base64'));
  }
  const webm = await p.ev(`(async () => {   // 0.6 s of video recorded by the app itself (as in 16d-media), no sound
    const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'), s = c.captureStream(10), r = new MediaRecorder(s, { mimeType: 'video/webm' }), parts = [];
    r.ondataavailable = (e) => parts.push(e.data); let n = 0; const tick = setInterval(() => { g.fillStyle = n++ % 2 ? '#c33' : '#3c3'; g.fillRect(0, 0, 64, 36); }, 50);
    r.start(); await new Promise((res) => setTimeout(res, 600)); r.stop(); await new Promise((res) => { r.onstop = res; }); clearInterval(tick);
    const b = new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer()); let s2 = ''; b.forEach((x) => { s2 += String.fromCharCode(x); }); return btoa(s2);
  })()`);
  fs.writeFileSync(A('clip.webm'), Buffer.from(webm, 'base64')); fs.writeFileSync(A('clip.mov'), Buffer.from(webm, 'base64'));
  const card = (id, file) => ({ id, type: 'file', file, created: Date.now(), edited: Date.now(), tags: [] });
  fs.writeFileSync(D('boards', 'b.json'), J({ title: 'Media', type: 'cards', created: 1, items: [card('cb', 'scene.blend'), card('ct', 'tone.wav'), { id: 'ln', type: 'link', url: 'https://example.org/', title: 'Example', created: 1, edited: 1, tags: [] }] }));
  // the kit's workspace has no FFmpeg: point the app at the real one beside the app (the test machine has it, from "Convert to MP4")
  const ff = path.join(APP, 'Doughnut Tools', 'ffmpeg', 'bin', 'ffmpeg.exe');
  const hasFf = fs.existsSync(ff) && fs.existsSync(path.join(path.dirname(ff), 'ffprobe.exe'));
  const setFf = (v) => t.main.ev(`(() => { process.mainModule.require('./main/file-info').tools.ffmpeg = () => ${J(v)}; return 1; })()`);
  await p.ev(`refreshProjects().then(() => true)`);
  const a = t.agent(), info = (file) => a.call('file_info', { project: 'Finfo', file });
  let sid = null;
  try {
    await setFf(hasFf ? ff : null);
    let r = await info('tall.png');
    // the first answer about a project starts with its brief (stage 8e), so the details may follow it
    t.ok('a picture: its width and height, size and date', /(^|\n)assets\/tall\.png in Finfo: \d+ (bytes|KB), changed /.test(r.text) && /Size: 60 × 3000 px/.test(r.text), r.text);
    const sizes = [];
    for (const f of ['pic.jpg', 'pic.webp', 'dot.gif', 'logo.svg']) sizes.push(((await info(f)).text.match(/Size: ([^\n]+)/) || [])[1]);
    t.ok('JPEG, WebP, GIF and SVG sizes come from their own headers', J(sizes) === J(['37 × 21 px', '37 × 21 px', '3 × 2 px', '120 × 80 px (drawn in lines, so it scales)']), J(sizes));
    r = await info('tri.glb');
    t.ok('a 3D model: meshes, vertices, triangles, textures and animations', /Meshes: 1 \(3 vertices, 1 triangles\)/.test(r.text) && /Textures: none/.test(r.text) && /Animations: 1: Wave/.test(r.text), r.text);
    r = await info('scene.blend');
    t.ok('a .blend (Blender 5, compressed): the version that saved it, and its preview picture as an image', /Saved by: Blender 5\.2/.test(r.text) && /Compressed: yes/.test(r.text) && /Preview picture: 4 × 2/.test(r.text) && r.content.some((c) => c.type === 'image'), r.text);
    r = await info('old.blend');
    t.ok('…and one saved before Blender 5, not compressed', /Saved by: Blender 4\.2/.test(r.text) && /Compressed: no/.test(r.text) && /Preview picture: 4 × 2/.test(r.text), r.text);
    r = await info('tone.wav');
    t.ok('its links: made from, the version group it is in, where it is used, its notes', /Made from: C:\\Renders\\dragon\.blend \(elsewhere on the PC\)/.test(r.text) && /Part of: the version group "Tones" \(V1 of 2, the pick\)/.test(r.text) && /Used by: a card on the board "Media"/.test(r.text) && /Notes: assets\/tone\.wav\.md/.test(r.text), r.text);
    if (hasFf) {
      t.ok('a sound (ffprobe): length, codec, channels, how loud, and that the app plays it', /Length: 0:03 \(3\.0 s\)/.test(r.text) && /Sound: PCM \(uncompressed\), mono, 8 kHz/.test(r.text) && /Loudness: loudest -\d/.test(r.text) && /Plays in the app: yes/.test(r.text), r.text);
      r = await info('quiet.wav');
      t.ok('a sound track with nothing in it is called silent', /Loudness: silent/.test(r.text), r.text);
      r = await info('clip.webm');
      t.ok('a video: picture size and codec, no sound track, plays in the app', /Picture: 64 × 36, VP[89]/.test(r.text) && /Sound: none \(no sound track\)/.test(r.text) && /Plays in the app: yes/.test(r.text), r.text);
      r = await info('clip.mov');
      t.ok('a .mov does not play in the app, and says how to make one that does', /Plays in the app: no \(\.mov files show as a plain card; "Convert to MP4" makes a copy that plays\)/.test(r.text), r.text);
    } else t.ok('FFmpeg is beside the app (Doughnut Tools\\ffmpeg), so video and sound can be checked', false, ff);
    await setFf(null);
    r = await info('clip.mp4'.replace('mp4', 'webm'));
    t.ok('without FFmpeg, video and sound say what is needed', /Details: need FFmpeg/.test(r.text) || /Picture: 64/.test(r.text), r.text);   // cached from before is fine too
    fs.writeFileSync(A('other.ogg'), wav(1, 1000));
    r = await info('other.ogg');
    t.ok('…(a file not seen before)', /Details: need FFmpeg \(Doughnut Tools\\ffmpeg/.test(r.text), r.text);
    await setFf(hasFf ? ff : null);
    r = await info('../project.json');
    t.ok('only files in the project\'s assets', r.error && /no file called/.test(r.text), r.text);
    const acts = await p.ev(`window.api.activityList()`);
    t.ok('the activity log shows it as reading a file', acts.some((x) => x.tool === 'file_info' && !x.change && /read the details of the file/.test(x.what || '')), J(acts.filter((x) => x.tool === 'file_info').slice(0, 1)));

    // the screen: the .blend card shows Blender's own preview, the right way up
    await p.ev(`openProject('finfo', 'b').then(() => true)`); await t.sleep(900);
    const pv = await p.ev(`(async () => { for (let i = 0; i < 30; i++) { const img = document.querySelector('.card[data-id="cb"] .blendcard img'); if (img && img.complete && img.naturalWidth) { const c = document.createElement('canvas'); c.width = 4; c.height = 2; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return [img.naturalWidth, img.naturalHeight, [...g.getImageData(0, 0, 1, 1).data], [...g.getImageData(0, 1, 1, 1).data]]; } await new Promise((r) => setTimeout(r, 200)); } return null; })()`);
    t.ok('a .blend card shows the preview Blender saved in it, the right way up (stored bottom row first)', pv && pv[0] === 4 && pv[1] === 2 && pv[2][2] > 200 && pv[2][0] < 60 && pv[3][0] > 200, J(pv));
    // the "i" side: the same details
    await p.ev(`document.querySelector('.card[data-id="ct"] .infobtn').click(); true`);
    const side = await (async () => { for (let i = 0; i < 30; i++) { const s = await p.ev(`(document.querySelector('.card[data-id="ct"] .cardback') || {}).innerText || ''`); if (/Length/i.test(s) || /Details/i.test(s)) return s; await t.sleep(200); } return ''; })();
    t.ok('the "i" side shows the same details', /File size\s+\d+ KB/i.test(side) && (hasFf ? /Length\s+0:03/i.test(side) && /Plays in the app\s+yes/i.test(side) : /Details/.test(side)), side.slice(0, 400));

    // handing a file to an agent: typed as its full path, no Enter
    sid = await p.ev(`startSession('Kit hand-over', null, 'shell', 'finfo').then(() => agentState.active)`);
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); window.__pasted = []; s.term = { ...s.term, paste: (x) => window.__pasted.push(x) }; return 1; })()`);
    const q = (x) => (/[\s&()^'"]/.test(x) ? `"${x}"` : x), full = q(path.join(dir, 'assets', 'tone.wav'));
    await p.ev(`(() => { const dt = new DataTransfer(); dt.setData(ASSET_DRAG, JSON.stringify({ pid: 'finfo', name: 'tone.wav', kind: 'sound' })); termHost.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })()`);
    let pasted = await p.ev(`window.__pasted`);
    t.ok('a file from the Files tab dropped on the terminal is typed as its full path, no Enter', J(pasted) === J([full + ' ']), J(pasted));
    await p.ev(`(() => { window.__pasted = []; const dt = new DataTransfer(); dt.setData(CARD_DRAG, 'ln'); document.querySelector('.atab[data-sid="${sid}"]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })()`);
    pasted = await p.ev(`window.__pasted`);
    t.ok('a link card dropped on the agent\'s tab is typed as its address', J(pasted) === J(['https://example.org/ ']), J(pasted));
    await p.ev(`(() => { window.__pasted = []; const c = document.querySelector('.card[data-id="cb"]'); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 })); return 1; })()`);
    const menu = await p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`);
    t.ok('a card\'s right-click menu has "Send to agent…"', menu.includes('Send to agent…'), J(menu));
    await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent === 'Send to agent…').click(); true`); await t.sleep(200);
    pasted = await p.ev(`window.__pasted`);
    t.ok('…which, with one agent running, types the file\'s path and where it came from', J(pasted) === J([`${q(path.join(dir, 'assets', 'scene.blend'))} (a card on the board "Media") `]), J(pasted));
    t.ok('…and shows that agent\'s tab', await p.ev(`state.drawer === 'agent' && agentState.active === ${sid}`));
    const mixed = await p.ev(`quotePath('A:\\\\My files\\\\a.png') + '|' + quotePath('A:\\\\x\\\\b.png')`);
    t.ok('paths with spaces are quoted, as Windows Terminal does', mixed === '"A:\\My files\\a.png"|A:\\x\\b.png', mixed);
  } finally {
    a.end();
    await setFf(null).catch(() => {});
    await t.main.ev(`(() => { process.mainModule.require('./main/file-info').tools.ffmpeg = () => process.mainModule.require('./main/convert').findFfmpeg(); return 1; })()`).catch(() => {});
    if (sid !== null) await p.ev(`closeSession(${sid}); true`).catch(() => {});
    await p.ev(`closeCtx(); true`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => goHome()).then(() => true)`).catch(() => {});
  }
};
