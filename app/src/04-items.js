// ---------- items ----------
function addItem(partial) {
  if (!state.board) return null;
  const now = Date.now();
  const tags = [...new Set([...state.tags, ...(partial.tags || [])])];
  const item = { id: uid(), created: now, edited: now, ...partial, tags };
  state.board.items.push(item); save(); renderBoard();
  return item;
}
function ytThumb(url) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg` : '';
}
async function addLink(url, tags) {
  const item = addItem({ type: 'link', url, title: url, thumb: ytThumb(url), tags });
  if (item) await fillLink(item);
}
// A note holding nothing but a web address becomes a link card, the same as pasting it into the quick box.
function noteToLink(item, url) {
  item.type = 'link'; item.url = url; item.title = url; item.thumb = ytThumb(url); delete item.text; item.edited = Date.now();
  save(); renderBoard(); fillLink(item);
}
async function fillLink(item) {
  const url = item.url;
  status('Fetching link details...');
  const meta = await window.api.fetchMeta(url);
  if (meta.title) item.title = meta.title;
  if (!item.thumb && meta.image) item.thumb = meta.image;
  save(); renderBoard(); status(meta.title ? 'Link added' : 'Link added (no title found)');
}
// ----- 3D models dropped in: a .glb is one file; a .gltf has to arrive together with the .bin and texture files it points to -----
async function missingGltfParts(f, have) {
  try {
    const j = JSON.parse(await f.text());
    const uris = [...(j.buffers || []), ...(j.images || [])].map((x) => x && x.uri).filter((u) => u && !/^data:/i.test(u));
    return uris.map((u) => decodeURIComponent(u.split('?')[0]).split('/').pop()).filter((n) => !have.has(n.toLowerCase()));
  } catch { return ['(this .gltf file could not be read)']; }
}
async function prepareModels(files) {
  const out = { models: [], rest: [], problems: [] };
  const gltf = files.filter((f) => /\.gltf$/i.test(f.name));
  for (const f of files.filter((x) => /\.glb$/i.test(x.name))) {
    const file = await window.api.saveAsset(state.pid, f.name, await f.arrayBuffer());
    out.models.push({ file, label: f.name.replace(/\.[^.]+$/, '') });
  }
  if (gltf.length > 1) { out.problems.push('Drop one .gltf model at a time, together with its .bin and texture files.'); return out; }
  if (gltf.length === 1) {
    const g = gltf[0], parts = files.filter((f) => !/\.(glb|gltf)$/i.test(f.name));   // everything else in the drop belongs to the model
    const missing = await missingGltfParts(g, new Set(parts.map((f) => f.name.toLowerCase())));
    if (missing.length) out.problems.push(`${g.name} also needs: ${missing.join(', ')}. Drop them together with the .gltf, in one go, and nothing is added until they are all there.`);
    else {
      const all = [g, ...parts], payload = [];
      for (const f of all) payload.push({ name: f.name, buffer: await f.arrayBuffer() });
      const folder = await window.api.saveAssetGroup(state.pid, g.name, payload);
      out.models.push({ file: folder + '/' + g.name, label: g.name.replace(/\.[^.]+$/, '') });
    }
    return out;
  }
  out.rest = files.filter((f) => !/\.glb$/i.test(f.name));
  return out;
}
const assetPath = (file) => file.split('/').map(encodeURIComponent).join('/');

// Text dropped on a board (a .txt file, or text selected in another program) becomes a note card.
// Very long text asks first: a whole document is easier to read as a page.
const LONG_TEXT = 10000;
async function addTextCard(text, name) {
  text = String(text || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  if (!text.trim()) { hint((name ? name + ' is' : 'That text is') + ' empty, so there is nothing to add.'); return; }
  if (text.length > LONG_TEXT) {
    const c = await choiceBox('This is long', `${name || 'This text'} has ${fmtNum(text.length)} characters, which is a lot for a card. Make it a page in this project instead?`, ['Card anyway', 'Make a page']);
    if (c === null) return;
    if (c === 1) {
      const title = (name || 'Dropped text').replace(/\.[^.]+$/, '');
      await window.api.createPage(state.pid, title, `# ${title}\n\n${text}\n`); await refreshProjects(); renderLeft();
      status('Saved as a page: ' + title); return;
    }
  }
  addItem({ type: 'note', text, tags: [] }); status('Text card added');
}
const isTextFile = (f) => /\.txt$/i.test(f.name || '') || f.type === 'text/plain';
// Pictures the app shows itself; any other file (video, sound, PDF, a .psd or .blend…) becomes a file card (06-cards.js).
const PICTURE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
async function addFileCard(f) {
  try {
    const where = window.api.pathOf(f);   // a file dropped from the PC is copied by its path, so a big video never passes through the screen
    const file = where ? await window.api.importAsset(state.pid, where) : await window.api.saveAsset(state.pid, f.name || 'file', await f.arrayBuffer());
    addItem({ type: 'file', file, tags: [] }); status(itemName({ type: 'file', file }) + ' added');
  } catch (err) { problem('Could not add ' + (f.name || 'the file'), err.message); }
}
async function addImages(files) {   // pictures, 3D models, text and any other files, from a drop, a paste or the + Add menu
  if (!state.board) return;   // e.g. Ctrl+V on the home screen: almost always a slip, so nothing happens and nothing is said
  const { models, rest, problems } = await prepareModels(files);
  for (const m of models) { addItem({ type: 'model', file: m.file, tags: [] }); status('3D model added'); }
  if (problems.length) problemToast('This model cannot be added yet', problems.join('\n\n'));
  files = rest;
  for (const f of files) {
    if (isTextFile(f)) { await addTextCard(await f.text(), f.name); continue; }
    if (!PICTURE.test(f.name || '') && !(f.type && /^image\/(png|jpeg|gif|webp|bmp|svg\+xml|avif)$/.test(f.type) && !f.name)) { await addFileCard(f); continue; }   // anything else: a file card
    const file = await window.api.saveAsset(state.pid, f.name || 'pasted.png', await f.arrayBuffer());
    let w, h; try { const bm = await createImageBitmap(f); w = bm.width; h = bm.height; bm.close(); } catch {}
    addItem({ type: 'image', file, w, h, tags: [] }); status('Image added');
  }
}

$('#quick').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  let text = e.target.value.trim(); if (!text) return;
  const tags = [...text.matchAll(/#([\w-]+)/g)].map((m) => m[1].toLowerCase());
  text = text.replace(/#[\w-]+/g, '').trim();
  if (/^https?:\/\/\S+$/i.test(text)) addLink(text, tags); else if (text) addItem({ type: 'note', text, tags });
  e.target.value = '';
});
$('#query').addEventListener('input', (e) => { state.query = e.target.value.toLowerCase(); renderBoard(); });
document.querySelectorAll('#viewSeg button').forEach((b) => b.addEventListener('click', () => {
  state.view = b.dataset.view;
  document.querySelectorAll('#viewSeg button').forEach((t) => { t.classList.toggle('active', t === b); t.setAttribute('aria-pressed', String(t === b)); });
  renderBoard();
}));
let sizeFrame = 0;
// card size: a slider on the bar, or in "…" when the bar is narrow (stage 10d); both stay in step
const onCardSize = (e) => {
  state.settings.cardW = Number(e.target.value); persistSettings(); ['#sizeRange', '#sizeRange2'].forEach((s) => { if ($(s) !== e.target) $(s).value = e.target.value; });
  if (!sizeFrame) sizeFrame = requestAnimationFrame(() => {
    sizeFrame = 0;
    const g = document.querySelector('#content .grid');
    if (g && state.view === 'board' && colCount() === lastCols) { g.style.setProperty('--cw', colW() + 'px'); fitNotes($('#content')); }   // same columns: just resize, no rebuild
    else renderBoard();
  });
};
$('#sizeRange').addEventListener('input', onCardSize); $('#sizeRange2').addEventListener('input', onCardSize);

document.addEventListener('paste', (e) => { if (state.pageId) return; const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); addImages(files); } });
document.addEventListener('dragover', (e) => { e.preventDefault(); if (state.board && !e.dataTransfer.types.includes(CARD_DRAG)) document.body.classList.add('dragging'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
// A file dragged from the Files tab: it is already in the project's assets, so the card or the page just points to it.
const ASSET_DRAG = 'application/x-doughnut-asset';
function dropAsset(a) {
  if (a.pid !== state.pid) return hint('Files can only be dragged onto boards and pages of their own project.');
  if (a.dir) return hint('A 3D model in a folder (.gltf with its parts) cannot be dragged yet. Add it with + Add > 3D model…');
  const type = /\.(glb|gltf)$/i.test(a.name) ? 'model' : PICTURE.test(a.name) ? 'image' : 'file', label = a.name.replace(/^\d+-/, '').replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
  if (state.pageId) {
    if (!state.editing) return hint('Switch the page to editing first, then drop the file in');
    insertPageMd(`![${label}](assets/${assetPath(a.name)})`);   // every kind shows on the page: picture, model, player or file card
    status(label + ' added to the page'); return;
  }
  if (!state.board) return;
  addItem({ type, file: a.name, tags: [] }); status(label + ' added');
}
document.addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('dragging');
  const inApp = dragInApp; dragInApp = false;   // dragend is skipped if the dragged thing was removed on drop
  const fromTab = e.dataTransfer.getData(ASSET_DRAG);
  if (fromTab) { try { dropAsset(JSON.parse(fromTab)); } catch { /* not ours after all */ } return; }
  if (inApp) return;   // a card or picture dragged inside the app is never added again as a new file (a regression test 2026-11-06: Windows hands over a copy of a dragged picture)
  if (state.pageId) { const pf = [...e.dataTransfer.files]; if (!pf.length) return; if (state.editing) addPageImages(pf); else hint('Switch the page to editing first, then drop the file in'); return; }
  if (!state.board) return;
  const files = [...e.dataTransfer.files];
  if (files.length) return addImages(files);
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').trim();
  if (/^https?:\/\/\S+$/i.test(url)) addLink(url, []);
  else if (url && !inApp) addTextCard(e.dataTransfer.getData('text/plain'), '');   // text selected in another program (not a tab dragged inside the app)
});
// Drags that start inside the app (session tabs, selected text) fire dragstart here; drags from other programs never do.
let dragInApp = false;
document.addEventListener('dragstart', () => { dragInApp = true; }, true);
document.addEventListener('dragend', () => { dragInApp = false; }, true);

// + Add menu
$('#addBtn').addEventListener('click', (e) => { e.stopPropagation(); closeCtx(); $('#boardMenu').classList.add('hidden'); $('#addMenu').classList.toggle('hidden'); });
// The + Add menu's chooser opens in the project's assets folder. A picture or model already there is used as it is;
// files from elsewhere go through addImages, like a drop.
const PICK_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif' };
async function pickAndAdd(kind) {
  closeBoardMenu(); if (!state.board) return;
  let picked; try { picked = await window.api.pickFiles(state.pid, kind); } catch (e) { problem('Could not open the file chooser', e.message); return; }
  const files = [];
  for (const p of picked) {
    if (kind === 'file') {   // + Add > File…: the background already copied it into assets (or it was there); the card follows its type
      const type = /\.(glb|gltf)$/i.test(p.asset) ? 'model' : PICTURE.test(p.asset) && !p.asset.includes('/') ? 'image' : 'file';
      addItem({ type, file: p.asset, tags: [] }); status(itemName({ type: 'file', file: p.asset }) + ' added'); continue;
    }
    if (p.asset && /\.(glb|gltf)$/i.test(p.asset)) { addItem({ type: 'model', file: p.asset, tags: [] }); status('3D model added'); continue; }
    if (p.asset && kind === 'model') continue;   // a .bin or texture already in assets belongs to a model that is there too
    const f = new File([p.data], p.name, { type: PICK_TYPES[(p.name.split('.').pop() || '').toLowerCase()] || '' });
    if (!p.asset || p.asset.includes('/')) { files.push(f); continue; }   // picture cards only show files at the top of assets, so one in a folder is copied up
    if (!f.type) { hint('Only images, GIFs, 3D models (.glb or .gltf) and text files (.txt) can be added'); continue; }
    let w, h; try { const bm = await createImageBitmap(f); w = bm.width; h = bm.height; bm.close(); } catch { /* size unknown */ }
    addItem({ type: 'image', file: p.asset, w, h, tags: [] }); status('Image added');
  }
  if (files.length) addImages(files);
}
$('#addImg').addEventListener('click', () => pickAndAdd('image'));
$('#addModel').addEventListener('click', () => pickAndAdd('model'));
$('#addFile').addEventListener('click', () => pickAndAdd('file'));
$('#addNote').addEventListener('click', () => {
  closeBoardMenu(); if (!state.board) return;
  const it = addItem({ type: 'note', text: '', tags: [] });
  requestAnimationFrame(() => { const n = document.querySelector(`.card[data-id="${it.id}"] .note`); if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); } });
});
$('#addLinkBtn').addEventListener('click', async () => {
  closeBoardMenu(); if (!state.board) return;
  const v = await ask('Add a link', [{ key: 'url', label: 'Web address (YouTube, articles, tutorials…)' }], 'Add');
  if (!v || !v.url) return;
  let u = v.url; if (!/^https?:\/\//i.test(u) && /\.\w{2,}/.test(u) && !/\s/.test(u)) u = 'https://' + u;
  if (/^https?:\/\/\S+$/i.test(u)) addLink(u, []); else hint('That does not look like a web address', 'Still not a web address. I\'m starting to think this is personal.');
});

