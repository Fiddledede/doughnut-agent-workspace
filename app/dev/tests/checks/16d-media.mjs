// Media, stage 1: every file gets a card. The app's plain file card, the Media plugin's video, sound and PDF cards (the
// "card" doorway), adding files by drop, by + Add > Any file… and by dragging from the Files tab, the PDF window, and
// agents adding a file card. Real tiny files are made here: a WAV, a WebM recorded by the app itself, and a PDF.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Media: file cards';
export const needsApp = true;
const wav = () => {   // 0.2 s of a quiet 440 Hz tone, 8 kHz mono 16-bit
  const n = 1600, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(2000 * Math.sin(i * 2 * Math.PI * 440 / 8000)), 44 + i * 2);
  return b;
};
const pdf = () => {   // a one-page PDF saying "Kit PDF", with a correct cross-reference table
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const stream = 'BT /F1 18 Tf 20 50 Td (Kit PDF) Tj ET'; objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
};
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, api = (x) => p.ev('window.api.' + x);
  const proj = path.join(t.ROOT, 'Project files', 'sample-project'), A = (n) => path.join(proj, 'assets', n);
  const ideas = path.join(proj, 'boards', 'ideas.json'), ideasBefore = fs.readFileSync(ideas), assetsBefore = fs.readdirSync(path.join(proj, 'assets'));
  const waitFor = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const items = () => p.ev('JSON.stringify(state.board.items)').then(JSON.parse);
  const cardOf = (file) => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(file)}); const c = it && document.querySelector('.card[data-id="' + it.id + '"]'); return c ? c.innerText + '|' + (c.querySelector('video') ? 'video' : c.querySelector('audio') ? 'audio' : c.querySelector('.pdfcard') ? 'pdf' : c.querySelector('.fileacts') ? 'plain' : '?') : 'no card'; })()`);
  const drop = (name, b64) => p.ev(`(async () => { const bytes = Uint8Array.from(atob(${J(b64)}), (c) => c.charCodeAt(0)); await addImages([new File([bytes], ${J(name)})]); return true; })()`);
  await p.ev(`openProject('sample-project', 'ideas')`); await t.sleep(500);

  // the card doorway
  t.ok('the Media plugin adds video, sound, font, PDF and Blender file cards (and the Code plugin its code card)', (await p.ev('CARD_KINDS.map((k) => k.from + ":" + k.id).sort().join(",")')) === 'code:code,media:blend,media:font,media:pdf,media:sound,media:video');
  const tryKind = (x) => p.ev(`(() => { try { DOORWAYS.card.make('test').add(${x}); return 'ADDED'; } catch (e) { return e.message; } })()`);
  t.ok('a card kind cannot take picture or model files, or a file ending another kind has', (await tryKind(`{ id: 'kit', name: 'Kit', exts: ['png'], render() {} }`)) !== 'ADDED' && (await tryKind(`{ id: 'kit2', name: 'Kit', exts: ['mp4'], render() {} }`)) !== 'ADDED');

  // sound, video, PDF and a format the app cannot play, as dropped files
  await drop('kit-tone.wav', wav().toString('base64'));
  const tone = (await items()).find((x) => /kit-tone\.wav$/.test(x.file || ''));
  t.ok('a dropped sound file becomes a file card, copied into assets', !!tone && tone.type === 'file' && fs.existsSync(A(tone.file)), J(tone));
  t.ok('its card is a sound player, and the sound loads', await waitFor(async () => (await cardOf(tone.file)).endsWith('audio')) && await waitFor(() => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(tone.file)}); const a = document.querySelector('.card[data-id="' + it.id + '"] audio'); return !!a && a.readyState >= 1 && a.duration > 0.1; })()`)), await cardOf(tone.file));
  const waveDrawn = () => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(tone.file)}); const cv = document.querySelector('.card[data-id="' + it.id + '"] canvas.cardwave'); if (!cv || !cv.width) return false; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; })()`);
  t.ok('the sound card draws its waveform', await waitFor(waveDrawn));
  // the app's own player: Chromium's hid its position bar in a narrow card (the maintainer, 2026-11-06)
  const player = await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(tone.file)}); const c = document.querySelector('.card[data-id="' + it.id + '"]'); c.style.width = '150px'; const b = c.querySelector('.cardplay'), r = b.getBoundingClientRect(), t = b.querySelector('.cardtime').getBoundingClientRect(); const v = b.querySelector('.cardvol').getBoundingClientRect(), pb = b.querySelector('button').getBoundingClientRect(), ic = b.querySelector('button svg').getBoundingClientRect(); const out = [b.querySelector('button').title, b.querySelector('.cardtime').textContent, b.querySelector('.cardseek').hidden, t.right <= r.right + 1 && v.right <= r.right + 1, Math.abs((ic.left + ic.right) / 2 - (pb.left + pb.right) / 2) < 1.5]; c.style.width = ''; return out; })()`);
  t.ok('it has its own player (play, time, volume) that fits a narrow card; the waveform is its position bar', player[0] === 'Play' && /^0:00 \/ 0:0\d$/.test(player[1]) && player[2] === true && player[3] === true, J(player));
  t.ok('the play symbol sits in the middle of its button', player[4] === true, J(player));
  const vol = await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(tone.file)}); const c = document.querySelector('.card[data-id="' + it.id + '"]'), a = c.querySelector('audio'), r = c.querySelector('.cardvol input'), m = c.querySelector('.cardmute'); r.value = '40'; r.dispatchEvent(new Event('input')); const one = a.volume; m.click(); const two = a.muted; m.click(); const out = [one, two, a.muted, a.volume]; a.volume = 1; return out; })()`);
  t.ok('its volume slider and mute button work', J(vol) === J([0.4, true, false, 0.4]), J(vol));
  const webm = await p.ev(`(async () => {   // 0.6 s of video recorded by the app itself
    const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'), s = c.captureStream(10), r = new MediaRecorder(s, { mimeType: 'video/webm' }), parts = [];
    r.ondataavailable = (e) => parts.push(e.data); let n = 0; const tick = setInterval(() => { g.fillStyle = n++ % 2 ? '#c33' : '#3c3'; g.fillRect(0, 0, 64, 36); }, 50);
    r.start(); await new Promise((res) => setTimeout(res, 600)); r.stop(); await new Promise((res) => { r.onstop = res; }); clearInterval(tick);
    const b = new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer()); let s2 = ''; b.forEach((x) => { s2 += String.fromCharCode(x); }); return btoa(s2);
  })()`);
  await drop('kit-clip.webm', webm);
  const clip = (await items()).find((x) => /kit-clip\.webm$/.test(x.file || ''));
  t.ok('a dropped video becomes a video card that loads', !!clip && await waitFor(async () => (await cardOf(clip.file)).endsWith('video')) && await waitFor(() => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(clip.file)}); const v = document.querySelector('.card[data-id="' + it.id + '"] video'); return !!v && v.readyState >= 1; })()`)), clip && await cardOf(clip.file));
  // full screen (its button), as a click would ask for it (after the board has finished redrawing)
  await t.sleep(1200);
  const fs1 = await p.send('Runtime.evaluate', { expression: `(async () => { const it = state.board.items.find((x) => x.file === ${JSON.stringify(clip.file)}); const v = document.querySelector('.card[data-id="' + it.id + '"] video'); if (!v || !v.isConnected) return 'no video on the board'; let step = 'asking'; try { await v.requestFullscreen(); step = 'checking'; const ok = document.fullscreenElement === v; step = 'leaving'; await document.exitFullscreen(); return ok ? 'yes' : 'no'; } catch (e) { return step + ': ' + e.message + ' (still on the page: ' + v.isConnected + ')'; } })()`, awaitPromise: true, returnByValue: true, userGesture: true });
  t.ok('a video can go full screen (the app allows that one request)', fs1.result && fs1.result.result && fs1.result.result.value === 'yes', J(fs1.result));
  await drop('kit-doc.pdf', pdf().toString('base64'));
  const doc = (await items()).find((x) => /kit-doc\.pdf$/.test(x.file || ''));
  t.ok('a PDF becomes a PDF card', !!doc && await waitFor(async () => (await cardOf(doc.file)).endsWith('pdf')));
  await drop('kit-old.mov', Buffer.from('not really a movie').toString('base64'));
  const mov = (await items()).find((x) => /kit-old\.mov$/.test(x.file || ''));
  t.ok('a file the app cannot play gets the plain card: type, size, Open in its program, Show in folder', !!mov && await waitFor(async () => /\.mov file · 18 bytes[\s\S]*plain$/.test(await cardOf(mov.file)) && await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(mov.file)}), c = document.querySelector('.card[data-id="' + it.id + '"]'); return !!c.querySelector('[aria-label="Open in its program"]') && !!c.querySelector('[aria-label="Show in folder"]'); })()`)), mov && await cardOf(mov.file));   // icon buttons since stage 10c

  // the plain card's buttons
  await t.main.ev('__kit.opened.splice(0); 1');
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(mov.file)}); document.querySelector('.card[data-id="' + it.id + '"] [aria-label="Open in its program"]').click(); })(); true`); await t.sleep(400);
  t.ok('"Open in its program" opens it with Windows\' own program', JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'openPath' && o[1].endsWith(mov.file)));
  await drop('kit-tool.exe', Buffer.from('MZ').toString('base64'));
  const exe = (await items()).find((x) => /kit-tool\.exe$/.test(x.file || ''));
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(exe.file)}); document.querySelector('.card[data-id="' + it.id + '"] [aria-label="Open in its program"]').click(); })(); true`); await t.sleep(400);
  t.ok('but a program is never started from a card', /Blocked/.test(await p.ev(`$('#toasts').innerText`)) && !JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'openPath' && o[1].endsWith('.exe')));

  // the PDF window
  const wins = () => t.main.ev(`JSON.stringify(process.mainModule.require('electron').BrowserWindow.getAllWindows().map((w) => ({ id: w.id, url: w.webContents.getURL() })))`).then(JSON.parse);
  const before = new Set((await wins()).map((w) => w.id));
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(doc.file)}); document.querySelector('.card[data-id="' + it.id + '"] .pdfcard').click(); })(); true`);
  t.ok('clicking a PDF card opens it in a window of its own', await waitFor(async () => {
    const opened = (await wins()).filter((w) => !before.has(w.id));
    return opened.length === 1 && /kit-doc\.pdf$/.test(opened[0].url);
  }, 20000), J({ before: [...before], windows: await wins() }));
  const pdfWin = `process.mainModule.require('electron').BrowserWindow.getAllWindows().find((w) => /kit-doc\\.pdf$/.test(w.webContents.getURL()))`;
  t.ok('that window cannot reach the app (no bridge, sandboxed)', (await t.main.ev(`(() => { const w = ${pdfWin}; const p = w.webContents.getLastWebPreferences(); return !p.preload && p.sandbox === true && p.nodeIntegration === false; })()`)) === true);
  await t.main.ev(`(${pdfWin}).close(); 1`);
  t.ok('open-pdf refuses anything that is not a PDF in that project\'s assets', !!(await api(`openPdf('sample-project', ${J(mov.file)})`)).error && !!(await api(`openPdf('sample-project', '../project.json')`)).error);

  // importing by path, and + Add > Any file…
  const outside = path.join(t.RUN, 'kit-outside.ogg'); fs.writeFileSync(outside, Buffer.from('ogg-ish bytes'));
  const n1 = await api(`importAsset('sample-project', ${J(outside)})`), n2 = await api(`importAsset('sample-project', ${J(outside)})`);
  t.ok('import-asset copies a file in by its path; the same file again is reused, not copied twice', /kit-outside\.ogg$/.test(n1) && n1 === n2 && fs.existsSync(A(n1)), `${n1} / ${n2}`);
  t.ok('import-asset refuses a folder', /folders/.test(await p.ev(`window.api.importAsset('sample-project', ${J(t.RUN)}).then(() => 'copied', (e) => e.message)`)));
  const outside2 = path.join(t.RUN, 'kit-notes.blend'); fs.writeFileSync(outside2, Buffer.from('BLENDER-v300'));
  await t.main.ev(`__kit.opened.splice(0); __kit.picks.push(${J([outside2])}); 1`);
  await p.ev(`document.getElementById('addFile').click(); true`);
  t.ok('+ Add > Any file… starts in assets, copies the file in and adds a plain card', await waitFor(async () => (await items()).some((x) => x.type === 'file' && /kit-notes\.blend$/.test(x.file))) && JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'picker' && /assets$/.test(o[2])));

  // dragging from the Files tab (its drop, as the screen hands it over)
  const count = (await items()).length, filesBefore = fs.readdirSync(path.join(proj, 'assets')).length;
  await p.ev(`dropAsset({ pid: 'sample-project', name: ${J(tone.file)}, kind: 'file' }); true`);
  t.ok('a file dragged from the Files tab onto a board becomes a card for the same file, with no copy', (await items()).length === count + 1 && (await items()).filter((x) => x.file === tone.file).length === 2 && fs.readdirSync(path.join(proj, 'assets')).length === filesBefore);
  await p.ev(`dropAsset({ pid: 'second-project', name: 'x.png', kind: 'image' }); true`);
  t.ok('a file from another project is refused with a reason', (await items()).length === count + 1 && /own project/.test(await p.ev(`$('#toasts').innerText`)));
  const marq = await p.ev(`(() => { const w = document.querySelector('#left .tw[data-sel]'); if (!w) return 'no row'; const before = [...fileSel.keys].join(); const r = w.getBoundingClientRect();
    w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 }));
    document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + 30, clientY: r.top + 40 }));
    const drawn = !!document.querySelector('#left .marquee');
    w.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
    return drawn + ' ' + !!document.querySelector('#left .marquee') + ' ' + ([...fileSel.keys].join() === before) + ' ' + (marquee === null); })()`);
  t.ok('dragging a row out of the Files tab leaves no selection box behind (the maintainer\'s test, 2026-10-21)', /^(true|false) false true true$/.test(marq), marq);
  t.ok('a Files tab row for a file can be dragged, carrying the file\'s name and project', await p.ev(`(() => { const w = assetRow(project(), { name: 'kit.wav', kind: 'file', pages: [], board: true }, 0); const dt = new DataTransfer(); w.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt })); const d = JSON.parse(dt.getData(ASSET_DRAG) || '{}'); return w.draggable && d.name === 'kit.wav' && d.pid === 'sample-project'; })()`));

  // agents
  await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
  const ag = t.agent();
  try {
    let r = await ag.call('add_card', { project: 'Sample Project', board: 'Ideas', kind: 'file', file: clip.file });
    t.ok('an agent can add a file card (kind "file")', !r.error && JSON.parse(fs.readFileSync(ideas, 'utf8')).items.filter((x) => x.file === clip.file && x.type === 'file').length === 2, r.text);
    r = await ag.call('add_card', { project: 'Sample Project', board: 'Ideas', kind: 'file', file: 'sunrise.png' });
    t.ok('but a picture must use kind "image"', r.error && /own kinds/.test(r.text), r.text);
    fs.writeFileSync(path.join(proj, 'assets', 'kit-drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#888"/></svg>');
    try {
      r = await ag.call('add_card', { project: 'Sample Project', board: 'Ideas', kind: 'image', file: 'kit-drawing.svg' });
      t.ok('an agent can add its own drawing (an SVG) as an image card (the maintainer\'s test, 2026-11-12)', !r.error && JSON.parse(fs.readFileSync(ideas, 'utf8')).items.some((x) => x.file === 'kit-drawing.svg' && x.type === 'image'), r.text);
    } finally { fs.rmSync(path.join(proj, 'assets', 'kit-drawing.svg'), { force: true }); }
    r = await ag.call('read_board', { project: 'Sample Project', board: 'Ideas' });
    t.ok('read_board lists file cards with their path', new RegExp('File[^\\n]*: assets/' + clip.file.replace(/[.]/g, '\\.')).test(r.text), r.text.slice(0, 600));
  } finally { ag.end(); await p.ev(`askAgentChange = window.__realAsk; true`); }

  // ----- stage 2: the text side (a file's notes, "<file>.md" beside it) -----
  const cardBtn = (file, label) => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(file)}); const b = [...document.querySelectorAll('.card[data-id="' + it.id + '"] button')].find((x) => x.textContent === ${J(label)}); if (!b) return false; b.click(); return true; })()`);
  const infoHas = (file) => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(file)}); const b = document.querySelector('.card[data-id="' + it.id + '"] .infobtn'); return b ? b.classList.contains('has') : null; })()`);
  t.ok('a file card has an "i" button, not filled while it has no notes (it was "+ Notes" until step 5)', (await infoHas(mov.file)) === false && await waitFor(() => cardBtn(mov.file, 'i')));
  await t.sleep(300);
  t.ok('which turns the card over: no notes yet, and Write notes', /No notes yet[\s\S]*Write notes/.test(await cardOf(mov.file)), await cardOf(mov.file));
  await cardBtn(mov.file, 'Write notes'); await t.ui.waitDlg('Notes:');
  t.ok('the editor starts from a short template', /Description:[\s\S]*Source and licence:/.test(await p.ev(`$('#dlg textarea').value`)));
  await p.ev(`$('#dlg textarea').value = '# Old clip\\n\\nA **test** clip.\\n\\nSource and licence: made by the kit, CC0'; true`); await t.ui.press('Save');
  t.ok('Save writes the notes file beside the file', await waitFor(() => fs.existsSync(A(mov.file + '.md'))) && /A \*\*test\*\* clip/.test(fs.readFileSync(A(mov.file + '.md'), 'utf8')));
  t.ok('and its "i" button is now filled', await waitFor(async () => (await infoHas(mov.file)) === true));
  await cardBtn(mov.file, 'i'); await t.sleep(600);
  t.ok('turned over, it shows the notes as a page would', await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(mov.file)}); const b = document.querySelector('.card[data-id="' + it.id + '"] .cardback'); return !!b && !!b.querySelector('b') && b.innerText.includes('made by the kit'); })()`));
  t.ok('notes-list names it', (await api(`notesList('sample-project')`)).includes(mov.file));
  const pf = await api(`projectFiles('sample-project')`), row = pf.assets.find((x) => x.name === mov.file);
  t.ok('the Files tab list hides the notes file and marks the file instead', !!row && row.notes === true && !pf.assets.some((x) => x.name === mov.file + '.md'), J(row));
  const ag2 = t.agent();
  try { const r = await ag2.call('read_board', { project: 'Sample Project', board: 'Ideas' }); t.ok('read_board tells agents a card has notes', r.text.includes(`(notes: assets/${mov.file}.md)`), r.text.slice(0, 500)); } finally { ag2.end(); }
  t.ok('the guide for files tells agents about notes files (feature area)', /notes file beside it, its name plus `\.md`/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Files and downloads.md'), 'utf8')));
  t.ok('notes cannot be read or written outside assets', /Bad file name|outside/.test(await p.ev(`window.api.assetNotes('sample-project', '../boards/ideas.json').then(() => 'read', (e) => e.message)`)));
  await api(`saveAssetNotes('sample-project', ${J(mov.file)}, '   ')`);
  t.ok('saving empty notes removes the notes file (to the Recycle Bin)', !fs.existsSync(A(mov.file + '.md')));
  await api(`saveAssetNotes('sample-project', ${J(exe.file)}, '# Tool notes')`);
  await api(`deleteAsset('sample-project', ${J(exe.file)}, true)`);
  t.ok('deleting a file takes its notes with it', !fs.existsSync(A(exe.file)) && !fs.existsSync(A(exe.file + '.md')));

  // ----- stage 3a: one viewer for pictures, models, video and sound; media inside pages -----
  const viewer = () => p.ev(`$('#lightbox').classList.contains('hidden') ? '' : $('#lbStage').className + '|' + $('#lbCap').textContent`);
  await p.ev(`renderBoard(); true`); await t.sleep(400);
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === 'sunrise.png'); document.querySelector('.card[data-id="' + it.id + '"] img').click(); })(); true`); await t.sleep(400);
  const v1 = await viewer();
  t.ok('clicking a picture card opens the viewer, walking through the board\'s pictures, models, video and sound', /^k-image\|sunrise\.png\d+ of [3-9]/.test(v1), v1);
  const sc = () => p.ev(`(() => { const m = /scale\\(([\\d.]+)\\)/.exec($('#lbImg').style.transform); return m ? Number(m[1]) : 0; })()`);
  await p.ev(`(() => { const r = $('#lbImg').getBoundingClientRect(); $('#lbStage').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: r.left + 10, clientY: r.top + 10, bubbles: true, cancelable: true })); })(); true`);
  t.ok('scrolling zooms the picture in', (await sc()) > 1.1, String(await sc()));
  await p.ev(`$('#lbImg').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 10, clientY: 10 })); true`);
  t.ok('double-click goes back to fit', (await sc()) === 1, String(await sc()));
  await p.ev(`$('#lbNotesBtn').click(); true`); await t.sleep(400);
  t.ok('Notes shows the file\'s text side beside it', await p.ev(`$('#lightbox').classList.contains('notes') && /No notes yet|Notes/.test($('#lbNotes').innerText)`));
  await p.ev(`$('#lbNotesBtn').click(); true`);
  const kinds = await p.ev(`vList.map((x) => viewKind(x.file)).join(' ')`), at = await p.ev('vIdx');
  await p.ev(`$(vIdx > 0 ? '#lbPrev' : '#lbNext').click(); true`); await t.sleep(300);
  t.ok('Prev and Next walk through pictures, videos and sound too', /video/.test(kinds) && /sound/.test(kinds) && (await p.ev('vIdx')) !== at && (await viewer()) !== '', kinds);
  await p.ev(`openViewer([{ file: 'kit.glb', name: 'kit.glb' }], 0); true`); await t.sleep(800);   // no such file: the box stays, with "Missing file" in it
  await p.ev(`$('#lbStage .model3d').append(document.createElement('model-viewer')); true`);
  const msize = await p.ev(`(() => { const b = $('#lbStage .model3d').getBoundingClientRect(), m = $('#lbStage model-viewer').getBoundingClientRect(); return [b.height, m.width, m.height, innerHeight].map(Math.round).join(' '); })()`);
  t.ok('a 3D model fills the viewer, not a small corner (the maintainer\'s test, 2026-10-21)', (([bh, mw, mh, ih]) => bh > ih * 0.6 && mh > ih * 0.6 && mw > 400)(msize.split(' ').map(Number)), msize);
  // a real model (one triangle, made here) for Reset view (the maintainer, 2026-10-21)
  const pos = Buffer.alloc(36); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => pos.writeFloatLE(v, i * 4));
  const gj = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }] }));
  const gjs = Buffer.concat([gj, Buffer.alloc((4 - gj.length % 4) % 4, 0x20)]), glb = Buffer.alloc(12 + 8 + gjs.length + 8 + 36);
  glb.write('glTF', 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8); glb.writeUInt32LE(gjs.length, 12); glb.write('JSON', 16); gjs.copy(glb, 20);
  glb.writeUInt32LE(36, 20 + gjs.length); glb.write('BIN\0', 24 + gjs.length); pos.copy(glb, 28 + gjs.length);
  fs.writeFileSync(A('kit-tri.glb'), glb);
  await p.ev(`closeViewer(); openViewer([{ file: 'kit-tri.glb', name: 'kit-tri.glb' }], 0); true`);
  let reset = false; for (let i = 0; i < 40 && !reset; i++) { await t.sleep(250); reset = await p.ev(`!!$('#lbStage .m3reset')`); }
  const orbit = () => p.ev(`(() => { const o = $('#lbStage model-viewer').getCameraOrbit(); return [o.theta, o.phi].map((n) => n.toFixed(2)).join(' '); })()`);
  const first = reset ? await orbit() : '';
  if (reset) { await p.ev(`(() => { const mv = $('#lbStage model-viewer'); mv.cameraOrbit = '2rad 1rad auto'; mv.jumpCameraToGoal(); })(); true`); await t.sleep(400); }
  const moved = reset ? await orbit() : '';
  const turnAndReset = async () => { await p.ev(`(() => { const mv = $('#lbStage model-viewer'); mv.cameraOrbit = '2rad 1rad auto'; mv.jumpCameraToGoal(); })(); true`); await t.sleep(400); await p.ev(`$('#lbStage .m3reset').click(); true`); await t.sleep(1500); return orbit(); };
  if (reset) { await p.ev(`$('#lbStage .m3reset').click(); true`); await t.sleep(1500); }
  const once = reset ? await orbit() : '', twice = reset ? await turnAndReset() : '';
  t.ok('a 3D model has Reset view, which puts the camera back where it started, every time', reset && moved !== first && once === first && twice === first, `${reset} ${first} / ${moved} / ${reset ? await orbit() : ''}`);
  fs.rmSync(A('kit-tri.glb'), { force: true });
  await p.ev(`closeViewer(); openBoardViewer(state.board.items.find((x) => x.file === 'sunrise.png').id); true`); await t.sleep(300);
  await p.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await t.sleep(200);
  t.ok('Escape closes it, and nothing keeps playing', (await viewer()) === '' && (await p.ev(`$('#lbStage').children.length`)) === 0, (await p.ev(`$('#dlg').open ? $('#dlg').innerText.slice(0, 120) : 'no pop-up'`)) + ' | ' + (await viewer()));
  fs.writeFileSync(path.join(proj, 'pages', 'kit-media.md'), `# Kit media\n\n![A clip](assets/${clip.file})\n\n![A tone](assets/${tone.file})\n\n![A document](assets/${doc.file})\n\n![Sunrise](assets/sunrise.png)\n`);
  await t.sleep(600); await p.ev(`refreshProjects().then(() => openPage('sample-project', 'kit-media')); true`); await t.sleep(1200);
  const onPage = await p.ev(`[...document.querySelectorAll('#pDoc .mediabox')].map((b) => b.querySelector('video') ? 'video' : b.querySelector('audio') ? 'audio' : b.querySelector('.pdfcard') ? 'pdf' : '?').join(',')`);
  t.ok('a page shows video, sound and PDF with the same players and cards as boards', onPage === 'video,audio,pdf', onPage);
  await p.ev(`document.querySelector('#pDoc img[data-file]').click(); true`); await t.sleep(400);
  t.ok('a picture on a page opens the viewer too, with the page\'s media', /^k-image\|sunrise\.png\d+ of 3/.test(await viewer()), await viewer());
  await p.ev(`closeViewer(); document.querySelector('#pDoc .mediabox .openbig').click(); true`); await t.sleep(400);
  t.ok('"Open big" on a page\'s video opens it in the viewer', /^k-video\|/.test(await viewer()), await viewer());
  await p.ev(`closeViewer(); true`);
  t.ok('the pages guide tells agents pages can show video and sound', /gives a player \(MP4 or WebM video/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Pages.md'), 'utf8')));
  fs.rmSync(path.join(proj, 'pages', 'kit-media.md'), { force: true });
  await p.ev(`openProject('sample-project', 'ideas')`); await t.sleep(500);

  // ----- stage 3b: preview pictures for PDFs and 3D models, fonts, and previews from the Files tab -----
  const cache = path.join(t.ROOT, '..', 'Doughnut Cache', 'previews'), cached = () => (fs.existsSync(cache) ? fs.readdirSync(cache).filter((n) => n.endsWith('.png')).length : 0);
  const look = await p.ev(`(async () => { const r = await window.api.previewGet('sample-project', ${J(doc.file)}, true); if (!r.url) return 'none ' + (r.error || ''); const img = new Image(); img.src = r.url; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    let dark = 0, light = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] < 90) dark++; else if (d[i] > 230) light++; } return [dark, light, c.width].join(' '); })()`);
  t.ok('a PDF gets a picture of its first page (white, with its dark writing), kept in "Doughnut Cache" next to the workspace', (([dk, lt, w]) => dk > 50 && lt > dk && w >= 100)(look.split(' ').map(Number)) && cached() >= 1, look + ' / ' + cached());
  await p.ev(`renderBoard(); true`);
  t.ok('the PDF card shows that picture', await waitFor(() => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(doc.file)}); return !!document.querySelector('.card[data-id="' + it.id + '"] .pdfpic.on img'); })()`)));
  const refused = await p.ev(`Promise.all([window.api.previewSave('sample-project', ${J(doc.file)}, 'data:image/png;base64,AAAA'), window.api.previewSave('sample-project', '../kit.glb', 'data:image/png;base64,AAAA'), window.api.previewGet('sample-project', '../../settings.json', true)]).then((r) => r.map((x) => (x.error || x.none ? 'no' : 'yes')).join())`);
  t.ok('pictures are only taken and kept for files inside the project\'s assets, and only 3D models are handed over', refused === 'no,no,no', refused);
  fs.writeFileSync(A('kit-tri2.glb'), glb);
  const shotsBefore = cached();
  await p.ev(`addItem({ type: 'model', file: 'kit-tri2.glb', tags: [] }); true`);
  t.ok('a 3D model card shows a picture of the model, and it is kept for next time', await waitFor(() => p.ev(`(() => { const it = state.board.items.find((x) => x.file === 'kit-tri2.glb'); return !!(it && document.querySelector('.card[data-id="' + it.id + '"] .modelcard img.m3pic')); })()`), 20000) && cached() === shotsBefore + 1);
  const arial = 'C:/Windows/Fonts/arial.ttf';
  if (fs.existsSync(arial)) {
    fs.copyFileSync(arial, A('kit-font.ttf'));
    await p.ev(`addItem({ type: 'file', file: 'kit-font.ttf', tags: [] }); true`);
    t.ok('a font gets a card with a sample written in that font', await waitFor(() => p.ev(`(() => { const it = state.board.items.find((x) => x.file === 'kit-font.ttf'); const s = it && document.querySelector('.card[data-id="' + it.id + '"] .fontsample.on'); return !!s && /doughnut-font-/.test(s.style.fontFamily) && /quick brown fox/.test(s.innerText); })()`)));
  } else t.ok('a font gets a card (skipped: no Arial in Windows\' font folder to test with)', true);
  await p.ev(`(() => { const w = assetRow(project(), { name: ${J(doc.file)}, kind: 'file', pages: [], board: true }, 0); document.body.append(w); w.querySelector('.tn').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); w.remove(); })(); true`); await t.sleep(300);
  t.ok('a single click on a file in the Files tab only selects it, so several can be picked (the maintainer\'s test, 2026-10-21)', (await viewer()) === '');
  await p.ev(`(() => { const w = assetRow(project(), { name: ${J(doc.file)}, kind: 'file', pages: [], board: true }, 0); document.body.append(w); w.querySelector('.tn').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); w.remove(); })(); true`);
  t.ok('double-clicking it previews it in the viewer (here a PDF, with its card)', await waitFor(async () => /^k-file\|/.test(await viewer()) && await p.ev(`!!$('#lbStage .pdfcard')`)), await viewer());
  await p.ev(`closeViewer(); (() => { const w = assetRow(project(), { name: ${J(doc.file)}, kind: 'file', pages: [], board: true }, 0); document.body.append(w); w.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 })); w.remove(); [...document.querySelectorAll('#ctx button, .ctx button')].find((b) => b.textContent === 'Open in its program').click(); })(); true`); await t.sleep(300);
  t.ok('right-click > Open in its program opens it with Windows\' own program', (await viewer()) === '' && JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[1] && String(o[1]).endsWith(doc.file)));

  // ----- stage 4: Convert to MP4, run by the app with FFmpeg from Doughnut Tools (a stand-in FFmpeg here) -----
  const convBtn = (file) => p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(file)}); const b = it && document.querySelector('.card[data-id="' + it.id + '"] .convertbtn'); return b ? b.textContent : ''; })()`);
  await p.ev(`renderBoard(); true`); await t.sleep(300);
  t.ok('a video the app cannot play (.mov) offers Convert to MP4; other files do not', (await convBtn(mov.file)) === 'Convert to MP4' && (await convBtn(exe.file)) === '');
  await t.main.ev(`__kit.clip = ''; 1`);
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(mov.file)}); document.querySelector('.card[data-id="' + it.id + '"] .convertbtn').click(); })(); true`);
  await t.ui.waitDlg('FFmpeg is needed');
  const ffHome = path.join(t.ROOT, '..', 'Doughnut Tools', 'ffmpeg');
  t.ok('without FFmpeg it says what is needed and where it goes (Doughnut Tools, next to the workspace)', (await p.ev(`$('#dlg').innerText`)).includes(path.resolve(ffHome)));
  await t.ui.press('Copy the request'); await t.sleep(300);
  const req = await t.main.ev('__kit.clip');
  t.ok('and copies a request for an agent: only that folder, the official download page, no installer or PATH change', req.includes(path.resolve(ffHome)) && /ffmpeg\.org\/download/.test(req) && /do not change PATH/.test(req), req.slice(0, 200));
  // the stand-in: answers -encoders, reports a 10 second video half done, then writes the file it was given last
  const fake = path.join(t.RUN, 'fake-ffmpeg.js');
  fs.writeFileSync(fake, `const fs = require('fs'), a = process.argv.slice(2); fs.appendFileSync(${J(path.join(t.RUN, 'ffmpeg-args.txt'))}, JSON.stringify(a) + '\\n');
if (a.includes('-encoders')) { console.log(' V....D libx264              libx264 H.264'); process.exit(0); }
const src = a[a.indexOf('-i') + 1]; if (/broken/.test(src)) { console.error('Invalid data found when processing input'); process.exit(1); }
console.error('  Duration: 00:00:10.00, start: 0.000000'); console.log('out_time_us=5000000'); setTimeout(() => { fs.writeFileSync(a[a.length - 1], 'fake mp4'); process.exit(0); }, 300);`);
  fs.mkdirSync(path.join(ffHome, 'ffmpeg-7-full_build', 'bin'), { recursive: true }); fs.writeFileSync(path.join(ffHome, 'ffmpeg-7-full_build', 'bin', 'ffmpeg.exe'), '');
  await t.main.ev(`(() => { const R = process.mainModule.require, cp = R('child_process'); R('./main/convert').run.spawn = (exe, args) => cp.spawn(process.execPath, [${J(fake)}, ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true }); return 1; })()`);
  t.ok('FFmpeg is found a few folders down in Doughnut Tools\\ffmpeg (as its download unpacks)', /ffmpeg-7-full_build[\\/]bin[\\/]ffmpeg\.exe$/.test((await p.ev(`window.api.ffmpegFind()`)).path || ''));
  const movBase = mov.file.replace(/\.mov$/, '');
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === ${J(mov.file)}); document.querySelector('.card[data-id="' + it.id + '"] .convertbtn').click(); })(); true`);
  const made = await waitFor(() => fs.existsSync(A(movBase + '.mp4')));
  const args = fs.readFileSync(path.join(t.RUN, 'ffmpeg-args.txt'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).pop();
  t.ok('Convert to MP4 makes the MP4 beside the original, which is kept', made && fs.existsSync(A(mov.file)));
  t.ok('with H.264 video, AAC sound, sizes FFmpeg accepts, and never writing over a file in assets', args.includes('libx264') && args.includes('aac') && args.includes('yuv420p') && !args[args.length - 1].includes(path.join('sample-project', 'assets')), JSON.stringify(args).slice(0, 300));
  t.ok('its notes say what it was converted from', /Converted from `[^`]*kit-old\.mov` by Doughnut Workspace with FFmpeg \(libx264\)/.test(fs.existsSync(A(movBase + '.mp4.md')) ? fs.readFileSync(A(movBase + '.mp4.md'), 'utf8') : ''));
  t.ok('and the card offers to use it', await waitFor(() => p.ev(`/is ready, beside the original\\.[\\s\\S]*Use it on this card/.test($('#toast').innerText)`)));
  await p.ev(`[...$('#toast').querySelectorAll('button')].find((b) => b.textContent === 'Use it on this card').click(); true`); await t.sleep(300);
  t.ok('"Use it on this card" switches the card to the MP4', (await items()).some((x) => x.id === mov.id && x.file === movBase + '.mp4'));
  fs.writeFileSync(A('kit-broken.avi'), 'not a video');
  const bad = await p.ev(`window.api.convertVideo('sample-project', 'kit-broken.avi')`);
  t.ok('a file FFmpeg cannot read gives its reason, with the code explained, and leaves nothing behind', /could not convert kit-broken\.avi \(code 1[^)]*\)[\s\S]*Invalid data/.test(bad.error || '') && !fs.existsSync(A('kit-broken.mp4')) && !fs.readdirSync(path.join(t.ROOT, '..', 'Doughnut Cache', 'converting')).length, J(bad));
  fs.rmSync(A('kit-broken.avi'));

  // ----- step 2: code and data files, coloured by highlight.js (plugins/code, src/12b-code.js) -----
  const gd = ['extends Node2D', '', '@export var speed := 200.0', '', 'func _ready() -> void:', '\tawait get_tree().process_frame', '\tprint("ready") # said once'];
  for (let i = 0; i < 30; i++) gd.push(`\tvar line_${i} = ${i}`);
  fs.writeFileSync(A('kit-script.gd'), gd.join('\n'));
  await p.ev(`addItem({ type: 'file', file: 'kit-script.gd', tags: [] }); true`);
  const codeCard = (sel) => p.ev(`(() => { const it = state.board.items.find((x) => x.file === 'kit-script.gd'); const c = it && document.querySelector('.card[data-id="' + it.id + '"]'); return c ? [...c.querySelectorAll(${J(sel)})].map((s) => s.textContent).join(',') : ''; })()`);
  t.ok('a GDScript file gets a code card, coloured, with Godot 4 words (await, @export) known', await waitFor(async () => /\bfunc\b/.test(await codeCard('.hljs-keyword')) && /await/.test(await codeCard('.hljs-keyword')) && /@export/.test(await codeCard('.hljs-meta'))) && (await codeCard('.codelang')) === 'GDScript', await codeCard('.hljs-keyword'));
  t.ok('the card shows only the start of the file', !(await codeCard('.codebox')).includes('line_29') && (await codeCard('.codebox')).includes('extends Node2D'));
  await p.ev(`(() => { const it = state.board.items.find((x) => x.file === 'kit-script.gd'); document.querySelector('.card[data-id="' + it.id + '"] .codebox').click(); })(); true`);
  t.ok('clicking it opens the whole file in the viewer', await waitFor(async () => /^k-code\|/.test(await viewer()) && await p.ev(`(($('#lbStage .codebox.big') || {}).textContent || '').includes('line_29') && !!$('#lbStage .codebox.big .hljs-keyword')`)), await viewer());
  await p.ev(`closeViewer(); true`);
  fs.writeFileSync(A('kit-bin.txt'), Buffer.from([65, 66, 0, 1, 2, 67]));
  await p.ev(`addItem({ type: 'file', file: 'kit-bin.txt', tags: [] }); true`);
  t.ok('a file that is not really text says so, with the usual buttons', await waitFor(() => p.ev(`(() => { const it = state.board.items.find((x) => x.file === 'kit-bin.txt'); const c = it && document.querySelector('.card[data-id="' + it.id + '"]'); return !!c && /not plain text/.test(c.innerText) && !!c.querySelector('[aria-label="Open in its program"]'); })()`)));
  const textLimits = await p.ev(`Promise.all([window.api.assetText('sample-project', '../project.json'), window.api.assetText('sample-project', 'kit-script.gd', 99999999)]).then((r) => [r[0].error ? 'refused' : 'read', r[1].text && r[1].text.length <= 1048576 ? 'capped' : 'not'].join())`);
  t.ok('reading text stays inside the project\'s assets and stops at 1 MB', textLimits === 'refused,capped', textLimits);
  fs.writeFileSync(path.join(proj, 'pages', 'kit-code.md'), '# Kit code\n\n```python\ndef hello():\n    return 42\n```\n\n```\nno language here\n```\n');
  await t.sleep(600); await p.ev(`refreshProjects().then(() => openPage('sample-project', 'kit-code')); true`);
  t.ok('a fenced block on a page with a language is coloured; one without stays plain', await waitFor(() => p.ev(`!!document.querySelector('#pDoc pre code.hljs .hljs-keyword') && document.querySelectorAll('#pDoc pre code.hljs').length === 1`)));
  fs.rmSync(path.join(proj, 'pages', 'kit-code.md'), { force: true });
  await p.ev(`openProject('sample-project', 'ideas')`); await t.sleep(500);

  // ----- deleting from the Files tab: held aside with Undo, then kept in Recently deleted (a regression tests, 2026-10-21 and 2026-10-23) -----
  const hold = path.join(t.ROOT, '.recently-deleted'), trashed = () => (fs.existsSync(t.TRASH) ? fs.readdirSync(t.TRASH) : []);
  const ls = () => (fs.existsSync(hold) ? fs.readdirSync(hold) : []), heldBefore = new Set(ls()), fresh = () => ls().filter((x) => x !== 'log.jsonl' && !heldBefore.has(x));   // earlier checks' deletes are held too
  const delFile = async () => {
    fs.writeFileSync(A('kit-del.txt'), 'delete me'); fs.writeFileSync(A('kit-del.txt.md'), '# Notes to go too');
    await p.ev(`(() => { const k = 'asset|sample-project|kit-del.txt'; fileSel.keys.clear(); fileSel.keys.add(k); fileInfo.set(k, { kind: 'asset', pid: 'sample-project', id: 'kit-del.txt', label: 'kit-del.txt' }); deleteSelectedFiles(); })(); true`);
    await t.sleep(800);   // no question first since step 18c: it goes to Recently deleted at once, with Undo
  };
  await delFile();
  t.ok('deleting a file from the Files tab holds it (and its notes) aside, out of assets', !fs.existsSync(A('kit-del.txt')) && !fs.existsSync(A('kit-del.txt.md')) && fresh().length === 1);
  t.ok('and offers Undo', /1 item deleted\.[\s\S]*Undo/.test(await p.ev(`$('#toast').innerText`)));
  await p.ev(`[...$('#toast').querySelectorAll('button')].find((b) => b.textContent === 'Undo').click(); true`);
  t.ok('Undo puts the file and its notes back', await waitFor(() => fs.existsSync(A('kit-del.txt')) && fs.existsSync(A('kit-del.txt.md'))) && !fresh().length);
  fs.rmSync(A('kit-del.txt')); fs.rmSync(A('kit-del.txt.md'));
  await delFile();
  await p.ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); true`);
  t.ok('Ctrl+Z does the same', await waitFor(() => fs.existsSync(A('kit-del.txt')) && fs.existsSync(A('kit-del.txt.md'))));
  fs.rmSync(A('kit-del.txt')); fs.rmSync(A('kit-del.txt.md'));
  const tBefore = trashed().length;
  await delFile();
  await p.ev(`clearTimeout(heldUndo.timer); heldUndo = null; true`);   // the 2-minute Undo window is over
  const listed = await api(`deletedList()`), mine = listed.find((d) => d.label === 'kit-del.txt');
  t.ok('after the Undo window it stays in Recently deleted, not the Recycle Bin, listed with 30 days left', trashed().length === tBefore && !!mine && mine.daysLeft === 30 && mine.by === null && mine.kind === 'asset', J(listed));
  await api(`deletedRestore(${J(mine.batch)}, ${mine.index})`);
  t.ok('Restore from Recently deleted puts the file and its notes back, and the holding folder empties', fs.existsSync(A('kit-del.txt')) && fs.existsSync(A('kit-del.txt.md')) && !fresh().length);
  fs.rmSync(A('kit-del.txt')); fs.rmSync(A('kit-del.txt.md'));

  // without the Media plugin, the same files keep a plain card
  await p.ev(`openSettings('addons')`); await t.sleep(600);
  await t.ui.toggle('Media'); await p.ev(`$('#setdlg').close(); true`); await t.sleep(400);
  t.ok('Media off: video, sound and PDF fall back to the plain file card', /plain$/.test(await cardOf(tone.file)) && /plain$/.test(await cardOf(doc.file)), await cardOf(tone.file));
  await p.ev(`openSettings('addons')`); await t.sleep(600); await t.ui.toggle('Media'); await p.ev(`$('#setdlg').close(); true`); await t.sleep(400);
  t.ok('on again: players are back', /audio$/.test(await cardOf(tone.file)));

  // put the sample project back as it was
  await p.ev(`goHome(); true`); await t.sleep(600);
  fs.writeFileSync(ideas, ideasBefore);
  for (const f of fs.readdirSync(path.join(proj, 'assets'))) if (!assetsBefore.includes(f)) fs.rmSync(A(f), { recursive: true, force: true });
};
