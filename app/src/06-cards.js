// ---------- rendering: cards ----------
let dimTimer;
const saveSoon = () => { clearTimeout(dimTimer); dimTimer = setTimeout(() => { if (state.board) save(); }, 1000); };

// ----- missing files: a file deleted or moved outside the app shows a placeholder instead of breaking -----
const missingTip = 'This file was deleted or moved outside the app. Put it back in the project\'s assets folder to show it again.';
function missingBox(name, pid) {
  const ph = el('span', 'missing-asset'); ph.title = missingTip + (pid ? '\nDouble-click to find the file.' : '');
  ph.innerHTML = svgIcon('warn', 18); ph.append(el('span', 'mtitle', 'Missing file'), el('small', '', name));
  if (pid) { ph.append(el('small', 'mhint', 'Double-click to find it')); ph.addEventListener('dblclick', (e) => { e.stopPropagation(); relinkAsset(pid, name); }); }
  return ph;
}
async function relinkAsset(pid, name) {
  const r = await window.api.relinkAsset(pid, name);
  if (!r || r.canceled) return;
  if (r.error) { problemToast('Could not put the file back', r.error); return; }
  assetVer[name] = Date.now(); if (state.fcache[pid]) state.fcache[pid].stale = true;
  render(); status(name + ' is back' + (r.moved ? ' (the loose copy in the assets folder was renamed to match)' : ''));
}
// One listener for every picture from an assets folder (cards, pages, covers). Error events do not bubble, so this listens on the way down.
document.addEventListener('error', (e) => {
  const t = e.target; if (!t || t.tagName !== 'IMG' || !/^file:.*\/assets\//.test(t.src)) return;
  const name = safeDec(t.src.split('/assets/').pop().split(/[?#]/)[0]);
  if (t.id === 'lbImg') { $('#lbCap').textContent = 'Missing file: ' + name + '. ' + missingTip; return; }   // the full-size viewer reuses its picture
  const p = state.projects.find((x) => x.assetsUrl && t.src.startsWith(x.assetsUrl));
  t.replaceWith(missingBox(name, p && p.id));
}, true);

// ----- file cards: any file that is not a picture, a 3D model or a note -----
// The app draws a plain card for every file (name, type and size, Open in its program, Show in folder), so a file always
// shows, even with plugins off. Plugins draw richer cards for some types through the "card" doorway (the built-in Media
// plugin: video, sound, PDF): d.cards.add({ id, name, exts: ['mp4', …], render(item, box, ui), height(width) }).
// render fills box; ui is the small kit below, so a plugin needs none of the app's own variables.
const CARD_KINDS = [];
const fileExt = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]{1,8})$/) || [])[1] || '';
const cardKindOf = (item) => CARD_KINDS.find((k) => k.exts.includes(fileExt(item.file)));
const NOT_FILE_CARD = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'glb', 'gltf'];   // pictures and models have their own cards
const sizeText = (n) => (!Number.isFinite(n) ? '' : n < 1024 ? n + ' bytes' : n < 1048576 ? Math.round(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB');
async function openInProgram(item) {   // the file's own program on your PC (programs and scripts are never started: main/files.js)
  const r = await window.api.openFile(state.pid, 'asset', item.file);
  if (r) hint(/^Blocked/.test(r) ? r : 'Could not open ' + itemName(item) + ': ' + r);
}
function fileActions(item) {
  const r = el('div', 'fileacts');
  // icons where the meaning is clear, with hover tips; "Convert to MP4" keeps its words (stage 10c, agreed with the maintainer)
  const o = el('button', 'ib'), s = el('button', 'ib'); o.type = 'button'; s.type = 'button';
  o.innerHTML = icon('external-link', 16); o.title = 'Open in its program'; o.setAttribute('aria-label', 'Open in its program'); o.addEventListener('click', () => openInProgram(item));
  s.innerHTML = icon('folder-open', 16); s.title = 'Show in folder'; s.setAttribute('aria-label', 'Show in folder'); s.addEventListener('click', () => window.api.showInFolder(state.pid, 'asset', item.file));
  r.append(o, s);
  if (CONVERT_FROM.includes(fileExt(item.file))) {
    const c = el('button', 'convertbtn'); c.type = 'button'; c.dataset.convert = state.pid + '|' + item.file; c.title = 'Makes an MP4 copy beside it that the app can play (the original is kept)';
    c.addEventListener('click', () => (converting && converting.key === c.dataset.convert ? window.api.convertCancel() : convertToMp4(item)));
    const prog = el('div', 'convprog hidden'); prog.dataset.convertProg = c.dataset.convert;
    r.append(c); setTimeout(() => { if (r.isConnected && !prog.isConnected) r.after(prog); paintConverting(); }, 0); paintConverting();
  }
  return r;
}
// ----- Convert to MP4 (media stage 4): videos the app cannot play, converted by the app with FFmpeg from Doughnut Tools -----
// (main/convert.js). The MP4 goes beside the original, which is kept; a card can then switch to it.
const CONVERT_FROM = ['mov', 'avi', 'wmv', 'flv', 'mpg', 'mpeg', 'ogv', '3gp', 'm2ts', 'mts', 'vob', 'mp4', 'm4v', 'mkv', 'webm'];   // the last four only when one fails to play
let converting = null;   // { key: "project|file", pct }
// a real bar while converting (stage 10c): the percentage, the time left once it has run 10 s (NN/g response times), and Stop
function paintConverting() {
  document.querySelectorAll('button[data-convert]').forEach((b) => {
    const on = converting && converting.key === b.dataset.convert; b.classList.toggle('hidden', !!on);
    if (!b.firstChild) { b.innerHTML = icon('film', 14); b.append('Convert to MP4'); }
  });
  document.querySelectorAll('.convprog[data-convert-prog]').forEach((p) => {
    const on = converting && converting.key === p.dataset.convertProg; p.classList.toggle('hidden', !on); if (!on) return;
    if (!p.firstChild) {
      const top = el('div', 'cprow'), stop = el('button', 'ib'); stop.type = 'button'; stop.innerHTML = icon('x', 14); stop.title = 'Stop converting'; stop.setAttribute('aria-label', 'Stop converting');
      stop.addEventListener('click', () => window.api.convertCancel()); top.append(el('span', '', 'Converting to MP4…'), stop);
      const bar = el('div', 'cpbar'); bar.append(el('i')); p.append(top, bar, el('div', 'cprow cpnums'));
      p.setAttribute('role', 'progressbar'); p.setAttribute('aria-label', 'Converting to MP4');
    }
    const pct = Math.max(0, Math.min(100, Math.round(converting.pct || 0))), ran = Date.now() - (converting.at || Date.now());
    p.querySelector('.cpbar i').style.width = pct + '%'; p.setAttribute('aria-valuenow', String(pct));
    const left = pct > 0 && ran > 10000 ? Math.round(ran / pct * (100 - pct) / 1000) : null;
    p.querySelector('.cpnums').replaceChildren(el('span', '', pct + '%'), el('span', '', left == null ? '' : left < 60 ? `about ${left} s left` : `about ${Math.round(left / 60)} min left`));
  });
}
window.api.onConvertProgress((p) => { if (converting && converting.key === p.pid + '|' + p.name) { converting.pct = p.pct; paintConverting(); } });
async function convertToMp4(item) {
  if (converting) { hint('Another video is being converted. Try again when it has finished.'); return; }
  const pid = state.pid, found = await window.api.ffmpegFind();
  if (!found.path) { ffmpegMissing(found.home); return; }
  converting = { key: pid + '|' + item.file, pct: 0, at: Date.now() }; paintConverting(); status('Converting ' + itemName(item) + ' to MP4…');
  const r = await window.api.convertVideo(pid, item.file).catch((e) => ({ error: e.message }));
  converting = null; paintConverting();
  if (r.missing) { ffmpegMissing(r.home); return; }
  if (r.cancelled) { status('Conversion stopped'); return; }
  if (r.error) { problem('Could not convert to MP4', r.error); return; }
  await loadNotes(pid); refreshProjects().then(() => renderLeft()).catch(() => {});
  const label = r.file.replace(/^\d+-/, '');
  if (state.pid === pid && state.board && state.board.items.includes(item)) undoToast(label + ' is ready, beside the original.', () => { item.file = r.file; save(); renderBoard(); status('The card now shows ' + label); }, 'Use it on this card');
  else status(label + ' is ready, beside the original');
}
async function ffmpegMissing(home) {
  const request = ['Please install FFmpeg for Windows for Doughnut Workspace, so the app can convert videos to MP4.',
    `- Put it in this folder only: ${home} (so that ffmpeg.exe ends up in it, or in a "bin" folder inside it). Do not install it anywhere else, do not use winget or another installer, and do not change PATH or any other Windows setting.`,
    '- Use a Windows build linked from FFmpeg\'s official download page, https://ffmpeg.org/download.html, and one that includes the libx264 encoder (a "full" or "essentials" build).',
    '- Tell me which licence the build is under (FFmpeg builds are GPL or LGPL).',
    '- When it is in place, run ffmpeg.exe -version from there and tell me the version.'].join('\n');
  const c = await choiceBox('FFmpeg is needed', `To convert videos, the app uses FFmpeg, a free, open-source program. It is not installed yet. It goes in Doughnut Tools, next to your workspace:\n\n${home}\n\nCopy the request, paste it into an agent tab, and the agent installs it there. Then press Convert to MP4 again.`, ['Copy the request']);
  if (c === 0) { await window.api.clipboardWrite(request); status('Copied: paste it into an agent tab'); }
}
const CARD_UI = Object.freeze({ el, name: (item) => itemName(item), ext: (item) => fileExt(item.file), actions: (item) => fileActions(item),
  url: (item) => state.assetsUrl + assetPath(item.file) + assetQ(item.file),
  bytes: (item) => fetch('dwa://asset/' + encodeURIComponent(state.pid) + '/' + assetPath(item.file)).then((r) => { if (!r.ok) throw new Error('could not read the file'); return r.arrayBuffer(); }),   // sound and fonts only (the app's own asset address)
  colour: (name) => getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim(), openPdf: (item) => window.api.openPdf(state.pid, item.file).then((r) => { if (r && r.error) hint(r.error); }),
  preview: (item) => window.api.previewGet(state.pid, item.file, true).then((r) => (r && r.url) || null, () => null),   // a picture of a PDF's first page, or null
  text: (item, max) => window.api.assetText(state.pid, item.file, max),   // the start of a text file: { text, size, cut } or { binary }
  highlight: (text, lang) => highlightCode(String(text), String(lang || '')),   // coloured HTML, escaped (12b-code.js)
  openBig: (item) => { if (typeof item.onBig === 'function') { item.onBig(); return; } if (!lb.classList.contains('hidden')) return; if (item.id && state.board && state.board.items.includes(item)) openBoardViewer(item.id); else if ($('#pDoc').contains(document.activeElement) || state.pageId) openPageViewer(item.file); },
  status: (t) => status(t), hint: (t) => hint(t) });
function addCardKind(k, from) {
  if (!k || !/^[a-z0-9-]{1,30}$/.test(k.id || '')) throw new Error('a card kind needs an "id" (small letters, numbers and dashes)');
  if (CARD_KINDS.some((x) => x.id === k.id)) throw new Error(`a card kind called "${k.id}" is already there`);
  if (typeof k.name !== 'string' || typeof k.render !== 'function' || !Array.isArray(k.exts) || !k.exts.length) throw new Error(`the card kind "${k.id}" needs a "name", file endings ("exts") and "render"`);
  const exts = k.exts.map((x) => String(x).toLowerCase().replace(/^\./, ''));
  const bad = exts.find((x) => !/^[a-z0-9]{1,8}$/.test(x) || NOT_FILE_CARD.includes(x) || CARD_KINDS.some((o) => o.exts.includes(x)));
  if (bad) throw new Error(`the card kind "${k.id}" cannot take ".${bad}" (pictures and models have their own cards, and each file ending has one kind)`);
  CARD_KINDS.push({ id: k.id, name: k.name, exts, render: k.render, height: typeof k.height === 'function' ? k.height : null, from });
  pluginAdded(from, 'card', k.id); if (state.board) renderBoard();
}
function removeCardKinds(pid, ids) { ids.forEach((id) => { const i = CARD_KINDS.findIndex((x) => x.id === id && x.from === pid); if (i >= 0) CARD_KINDS.splice(i, 1); }); if (state.board) renderBoard(); }
DOORWAYS.card = { prop: 'cards', make: (pid) => Object.freeze({ add: (k) => addCardKind(k, pid) }), live: true, off: removeCardKinds };
// A file drawn into box by its card kind (the Media plugin's players), or the plain card: used by board cards and pages.
function drawFile(item, box) {
  const k = cardKindOf(item);
  if (k) { try { k.render(item, box, CARD_UI); return; } catch (err) { errors.push(`Card kind ${k.id}: ${err.message}`); box.replaceChildren(); } }
  fileCard(item, box);
}
function fileCard(item, box) {   // the plain card every file gets
  const ext = fileExt(item.file), top = el('div', 'filehead');
  const ico = el('span', 'fileico ' + fileKindClass(item.file)); ico.innerHTML = icon(fileKindIcon(item.file), 20); ico.title = ext ? '.' + ext + ' file' : 'File';
  const meta = el('div', 'filemeta'); meta.append(el('div', 'cname', itemName(item)), el('div', 'filesub', ext ? '.' + ext + ' file' : 'File'));
  top.append(ico, meta); box.append(top, fileActions(item));
  const pid = state.pid;
  window.api.assetInfo(pid, item.file).then((info) => {
    if (!info) return;
    if (info.missing) { box.replaceChildren(missingBox(item.file, pid)); return; }
    if (info.size != null) meta.lastChild.textContent += ' · ' + sizeText(info.size);
  }).catch(() => {});
}

// ----- the text side (main/files.js): a file's notes, "<file>.md" beside it in assets, shown on the card's back -----
const notesState = { pid: null, set: new Set() };   // the files of the open project that have notes
async function loadNotes(pid) {
  if (!pid) return;
  loadVersions(pid);   // version groups live in assets too (06e-version-cards.js)
  let list = []; try { list = await window.api.notesList(pid); } catch { return; }
  const next = new Set(list), same = notesState.pid === pid && next.size === notesState.set.size && [...next].every((x) => notesState.set.has(x));
  notesState.pid = pid; notesState.set = next;
  if (!same && state.board && state.pid === pid) renderBoard();
}
const hasNotes = (file) => notesState.pid === state.pid && notesState.set.has(file);
const NOTES_TEMPLATE = (name) => `# ${name}\n\nDescription:\n\nSource and licence:\n`;
// The notes editor: a pop-up with the whole notes file. Saving an empty one removes it (to the Recycle Bin).
async function editNotes(pid, file, name) {
  let text = null; try { text = await window.api.assetNotes(pid, file); } catch (err) { return problemToast('Could not read the notes', err.message); }
  const d = $('#dlg'); if (d.open) return; d.replaceChildren(); d.style.width = 'min(720px, 94vw)';
  const f = el('form'); f.method = 'dialog';
  const ta = el('textarea', 'notesedit'); ta.rows = 16; ta.value = text == null ? NOTES_TEMPLATE(name) : text; ta.spellcheck = true;
  f.append(el('h2', '', 'Notes: ' + name), el('p', 'tnote', 'What it is, where it came from, its licence and credit. Agents read these notes too. Saved as ' + file.split('/').pop() + '.md beside the file.'), ta);
  const row = el('div', 'row'), cancel = el('button', '', 'Cancel'), save = el('button', 'primary', 'Save'); cancel.type = 'button'; save.type = 'submit';
  row.append(save, cancel); f.append(row); d.append(f);
  const done = () => { if (d.open) d.close(); d.style.width = ''; };
  cancel.addEventListener('click', done);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await window.api.saveAssetNotes(pid, file, ta.value.trim() === NOTES_TEMPLATE(name).trim() ? '' : ta.value); } catch (err) { return problem('Could not save the notes', err.message); }
    done(); status('Notes saved for ' + name); await loadNotes(pid); if (state.board) renderBoard();
  });
  d.showModal(); ta.focus();
}
// ----- the "file-action" doorway (feature area: Voice's Transcribe) -----
// d.files.addAction({ id, label, icon, kinds, run(file) }): an action for a project's files, in a card's "…" menu, the Files tab's
// right-click menu and the information side. kinds: the file kinds it is for (FILE_KINDS' words in 07-home-left.js: 'sound', 'video', 'image'…);
// leave it out for every kind. file: { project, name (as stored), title (its name to show), path (on this PC), kind,
// notes: { read(), write(text) } (its text side, which agents read too), show(text) (the status line), ask(title, text, ok),
// working(text) (a moving bar and the seconds so far in the status bar, for a long wait; returns done()) }.
const FILE_ACTIONS = [];
function fileActionsFor(pid, file) {
  const kind = (fileKind(file) || [''])[0];
  return FILE_ACTIONS.filter((a) => !a.kinds || a.kinds.includes(kind)).map((a) => [a.label, () => {
    const f = Object.freeze({ project: pid, name: file, title: file.replace(/^\d+-/, ''), path: assetFullPath(pid, file), kind,
      show: (text) => status(String(text || '')), working: (text) => statusBusy(String(text || '')), ask: (title, text, ok) => confirmBox(String(title), String(text), String(ok || 'OK')),   // a line in the status bar; a yes-or-no question
      notes: Object.freeze({ read: () => window.api.assetNotes(pid, file), write: async (text) => { await window.api.saveAssetNotes(pid, file, String(text || '')); await loadNotes(pid); if (state.board && state.pid === pid) renderBoard(); } }) });
    Promise.resolve().then(() => a.run(f)).catch((err) => problem(`${a.label}: that did not work`, String((err && err.message) || err)));
  }, false, '', a.icon]);
}
const fileActionButtons = (pid, file, close) => fileActionsFor(pid, file).map(([label, fn, , , ic]) => { const b = el('button', ''); b.type = 'button'; if (ic) b.innerHTML = icon(ic, 14); b.append(label); b.addEventListener('click', () => { if (close) close(); fn(); }); return b; });
DOORWAYS['file-action'] = { prop: 'files', live: true,
  off: (pid) => { for (let i = FILE_ACTIONS.length - 1; i >= 0; i--) if (FILE_ACTIONS[i].pid === pid) FILE_ACTIONS.splice(i, 1); },
  make: (pid) => Object.freeze({ addAction(a) {
    if (!a || typeof a.id !== 'string' || typeof a.label !== 'string' || !a.label.trim() || typeof a.run !== 'function') throw new Error('a file action needs an id, a label and a run function');
    FILE_ACTIONS.push({ pid, id: a.id, label: a.label.trim().slice(0, 40), icon: typeof a.icon === 'string' && ICON_PARTS[a.icon] ? a.icon : '', kinds: Array.isArray(a.kinds) ? a.kinds.map(String) : null, run: a.run });
    pluginAdded(pid, 'file-action', a.label.trim());
  } }) };
// Flip a card to its information side and back (infoBox in 06e-version-cards.js: notes, group, made from, used in).
// The "i" side slides up over the card at the card's own size and scrolls inside when long (stage 10c, the maintainer's note: the card
// grew and pushed the column down). Short cards get room for at least a few lines.
async function flipCard(c, item, file = item.file) {
  if (!c.classList.contains('flipover')) {
    c.style.minHeight = Math.max(c.offsetHeight, 220) + 'px'; c.classList.add('flipover');   // a short card grows a little so a few lines fit; a tall one keeps its size
    const back = el('div', 'cardback'), bar = el('div', 'cardbackbar'), x = el('button', 'ib'); x.type = 'button'; x.innerHTML = icon('x', 14); x.title = 'Back to the front'; x.setAttribute('aria-label', 'Back to the front');
    x.addEventListener('click', () => flipCard(c, item, file)); bar.append(x); back.append(bar);   // the box below names itself ("Information")
    [...c.children].forEach((x) => { x.inert = true; });   // the front, under the "i" side, is out of reach of Tab (step 18)
    c.append(back); back.append(await infoBox(file));   // no "Front" button since stage 10d: the × at the top does it
    x.focus();
  } else {
    // slides back down before it goes (a regression test: it eased in but vanished at once); the card keeps its size until then
    const back = c.querySelector('.cardback'), done = () => { if (!back.isConnected) return; back.remove(); c.classList.remove('flipover'); c.style.minHeight = ''; [...c.children].forEach((x) => { x.inert = false; }); };
    if (!back || back.classList.contains('leaving')) return back ? undefined : (c.classList.remove('flipover'), c.style.minHeight = '');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    back.classList.add('leaving'); back.addEventListener('animationend', done, { once: true }); setTimeout(done, 400);   // in case the end is missed
  }
}

function card(item) {
  const c = el('article', 'card'); c.dataset.id = item.id;
  if (item.type === 'image') {
    const img = new Image(); img.alt = item.file; img.className = 'zoom'; img.title = 'Click to view full size'; img.draggable = false;   // cards move by their grip only
    if (item.w && item.h) { img.width = item.w; img.height = item.h; }
    img.addEventListener('load', () => { if (!item.w) { item.w = img.naturalWidth; item.h = img.naturalHeight; saveSoon(); } });
    img.addEventListener('click', () => openBoardViewer(item.id));
    img.src = state.assetsUrl + encodeURIComponent(item.file) + assetQ(item.file);
    const iw = el('div', 'imgwrap'); iw.append(img, el('div', 'cname', itemName(item))); c.append(iw);
  } else if (item.type === 'model') {
    const b = el('button', 'modelcard'); b.title = 'Click to open in 3D';
    b.append(el('span', 'm3icon', '3D'), el('span', 'm3name', itemName(item)), el('span', 'm3hint', 'Click to view'));
    let missing = false; const pid = state.pid;
    b.addEventListener('click', () => (missing ? relinkAsset(pid, item.file) : openBoardViewer(item.id))); c.append(b);
    window.api.assetInfo(pid, item.file).then((info) => {
      if (info && info.missing) { missing = true; b.classList.add('missing'); b.querySelector('.m3hint').textContent = 'Missing file. Click to find it'; b.title = missingTip; return; }
      modelPreview(pid, item.file).then((url) => {   // a picture of the model in place of the "3D" label
        if (!url || !b.isConnected) return;
        const img = new Image(); img.alt = ''; img.src = url; img.className = 'm3pic'; b.querySelector('.m3icon').replaceWith(img); b.classList.add('pic');
      });
    }).catch(() => {});
  } else if (item.type === 'file') {
    const box = el('div', 'filewrap'); drawFile(item, box); c.append(box);
  } else if (item.type === 'versions') {
    versionsCard(c, item);   // a version group (06e-version-cards.js)
  } else if (item.type === 'link') {
    if (item.thumb) { const img = new Image(); img.alt = ''; img.src = item.thumb; c.append(img); }
    const b = el('button', 'linkbtn', item.title || item.url); b.addEventListener('click', () => window.api.openUrl(item.url));
    let host = item.url; try { host = new URL(item.url).hostname; } catch {}
    c.append(b, el('div', 'meta', host));
  } else {
    const n = el('div', 'note' + (state.openNotes.has(item.id) ? '' : ' clamp'), item.text); n.contentEditable = 'true'; n.spellcheck = true;
    n.addEventListener('focus', () => n.classList.remove('clamp'));
    n.addEventListener('blur', () => {
      const t = n.innerText.trim();
      if (!t && !item.text) { state.board.items = state.board.items.filter((i) => i !== item); save(); renderBoard(); return; }
      if (/^https?:\/\/\S+$/i.test(t)) return noteToLink(item, t);
      if (t !== item.text) { item.text = t; item.edited = Date.now(); save(); }
      if (!state.openNotes.has(item.id)) n.classList.add('clamp');
    });
    const more = el('button', 'morebtn hidden', state.openNotes.has(item.id) ? 'Show less' : 'Show more');   // a redrawn board keeps an unfolded note's button right (a regression test 2026-11-12)
    more.addEventListener('click', () => {
      if (state.openNotes.has(item.id)) state.openNotes.delete(item.id); else state.openNotes.add(item.id);
      const open = state.openNotes.has(item.id); n.classList.toggle('clamp', !open); more.textContent = open ? 'Show less' : 'Show more';
    });
    c.append(n, more);
  }
  const foot = el('div', 'foot');
  if (item.tags.length) {
    const tr = el('div', 'tagrow');
    item.tags.forEach((t) => { const b = el('button', 'tagbtn', '#' + t); b.addEventListener('click', () => { state.tags = [t]; renderBoard(); }); tr.append(b); });
    foot.append(tr);
  }
  const mr = el('div', 'metarow');
  const when = el('span', 'when', dateText(item.edited)); when.title = fullDate(item.edited);
  // One card menu (step 18c, the maintainer's walkthrough: right-click had no Delete): "…" and right-click show the same list, Move
  // to…, the file's own actions, version groups, handing it to an agent, and Delete last
  const cardMenu = () => [...(state.view === 'board' ? moveToMenu(item) : []),
    ...(item.file && item.type !== 'image' ? [['Open in its program', () => openInProgram(item)], ['Show in folder', () => window.api.showInFolder(state.pid, 'asset', item.file)]] : []),
    ...(item.file ? fileActionsFor(state.pid, item.file) : []),
    ...(STACKABLE.includes(item.type) && item.file || item.type === 'versions' ? versionMenu(item) : []),
    ...sendMenu(cardPaths(item), state.board ? `a card on the board "${state.board.title || state.bid}"` : ''),
    ['Delete card', () => deleteItem(item), true]];
  const more = el('button', 'ib cardmore'); more.type = 'button'; more.title = 'More: Move to…, Delete, and more (also on right-click)'; more.setAttribute('aria-label', 'More');
  more.innerHTML = icon('ellipsis', 16);
  more.addEventListener('click', (e) => { e.stopPropagation(); const r = more.getBoundingClientRect(); showCtx(Math.max(8, r.right - 240), r.bottom + 4, cardMenu()); });
  mr.append(when);
  const infoFile = item.file && ['image', 'model', 'file'].includes(item.type) ? item.file : item.type === 'versions' && groupById(item.group) ? (groupById(item.group).list[versionOn(item, groupById(item.group))] || {}).file : null;
  if (infoFile) mr.append(infoButton(infoFile, () => flipCard(c, item, infoFile)));   // the information side (06e-version-cards.js; it was "Notes" until step 5)
  mr.append(more); foot.append(mr); c.append(foot); addGrip(c, item);
  c.addEventListener('contextmenu', (e) => {   // the same menu as "…" (version groups: 06e-version-cards.js; to an agent: 10f-send-files.js)
    if (e.target.closest('[contenteditable="true"], input, textarea')) return;
    e.preventDefault(); showCtx(e.clientX, e.clientY, cardMenu());
  });
  return c;
}

function visibleItems() {
  if (!state.board) return [];
  return state.board.items.filter((i) => {
    if (state.tags.length && !state.tags.every((t) => i.tags.includes(t))) return false;
    if (!state.query) return true;
    return [i.text, i.title, i.url, i.file, ...i.tags].filter(Boolean).join(' ').toLowerCase().includes(state.query);
  });
}

const cardW = () => Number(state.settings.cardW) || ({ s: 180, m: 240, l: 340 })[state.settings.cardSize] || 240;
let lastCols = 0;
const colW = () => Math.max(100, Math.min(cardW(), $('#content').offsetWidth - 56));
function colCount() { const w = $('#content').offsetWidth - 56; return Math.max(1, Math.floor((w + 12) / (cardW() + 12))); }
function estHeight(i, w) {
  if (i.type === 'image') return w * ((i.h && i.w) ? i.h / i.w : 0.75) + 50;
  if (i.type === 'model') return w * 0.75 + 50;
  if (i.type === 'versions') return w * 0.75 + 95;
  if (i.type === 'link') return (i.thumb ? w * 0.5625 : 0) + 120;
  if (i.type === 'file') { const k = cardKindOf(i); try { if (k && k.height) return k.height(w) + 50; } catch { /* the plain card's height */ } return 150; }
  const lines = (i.text || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / Math.max(10, w / 7.5))), 0);
  return 24 + 21 * Math.min(8, lines) + 60;
}
// A short wait first: a video going full screen resizes the window before it counts as full screen, and a redraw then
// would remove that video (a regression test, 2026-10-21); after the wait, full screen is known and the board is left alone.
let resizeT = 0;
new ResizeObserver(() => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (!state.board || state.view !== 'board' || $('#boardView').classList.contains('hidden') || document.fullscreenElement) return;
    const g = document.querySelector('#content .grid'); if (g) g.style.setProperty('--cw', colW() + 'px');
    if (colCount() !== lastCols && !$('#content').contains(document.activeElement)) renderBoard();
  }, 250);
}).observe($('#content'));

function orderedItems() { const it = visibleItems(); return state.view === 'board' ? boardOrder(it, state.board) : it.sort((a, b) => b.edited - a.edited); }


// ----- tags: one Filter button with a searchable panel, so a board with many tags stays tidy -----
let tagPop = null;
function tagCounts() { const c = {}; (state.board ? state.board.items : []).forEach((i) => i.tags.forEach((t) => { c[t] = (c[t] || 0) + 1; })); return c; }
function closeTagPop() { if (tagPop) { tagPop.remove(); tagPop = null; document.removeEventListener('mousedown', tagPopOutside, true); document.removeEventListener('keydown', tagPopKey, true); } }
const tagPopOutside = (e) => { if (tagPop && !tagPop.contains(e.target) && !e.target.closest('.tagfilter')) closeTagPop(); };
const tagPopKey = (e) => { if (e.key === 'Escape') { closeTagPop(); } };
function setTags(list) { state.tags = list; renderBoard(); }
function drawTagList(listBox, q) {
  listBox.replaceChildren();
  const counts = tagCounts(); const names = Object.keys(counts).filter((t) => t.includes(q.toLowerCase())).sort((a, b) => (counts[b] - counts[a]) || a.localeCompare(b));
  if (!names.length) { listBox.append(el('div', 'tagnone', 'No tags match')); return; }
  names.forEach((t) => {
    const row = el('label', 'tagopt'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = state.tags.includes(t);
    cb.addEventListener('change', () => { setTags(cb.checked ? [...state.tags, t] : state.tags.filter((x) => x !== t)); if (tagPop) { const b = tagPop.querySelector('.tagclear'); if (b) b.disabled = !state.tags.length; } });
    row.append(cb, el('span', 'tagname', '#' + t), el('span', 'tagcount', String(counts[t]))); listBox.append(row);
  });
}
function openTagPop(anchor) {
  closeTagPop();
  const pop = el('div', 'tagpop'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Filter by tag');
  const q = el('input'); q.type = 'search'; q.placeholder = 'Search tags'; q.setAttribute('aria-label', 'Search tags');
  const listBox = el('div', 'taglist');
  const foot = el('div', 'tagfoot'); const clear = el('button', 'tagclear', 'Clear all'); clear.type = 'button'; clear.disabled = !state.tags.length;
  clear.addEventListener('click', () => { setTags([]); drawTagList(listBox, q.value); clear.disabled = true; });
  foot.append(el('span', 'tagnote', 'Items need every ticked tag'), clear);
  q.addEventListener('input', () => drawTagList(listBox, q.value));
  pop.append(q, listBox, foot); document.body.append(pop); tagPop = pop; drawTagList(listBox, '');
  const r = anchor.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px'; pop.style.top = (r.bottom + 6) + 'px';
  document.addEventListener('mousedown', tagPopOutside, true); document.addEventListener('keydown', tagPopKey, true); q.focus();
}
function renderTagBar() {
  const bar = $('#tags'); bar.replaceChildren();
  const counts = tagCounts(); const n = Object.keys(counts).length;
  state.tags = state.tags.filter((t) => counts[t]);   // a tag that no longer exists cannot stay selected
  // Sort and Filter sit on the board's bar (stage 10d): always in their place, dimmed with the reason when they cannot be
  // used here (the timeline is by date; no tags yet), so the bar never jumps about (the maintainer, 2026-11-16)
  if (state.board) bar.append(sortButton());
  if (!n) closeTagPop();
  const f = el('button', 'tagfilter iconword' + (state.tags.length ? ' on' : '')); f.type = 'button';
  f.innerHTML = icon('filter', 16) + '<span class="lbl">Filter</span>';
  f.setAttribute('aria-haspopup', 'dialog'); f.setAttribute('aria-expanded', tagPop ? 'true' : 'false');
  if (!n) { f.setAttribute('aria-disabled', 'true'); f.title = 'No tags on this board yet. Add #tags to cards to filter by them.'; }
  else f.title = state.tags.length ? 'Filtering by ' + state.tags.map((t) => '#' + t).join(', ') : 'Show only cards with these tags';
  if (state.tags.length) f.append(el('span', 'tagbadge', String(state.tags.length)));
  f.addEventListener('click', () => { if (!n) { hint(f.title); return; } if (tagPop) closeTagPop(); else openTagPop(f); renderTagBarState(); });
  bar.append(f);
  const sz = $('#sizeSeg'), tl = state.view !== 'board';   // card size: not in the timeline
  sz.classList.toggle('off', tl); sz.title = tl ? 'The timeline shows cards at one size' : 'Card size'; $('#sizeRange').disabled = tl;
  if (tagPop && !tagPop.isConnected) tagPop = null;
}
function renderTagBarState() { const f = document.querySelector('#tags .tagfilter'); if (f) f.setAttribute('aria-expanded', tagPop ? 'true' : 'false'); }

let boardView = '';   // which board and view the board area shows, so a redraw of the same one keeps the scroll
function renderBoard() {
  $('#sizeRange').value = $('#sizeRange2').value = String(cardW());
  renderTagBar();
  // Redrawing the same board keeps your place (a regression test 2026-11-06: stepping a version or turning a card over jumped to
  // the top, because emptying the box first resets its scroll); another board or view starts at the top.
  const box = $('#content'), view = [state.pid, state.bid, state.view].join('|'), top = view === boardView ? box.scrollTop : 0;
  boardView = view; box.replaceChildren();
  requestAnimationFrame(() => { if (boardView === view) box.scrollTop = top; });
  const items = visibleItems();
  if (!items.length) { box.append(el('div', 'empty', state.board.items.length ? 'No items match this filter.' : 'Nothing here yet. Use + Add, type a note or paste a link above, paste an image (Ctrl+V), or drop images, 3D models or text files anywhere in this window.')); return; }
  if (state.view === 'board') {
    const n = colCount(); lastCols = n;
    const cw = colW();
    const grid = el('div', 'grid'); grid.style.setProperty('--cw', cw + 'px'); const cols = [];
    for (let k = 0; k < n; k++) { const c = el('div', 'gcol'); grid.append(c); cols.push({ c, h: 0 }); }
    boardOrder(items, state.board).forEach((i) => {   // the board's sort (06b-board-order.js), filling the shortest column
      let t = cols[0]; cols.forEach((k) => { if (k.h < t.h - 0.5) t = k; });
      t.c.append(card(i)); t.h += estHeight(i, cw) + 12;
    });
    box.append(grid);
  } else {
    const line = el('div', 'timeline'); let day = '';
    items.sort((a, b) => b.edited - a.edited).forEach((i) => {
      const label = dayHead(i.edited);
      if (label !== day) { day = label; line.append(el('h3', '', label)); }
      line.append(card(i));
    });
    box.append(line);
  }
  box.scrollTop = top;
  requestAnimationFrame(() => fitNotes(box));
}

function fitNotes(root) {
  root.querySelectorAll('.note').forEach((n) => {
    const more = n.nextElementSibling; if (!more || !more.classList.contains('morebtn')) return;
    const lh = parseFloat(getComputedStyle(n).lineHeight) || 21;
    const long = n.scrollHeight > lh * 8 + 24 + 4;
    more.classList.toggle('hidden', !long);
    if (!long) n.classList.remove('clamp');
  });
}
