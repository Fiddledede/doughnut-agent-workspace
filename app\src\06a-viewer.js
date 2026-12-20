// ---------- the viewer: one big view for pictures, 3D models, videos and sound, from boards and pages ----------
// Pictures zoom (scroll at the cursor, drag to move, double-click for fit or actual size, + / - / 0 keys); 3D models turn;
// videos and sound play; any other file shows its card. Prev / Next walk through the media of the board or page it was opened from, and Notes shows
// the file's text side beside it (06-cards.js). Every kind of media on a page opens, zooms and closes the same way.
const lb = $('#lightbox');
let vList = [], vIdx = 0, vPrev = null, vNotes = false;   // vList: [{ file, name }] in the order shown
const PIC = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i, MODEL = /\.(glb|gltf)$/i;
const viewKind = (file) => (PIC.test(file) ? 'image' : MODEL.test(file) ? 'model' : ((cardKindOf({ file }) || {}).id === 'video' ? 'video' : (cardKindOf({ file }) || {}).id === 'sound' ? 'sound' : (cardKindOf({ file }) || {}).id === 'code' ? 'code' : ''));
const viewable = (file) => !!viewKind(file);

// From a board: every picture, model, video and sound card in the order shown.
function openBoardViewer(id) {
  const items = orderedItems().filter((i) => i.file && viewable(i.file));
  openViewer(items.map((i) => ({ file: i.file, name: itemName(i), id: i.id })), Math.max(0, items.findIndex((i) => i.id === id)));
}
// From the Files tab: every file of that project shown in the tab, in its order (the maintainer: "clicking a file previews it").
// Files of another project open that project first, so the viewer, the cards and the notes all read the right folder.
async function openFilesViewer(pid, name) {
  if (pid !== state.pid) await openProject(pid);
  const rows = [...document.querySelectorAll('#left .tw[data-sel^="asset|"]')].filter((w) => !w.dataset.dir && w.dataset.sel.startsWith('asset|' + pid + '|'));
  const list = rows.map((w) => w.dataset.sel.slice(('asset|' + pid + '|').length)).map((f) => ({ file: f, name: shownName(f) }));
  if (!list.some((x) => x.file === name)) list.unshift({ file: name, name: shownName(name) });
  openViewer(list, list.findIndex((x) => x.file === name));
}
// From a page: its pictures, models and media boxes, top to bottom.
function openPageViewer(file) {
  const files = [...$('#pDoc').querySelectorAll('[data-file], .model3d[data-name], .mediabox[data-name]')].map((n) => n.dataset.file || n.dataset.name).filter(viewable);
  const list = [...new Set(files)].map((f) => ({ file: f, name: f.split('/').pop().replace(/^\d+-/, '') }));
  openViewer(list, Math.max(0, list.findIndex((x) => x.file === file)));
}
function openViewer(list, idx) {
  if (!list.length) return;
  vList = list; vIdx = idx; vPrev = document.activeElement; lb.classList.remove('hidden'); showViewer(); lb.focus();
  // the keyboard stays in the viewer (step 18: Tab walked the app hidden behind it); toasts and pop-ups stay reachable
  if (!vInert.length) vInert = [...document.body.children].filter((x) => x !== lb && !x.inert && x.tagName !== 'DIALOG' && x.tagName !== 'SCRIPT' && !['toasts', 'toast'].includes(x.id));
  vInert.forEach((x) => { x.inert = true; });
}
let vInert = [];
function closeViewer() {
  vInert.forEach((x) => { x.inert = false; }); vInert = [];
  lb.classList.add('hidden'); $('#lbStage').replaceChildren(); $('#lbNotes').replaceChildren();   // stops any video or sound
  if (vPrev && vPrev.focus) vPrev.focus();
}
const stepViewer = (dir) => { const n = vIdx + dir; if (n < 0 || n >= vList.length) return; vIdx = n; showViewer(); };

function showViewer() {
  const it = vList[vIdx], kind = viewKind(it.file), stage = $('#lbStage'); stage.replaceChildren(); stage.className = 'k-' + (kind || 'file');
  let hint = '';
  if (kind === 'image') {
    const img = new Image(); img.id = 'lbImg'; img.alt = it.name; img.draggable = false;
    img.src = state.assetsUrl + assetPath(it.file) + assetQ(it.file); stage.append(img); zoomable(img, stage);
    hint = 'scroll to zoom, drag to move, double-click for actual size';
  } else if (kind === 'model') {
    const m = el('span', 'model3d'); m.dataset.name = it.file; m.dataset.alt = ''; m.append(el('span', 'm3msg', 'Loading 3D model...'));
    stage.append(m); hydrateModels(stage); hint = 'drag to turn, scroll to zoom';
  } else if (kind === 'video') {
    const v = el('video'); v.controls = true; v.src = state.assetsUrl + assetPath(it.file) + assetQ(it.file); stage.append(v);
  } else {   // sound, and every other file: the same card as on boards and pages (a PDF's first page, a font's sample…)
    const box = el('div', 'filewrap lbfile'); drawFile({ type: 'file', file: it.file, big: true }, box); stage.append(box);   // big: a code card shows the whole file
  }
  // the name and where you are; how to zoom or turn is its hover tip (stage 10d)
  const cap = $('#lbCap'); cap.replaceChildren(el('b', '', it.name), el('small', '', vList.length > 1 ? `${vIdx + 1} of ${vList.length}` : '')); cap.title = hint ? hint[0].toUpperCase() + hint.slice(1) : '';
  $('#lbPrev').disabled = vIdx === 0; $('#lbNext').disabled = vIdx === vList.length - 1;
  const nb = $('#lbNotesBtn'); nb.classList.toggle('has', hasNotes(it.file)); nb.setAttribute('aria-pressed', String(vNotes));
  showViewerNotes();
}
// The text side, beside the media (the maintainer's design: "next to an opened image").
async function showViewerNotes() {
  const p = $('#lbNotes'); p.replaceChildren(); lb.classList.toggle('notes', vNotes); if (!vNotes) return;
  const it = vList[vIdx];
  const box = await infoBox(it.file, { close: closeViewer });   // notes, group, made from, used in (06e-version-cards.js)
  if (vList[vIdx] !== it || !vNotes) return;   // moved on meanwhile
  p.replaceChildren(box);
}

// Zoom and move a picture: scroll zooms around the cursor, drag moves it, double-click switches between fit and actual size.
function zoomable(img, stage) {
  let s = 1, x = 0, y = 0;
  const apply = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${s})`; img.classList.toggle('zoomed', s > 1.001); };
  const zoomAt = (ns, px, py) => {   // keep the point under the cursor where it is
    ns = Math.min(16, Math.max(1, ns)); const r = img.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    x += (px - cx) * (1 - ns / s); y += (py - cy) * (1 - ns / s); s = ns;
    if (s === 1) { x = 0; y = 0; }
    apply();
  };
  img.zoomBy = (f) => { const r = stage.getBoundingClientRect(); zoomAt(s * f, r.left + r.width / 2, r.top + r.height / 2); };
  img.zoomFit = () => { s = 1; x = 0; y = 0; apply(); };
  stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY); }, { passive: false });
  img.addEventListener('dblclick', (e) => {
    const fit = img.getBoundingClientRect().width / s, actual = img.naturalWidth / fit;
    zoomAt(s > 1.001 || actual <= 1 ? 1 : actual, e.clientX, e.clientY);
  });
  let drag = null;
  img.addEventListener('mousedown', (e) => { if (e.button !== 0 || s <= 1.001) return; e.preventDefault(); drag = { mx: e.clientX, my: e.clientY, x, y }; img.classList.add('dragging'); });
  window.addEventListener('mousemove', (e) => { if (!drag) return; x = drag.x + e.clientX - drag.mx; y = drag.y + e.clientY - drag.my; apply(); });
  window.addEventListener('mouseup', () => { drag = null; img.classList.remove('dragging'); });
  apply();
}

$('#lbClose').addEventListener('click', closeViewer);
$('#lbPrev').addEventListener('click', () => stepViewer(-1)); $('#lbNext').addEventListener('click', () => stepViewer(1));
$('#lbNotesBtn').addEventListener('click', () => { vNotes = !vNotes; $('#lbNotesBtn').setAttribute('aria-pressed', String(vNotes)); showViewerNotes(); });
$('#lbStage').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeViewer(); });
document.addEventListener('keydown', (e) => {
  if (lb.classList.contains('hidden') || $('#dlg').open) return;
  const img = $('#lbImg');
  if (e.key === 'Escape') { e.preventDefault(); closeViewer(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepViewer(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepViewer(1); }
  else if (img && (e.key === '+' || e.key === '=')) { e.preventDefault(); img.zoomBy(1.25); }
  else if (img && e.key === '-') { e.preventDefault(); img.zoomBy(1 / 1.25); }
  else if (img && e.key === '0') { e.preventDefault(); img.zoomFit(); }
});
