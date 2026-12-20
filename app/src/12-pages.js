// ---------- pages: markdown files in <project>/pages ----------
const pagesOf = (pid) => (state.projects.find((p) => p.id === pid) || {}).pages || [];
const pageMeta = (pid, id) => pagesOf(pid).find((x) => x.id === id);
const pageTitleOf = (pid, id) => { const m = pageMeta(pid, id); return m ? m.title : id; };
const resolvePage = (pid, name) => { const n = name.trim().toLowerCase(); return pagesOf(pid).find((x) => x.title.toLowerCase() === n || x.id.toLowerCase() === n); };
const linksIn = (text) => [...new Set([...text.matchAll(/\[\[([^\]\n]+)\]\]/g)].map((m) => m[1].trim()))];

// ----- state and navigation -----
Object.assign(state, { pageId: null, pageTexts: {}, editing: false, srcMode: false, snapshot: '', lastSaved: '' });
const pctx = () => ({ pid: state.pid, assetsUrl: (project() || {}).assetsUrl || '' });
const pText = () => (state.srcMode ? $('#pSrcTa').value : liveSrc());

async function leavePage() { closeTagPop(); if (state.editing) await doneEdit(); if (state.htmlId) { if (state.htmlClash) { const c = await choiceBox('Which version of the page?', 'It was changed outside the app while you were changing its source. Keep one of them; the other is lost.', ['Theirs', 'Mine']); endHtmlClash(); if (c !== 0) await saveHtmlText(); else state.htmlTextDirty = false; } else await saveHtmlText(); } state.htmlId = null; state.toolId = null; state.toolEdit = false; }   // also closes an open tool view; closing the clash question keeps yours
async function loadPageTexts() { state.pageTexts = await window.api.loadPages(state.pid); }

async function openPage(pid, id, opts = {}) {
  await leavePage(); commitDelete();
  state.pid = pid; openOnly(pid); state.bid = null; state.board = null; state.pageId = id; state.editing = false; state.srcMode = false;
  state.touched.delete(pid + '|page|' + id);
  await loadPageTexts(); window.api.watchPages(pid);
  render(); $('#pMain').scrollTop = 0;
  if (opts.edit) startEdit();
}
async function newPage(title) {
  if (!state.pid) return hint('Open a project first');
  const v = title ? { title } : await ask('New page', [{ key: 'title', label: 'Page title' }]);
  if (!v || !v.title) return;
  const id = await window.api.createPage(state.pid, v.title); await refreshProjects(); await openPage(state.pid, id, { edit: true });
}
async function renamePageById(pid, id) {
  const v = await ask('Rename page', [{ key: 'title', label: 'Page title', value: pageTitleOf(pid, id) }], 'Rename');
  if (!v || !v.title || v.title === pageTitleOf(pid, id)) return;
  if (state.editing && pid === state.pid && id === state.pageId) await doneEdit();
  const nid = await window.api.renamePage(pid, id, v.title); await refreshProjects();
  if (pid === state.pid) await loadPageTexts();
  if (state.pageId === id && pid === state.pid) state.pageId = nid;
  render(); status('Page renamed. Links to it in other pages were updated.');
}
async function deletePageById(pid, id) {
  // step 18c (the maintainer, 2026-11-29): no "Are you sure?"; it goes to Recently deleted and the message offers Undo
  const title = pageTitleOf(pid, id);
  if (state.pageId === id && pid === state.pid) { clearTimeout(pageTimer); state.editing = false; }
  const batch = await window.api.deletePage(pid, id); await refreshProjects(); refreshDeleted(true);
  if (state.pageId === id && pid === state.pid) { state.pageId = null; await openProject(pid); } else render();
  if (typeof batch === 'string') offerUndoHeld(batch, 1, `"${title}" deleted. It is in Recently deleted.`);
}

// ----- rendering a page -----
const SETTING_DEFAULTS = { pageFs: 16, pageW: 1000, pageLh: 17, pageFf: '"Segoe UI", sans-serif' };
const ps = (k) => (state.settings[k] === undefined ? SETTING_DEFAULTS[k] : state.settings[k]);
function renderPage() {
  const id = state.pageId, text = state.pageTexts[id] ?? '', S = state.settings, pv = $('#pageView').style;
  const o = pageOpts(text), full = o.full !== undefined ? o.full : S.pageFull !== false;   // a page's own settings line beats the Aa options
  pv.setProperty('--fs', (o.fs ?? ps('pageFs')) + 'px'); pv.setProperty('--w', (o.w ?? ps('pageW')) + 'px'); $('#pDoc').classList.toggle('full', full); $('#pLive').classList.toggle('full', full);
  pv.setProperty('--lh', (o.lh ?? ps('pageLh')) / 10); pv.setProperty('--ff', o.ff ?? ps('pageFf'));
  $('#pTitle').textContent = typeof isNotesTitle === 'function' && isNotesTitle(pageTitleOf(state.pid, id)) ? `${(project() || {}).title || ''} notes` : pageTitleOf(state.pid, id);   // "Garden scene notes" (12h)
  $('#pEdit').classList.toggle('hidden', state.editing);
  ['#pDone', '#pCancel', '#pEditTools'].forEach((s) => $(s).classList.toggle('hidden', !state.editing));
  if (blockSheetOn && !state.editing) { blockSheetOn = false; $('#pSheet').classList.add('hidden'); $('#pHelp').classList.remove('on'); }   // the cheat sheet belongs to editing (the maintainer)
  $('#pModeSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.mode === 'source') === !!state.srcMode)));
  pageMetaLine(id, text);
  $('#pDoc').classList.toggle('hidden', state.editing);
  $('#pLive').classList.toggle('hidden', !state.editing || state.srcMode);
  $('#pSrcTa').classList.toggle('hidden', !state.editing || !state.srcMode);
  const look = (project() || {}).look, ds = $('#pDoc').style;   // the project's own look (its kit.css): accent and heading font
  ['--accent', '--accent-ink', '--phead'].forEach((k) => ds.removeProperty(k));
  if (look) { if (look.accent) { ds.setProperty('--accent', look.accent); ds.setProperty('--accent-ink', look.accent); } if (look.head) ds.setProperty('--phead', look.head); }
  if (!state.editing) { $('#pDoc').innerHTML = mdBlocks(text, pctx()); hydrateModels($('#pDoc')); hydrateMedia($('#pDoc')); highlightBlocks($('#pDoc')); hydratePageBlocks($('#pDoc')); }
  $('#pHist').setAttribute('aria-pressed', String(state.drawer === 'history'));
  renderPageSide();
  histAfterRender();   // a version picked in the History drawer stays on screen (15f-history.js)
  if (typeof cmtAfterRender === 'function') cmtAfterRender();   // comments and their marks (12g-comments.js)
  if (typeof notesAfterRender === 'function') notesAfterRender();   // the Project notes meter (12h-project-memory.js)
}
// which side view shows, and which icon is lit (also after the History column opens or closes: 09-themes.js renderDrawer)
function pageSideShow() {
  const view = pageSideView(), hist = state.drawer === 'history', showToc = view === 'contents', showLinks = view === 'links';
  $('#pTocBox').classList.toggle('hidden', !showToc || blockSheetOn || hist); $('#pBackBox').classList.toggle('hidden', !showLinks || blockSheetOn || hist); $('#pOutBox').classList.toggle('hidden', !showLinks || blockSheetOn || hist);
  $('#pSide').classList.toggle('hidden', !hist && !view && !blockSheetOn);   // the cheat sheet takes the side panel while open; so does History (15f-history.js, stage 10d)
  const hs = $('#histSide'); if (hs) hs.classList.toggle('hidden', !hist);
  $('#pToc').setAttribute('aria-pressed', String(showToc && !blockSheetOn && !hist)); $('#pLinksBtn').setAttribute('aria-pressed', String(showLinks && !blockSheetOn && !hist));
  if (typeof cmtSide === 'function') cmtSide();
}
// the side panel's links work from the keyboard too: Tab to one, Enter opens it (step 18, the accessibility pass)
$('#pSide').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('a[tabindex]')) { e.preventDefault(); e.target.click(); } });
function renderPageSide() {
  const id = state.pageId, text = state.pageTexts[id] ?? '', pid = state.pid;
  pageSideShow();
  const tl = $('#pTocList'); tl.replaceChildren();
  const heads = headingsOf(text);
  if (!heads.length) tl.append(el('div', 'none', 'No headings yet'));
  heads.forEach((h, n) => { const a = el('a', '', h.text); a.tabIndex = 0; a.style.paddingLeft = (h.level - 1) * 12 + 'px'; a.dataset.h = String(n); tl.append(a); });
  const meta = pageMeta(pid, id), names = [(meta ? meta.title : id).toLowerCase(), id.toLowerCase()];
  const back = Object.keys(state.pageTexts).filter((k) => k !== id && linksIn(state.pageTexts[k]).some((n) => names.includes(n.toLowerCase())));
  const bl = $('#pBackList'); bl.replaceChildren();
  if (!back.length) bl.append(el('div', 'none', 'None yet'));
  const noLinks = !back.length && !linksIn(text).length, lb = $('#pLinksBtn');   // Links dims with its reason when there are none either way (the maintainer, stage 10d)
  if (noLinks) lb.setAttribute('aria-disabled', 'true'); else lb.removeAttribute('aria-disabled');
  lb.title = noLinks ? 'Links: none yet. Type [[Page name]] on a page to link two pages; the links show here both ways.' : 'Links: pages linking here and from here';
  back.forEach((k) => { const a = el('a', '', pageTitleOf(pid, k)); a.tabIndex = 0; a.dataset.page = k; bl.append(a); });
  const ol = $('#pOutList'); ol.replaceChildren();
  const outs = linksIn(text); if (!outs.length) ol.append(el('div', 'none', 'None'));
  outs.forEach((n) => { const f = resolvePage(pid, n); const a = el('a', f ? '' : 'missing', f ? f.title : n + ' (new)'); a.tabIndex = 0; if (f) a.dataset.page = f.id; else a.dataset.new = n; ol.append(a); });
  if (typeof cmtSide === 'function') cmtSide();   // the comments take the side while open (12g-comments.js)
}
document.addEventListener('click', async (e) => {
  if (!state.pageId) return;
  const anc = e.target.closest('a.anc'), rel = e.target.closest('a.rel');
  const lnch = e.target.closest('a.launch');
  if (lnch && lnch.closest('#pageView')) { e.preventDefault(); window.api.launchProgram(lnch.dataset.prog).then((r) => { if (r.ok) status(r.msg); else if (r.msg !== 'Cancelled') problem('Could not open the program', r.msg); }); return; }
  if (anc && anc.closest('#pageView')) {
    e.preventDefault(); const want = anc.dataset.anchor, nodes = [...$('#pDoc').querySelectorAll('[data-slug]')];
    const t = nodes.find((x) => x.dataset.slug === want) || nodes.find((x) => x.dataset.slug.replace(/^\d+-/, '') === want.replace(/^\d+-/, ''));
    if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); else hint('No heading matches that link');
    return;
  }
  if (rel && rel.closest('#pageView')) {
    e.preventDefault(); const nm = rel.dataset.name, k = rel.dataset.rel, pr = project();
    if (k === 'asset') window.api.openFile(state.pid, 'asset', nm);
    else if (k === 'html') { const h = pr && (pr.htmlPages || []).find((x) => x.id.toLowerCase() === nm.toLowerCase() || x.title.toLowerCase() === nm.toLowerCase()); if (h) openHtmlPage(state.pid, h.id); else hint('That HTML page was not found. It may have been renamed or deleted.'); }
    else if (k === 'board') { const b = pr && pr.boards.find((x) => x.id === nm || x.title.toLowerCase() === nm.toLowerCase()); if (b) openProject(state.pid, b.id); else hint('That board was not found. It may have been renamed or deleted.'); }
    else { const f = resolvePage(state.pid, nm); if (f) { if (f.id !== state.pageId) openPage(state.pid, f.id); } else hint('That page was not found. It may have been renamed or deleted.'); }
    return;
  }
  const pg = e.target.closest('[data-page]'), nw = e.target.closest('[data-new]'), ex = e.target.closest('a.ext'), hd = e.target.closest('#pTocList a');
  if (pg && pg.closest('#pageView')) { e.preventDefault(); if (pg.dataset.page !== state.pageId) openPage(state.pid, pg.dataset.page); }
  else if (nw && nw.closest('#pageView')) { e.preventDefault(); const name = unesc(nw.dataset.new); if (await confirmBox('Create page?', `There is no page called "${name}" yet. Create it?`, 'Create page')) newPage(name); }
  else if (ex) { e.preventDefault(); window.api.openUrl(unesc(ex.dataset.href)); }
  else if (hd) {
    const n = Number(hd.dataset.h);
    if (state.editing && !state.srcMode) { const hs = [...$('#pLive').children].filter((b) => /^#{1,3} /.test(b.textContent)); if (hs[n]) hs[n].scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else { const t = $('#ph' + n); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }
});
$('#pDoc').addEventListener('change', async (e) => {   // tick a task box in the preview
  const cb = e.target.closest('input[type=checkbox][data-ln]'); if (!cb) return;
  const lines = (state.pageTexts[state.pageId] ?? '').split('\n'), ln = Number(cb.dataset.ln);
  lines[ln] = lines[ln].replace(/\[( |x)\]/, cb.checked ? '[x]' : '[ ]');
  state.pageTexts[state.pageId] = lines.join('\n'); state.lastSaved = state.pageTexts[state.pageId];
  await window.api.savePage(state.pid, state.pageId, state.pageTexts[state.pageId]); renderPage();
});

// ----- reading controls -----
// The side panel shows one view at a time (stage 10d, the maintainer 2026-11-16): Contents, Links or Comments (12g), or the block cheat
// sheet while editing (12d); History opens the right-hand column instead, and the side panel steps aside, so the page never
// shrinks twice. The icon of the open view is lit; pressing it again closes the panel.
function pageSideView() {
  const S = state.settings;
  if (S.commentsOpen === true) return 'comments';
  if (S.pageSide === undefined) S.pageSide = S.pageToc !== false ? 'contents' : S.pageLinks !== false ? 'links' : null;   // from before stage 10d
  return S.pageSide;
}
function setPageSide(v) {
  const S = state.settings, was = pageSideView(), hist = state.drawer === 'history', sheet = blockSheetOn;
  if (sheet) showBlockSheet(false);
  if (hist) { state.drawer = null; renderDrawer(); }
  const next = was === v && !hist && !sheet ? null : v;
  S.commentsOpen = next === 'comments'; if (next !== 'comments') S.pageSide = next; else S.pageSide = null;
  persistSettings(); renderPage();
  if (typeof cmtPaint === 'function') cmtPaint().then(cmtRender);
}
$('#pToc').addEventListener('click', () => setPageSide('contents'));
$('#pLinksBtn').addEventListener('click', () => { if ($('#pLinksBtn').getAttribute('aria-disabled') === 'true') { hint($('#pLinksBtn').title); return; } setPageSide('links'); });
// "…": the rarer page actions
$('#pMore').addEventListener('click', (e) => {
  e.stopPropagation(); const r = $('#pMore').getBoundingClientRect(), pid = state.pid, id = state.pageId; if (!id) return;
  showCtx(Math.round(r.right - 220), Math.round(r.bottom + 4), [['Page text options…', () => openSettings('pages')], ['Rename page…', () => renamePageById(pid, id)], ['Show in folder', () => window.api.showInFolder(pid, 'page', id)], ['Delete page…', () => deletePageById(pid, id), true]]);
});
// Who last changed the page, and when, beside its title (from its history; stage 10d)
const pageMetaSeen = { key: '', line: '' };
function pageMetaLine(id, text) {
  const m = $('#pMeta'), key = state.pid + '|' + id + '|' + (text || '').length + '|' + (text || '').slice(-40);
  if (state.editing) { m.textContent = ''; return; }
  if (key === pageMetaSeen.key) { m.textContent = pageMetaSeen.line; return; }
  pageMetaSeen.key = key; m.textContent = '';
  window.api.historyList(state.pid, 'page', id).then((l) => {
    if (pageMetaSeen.key !== key || !Array.isArray(l) || !l.length) return;
    // the first record of a page that was already there when history began says nothing about who changed it (step 11)
    const v = l[0]; pageMetaSeen.line = v.by === 'first' ? '' : `· changed by ${histWho(v)}, ${dateText(v.t)}`; m.textContent = pageMetaSeen.line;
  }).catch(() => {});
}

// ----- editing (live view, with a raw-markdown option) -----
const live = $('#pLive');
function caretOffset(block) { const s = getSelection(); if (!s.rangeCount || !block.contains(s.anchorNode)) return null; const r = s.getRangeAt(0).cloneRange(); r.selectNodeContents(block); r.setEnd(s.anchorNode, s.anchorOffset); return r.toString().length; }
function setCaret(block, off) {
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT); let n, left = off; const s = getSelection(), r = document.createRange();
  while ((n = w.nextNode())) { if (left <= n.nodeValue.length) { r.setStart(n, left); r.collapse(true); s.removeAllRanges(); s.addRange(r); return; } left -= n.nodeValue.length; }
  r.selectNodeContents(block); r.collapse(false); s.removeAllRanges(); s.addRange(r);
}
const mk = (t) => `<span class="mk">${mdEsc(t)}</span>`;
function styleHTML(text, inCode) {
  if (/^```/.test(text)) return { cls: 'code', html: mk(text) };
  if (!inCode && /^\s*<!--.*-->\s*$/.test(text)) return { cls: '', html: mk(text) };
  if (inCode) return { cls: 'code', html: mdEsc(text) };
  let cls = '', body = mdEsc(text), pre = '', m;
  if ((m = text.match(/^(#{1,3}) (.*)/))) { cls = 'h' + m[1].length; pre = mk(m[1] + ' '); body = mdEsc(m[2]); }
  else if (/^(:::|\|\|\|\s*$)/.test(text)) { cls = 'fence'; pre = mk(text); body = ''; }
  else if ((m = text.match(/^> ?(.*)/))) { cls = 'quote'; pre = mk('> '); body = mdEsc(m[1]); }
  else if ((m = text.match(/^(\s*)- \[( |x)\] (.*)/))) { cls = 'li' + (m[2] === 'x' ? ' done' : ''); pre = mk(m[1] + '- [' + m[2] + '] '); body = mdEsc(m[3]); }
  else if ((m = text.match(/^(\s*)([-*]|\d+\.) (.*)/))) { cls = 'li'; pre = mk(m[1] + m[2] + ' '); body = mdEsc(m[3]); }
  body = body.replace(/`([^`]+)`/g, (a, x) => mk('`') + '<code>' + x + '</code>' + mk('`'))
    .replace(/\*\*([^*]+)\*\*/g, (a, x) => mk('**') + '<b>' + x + '</b>' + mk('**'))
    .replace(/(^|[^*>])\*([^*\n]+)\*/g, (a, p, x) => p + mk('*') + '<i>' + x + '</i>' + mk('*'))
    .replace(/\[\[([^\]]+)\]\]/g, (a, x) => mk('[[') + '<span class="wl">' + x + '</span>' + mk(']]'))
    .replace(/(^|\s)#([A-Za-z][\w-]*)/g, '$1<span class="tag">#$2</span>');
  return { cls, html: pre + body };
}
function fenceInside(div) { let n = 0; for (let p = div.previousElementSibling; p; p = p.previousElementSibling) if (/^```/.test(p.textContent)) n++; return n % 2 === 1; }
function applyStyle(div, keepCaret) {
  const text = div.textContent, isF = /^```/.test(text), was = div.dataset.f === '1'; div.dataset.f = isF ? '1' : '';
  const { cls, html } = styleHTML(text, !isF && fenceInside(div)), want = html === '' ? '<br>' : html;
  if (div.innerHTML !== want || div.className !== cls) {
    const off = keepCaret ? caretOffset(div) : null; div.className = cls; div.innerHTML = want; if (off !== null) setCaret(div, off);
  }
  return isF !== was;
}
function styleBlock(div, keepCaret) { if (applyStyle(div, keepCaret)) for (let n = div.nextElementSibling; n; n = n.nextElementSibling) applyStyle(n, false); }
const restyleFrom = (div) => { for (let n = div; n; n = n.nextElementSibling) applyStyle(n, false); };
// An opening ``` (not one that closes a code block) or :::name whose block never closes further down
function unclosedFence(div) {
  const t = div.textContent;
  if (/^```/.test(t)) { if (fenceInside(div)) return false; let n = 0; for (let p = div.nextElementSibling; p; p = p.nextElementSibling) if (/^```/.test(p.textContent)) n++; return n % 2 === 0; }
  if (!/^:::\w/.test(t) || fenceInside(div)) return false;
  let depth = 1, code = false;
  for (let p = div.nextElementSibling; p; p = p.nextElementSibling) {
    const x = p.textContent; if (/^```/.test(x)) code = !code; if (code) continue;
    if (/^:::\w/.test(x)) depth++; else if (/^:::\s*$/.test(x) && --depth === 0) return false;
  }
  return true;
}
const blockOf = (node) => { while (node && node.parentNode !== live) node = node.parentNode; return node && node.nodeType === 1 ? node : null; };
function buildLive(src) { live.replaceChildren(); src.split('\n').forEach((t) => { const d = document.createElement('div'); d.textContent = t; live.append(d); }); [...live.children].forEach((d) => applyStyle(d, false)); }
function liveSrc() { return [...live.children].map((d) => d.textContent).join('\n'); }

// own undo history for the live view (the browser's cannot follow our restyling)
let hist = [], hi = -1, snapTimer;
function snap() {
  const t = liveSrc(); if (hist[hi] && hist[hi].t === t) return;
  const s = getSelection(), b = s.rangeCount && s.anchorNode ? blockOf(s.anchorNode) : null;
  hist = hist.slice(0, hi + 1); hist.push({ t, bi: b ? [...live.children].indexOf(b) : 0, off: b ? (caretOffset(b) || 0) : 0 });
  if (hist.length > 300) hist.shift(); hi = hist.length - 1;
}
function restoreHist(h) { buildLive(h.t); const b = live.children[h.bi] || live.lastElementChild; if (b) setCaret(b, h.off); onEditInput(true); }

let pageTimer;
function onEditInput(skipSnap) {
  state.pageTexts[state.pageId] = pText();
  if (!skipSnap) { clearTimeout(snapTimer); snapTimer = setTimeout(snap, 500); }
  clearTimeout(pageTimer); pageTimer = setTimeout(savePageNow, 1200); renderPageSide();
}
async function savePageNow() {
  clearTimeout(pageTimer); if (!state.pageId) return;
  if (state.pageClash) return;   // the page changed outside while you were editing: wait until you choose in the banner
  const t = state.pageTexts[state.pageId]; if (t === undefined || t === state.lastSaved) return;
  state.lastSaved = t; await window.api.savePage(state.pid, state.pageId, t);
  $('#saved').textContent = 'Autosaved ' + clock(Date.now());
}
function startEdit() {
  if (state.editing || !state.pageId) return;
  state.snapshot = state.pageTexts[state.pageId] ?? ''; state.lastSaved = state.snapshot; state.editing = true; state.srcMode = false;
  $('#pBanner').classList.add('hidden'); renderPage(); buildLive(state.snapshot);
  hist = []; hi = -1; snap(); live.focus(); const last = live.lastElementChild; if (last) setCaret(last, last.textContent.length);
}
// Keeping your version after the page changed outside: the other version is already kept in the page's history (step 4),
// so neither is lost (before step 4 it went to Recently deleted first).
async function keepMyVersion() {
  state.pageClash = false; $('#pBanner').classList.add('hidden');
  state.lastSaved = null; await savePageNow();
  status('Kept your version. The other version is in the page\'s history.');
}
async function doneEdit() {
  if (!state.editing) return;
  if (state.pageClash) await keepMyVersion();   // leaving without choosing: keep both (yours on the page, theirs in Recently deleted)
  clearTimeout(pageTimer); clearTimeout(snapTimer); state.pageTexts[state.pageId] = pText(); await savePageNow();
  state.editing = false; state.srcMode = false; $('#pBanner').classList.add('hidden');
  await refreshProjects(); if (state.pageId) { renderPage(); renderLeft(); renderTop(); }
}
async function cancelEdit() {
  if (!state.editing) return;
  if (pText() !== state.snapshot && !(await confirmBox('Discard changes?', 'Go back to how this page was before you started editing?', 'Discard changes', true))) return;
  clearTimeout(pageTimer); clearTimeout(snapTimer);
  if (state.pageClash) {   // the newer version on disk is the one to go back to
    state.pageClash = false; state.pageTexts[state.pageId] = state.lastSaved = state.pageClashText;
    state.editing = false; state.srcMode = false; $('#pBanner').classList.add('hidden'); renderPage(); return;
  }
  state.pageTexts[state.pageId] = state.snapshot;
  if (state.lastSaved !== state.snapshot) { state.lastSaved = state.snapshot; await window.api.savePage(state.pid, state.pageId, state.snapshot); }
  state.editing = false; state.srcMode = false; $('#pBanner').classList.add('hidden'); renderPage();
}
$('#pEdit').addEventListener('click', startEdit);
$('#pDone').addEventListener('click', doneEdit);
$('#pCancel').addEventListener('click', cancelEdit);
$('#pModeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]'); if (!b || (b.dataset.mode === 'source') === !!state.srcMode) return;
  if (!state.srcMode) { const t = liveSrc(); state.srcMode = true; renderPage(); $('#pSrcTa').value = t; $('#pSrcTa').focus(); }
  else { const t = $('#pSrcTa').value; state.srcMode = false; renderPage(); buildLive(t); live.focus(); hist = []; hi = -1; snap(); }
});
$('#pSrcTa').addEventListener('input', () => onEditInput(true));

live.addEventListener('input', (e) => {
  if (e.isComposing) return;
  [...live.childNodes].forEach((n) => { if (n.nodeType !== 1 || n.tagName !== 'DIV') { const d = document.createElement('div'); live.insertBefore(d, n); d.append(n); } });
  if (!live.children.length) live.append(document.createElement('div'));
  const s = getSelection(), b = s.anchorNode ? blockOf(s.anchorNode) : null; if (b) styleBlock(b, true);
  onEditInput();
});
live.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); snap(); if (hi > 0) { hi--; restoreHist(hist[hi]); } return; }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); if (hi < hist.length - 1) { hi++; restoreHist(hist[hi]); } return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return;
    const b = blockOf(s.anchorNode); if (!b) return;
    const t = b.textContent, off = caretOffset(b), m = t.match(/^(\s*)(- \[[ x]\] |[-*] |(\d+)\. )(.*)$/);
    // Enter after an opening ``` or :::name that has no closing line yet adds one, so the rest of the page does not
    // become part of the block (a regression test, 2026-10-21: everything below an unclosed ``` turned into code)
    if (off === t.length && unclosedFence(b)) {
      e.preventDefault();
      const inner = document.createElement('div'), close = document.createElement('div'); close.textContent = /^```/.test(t) ? '```' : ':::';
      b.after(inner); inner.after(close); restyleFrom(b); setCaret(inner, 0); snap(); onEditInput(); return;
    }
    if (!m || off < m[1].length + m[2].length) return;
    e.preventDefault();
    if (!m[4].trim() && off === t.length) { b.textContent = ''; styleBlock(b, false); setCaret(b, 0); onEditInput(); return; }   // empty item ends the list
    const marker = m[3] ? m[1] + (Number(m[3]) + 1) + '. ' : m[2].startsWith('- [') ? m[1] + '- [ ] ' : m[1] + m[2];
    b.textContent = t.slice(0, off); styleBlock(b, false);
    const nb = document.createElement('div'); nb.textContent = marker + t.slice(off); b.after(nb); styleBlock(nb, false); setCaret(nb, marker.length);
    snap(); onEditInput();
  }
});
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && state.editing) { e.preventDefault(); savePageNow(); status('Saved'); } });

function insertPageMd(md) {
  if (state.srcMode) { const ta = $('#pSrcTa'), a = ta.selectionStart; ta.setRangeText('\n' + md + '\n', a, ta.selectionEnd, 'end'); onEditInput(true); }
  else {
    // one line per row of the editor, so a block of several lines (the cheat sheet's examples) goes in as it reads;
    // never inside a code block: it goes after the block's closing ```
    const s = getSelection(); let b = (s.anchorNode && live.contains(s.anchorNode) && blockOf(s.anchorNode)) || live.lastElementChild, nb = null;
    if (b && (fenceInside(b) || (/^```/.test(b.textContent) && !fenceInside(b)))) { let n = /^```/.test(b.textContent) ? b.nextElementSibling : b; while (n && !/^```/.test(n.textContent)) n = n.nextElementSibling; if (n) b = n; }
    const first = b;
    for (const line of String(md).split('\n')) { nb = document.createElement('div'); nb.textContent = line; if (b) b.after(nb); else live.append(nb); b = nb; }
    restyleFrom(first || live.firstElementChild); setCaret(nb, nb.textContent.length); snap(); onEditInput();
  }
}
async function addPageImages(files) {
  const { models, rest, problems } = await prepareModels(files);
  for (const m of models) { insertPageMd(`![${m.label.replace(/^\d+-/, '').replace(/[\[\]]/g, '')}](assets/${assetPath(m.file)})`); status('3D model added to the page'); }
  if (problems.length) problemToast('This model cannot be added yet', problems.join('\n\n'));
  for (const f of rest) {
    if (!PICTURE.test(f.name || '') && f.name) {   // any other file: copied into assets and shown on the page (its player or file card)
      const where = window.api.pathOf(f), file = where ? await window.api.importAsset(state.pid, where) : await window.api.saveAsset(state.pid, f.name, await f.arrayBuffer());
      insertPageMd(`![${f.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '')}](assets/${assetPath(file)})`); status(f.name + ' added to the page'); continue;
    }
    const file = await window.api.saveAsset(state.pid, f.name || 'pasted.png', await f.arrayBuffer());
    insertPageMd(`![${(f.name || 'image').replace(/\.[^.]+$/, '').replace(/[\[\]]/g, '')}](assets/${encodeURIComponent(file)})`);
    status('Image added to the page');
  }
}
const pastePage = (e) => {
  const files = [...(e.clipboardData?.files || [])];
  e.preventDefault(); e.stopPropagation();
  if (files.length) return addPageImages(files);
  const text = e.clipboardData.getData('text/plain');
  if (state.srcMode) { const ta = $('#pSrcTa'); ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); onEditInput(true); }
  else { document.execCommand('insertText', false, text); [...live.children].forEach((d) => applyStyle(d, false)); onEditInput(); }
};
live.addEventListener('paste', pastePage); $('#pSrcTa').addEventListener('paste', pastePage);

// pages changed on disk (for example by an agent)
window.api.onPagesChanged(async (pid) => {
  if (pid !== state.pid) return;
  await refreshProjects(); await loadPageTexts();
  if (!state.pageId) { renderLeft(); return; }
  if (!pageMeta(pid, state.pageId)) { state.editing = false; state.pageId = null; status('That page was removed'); await openProject(pid); return; }
  const disk = state.pageTexts[state.pageId] ?? '';
  if (state.editing) {
    state.pageTexts[state.pageId] = pText();
    if (disk !== state.lastSaved && disk !== pText()) {
      state.pageClash = true; state.pageClashText = disk;   // autosave waits for your choice, so it cannot quietly write over the other version
      const b = $('#pBanner'); b.replaceChildren(el('span', '', 'This page was changed outside the app while you were editing. Your typing is kept but not saved until you choose.'));
      const take = el('button', '', 'Load that version'), keep = el('button', '', 'Keep mine (theirs to Recently deleted)');
      take.addEventListener('click', () => { state.pageClash = false; state.lastSaved = disk; state.pageTexts[state.pageId] = disk; if (state.srcMode) $('#pSrcTa').value = disk; else { buildLive(disk); hist = []; hi = -1; snap(); } b.classList.add('hidden'); renderPageSide(); });
      keep.addEventListener('click', () => { state.pageTexts[state.pageId] = pText(); keepMyVersion(); });
      b.append(take, keep); b.classList.remove('hidden');
    }
    renderLeft();
  } else { renderPage(); renderLeft(); renderTop(); }
});

// ----- media on a page: video, sound, PDF and other files get the same player or card as on a board (06-cards.js), and
// pictures, models and videos open big in the viewer (06a-viewer.js) -----
function hydrateMedia(root) {
  root.querySelectorAll('.mediabox:not([data-done])').forEach((b) => {
    b.dataset.done = '1'; const item = { type: 'file', file: b.dataset.name };
    const box = el('div', 'filewrap pagemedia'); drawFile(item, box); b.append(box);
    if (b.dataset.alt) b.append(el('span', 'm3cap', b.dataset.alt));
    if (viewKind(item.file) === 'video') addOpenBig(b, item.file);
  });
  root.querySelectorAll('.model3d:not([data-big])').forEach((m) => { m.dataset.big = '1'; addOpenBig(m, m.dataset.name); });
}
function addOpenBig(box, file) {   // a small button, since dragging a model turns it and a video's own controls take clicks
  if (SHOT) return;   // not in the pictures agents take of a page
  const b = el('button', 'openbig', 'Open big'); b.type = 'button'; b.title = 'Open in the viewer';
  b.addEventListener('click', (e) => { e.stopPropagation(); openPageViewer(file); }); box.append(b);
}
$('#pDoc').addEventListener('click', (e) => {
  const img = e.target.closest('img[data-file]'); if (!img || state.editing) return;
  e.preventDefault(); openPageViewer(img.dataset.file);
});
