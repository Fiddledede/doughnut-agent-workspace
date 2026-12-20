// ---------- navigation ----------
async function refreshProjects() { state.projects = await window.api.listProjects(); if (state.fcache) Object.values(state.fcache).forEach((f) => { f.stale = true; }); if (typeof syncAgentRules === 'function') syncAgentRules(); }

async function goHome() { await leavePage(); commitDelete(); state.pid = null; state.bid = null; state.board = null; state.assetsUrl = ''; state.pageId = null; await refreshProjects(); render(); }

function openOnly(pid) { if (state.settings.accordion) state.open.clear(); state.open.add(pid); }
async function openProject(pid, bid) {
  await leavePage(); state.pageId = null; state.htmlId = null;
  state.pid = pid; state.assetsUrl = state.projects.find((p) => p.id === pid)?.assetsUrl || ''; openOnly(pid);
  if (bid) { await openBoard(bid); return; }
  commitDelete(); state.bid = null; state.board = null; render();
}

async function openBoard(bid) {
  await leavePage(); state.pageId = null;
  commitDelete(state.pid, bid);
  const r = await window.api.loadBoard(state.pid, bid);
  if (typeof state !== 'undefined') state.touched.delete(state.pid + '|board|' + bid);
  state.settings.last = { pid: state.pid, bid }; persistSettings();
  state.bid = bid; state.board = r.board; state.board.items = state.board.items || [];
  state.assetsUrl = r.assetsUrl; state.tags = []; state.query = ''; $('#query').value = '';
  render(); loadNotes(state.pid);
}

async function newProject() {
  const cats = [...new Set(state.projects.map((p) => p.category))];
  // the style: Standard (the app's theme) or Custom (an agent designs it with you after Create), with a line saying it can
  // change later (stage 10f: a choice of two, as in Project settings, in place of a link)
  let unique = false;
  const style = el('div', 'npfield'), opts = el('div', 'npstyle'); opts.setAttribute('role', 'radiogroup'); opts.setAttribute('aria-label', 'Style');
  const opt = (val, name, line) => {
    const b = el('button', 'npopt'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.style = val;
    const t = el('span'); t.append(el('b', '', name), el('span', '', line)); b.append(el('span', 'npdot'), t);
    b.addEventListener('click', () => { unique = val === 'custom'; opts.querySelectorAll('.npopt').forEach((x) => x.setAttribute('aria-checked', String(x === b))); });
    b.setAttribute('aria-checked', String(val === 'standard')); return b;
  };
  opts.append(opt('standard', 'Standard', 'Follows the app\'s theme.'), opt('custom', 'Custom', 'An agent helps you design one after Create.'));
  const later = el('div', 'nplater'); later.innerHTML = icon('info', 14); later.append('You can change this later in Project settings.');
  style.append(el('div', 'nplabel', 'Style'), opts, later);
  // the brief for agents, folded until wanted
  const brief = el('div', 'npfield'), fold = el('button', 'npfold'); fold.type = 'button'; fold.setAttribute('aria-expanded', 'false');
  fold.innerHTML = icon('chevron-right', 14); fold.append('Brief for agents', el('span', 'npopt-l', ' (optional)'));
  const ta = el('textarea'); ta.rows = 4; ta.maxLength = BRIEF_MAX_N; ta.placeholder = 'What this project is, its goal, how you want it worked on.'; ta.setAttribute('aria-label', 'Brief for agents');
  const bh = el('div', 'nphint', 'Every agent reads it before working here, added to your workspace brief. The first agent you open will also suggest a few tools for it.');
  ta.hidden = true; bh.hidden = true;
  fold.addEventListener('click', () => { const open = ta.hidden; ta.hidden = !open; bh.hidden = !open; fold.setAttribute('aria-expanded', String(open)); if (open) ta.focus(); });
  brief.append(fold, ta, bh);
  const code = await codeNewProject();   // "This project has code" and where it lives (step 17, 12i-code-projects.js)
  const v = await ask('New project', [
    { key: 'title', label: 'Name' },
    { key: 'description', label: 'Short description', multiline: true, rows: 2 },
    { key: 'category', label: 'Category', options: cats },
    { node: style }, { node: code.node }, { node: brief }
  ]);
  if (!v || !v.title) return;
  const id = await window.api.createProject(v.title, v.description, v.category || 'General');
  const b = ta.value.trim();
  if (b) await window.api.briefSave(id, { brief: b });   // the brief for agents (feature area)
  await code.apply(id);
  await refreshProjects(); await openProject(id);
  if (unique) designProjectStyle(id);
}
// A unique project style is designed with an agent (the maintainer, 2026-10-21): the chooser opens with the request written, to change or add to.
function designProjectStyle(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return;
  const prompt = (p.look ? `Let us change the style of the project ${p.title}. Its kit.css is in its folder.` : `Let us design a unique style for the project ${p.title}.`) +
    ' Read Guides/Page kit.md first, then ask me what I have in mind. Show me 2 to 4 quite different directions as small mock-ups with offer_choices (anything is open,' +
    ' and I may want something none of them shows), then make or change the project kit.css from my answer and check it on one of its pages with page_picture.' +
    ' Inspiration is fine, but no copied logos and no fonts we may not use.';   // open on purpose: the maintainer found listed examples made agents offer only those
  openChooser(null, { pid, name: 'Style: ' + p.title, prompt });
}

async function newBoard() {
  const v = await ask('New board', [{ key: 'title', label: 'Board name' }]);
  if (!v || !v.title) return;
  const id = await window.api.createBoard(state.pid, v.title);
  await refreshProjects(); await openBoard(id);
}

function renderProjectOverview() {
  const p = project(), box = $('#content');
  $('#boardView').classList.add('project-overview');
  $('#boardView .bbar').classList.add('hidden'); $('#boardView .droptip').classList.add('hidden');
  box.replaceChildren();
  if (!p) return;
  const page = el('div', 'project-home');
  page.append(el('div', 'project-home-kicker', p.category || 'Project'), el('h1', '', p.title));
  if (p.description) page.append(el('p', 'project-home-desc', p.description));
  const acts = el('div', 'project-home-actions');
  const make = (label, ic, run) => { const b = el('button', 'project-home-action'); b.type = 'button'; b.innerHTML = icon(ic, 20); b.append(el('b', '', label)); b.addEventListener('click', run); return b; };
  acts.append(make('Create a board', 'layout-dashboard', newBoard), make('Create a page', 'file-text', () => newPage()));
  page.append(el('h2', '', 'Start something new'), acts);
  const boards = p.boards || [], pages = [...(p.pages || []).map((x) => ({ ...x, kind: 'page' })), ...(p.htmlPages || []).map((x) => ({ ...x, kind: 'html' }))];
  if (boards.length || pages.length) {
    const list = el('div', 'project-home-list');
    if (boards.length) { list.append(el('h2', '', 'Boards')); boards.forEach((b) => { const row = el('button', 'project-home-link'); row.type = 'button'; row.innerHTML = icon('layout-dashboard', 16); row.append(el('span', '', b.title)); row.addEventListener('click', () => openProject(p.id, b.id)); list.append(row); }); }
    if (pages.length) { list.append(el('h2', '', 'Pages')); pages.forEach((pg) => { const row = el('button', 'project-home-link'); row.type = 'button'; row.innerHTML = icon('file-text', 16); row.append(el('span', '', pg.title)); row.addEventListener('click', () => pg.kind === 'html' ? openHtmlPage(p.id, pg.id) : openPage(p.id, pg.id)); list.append(row); }); }
    page.append(list);
  }
  box.append(page);
}

// popups open under their button but are kept inside the window and above the side drawer
function placePop(pop) {
  const btn = pop.parentElement && pop.parentElement.querySelector('button'); if (!btn || pop.classList.contains('hidden')) return;
  const b = btn.getBoundingClientRect(); pop.style.position = 'fixed'; pop.style.right = 'auto'; pop.style.zIndex = '50';
  const w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(b.right - w, innerWidth - w - 8)) + 'px';
  pop.style.top = Math.max(8, Math.min(b.bottom + 6, innerHeight - h - 8)) + 'px';
}
new MutationObserver((ms) => ms.forEach((m) => { const t = m.target; if (t.classList && t.classList.contains('pop') && !t.classList.contains('hidden') && t.closest('.menuwrap')) placePop(t); }))
  .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
$('#homeBtn').addEventListener('click', goHome);
const bmenu = $('#boardMenu');
const closeBoardMenu = () => { bmenu.classList.add('hidden'); $('#addMenu').classList.add('hidden'); };
$('#boardMenuBtn').addEventListener('click', (e) => {
  e.stopPropagation(); closeCtx(); $('#addMenu').classList.add('hidden');
  const n = deletedHere().reduce((s, d) => s + d.n, 0), r = $('#restoreCard'); r.classList.toggle('hidden', !n); r.textContent = 'Restore deleted card' + (n > 1 ? ` (${n})` : '');
  bmenu.classList.toggle('hidden');
});
document.addEventListener('click', (e) => { if (!bmenu.contains(e.target) && !$('#addMenu').contains(e.target)) closeBoardMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBoardMenu(); });
// right-click menus
function closeCtx() { const m = $('#ctx'); if (m) m.remove(); }
// the icon for a menu entry, from its words (stage 10f), so every right-click menu in the app gets them at once
const CTX_ICONS = [[/^open in its program|^open file|^open link|^open folder|^open$/i, 'external-link'], [/^show in folder/i, 'folder-search'], [/^show card|^show on board/i, 'layout-dashboard'],
  [/^rename/i, 'pencil'], [/^copy/i, 'copy'], [/^restore|put back|undo/i, 'undo-2'], [/^pin|^unpin/i, 'pin'], [/^archive|^unarchive/i, 'archive'], [/^new |^create|^add /i, 'plus'],
  [/^edit|^change/i, 'pencil'], [/settings/i, 'settings'], [/^share/i, 'share'], [/^preview/i, 'eye'], [/^move|choose its new location/i, 'folder-input'], [/^unlink/i, 'unlink'], [/^link/i, 'link'], [/notes/i, 'notebook-pen']];
const ctxIcon = (label, danger) => (danger && /delete|remove|uninstall/i.test(label) ? 'trash-2' : (CTX_ICONS.find(([re]) => re.test(label)) || [0, 'arrow-right'])[1]);
function showCtx(x, y, entries) {
  closeCtx();
  const m = el('div', 'pop'); m.id = 'ctx'; m.setAttribute('role', 'menu');
  m.style.cssText = `position:fixed;left:${x}px;top:${y}px;right:auto;z-index:50`;
  // stage 10f: the safe entries first, then a line, then the ones that delete (red, last); each with its icon; arrow keys move
  const safe = entries.filter((x) => !x[2]), risky = entries.filter((x) => x[2]);
  [...safe, ...(safe.length && risky.length ? [null] : []), ...risky].forEach((entry) => {
    if (!entry) { m.append(el('hr', 'ctxsep')); return; }
    const [label, fn, danger, off, ic] = entry;   // off: why it cannot be used yet (greyed, with that as its hover tip); ic: its own icon (a plugin's)
    const b = el('button', danger ? 'danger' : ''); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.tabIndex = -1;
    b.innerHTML = icon(ic || ctxIcon(label, danger), 15); b.append(el('span', '', label));
    if (off) { b.disabled = true; b.title = off; b.setAttribute('aria-disabled', 'true'); }
    b.addEventListener('click', () => { if (b.disabled) return; closeCtx(); fn(); }); m.append(b);
  });
  m.addEventListener('keydown', (e) => {
    const items = [...m.querySelectorAll('button:not([disabled])')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); } else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
  });
  // inside the topmost open pop-up, so it shows above it (a regression test). A modal pop-up sits above everything outside it, as the screen rules say for toasts.
  const host = [...document.querySelectorAll('dialog')].filter((d) => d.open && d.matches(':modal')).pop() || document.body;
  host.append(m);
  const first = m.querySelector('button:not([disabled])'); if (first) first.focus({ preventScroll: true });
  const r = m.getBoundingClientRect();
  if (r.right > innerWidth) m.style.left = Math.max(4, innerWidth - r.width - 4) + 'px';
  if (r.bottom > innerHeight) m.style.top = Math.max(4, innerHeight - r.height - 4) + 'px';
}
document.addEventListener('click', closeCtx);
document.addEventListener('contextmenu', closeCtx, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCtx(); });
window.addEventListener('blur', closeCtx);

async function renameProject(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return;
  const v = await ask('Rename project', [{ key: 'title', label: 'Project name', value: p.title }], 'Rename');
  if (!v || !v.title || v.title === p.title) return;
  await window.api.updateProject(pid, { title: v.title }); await refreshProjects(); render(); status('Project renamed');
}
// Project settings (name, description, category, cover, style and the brief for agents): editProject in 12h-project-memory.js
async function renameBoardById(pid, bid) {
  const p = state.projects.find((x) => x.id === pid); const meta = p && p.boards.find((x) => x.id === bid); if (!meta) return;
  const v = await ask('Rename board', [{ key: 'title', label: 'Board name', value: meta.title }], 'Rename');
  if (!v || !v.title || v.title === meta.title) return;
  if (pid === state.pid && bid === state.bid && state.board) { state.board.title = v.title; await save(); }
  else { const r = await window.api.loadBoard(pid, bid); r.board.title = v.title; await window.api.saveBoard(pid, bid, r.board); }
  await refreshProjects(); render(); status('Board renamed');
}
async function deleteBoardById(pid, bid) {
  const p = state.projects.find((x) => x.id === pid); const meta = p && p.boards.find((x) => x.id === bid); if (!meta) return;
  // step 18c (the maintainer, 2026-11-29): no "Are you sure?"; it goes to Recently deleted and the message offers Undo
  const batch = await window.api.deleteBoard(pid, bid); await refreshProjects(); refreshDeleted(true);
  if (typeof batch === 'string') offerUndoHeld(batch, 1, `"${meta.title}" deleted. It is in Recently deleted.`);
  if (pid === state.pid && bid === state.bid) await openProject(pid); else render();
}
function cropStep(pid, p, file, startCrop) {
  const d = $('#dlg'); d.replaceChildren(); d.style.width = '480px';
  const box = el('div'); box.append(el('h2', '', 'Position cover'), el('small', '', 'Drag the image to move it. Use the slider (or mouse wheel) to zoom. The bright box is what the card will show.'));
  const wrap = el('div', 'cropwrap'), frame = el('div', 'cropframe'), bright = el('div', 'bright');
  const url = p.assetsUrl + encodeURIComponent(file);
  const ghost = new Image(), main = new Image(); ghost.className = 'ghost'; ghost.alt = ''; main.alt = '';
  bright.append(main); frame.append(ghost, bright); wrap.append(frame);
  const slider = el('input'); slider.type = 'range'; slider.min = '25'; slider.max = '400'; slider.step = '1';
  const ctl = el('div', 'cropctl'); ctl.append(el('span', '', 'Zoom out'), slider, el('span', '', 'Zoom in'));
  let c = null, vwCover = 1, r = 1;
  const draw = () => { placeCover(main, c); placeCover(ghost, c); slider.value = String(Math.round((vwCover / c.vw) * 100)); };
  const reset = () => { c = { cx: 0.5, cy: 0.5, vw: vwCover }; draw(); };
  main.addEventListener('load', () => {
    r = main.naturalHeight / main.naturalWidth; vwCover = Math.min(1, COVER_A * r);
    c = startCrop && startCrop.file === file ? { cx: startCrop.cx, cy: startCrop.cy, vw: startCrop.vw } : { cx: 0.5, cy: 0.5, vw: vwCover };
    ghost.src = url; ghost.addEventListener('load', draw, { once: true }); draw();
  });
  main.src = url;
  const setZoom = (z) => { if (!c) return; c.vw = vwCover / Math.max(0.25, Math.min(4, z)); draw(); };
  slider.addEventListener('input', () => setZoom(Number(slider.value) / 100));
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); if (c) setZoom((vwCover / c.vw) * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
  wrap.addEventListener('pointerdown', (e) => {
    if (!c) return; e.preventDefault(); wrap.setPointerCapture(e.pointerId);
    let lx = e.clientX, ly = e.clientY;
    const move = (ev) => {
      const imgW = frame.clientWidth / c.vw, imgH = imgW * r;
      c.cx = Math.max(0, Math.min(1, c.cx - (ev.clientX - lx) / imgW)); c.cy = Math.max(0, Math.min(1, c.cy - (ev.clientY - ly) / imgH));
      lx = ev.clientX; ly = ev.clientY; draw();
    };
    const up = () => { wrap.removeEventListener('pointermove', move); wrap.removeEventListener('pointerup', up); };
    wrap.addEventListener('pointermove', move); wrap.addEventListener('pointerup', up);
  });
  const row = el('div', 'crow');
  const mk = (label, fn, cls) => { const b = el('button', cls || '', label); b.type = 'button'; b.addEventListener('click', fn); row.append(b); };
  mk('Save', async () => {
    if (!c) return; d.close();
    await window.api.updateProject(pid, { coverPick: file, coverCrop: { file, cx: c.cx, cy: c.cy, vw: c.vw } });
    await refreshProjects(); render(); status('Cover updated');
  }, 'primary');
  mk('Reset', reset); mk('Back', () => changeCover(pid)); mk('Cancel', () => d.close());
  box.append(wrap, ctl, row); d.append(box); if (!d.open) d.showModal();
}
async function changeCover(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return;
  const imgs = await window.api.projectImages(pid);
  const d = $('#dlg'); d.replaceChildren(); d.style.width = '480px';
  const box = el('div'); box.append(el('h2', '', 'Project cover'));
  const mode = p.coverPick === 'none' ? 'No cover' : p.coverPick ? 'A chosen image' : 'Automatic (newest image)';
  box.append(el('small', '', 'Currently: ' + mode));
  const apply = async (val) => { d.close(); await window.api.updateProject(pid, { coverPick: val }); await refreshProjects(); render(); status('Cover updated'); };
  const grid = el('div', 'coverpick');
  if (!imgs.length) grid.append(el('div', 'msg', 'No images in this project yet. Add some to a board, or choose a file below.'));
  imgs.forEach((file) => {
    const b = el('button', 'ctile' + (file === p.cover ? ' active' : '')); b.type = 'button'; b.title = file.replace(/^\d+-/, '');
    const im = new Image(); im.alt = ''; im.src = p.assetsUrl + encodeURIComponent(file); b.append(im);
    b.addEventListener('click', () => cropStep(pid, p, file, p.coverCrop)); grid.append(b);
  });
  box.append(grid);
  const row = el('div', 'crow');
  const mk = (label, fn) => { const b = el('button', '', label); b.type = 'button'; b.addEventListener('click', fn); row.append(b); return b; };
  if (p.cover) mk('Adjust position…', () => cropStep(pid, p, p.cover, p.coverCrop));
  mk('Automatic', () => apply('auto')); mk('No cover', () => apply('none'));
  const pick = el('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.className = 'hidden';
  pick.addEventListener('change', async () => { const f = pick.files[0]; if (!f) return; const name = await window.api.saveAsset(pid, f.name || 'cover.png', await f.arrayBuffer()); cropStep(pid, p, name, null); });
  mk('Choose a file…', () => pick.click()); mk('Cancel', () => d.close());
  box.append(row, pick); d.append(box); if (!d.open) d.showModal();
}
async function archiveProject(pid, flag) {
  await window.api.updateProject(pid, { archived: flag }); await refreshProjects();
  if (state.pid === pid && flag) await goHome(); else render();
  status(flag ? 'Project archived. Find it under Archived on the home page.' : 'Project restored');
}
async function deleteProject(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return;
  // step 18c (the maintainer, 2026-11-29): no "Are you sure?"; the whole project goes to Recently deleted and the message offers Undo
  deletedStack = deletedStack.filter((x) => x.pid !== pid);
  let batch; try { batch = await window.api.deleteProject(pid); } catch (e) { problemToast('The project was not deleted', cleanErr(e)); return; }
  await refreshProjects(); refreshDeleted(true);
  if (state.pid === pid) await goHome(); else render();
  if (typeof batch === 'string') offerUndoHeld(batch, 1, `Project "${p.title}" deleted. It is in Recently deleted.`);
}
async function linkFolder(pid, replace) {
  const r = await window.api.linkFolder(pid, replace);
  if (r.cancelled) return;
  if (!r.ok) { problemToast(replace ? 'Could not use that folder' : 'Could not link that folder', r.msg || 'Something went wrong.'); return; }
  await refreshProjects(); state.collapsedSecs.delete(secKey(pid, 'links')); render();
  status((replace ? 'Link updated to "' : 'Linked "') + r.name + '". It stays where it is, and agents are told about it.');
}
async function openLinked(pid, path) { const r = await window.api.openLinked(pid, path); if (!r.ok) { problemToast('Could not open the folder', r.msg || 'Something went wrong.'); await checkLinks(); } }
async function unlinkFolder(pid, l) {
  if (!(await confirmBox('Unlink folder?', `Remove "${l.name}" from this project? The folder and its files stay exactly where they are. Only the link is removed.`, 'Unlink'))) return;
  await window.api.unlinkFolder(pid, l.path); await refreshProjects(); render();
}
// Keep the "missing" marks up to date: when you come back to the app (for example after renaming a folder in Explorer) and every few seconds.
let linkCheckBusy = false;
async function checkLinks() {
  if (linkCheckBusy || !state.projects.some((p) => (p.links || []).length)) return;
  linkCheckBusy = true;
  try {
    const st = await window.api.linksStatus(); let changed = false;
    state.projects.forEach((p) => (p.links || []).forEach((l) => { const miss = st[l.path] === false; if (miss !== !!l.missing) { l.missing = miss; changed = true; } }));
    if (changed) { renderLeft(); syncAgentRules(); }
  } catch { /* try again next time */ } finally { linkCheckBusy = false; }
}
window.addEventListener('focus', checkLinks);
setInterval(() => { if (document.hasFocus()) checkLinks(); }, 4000);
const projectMenu = (p) => [['Open folder', () => window.api.showInFolder(p.id, 'project')], ['Project settings…', () => editProject(p.id)], ['Link a folder…', () => linkFolder(p.id)],   // name, cover, style and brief are in Project settings; Project notes is first under the project in the Files tab (the maintainer, 2026-11-14)
  ...(p.archived ? [] : [[p.pinned ? 'Unpin' : 'Pin to top', async () => { await window.api.setPinned(p.id, !p.pinned); await refreshProjects(); render(); }]]),
  [p.archived ? 'Restore from archive' : 'Archive', () => archiveProject(p.id, !p.archived)],
  ['Delete project…', () => deleteProject(p.id), true]];
const boardMenu = (pid, b) => [['Rename…', () => renameBoardById(pid, b.id)], ['Delete…', () => deleteBoardById(pid, b.id), true]];

$('#renBoard').addEventListener('click', () => { closeBoardMenu(); if (state.board) renameBoardById(state.pid, state.bid); });
$('#delBoard').addEventListener('click', () => { closeBoardMenu(); if (state.board) deleteBoardById(state.pid, state.bid); });
$('#restoreCard').addEventListener('click', () => { closeBoardMenu(); undoDelete(); });
