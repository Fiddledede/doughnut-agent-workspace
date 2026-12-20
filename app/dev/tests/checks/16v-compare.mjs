// The compare view (feature area, the maintainer 2026-11-06): two versions of a group side by side. Pictures side by side or with
// a slider; sound through one A/B player that switches at the same moment; 3D models in two viewers that turn together;
// each side can become the pick. Opened from the "i" side and from a group card's right-click menu.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
export const title = 'Comparing versions';
export const needsApp = true;
function triangleGlb() {   // the smallest real 3D file (as in 16b-screen-sessions)
  const bin = Buffer.alloc(36); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  let json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', max: [1, 1, 0], min: [0, 0, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }] });
  while (json.length % 4) json += ' ';
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8), jb = Buffer.from(json);
  jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4E4F534A, 4); bh.writeUInt32LE(36, 0); bh.writeUInt32LE(0x004E4942, 4);
  head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + 36, 8);
  return Buffer.concat([head, jh, jb, bh, bin]);
}
function tallPng(w = 60, h = 3000) {   // a real picture much taller than the window
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x80); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function toneWav(seconds = 3, level = 3000) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 220) * level), 44 + i * 2);
  return b;
}
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'cmp'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Cmp', created: Date.now() }));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  ['p1.png', 'p2.png', 'p3.png'].forEach((f) => fs.writeFileSync(D('assets', f), png));
  fs.writeFileSync(D('assets', 's1.wav'), toneWav()); fs.writeFileSync(D('assets', 's2.wav'), toneWav(3, 12000));   // B four times as loud
  ['t1.png', 't2.png'].forEach((f) => fs.writeFileSync(D('assets', f), tallPng()));
  fs.writeFileSync(D('assets', 'Tall.versions.md'), '# Tall\npick: 1\n\n1. t1.png\n2. t2.png\n');
  ['m1.glb', 'm2.glb'].forEach((f) => fs.writeFileSync(D('assets', f), triangleGlb()));
  fs.writeFileSync(D('assets', 'render (2).png'), png);   // brackets in a name used to break the slider (code review 2026-11-06)
  fs.writeFileSync(D('assets', 'Pics.versions.md'), '# Pics\npick: 2\n\n1. p1.png: one\n2. p2.png: two\n3. render (2).png: three\n');
  fs.writeFileSync(D('assets', 'Sounds.versions.md'), '# Sounds\npick: 1\n\n1. s1.wav: soft\n2. s2.wav: loud\n');
  fs.writeFileSync(D('assets', 'Models.versions.md'), '# Models\npick: 1\n\n1. m1.glb\n2. m2.glb\n');
  const card = (id, group) => ({ id, type: 'versions', group, created: Date.now(), edited: Date.now(), tags: [] });
  fs.writeFileSync(D('boards', 'b.json'), J({ title: 'B', type: 'cards', created: 1, items: [card('gp', 'Pics'), card('gs', 'Sounds'), card('gm', 'Models'), card('gt', 'Tall')] }));
  const openFromMenu = (id) => p.ev(`(() => { const m = versionMenu(state.board.items.find((i) => i.id === ${J(id)})).find((x) => x[0] === 'Compare versions…'); if (!m) return false; m[1](); return true; })()`);
  try {
    await p.ev(`refreshProjects().then(() => openProject('cmp', 'b')).then(() => true)`); await t.sleep(900);
    t.ok('a group card\'s menu offers "Compare versions…"', await openFromMenu('gp'));
    t.ok('it opens two sides, the pick on the left', await ui.waitDlg('Compare: Pics') && J(await p.ev(`[...$('#dlg').querySelectorAll('.cmppane select')].map((s) => s.value)`)) === J(['1', '0']));
    t.ok('each side shows its picture; the pick is starred, the other can be made the pick', (await p.ev(`$('#dlg').querySelectorAll('.cmpbox img').length`)) === 2 && /★ my pick/.test(await p.ev(`$('#dlg').querySelectorAll('.cmppane')[0].innerText`)) && /Make my pick/.test(await p.ev(`$('#dlg').querySelectorAll('.cmppane')[1].innerText`)));
    await p.ev(`(() => { const s = $('#dlg').querySelectorAll('.cmppane select')[1]; s.value = '2'; s.dispatchEvent(new Event('change')); })(); true`); await t.sleep(300);
    t.ok('a side can switch to another version', /three/.test(await p.ev(`$('#dlg').querySelectorAll('.cmppane select')[1].selectedOptions[0].textContent`)));
    await p.ev(`[...$('#dlg').querySelectorAll('.cmptools button')].find((b) => b.textContent === 'Slider').click(); true`); await t.sleep(300);
    t.ok('pictures can be laid over one another with a slider (a name with brackets too)', await p.ev(`!!$('#dlg .cmpslider .compare input[type=range]') && $('#dlg .cmpslider').querySelectorAll('img').length === 2`));
    await p.ev(`[...$('#dlg').querySelectorAll('.cmppane button')].find((b) => b.textContent === 'Make my pick').click(); true`); await t.sleep(900);
    t.ok('"Make my pick" from the compare view changes the group file', /pick: 3/.test(fs.readFileSync(D('assets', 'Pics.versions.md'), 'utf8')));
    await p.ev(`[...$('#dlg').querySelectorAll('.cmptools button')].find((b) => b.textContent === 'Side by side').click(); true`); await t.sleep(300);
    await p.ev(`$('#dlg .cmpbox img').click(); true`); await t.sleep(500);
    t.ok('clicking a picture closes Compare and opens it full size (the viewer is not a pop-up, so it was hidden behind)', !(await p.ev(`$('#dlg').open`)) && !(await p.ev(`$('#lightbox').classList.contains('hidden')`)));
    await p.ev(`closeViewer(); true`);
    t.ok('closing Compare empties it, so its 3D viewers let go of their memory', (await p.ev(`$('#dlg').childElementCount`)) === 0);
    await ui.closeAll();

    // sound: one player, A and B at the same moment
    await openFromMenu('gs'); await ui.waitDlg('Compare: Sounds');
    t.ok('two sounds get one A/B player, not two', J(await p.ev(`[...$('#dlg').querySelectorAll('.cmpab button')].map((b) => b.textContent)`)) === J(['▶ Play', 'A: V1', 'B: V2']) && (await p.ev(`$('#dlg').querySelectorAll('.cmpab audio').length`)) === 2);
    const moment = await p.ev(`(async () => { const [a, b] = $('#dlg').querySelectorAll('.cmpab audio'); for (const x of [a, b]) if (!(x.duration > 0)) await new Promise((r) => { x.addEventListener('loadedmetadata', r, { once: true }); setTimeout(r, 3000); }); a.currentTime = 1.5; [...$('#dlg').querySelectorAll('.cmpab button')].find((x) => x.textContent === 'B: V2').click(); return [Math.round(b.currentTime * 10) / 10, $('#dlg .cmpab button.active').textContent]; })()`);
    t.ok('switching to B keeps the moment A was at', moment[0] === 1.5 && moment[1] === 'B: V2', J(moment));
    const vols = async () => J(await p.ev(`[...$('#dlg').querySelectorAll('.cmpab audio')].map((a) => Math.round(a.volume * 100) / 100)`));
    let v = ''; for (let i = 0; i < 20 && v !== J([1, 0.25]); i++) { await t.sleep(200); v = await vols(); }
    t.ok('the louder sound is turned down to match the quieter one', v === J([1, 0.25]), v);
    await p.ev(`(() => { const c = $('#dlg .cmploud input'); c.checked = false; c.dispatchEvent(new Event('change')); })(); true`);
    t.ok('…and "Same loudness" off plays them as they are', (await vols()) === J([1, 1]));
    // nothing plays out of sight (the maintainer, 2026-11-06): closing the pop-up stops the sound
    const playing = await p.ev(`(async () => { const a = $('#dlg .cmpab audio'); a.muted = true; await a.play().catch(() => {}); window.__cmpAudio = a; return !a.paused; })()`);
    await p.ev(`$('#dlg').close(); true`); await t.sleep(200);
    t.ok('closing Compare stops the sound playing in it', playing && await p.ev(`window.__cmpAudio.paused`));
    const gone = await p.ev(`(async () => { const a = document.createElement('audio'); a.muted = true; a.src = state.assetsUrl + 's1.wav'; document.body.append(a); await a.play().catch(() => {}); const was = !a.paused; a.remove(); await new Promise((r) => setTimeout(r, 50)); return [was, a.paused]; })()`);
    t.ok('a sound taken off the screen stops (it would play on with nothing to stop it)', J(gone) === J([true, true]), J(gone));
    await p.ev(`delete window.__cmpAudio; true`);
    await ui.closeAll();

    // a tall picture shrinks to fit: the version menus stay in sight, side by side and with the slider
    await openFromMenu('gt'); await ui.waitDlg('Compare: Tall'); await t.sleep(400);
    const fits = () => p.ev(`(() => { const d = $('#dlg'), s = d.querySelectorAll('.cmppane select')[1].getBoundingClientRect(); return d.scrollHeight <= d.clientHeight + 1 && d.getBoundingClientRect().bottom <= innerHeight && s.top >= 0 && s.bottom <= innerHeight; })()`);
    t.ok('a tall picture side by side fits the window, no scrolling', await fits());
    await p.ev(`[...$('#dlg').querySelectorAll('.cmptools button')].find((b) => b.textContent === 'Slider').click(); true`); await t.sleep(400);
    t.ok('…and with the slider, the menus above it', await fits() && await p.ev(`$('#dlg .cmppanes').compareDocumentPosition($('#dlg .cmpslider')) === Node.DOCUMENT_POSITION_FOLLOWING`));
    const mid = await p.ev(`(() => { const d = $('#dlg').getBoundingClientRect(), s = $('#dlg .cmpslider .compare').getBoundingClientRect(); return [Math.round((d.left + d.right) / 2), Math.round((s.left + s.right) / 2)]; })()`);
    t.ok('the slider picture is centred in the pop-up', Math.abs(mid[0] - mid[1]) <= 2, J(mid));
    await ui.closeAll();

    // 3D models turn together
    await openFromMenu('gm'); await ui.waitDlg('Compare: Models');
    t.ok('two models get two viewers that turn together', await (async () => { for (let i = 0; i < 40; i++) { if (await p.ev(`$('#dlg .cmppanes') && $('#dlg .cmppanes').dataset.synced === '1'`)) return true; await t.sleep(250); } return false; })());
    await t.sleep(800);
    const box = await p.ev(`(() => { const r = $('#dlg').querySelectorAll('model-viewer')[0].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box[0], y: box[1], button: 'left', clickCount: 1 });
    for (let i = 1; i <= 8; i++) await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0] + i * 15, y: box[1], button: 'left', buttons: 1 });
    await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box[0] + 120, y: box[1], button: 'left', clickCount: 1 });
    await t.sleep(600);
    const orbits = await p.ev(`[...$('#dlg').querySelectorAll('model-viewer')].map((m) => Math.round(m.getCameraOrbit().theta * 100) / 100)`);
    t.ok('dragging one model turns the other the same way', orbits[0] !== 0 && Math.abs(orbits[0] - orbits[1]) < 0.05, JSON.stringify(orbits));
    await ui.closeAll();

    // the "i" side offers it too
    await p.ev(`(() => { const c = document.querySelector('.card[data-id="gp"]'); c.querySelector('.infobtn').click(); return true; })()`); await t.sleep(900);
    t.ok('the "i" side of a version offers "Compare…"', await p.ev(`[...document.querySelectorAll('.card[data-id="gp"] .cardback button')].some((b) => b.textContent === 'Compare…')`));
    await p.ev(`[...document.querySelectorAll('.card[data-id="gp"] .cardback button')].find((b) => b.textContent === 'Compare…').click(); true`);
    t.ok('…which opens the compare view', await ui.waitDlg('Compare: Pics'));
  } finally {
    await ui.closeAll();
    fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => goHome()).then(() => true)`).catch(() => {});
  }
};
