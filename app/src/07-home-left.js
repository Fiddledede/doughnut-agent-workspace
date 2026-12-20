// ---------- rendering: home, left rail, top bar ----------
// Cover positioning: crop = { cx, cy, vw } = image point at the frame centre (0-1) and the fraction of the image width shown.
// Frames all share one 12:5 shape, so these percentages look the same everywhere.
const COVER_A = 12 / 5;
function placeCover(img, crop) {
  if (!crop || !img.naturalWidth) { img.removeAttribute('style'); img.classList.remove('placed'); return; }
  const r = img.naturalHeight / img.naturalWidth, k = 100 / crop.vw;
  img.classList.add('placed');
  img.style.width = k + '%'; img.style.height = (COVER_A * r * k) + '%';
  img.style.left = (50 - crop.cx * k) + '%'; img.style.top = (50 - crop.cy * COVER_A * r * k) + '%';
}
function coverFrame(p, cls) {
  const f = el('div', cls), im = new Image(); im.alt = ''; im.loading = 'lazy';
  const crop = p.coverCrop && p.coverCrop.file === p.cover ? p.coverCrop : null;
  im.addEventListener('load', () => placeCover(im, crop));
  im.src = coverUrl(p); f.append(im); return f;
}
const coverUrl = (p) => (p.cover ? p.assetsUrl + encodeURIComponent(p.cover) + assetQ(p.cover) : '');
function projectCard(p, showCat) {
  // all one size (stage 10f): a cover, or a band in its category's colour, with pin and options over it
  const c = el('div', 'pcard' + (p.pinned ? ' pinned' : '') + (p.archived ? ' arch' : '')); c.tabIndex = 0; c.setAttribute('role', 'group'); c.setAttribute('aria-label', 'Open ' + p.title + ' (Enter)');   // a group, not a button: it holds buttons of its own (step 18)
  const top = p.cover ? coverFrame(p, 'cover') : el('div', 'cover band');
  if (!p.cover) top.style.setProperty('--mix', catMix(p.category || 'General') + '%');
  const tools = el('div', 'tools');
  if (!p.archived) {
    const pin = el('button', 'pin' + (p.pinned ? ' on' : '')); pin.type = 'button'; pin.title = p.pinned ? 'Unpin' : 'Pin to top'; pin.setAttribute('aria-label', pin.title); pin.setAttribute('aria-pressed', String(!!p.pinned));
    pin.innerHTML = icon('pin', 16, '', p.pinned);
    pin.addEventListener('click', async (e) => { e.stopPropagation(); await window.api.setPinned(p.id, !p.pinned); await refreshProjects(); render(); });
    tools.append(pin);
  }
  const more = el('button', 'more'); more.type = 'button'; more.innerHTML = icon('ellipsis', 16); more.title = 'Project options'; more.setAttribute('aria-label', 'Project options');
  more.addEventListener('click', (e) => { e.stopPropagation(); const r = more.getBoundingClientRect(); showCtx(Math.round(r.left), Math.round(r.bottom + 4), projectMenu(p)); });
  tools.append(more); top.append(tools);
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`, pages = (p.pages || []).length;
  const foot = el('div', 'foot'), cnt = el('span', 'fcnt', [n(p.boards.length, 'board'), pages ? n(pages, 'page') : '', n(p.items || 0, 'item')].filter(Boolean).join(' · '));
  foot.append(cnt, el('span', 'fdate', p.archived ? 'Archived' : dateText(p.edited)));
  const body = el('div', 'pbody'); body.append(el('h3', '', p.title), el('p', '', p.description || 'No description yet.'));
  if (showCat && !p.archived) body.append(el('span', 'chip', p.category || 'General'));
  body.append(foot); c.append(top, body);
  c.addEventListener('click', () => openProject(p.id));
  c.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtx(e.clientX, e.clientY, projectMenu(p)); });
  c.addEventListener('keydown', (e) => { if (e.key === 'Enter') openProject(p.id); });
  return c;
}
// a category's own mix of the theme's two colours, so projects without a cover still differ (the same category, the same band)
const catMix = (cat) => { let h = 0; for (const ch of String(cat)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return 15 + (h % 71); };

// Tips about features nobody would think to ask for (design pass, "people find features without being nagged"): quiet, and
// hidden for good with one click. They also live in Help > What you can ask for.
const HOME_TIPS = [
  ['blocks', 'Ask for a page with blocks', 'Steps, stats, cards and callouts: "make a plan page with steps".'],
  ['palette', 'Give a project its own style', 'Project settings > Style > Custom: an agent offers a few looks.'],
  ['mouse-pointer-click', 'Let an agent show you', '"Show me where that is": it opens the board or page for you.']
];

function continueTarget() {
  const S = state.settings; const live = state.projects.filter((x) => !x.archived);
  let p = S.last && live.find((x) => x.id === S.last.pid), b = p && p.boards.find((x) => x.id === S.last.bid);
  if (!p) { p = [...live].sort((x, y) => y.edited - x.edited)[0]; if (!p) return null; b = p.boards.find((x) => x.id === p.lastBoard) || p.boards[0]; }
  return { p, b: b || null };
}

function renderHome() {
  const h = $('#home'); h.replaceChildren();
  const hr = new Date().getHours(), live = state.projects.filter((p) => !p.archived), name = String(state.settings.userName || '').trim();
  const head = el('div', 'homehead'), logo = el('img', 'homelogo'); logo.src = 'build/icon.png'; logo.alt = '';
  const t = el('div', 'htext');
  t.append(el('h1', 'greet', (hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '') + '.'));
  if (live.length) t.append(el('div', 'sub', `${live.length} project${live.length === 1 ? '' : 's'} · ${live.reduce((n, p) => n + p.items, 0)} items`));
  else t.append(el('div', 'sub', 'Welcome to your workspace.'));
  if (state.projects.length) head.append(logo); head.append(t);   // with no projects the big icon below says it
  if (state.projects.length) { const add = el('button', 'primary'); add.type = 'button'; add.innerHTML = icon('plus', 16) + 'New project'; add.addEventListener('click', newProject); head.append(el('span', 'sp'), add); }
  h.append(head);
  if (!state.projects.length) {   // a teaching empty state: what a project is, three steps, one button (Linear and Zed do the same)
    const e = el('div', 'hempty'), pic = el('img', 'hemptylogo'); pic.src = 'build/icon.png'; pic.alt = '';
    const ol = el('ol'); ['Create a project and give it a short brief.', 'Drop in pictures, links and notes, or write a page.', 'Open an agent: it reads the brief and works there with you.'].forEach((s) => ol.append(el('li', '', s)));
    const b = el('button', 'primary'); b.type = 'button'; b.innerHTML = icon('plus', 16) + 'Create your first project'; b.addEventListener('click', newProject);
    e.append(pic, el('h2', '', 'Start your first project'), el('p', '', 'A project is one thing you are making or learning: a Blender scene, a game, some research. It holds boards of references, pages of notes and the files agents work on.'), ol, b);
    h.append(e); return;
  }
  const ct = continueTarget();
  if (ct) {
    const c = el('div', 'cont');   // its Continue button is the keyboard's way in (step 18: no buttons inside a button)
    c.append(ct.p.cover ? coverFrame(ct.p, 'thumb') : Object.assign(el('div', 'thumb band'), {}));
    if (!ct.p.cover) c.firstChild.style.setProperty('--mix', catMix(ct.p.category || 'General') + '%');
    const meta = el('div', 'cmeta'), when = el('span', 'cwhen'); when.innerHTML = icon('clock', 13); when.append('Edited ' + dateText(ct.p.edited)); meta.append(when);
    const tx = el('div', 'ctext'); tx.append(el('div', 'clabel', 'Continue where you left off'), el('h3', '', ct.p.title + (ct.b ? '  /  ' + ct.b.title : '')), meta);
    const go = el('button', 'primary', 'Continue'); go.type = 'button'; c.append(tx, go);
    const open = () => openProject(ct.p.id, ct.b && ct.b.id);
    c.addEventListener('click', open); c.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    h.append(c);
    lastAgentLine(ct.p, meta);
  }
  if (!state.settings.tipsHidden) {
    const tips = el('div', 'htips'), hd = el('div', 'htipshead'), hide = el('button', 'linkish', 'Hide tips'); hide.type = 'button';
    hide.title = 'They stay in Help > What you can ask for';
    hide.addEventListener('click', () => { state.settings.tipsHidden = true; persistSettings(); tips.remove(); hint('Tips hidden. They are still in Help > What you can ask for.'); });
    hd.append(el('span', '', 'Things to try'), el('span', 'sp'), hide);
    const row = el('div', 'htiprow');
    HOME_TIPS.forEach(([ic, b, s]) => { const x = el('div', 'htip'); x.innerHTML = icon(ic, 16); const w = el('div'); w.append(el('b', '', b), el('span', '', s)); x.append(w); row.append(x); });
    tips.append(hd, row); h.append(tips);
  }
  const tb = el('div', 'htool');
  const q = el('input'); q.type = 'search'; q.id = 'homeQ'; q.placeholder = 'Search projects'; q.value = state.homeQ; q.autocomplete = 'off'; q.setAttribute('aria-label', 'Search projects');
  q.addEventListener('input', () => { state.homeQ = q.value; renderHomeList(); });
  const chips = el('div', 'hchips');
  const cats = [...new Set(live.map((p) => p.category || 'General'))].sort();
  const opts = [['all', 'All'], ...(live.some((p) => p.pinned) ? [['pinned', 'Pinned']] : []), ...cats.map((c) => [c, c])];
  if (state.projects.some((p) => p.archived)) opts.push(['archived', 'Archived']);
  if (!opts.some((o) => o[0] === state.homeFilter)) state.homeFilter = 'all';
  opts.forEach(([k, label]) => {
    const b = el('button', state.homeFilter === k ? 'active' : '', label); b.type = 'button'; b.setAttribute('aria-pressed', String(state.homeFilter === k));
    b.addEventListener('click', () => { state.homeFilter = k; chips.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); }); renderHomeList(); });
    chips.append(b);
  });
  tb.append(q, chips); h.append(tb);
  const list = el('div'); list.id = 'homeList'; h.append(list);
  renderHomeList();
}
// "Claude Code worked here last, 2 hours ago": from the Usage records (main/usage.js keeps each tab's project and last activity)
async function lastAgentLine(p, meta) {
  let r; try { r = await window.api.usageList(Date.now() - 30 * 864e5); } catch { return; }
  const s = ((r && r.sessions) || []).find((x) => x.project === p.title);
  if (!s || !meta.isConnected) return;
  const a = AGENTS.find((x) => x.id === s.agentId), who = a ? a.name : s.agentId || 'An agent';
  const sp = el('span', 'cwho'); sp.innerHTML = icon('bot', 13);
  sp.append(`${who} worked here last${s.title && s.title !== who ? ': "' + s.title + '"' : ''}, ${dateText(s.last)}`);
  meta.append(sp);
}

function renderHomeList() {
  const L = $('#homeList'); L.replaceChildren();
  const q = state.homeQ.trim().toLowerCase(), f = state.homeFilter;
  let list = state.projects.filter((p) => (f === 'archived' ? p.archived : !p.archived));
  if (f === 'pinned') list = list.filter((p) => p.pinned);
  else if (f !== 'all' && f !== 'archived') list = list.filter((p) => (p.category || 'General') === f);
  if (q) list = list.filter((p) => [p.title, p.description, p.category].join(' ').toLowerCase().includes(q));
  list.sort((a, b) => b.edited - a.edited);
  const grid = (label, arr, showCat) => { if (!arr.length) return; if (label) L.append(el('div', 'group', label)); const g = el('div', 'cards'); arr.forEach((p) => g.append(projectCard(p, showCat))); L.append(g); };
  if (!list.length) { L.append(el('div', 'empty', q ? 'No projects match your search.' : 'Nothing here.')); return; }
  // one grid, newest first with pinned ones at the front (the maintainer, 2026-11-16: grouping by category made a workspace with few
  // projects look empty; the search and the chips narrow a long list instead)
  if (f === 'all' && !q) list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  grid(q ? 'Results' : f === 'archived' ? 'Archived' : '', list, true);
  // a New project card at the end, where the eyes are (stage 10f)
  const last = [...L.querySelectorAll('.cards')].pop();
  if (last && !q && f !== 'archived') { const nc = el('button', 'pcard newc'); nc.type = 'button'; nc.innerHTML = icon('plus', 20); nc.append(el('span', '', 'New project')); nc.addEventListener('click', newProject); last.append(nc); }
}

// The app puts a number in front of a file it stores (its time, so two files never share a name); people see the name without it
// (a regression test). Files an agent adds keep their own names, so they look the same as yours.
const shownName = (name) => String(name || '').replace(/^\d{10,}-(?=.)/, '');
const itemName = (i) => (i.type === 'versions' ? (groupById(i.group) || { name: i.group }).name : i.type === 'image' ? i.file.replace(/^\d+-/, '') : i.type === 'model' || i.type === 'file' ? i.file.split('/').pop().replace(/^\d+-/, '') : i.type === 'link' ? (i.title || i.url) : (i.text || '').split('\n')[0]) || '(empty)';

function boardItems(pid, bid) {
  if (pid === state.pid && bid === state.bid && state.board) return state.board.items;
  const key = pid + '/' + bid;
  if (!(key in state.cache)) {
    state.cache[key] = null;
    window.api.loadBoard(pid, bid).then((r) => { state.cache[key] = r.board.items || []; renderLeft(); });
  }
  return state.cache[key];
}

async function focusItem(pid, bid, id) {
  if (pid !== state.pid || bid !== state.bid) await openProject(pid, bid);
  state.tags = []; state.query = ''; $('#query').value = ''; renderBoard();
  const n = document.querySelector(`.card[data-id="${id}"]`);
  if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1600); }
}

const secKey = (pid, k) => pid + '/#' + k;
// File-type marks: short letters by default, or small pictures (Settings > Appearance).
const KIND_ICONS = {   // file types -> Lucide icon names (src/01a-icons.js; stage 10a)
  image: 'image', note: 'sticky-note', versions: 'layers', link: 'link', model: 'box', page: 'file-text', board: 'layout-dashboard',
  file: 'file', proj: 'briefcase', dir: 'folder', tool: 'plug', warn: 'triangle-alert', trash: 'trash-2'
};
// kinds of file by their ending (stage 10c): an icon and a colour family each (--cat1 to --cat8 from the theme, 08a-colour.js),
// and in the Words setting the file's own ending (WAV, MOV, PDF). Colour never alone: the icon or word says it too.
const FILE_KINDS = [
  ['image', 'image', 'img', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico', 'tif', 'tiff', 'psd', 'kra', 'xcf']],
  ['video', 'file-video', 'vid', ['mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'm4v', 'ogv', 'flv', 'mpg', 'mpeg', '3gp']],
  ['sound', 'file-audio', 'snd', ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'wma', 'mid', 'midi']],
  ['3d', 'box', '3d', ['glb', 'gltf', 'obj', 'fbx', 'blend', 'stl', 'dae', 'usdz', 'usd', '3ds', 'ply']],
  ['doc', 'file-text', 'doc', ['pdf', 'md', 'txt', 'doc', 'docx', 'odt', 'rtf', 'html', 'htm', 'epub']],
  ['code', 'file-code', 'code', ['js', 'mjs', 'ts', 'py', 'gd', 'cs', 'cpp', 'c', 'h', 'java', 'lua', 'rs', 'go', 'sh', 'ps1', 'bat', 'css', 'shader', 'glsl', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'csv', 'tscn', 'tres']],
  ['font', 'type', 'font', ['ttf', 'otf', 'woff', 'woff2']],
  ['archive', 'file-archive', 'file', ['zip', '7z', 'rar', 'tar', 'gz']]];
const fileKind = (name) => { const x = String(name || '').split('.').pop().toLowerCase(); return FILE_KINDS.find((k) => k[3].includes(x)); };
const fileKindIcon = (name) => (fileKind(name) || [0, 'file'])[1];
const fileKindClass = (name) => 'c-' + (fileKind(name) || [0, 0, 'file'])[2];
const ABBR = { image: 'IMG', versions: 'VER', note: 'NOTE', link: 'LINK', model: '3D', page: 'MD', dir: 'DIR', board: 'BRD', file: 'FILE', proj: 'PRJ', warn: '!' };
function hoverCard(id, on) {
  const n = id && state.board ? document.querySelector(`.card[data-id="${id}"]`) : null;
  document.querySelectorAll('.card.hl').forEach((x) => { if (x !== n || !on) x.classList.remove('hl'); });
  if (n && on) { n.classList.add('hl'); clearTimeout(hoverCard.t); hoverCard.t = setTimeout(() => { if (n.classList.contains('hl')) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 220); }
  else clearTimeout(hoverCard.t);
}
// ---- left panel: a real folder tree (project > boards / pages / assets / linked folders) ----
const CHEV = (open) => icon('chevron-right', 14, 'tch' + (open ? ' open' : ''));
const svgIcon = (k, size = 15) => icon(KIND_ICONS[k] || 'file', size);
function filesOf(pid) {
  let f = state.fcache[pid];
  if (!f || f.stale) {
    const keep = f && f.data;
    f = state.fcache[pid] = { data: keep || null, stale: false, busy: true };
    window.api.projectFiles(pid).then((r) => {
      const old = JSON.stringify(keep || null), now = JSON.stringify(r.assets || []);
      f.data = r.assets || []; f.busy = false; if (old !== now) renderLeft();
    }).catch(() => { f.data = f.data || []; f.busy = false; });
  }
  return f.data;
}
// One row in the tree. Guide lines are drawn for every level above it.
function tnode(lv, o = {}) {
  const w = el('div', 'tw' + (o.sel ? ' sel' : '') + (o.cls ? ' ' + o.cls : ''));
  const x = (k) => 14 + k * 16 + 7;
  if (lv > 0) { w.style.backgroundImage = Array.from({ length: lv }, () => 'linear-gradient(var(--line),var(--line))').join(','); w.style.backgroundSize = '1px 100%'; w.style.backgroundRepeat = 'no-repeat'; w.style.backgroundPosition = Array.from({ length: lv }, (_, k) => x(k) + 'px 0').join(','); }
  if (o.dot) { const d = el('span', 'dot'); d.title = o.dotTip || 'Changed outside the app'; w.append(d); }
  const b = el('button', 'tn'); b.style.paddingLeft = (14 + lv * 16) + 'px'; w.append(b);
  b.set = (chev, iconHtml, label, extra) => {
    b.innerHTML = (chev === null ? '<span class="tchsp"></span>' : CHEV(chev)) + (iconHtml || '');
    b.append(el('span', 'tl', label)); if (extra) b.append(extra); return b;
  };
  return { w, b };
}
function addPlus(w, label, fn) {
  const pl = el('button', 'secplus'); pl.innerHTML = icon('plus', 12);
  pl.title = label; pl.setAttribute('aria-label', label); pl.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); w.append(pl);
  w.addEventListener('contextmenu', (e) => { if (e.defaultPrevented) return; e.preventDefault(); showCtx(e.clientX, e.clientY, [[label, fn]]); });
}
const kindIcon = (k, cls, file) => {   // file: an asset's name, so it shows its own kind (a .wav as sound, not "FILE")
  if (file && (k === 'file' || k === 'image' || k === 'model')) { const ext = String(file).split('.').pop().toUpperCase().slice(0, 4), c = fileKindClass(file); return state.settings.fileIcons === 'icons' ? `<span class="ti ${c}">${icon(fileKindIcon(file), 15)}</span>` : `<span class="ti tabbr ${c}">${ext}</span>`; }
  return state.settings.fileIcons === 'icons' ? `<span class="ti ${cls || 'c-' + k}">${svgIcon(k)}</span>` : `<span class="ti tabbr ${cls || 'c-' + k}">${ABBR[k]}</span>`;
};
const folderIcon = (cls) => `<span class="ti ${cls}">${svgIcon('dir')}</span>`;

function renderLeft() {
  const l = $('#left'); l.replaceChildren();
  // tabs and the label row stay pinned at the top while the list scrolls
  const head = el('div', 'lhead'); head.append(leftTabs()); l.append(head);
  if (state.leftTab === 'tools') return renderToolsLeft(l, head);
  fileSel.order = []; fileInfo.clear();
  const lab = el('div', 'label flabel'); head.append(lab);   // filled in at the end, once we know what is still selected
  const secOpen = (pid, k) => (k === 'assets' ? state.collapsedSecs.has(secKey(pid, 'assets+')) : !state.collapsedSecs.has(secKey(pid, k)));
  const flip = (pid, k) => { toggle(state.collapsedSecs, secKey(pid, k === 'assets' ? 'assets+' : k)); state.settings.collapsedSecs = [...state.collapsedSecs]; persistSettings(); renderLeft(); };
  const folder = (p, k, title, count, cls, create) => {
    const open = secOpen(p.id, k), { w, b } = tnode(1, { cls: 'folder', dot: !open && (k === 'boards' || k === 'pages') && kindTouched(p.id, k === 'boards' ? 'board' : 'page') });
    b.set(open, folderIcon(cls), title, el('span', 'tcnt', String(count)));
    b.title = (open ? 'Hide ' : 'Show ') + title; b.addEventListener('click', () => flip(p.id, k));
    if (!create) w.append(el('span', 'plusgap'));
    if (create) { const go = async () => { if (p.id !== state.pid) await openProject(p.id); create.fn(); }; addPlus(w, create.label, go); }
    l.append(w); return open;
  };
  if (!state.projects.some((p) => !p.archived)) {   // no projects yet: say what one is, with the way to make one (stage 10f)
    const e = el('div', 'lempty'), b = el('button', 'primary'); b.type = 'button'; b.innerHTML = icon('plus', 16) + 'Create project'; b.addEventListener('click', newProject);
    e.append(el('b', '', 'No projects yet'), el('span', '', 'A project holds the boards, pages and files for one thing you are making.'), b); l.append(e);
  }
  state.projects.forEach((p) => {
    if (p.archived && p.id !== state.pid) return;
    const isOpen = state.open.has(p.id), cur = p.id === state.pid;
    const { w, b } = tnode(0, { sel: cur && !isOpen, cls: 'proj' + (cur ? ' current' : ''), dot: !isOpen && projectTouched(p.id) });
    b.set(isOpen, `<span class="ti c-proj">${svgIcon('proj')}</span>`, p.title);
    b.title = 'Click to open or fold. Double-click to rename. Right-click for more.';
    b.addEventListener('click', () => { if (cur) { toggle(state.open, p.id); renderLeft(); } else openProject(p.id); });
    b.addEventListener('dblclick', () => renameProject(p.id));
    w.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtx(e.clientX, e.clientY, projectMenu(p)); });
    w.append(...projectIcons(p));   // Project notes and Project settings (12h-project-memory.js)
    l.append(w);
    if (!isOpen) return;
    // boards
    if (folder(p, 'boards', 'boards', p.boards.length, 'c-board', { label: 'Create new board…', fn: () => newBoard() })) {
      p.boards.forEach((bd) => {
        const key = p.id + '/' + bd.id, isActive = cur && bd.id === state.bid;
        const shown = isActive ? !state.collapsed.has(key) : state.expanded.has(key);
        const items = shown ? boardItems(p.id, bd.id) : null;
        const { w: bw, b: bb } = tnode(2, { sel: isActive && !state.pageId, dot: isTouched(p.id, 'board', bd.id), dotTip: touchedTip(p.id, 'board', bd.id) });
        bb.set(shown, kindIcon('board', 'c-board'), bd.title);
        bb.title = isActive ? 'Click to show or hide its files. Double-click or right-click to rename.' : 'Click to open. Double-click or right-click to rename.';
        selectable(bw, bb, { kind: 'board', pid: p.id, id: bd.id, label: bd.title });
        bb.addEventListener('click', () => { if (isActive) { toggle(state.collapsed, key); renderLeft(); } else openProject(p.id, bd.id); });
        bb.addEventListener('dblclick', () => renameBoardById(p.id, bd.id));
        bw.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtx(e.clientX, e.clientY, boardMenu(p.id, bd)); });
        const chevEl = bb.querySelector('.tch'); if (chevEl) chevEl.addEventListener('click', (e) => { e.stopPropagation(); toggle(isActive ? state.collapsed : state.expanded, key); renderLeft(); });
        l.append(bw);
        if (!shown) return;
        if (items === null) { const m = tnode(3, { cls: 'muted' }); m.b.set(null, '', 'Loading...'); l.append(m.w); }
        else if (!items.length) { const m = tnode(3, { cls: 'muted' }); m.b.set(null, '', 'No items yet'); l.append(m.w); }
        else boardOrder(items, isActive ? state.board : {}).slice(0, 200).forEach((it) => {   // the open board in its own order
          const { w: lw, b: lb } = tnode(3);
          lb.set(null, kindIcon(['image', 'model', 'link', 'file', 'versions'].includes(it.type) ? it.type : 'note', undefined, it.file), itemName(it));
          lb.title = it.type === 'image' ? 'Click to show the card. Double-click to open the file. Right-click for more.' : itemName(it);
          selectable(lw, lb, { kind: 'card', pid: p.id, id: bd.id + '/' + it.id, bid: bd.id, itemId: it.id, label: itemName(it) });
          const here = () => focusItem(p.id, bd.id, it.id);
          lb.addEventListener('mouseenter', () => { if (isActive) hoverCard(it.id, true); });
          lb.addEventListener('mouseleave', () => hoverCard(it.id, false));
          lb.addEventListener('click', here);
          if (it.type === 'image') lb.addEventListener('dblclick', () => window.api.openFile(p.id, 'asset', it.file));
          lw.addEventListener('contextmenu', (e) => {
            e.preventDefault(); const menu = [];
            if (it.type === 'image') menu.push(['Open file', () => window.api.openFile(p.id, 'asset', it.file)], ['Show in folder', () => window.api.showInFolder(p.id, 'asset', it.file)]);
            if (it.type === 'link') menu.push(['Open link', () => window.api.openUrl(it.url)]);
            menu.push(['Show card on board', here], ['Delete card…', () => { fileSel.keys = new Set(['card|' + p.id + '|' + bd.id + '/' + it.id]); deleteSelectedFiles(); }, true]);
            showCtx(e.clientX, e.clientY, menu);
          });
          l.append(lw);
        });
      });
    }
    // pages (each page can show the files it uses)
    const files = filesOf(p.id) || [], usedBy = (pgId) => files.filter((f) => f.pages.includes(pgId));
    const plainPages = (p.pages || []).filter((pg) => !isNotesFamily(pg.title));   // Project notes and its history: the icon beside the project's name (12h)
    if (folder(p, 'pages', 'pages', plainPages.length + (p.htmlPages || []).length, 'c-page', { label: 'Create new page…', fn: () => newPage() })) {
      plainPages.forEach((pg) => {
        const isActive = cur && state.pageId === pg.id, uses = usedBy(pg.id), key = p.id + '/page:' + pg.id;
        const shown = uses.length ? (isActive ? !state.collapsed.has(key) : state.expanded.has(key)) : false;
        const { w: pw, b: pb } = tnode(2, { sel: isActive, dot: isTouched(p.id, 'page', pg.id), dotTip: touchedTip(p.id, 'page', pg.id) });
        pb.set(uses.length ? shown : null, kindIcon('page', 'c-page'), pg.title); pb.title = 'Right-click for more';
        selectable(pw, pb, { kind: 'page', pid: p.id, id: pg.id, label: pg.title });
        pb.addEventListener('click', () => openPage(p.id, pg.id));
        pb.addEventListener('dblclick', () => renamePageById(p.id, pg.id));
        const chevEl = pb.querySelector('.tch'); if (chevEl) chevEl.addEventListener('click', (e) => { e.stopPropagation(); toggle(isActive ? state.collapsed : state.expanded, key); renderLeft(); });
        pw.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtx(e.clientX, e.clientY, [['Open', () => openPage(p.id, pg.id)], ['Rename…', () => renamePageById(p.id, pg.id)], ['Show in folder', () => window.api.showInFolder(p.id, 'page', pg.id)], ['Delete…', () => deletePageById(p.id, pg.id), true]]); });
        l.append(pw);
        if (shown) uses.forEach((f) => { const w = assetRow(p, f, 3, true); selectable(w, w.querySelector('.tn'), { kind: 'asset', pid: p.id, id: f.name, label: shownName(f.name) }); l.append(w); });
      });
      (p.htmlPages || []).forEach((pg) => l.append(htmlPageRow(p, pg, cur)));   // HTML pages (12e-html-pages.js)
      if (!plainPages.length && !(p.htmlPages || []).length) { const m = tnode(2, { cls: 'muted' }); m.b.set(null, '', 'No pages yet'); l.append(m.w); }
    }
    // assets: every file in the project's assets folder
    if (folder(p, 'assets', 'assets', files.length, 'c-model', null)) {
      if (!files.length) { const m = tnode(2, { cls: 'muted' }); m.b.set(null, '', filesOf(p.id) === null ? 'Loading...' : 'Nothing here yet'); l.append(m.w); }
      files.forEach((f) => { const w = assetRow(p, f, 2, false); selectable(w, w.querySelector('.tn'), { kind: 'asset', pid: p.id, id: f.name, label: shownName(f.name) }); l.append(w); });
    }
    // linked folders
    if (folder(p, 'links', 'linked folders', (p.links || []).length, 'c-dir', { label: 'Link a folder…', fn: () => linkFolder(p.id) })) {
      (p.links || []).forEach((lk) => {
        const { w: lw, b: lb } = tnode(2, { cls: 'linked' + (lk.missing ? ' lmissing' : '') });   // looks different on purpose: an outside folder, not part of the project, so it cannot be selected or deleted here
        lb.set(null, lk.missing ? `<span class="ti c-bad">${svgIcon('warn')}</span>` : folderIcon('c-dir'), lk.name);
        lb.title = lk.missing ? lk.path + '\nThis folder is missing. It may have been renamed, moved, or be on a drive that is not connected. Click to choose its new location.' : lk.path + '\nA folder outside the project, linked here. Click to open it. Right-click for more.';
        lb.addEventListener('click', () => (lk.missing ? linkFolder(p.id, lk.path) : openLinked(p.id, lk.path)));
        lw.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtx(e.clientX, e.clientY, [...(lk.missing ? [['Choose its new location…', () => linkFolder(p.id, lk.path)]] : []), ['Open folder', () => openLinked(p.id, lk.path)], ['Copy path', () => { navigator.clipboard.writeText(lk.path).then(() => status('Path copied'), () => problemToast('Could not copy the path', '')); }], ['Unlink…', () => unlinkFolder(p.id, lk), true]]); });
        l.append(lw);
      });
      if (!(p.links || []).length) { const m = tnode(2, { cls: 'muted' }); m.b.set(null, '', 'None yet'); l.append(m.w); }
    }
  });
  [...fileSel.keys].forEach((k) => { if (!fileSel.order.includes(k)) fileSel.keys.delete(k); });   // forget rows that are gone or folded away
  fillFileLabel(lab);
  const o = el('button', 'wsbtn'); o.innerHTML = svgIcon('dir') + '<span>Open Workspace Folder</span>'; o.title = 'Opens the folder that holds all your projects in Windows'; o.addEventListener('click', () => window.api.openWorkspace()); const foot = el('div', 'lfoot'); renderDeleted(foot); foot.append(o); l.append(foot);   // Recently deleted (07a-file-select.js) above it, only when something is there   // pinned to the bottom (the maintainer, stage 10e)
}
// A file from the assets folder. "unused" means no board, page or cover refers to it.
function assetRow(p, f, lv, quiet) {   // quiet: the same file listed again under a page that uses it
  const { w, b } = tnode(lv);
  const unused = !f.board && !f.pages.length && p.cover !== f.name;
  const tag = !quiet && unused ? el('span', 'tag unused', 'unused') : null;
  if (tag) tag.title = 'No board, page or cover uses this file yet. Nothing is deleted automatically.';
  const nt = f.notes ? el('span', 'tag', 'notes') : null; if (nt) nt.title = 'This file has notes (' + f.name + '.md). Right-click > Edit notes…';
  const tags = tag && nt ? el('span') : null; if (tags) tags.append(nt, tag);
  b.set(null, kindIcon(f.kind, 'c-' + f.kind, f.name), shownName(f.name), tags || nt || tag);
  b.title = (f.dir ? 'A 3D model with its parts. ' : '') + (f.pages.length ? 'Used in: ' + f.pages.join(', ') : unused ? 'Not used anywhere yet' : 'Used on a board') + (f.dir ? '\nDouble-click to open its folder.' : '\nDouble-click or Space to preview it. Right-click > Open in its program.');
  if (f.dir) w.dataset.dir = '1';
  // a click only selects (so Ctrl and Shift can pick several, a regression test 2026-10-21); double-click previews
  b.addEventListener('dblclick', () => (f.dir ? window.api.openFile(p.id, 'asset', f.name) : openFilesViewer(p.id, f.name)));
  // drag it onto a board (a card that uses this file, no copy) or into a page being edited (04-items.js, the drop handler)
  w.draggable = true;
  w.addEventListener('dragstart', (e) => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(ASSET_DRAG, JSON.stringify({ pid: p.id, name: f.name, kind: f.kind, dir: !!f.dir })); });
  const del = quiet ? [] : [['Delete…', () => { fileSel.keys.clear(); fileSel.keys.add('asset|' + p.id + '|' + f.name); deleteSelectedFiles(); }, true]];
  w.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); showCtx(e.clientX, e.clientY, [...(f.dir ? [] : [['Preview', () => openFilesViewer(p.id, f.name)]]), ['Open in its program', () => window.api.openFile(p.id, 'asset', f.name)], ['Show in folder', () => window.api.showInFolder(p.id, 'asset', f.name)],
    ...(f.dir ? [] : [[f.notes ? 'Edit notes…' : 'Write notes…', () => editNotes(p.id, f.name, f.name.replace(/^\d+-/, ''))], ...fileActionsFor(p.id, f.name)]), ...sendMenu([assetFullPath(p.id, f.name)]), ...del]); });
  return w;
}

function renderTop() {
  histFollow();   // the History drawer follows what is open (15f-history.js)
  const c = $('#crumbs'); c.replaceChildren();
  const p = project(); if (!p) return;
  const ps = el('button', 'projectcrumb', p.title); ps.type = 'button'; ps.title = 'Open project overview'; ps.addEventListener('click', () => openProject(p.id));
  ps.addEventListener('dblclick', () => renameProject(p.id));
  c.append(el('span', 'sep', '/'), ps);
  if (state.board) {
    const bs = el('span', 'cur', state.board.title); bs.title = 'Double-click to rename';
    bs.addEventListener('dblclick', () => renameBoardById(state.pid, state.bid));
    c.append(el('span', 'sep', '/'), bs);
  } else if (state.pageId) {
    const gs = el('span', 'cur', pageTitleOf(state.pid, state.pageId)); gs.title = 'Double-click to rename';
    gs.addEventListener('dblclick', () => renamePageById(state.pid, state.pageId));
    c.append(el('span', 'sep', '/'), gs);
  }
}
