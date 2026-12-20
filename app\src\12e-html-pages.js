// ---------- HTML showcase pages (to-do 9, stage 3): ".html" files in a project's pages folder ----------
// Shown in a sealed box (main/html-pages.js): a sandboxed frame whose scripts run but which cannot reach the app, the
// internet or other projects. Agents write them; you get the page, or its text to read or change (no visual editor).
// The setting "HTML pages" (Settings > Pages, on unless switched off) shows only the text when off.
const htmlOn = () => state.settings.htmlPages !== false;
let htmlTextTimer = null;
async function openHtmlPage(pid, id, opts = {}) {
  await leavePage(); commitDelete();
  state.pid = pid; openOnly(pid); state.bid = null; state.board = null; state.pageId = null; state.htmlId = id; state.htmlText = !!opts.text || !htmlOn();
  state.touched.delete(touchKey(pid, 'html', id));
  render();
}
const htmlPageOf = (pid, id) => ((state.projects.find((p) => p.id === pid) || {}).htmlPages || []).find((x) => x.id === id);
ABBR.html = 'HTML'; KIND_ICONS.html = 'code-xml';
async function renderHtmlPage() {
  const pid = state.pid, id = state.htmlId, pg = htmlPageOf(pid, id), asText = state.htmlText || !htmlOn();
  $('#hTitle').textContent = pg ? pg.title : id;
  $('#hModeSeg').classList.toggle('hidden', !htmlOn());   // Page | Source, the same switch as a markdown page's (stage 10d)
  $('#hModeSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.mode === 'source') === !!asText)));
  $('#hBanner').classList.toggle('hidden', htmlOn());
  $('#hFrame').classList.toggle('hidden', asText); $('#hText').classList.toggle('hidden', !asText);
  if (asText) {
    unloadHtmlFrame();
    const r = await window.api.htmlPageText(pid, id);
    if (state.htmlId !== id) return;
    if (r.missing || r.error) { $('#hText').value = ''; hint(r.error || 'That page was not found. It may have been renamed or deleted.'); return; }
    // hold back only while you are typing in this same page's source: another page's text must never stay in the box
    // (it would then be saved over this page; found when the kit failed once)
    const ta = $('#hText'), mine = ta.dataset.page === pid + '/' + id;
    if (!mine || document.activeElement !== ta) { ta.value = r.text; ta.dataset.page = pid + '/' + id; state.htmlTextDirty = false; }
  } else {
    const r = await window.api.htmlPageUrl(pid, id);
    if (state.htmlId !== id) return;
    if (r.missing) { hint('That page was not found. It may have been renamed or deleted.'); return; }
    if ($('#hFrame').dataset.src !== r.url) { $('#hFrame').dataset.src = r.url; $('#hFrame').src = r.url; }
  }
  if (typeof cmtAfterRender === 'function') cmtAfterRender();   // comments (12g-comments.js); their marks come when the frame has loaded
}
function reloadHtmlFrame() { const f = $('#hFrame'); if (f.dataset.src) f.src = f.dataset.src; }
// A page out of sight is emptied, so its sound or animation stops (the maintainer, 2026-10-27: a looping sound played on after leaving)
function unloadHtmlFrame() { const f = $('#hFrame'); if (f.dataset.src || f.getAttribute('src')) { f.dataset.src = ''; f.removeAttribute('src'); f.src = 'about:blank'; } }
async function saveHtmlText() {
  clearTimeout(htmlTextTimer); if (!state.htmlId || !state.htmlTextDirty || state.htmlClash) return;   // a clash waits for your choice
  const r = await window.api.htmlPageSave(state.pid, state.htmlId, $('#hText').value);
  if (r && r.error) { problem('Could not save the page', r.error); return; }
  state.htmlTextDirty = false; $('#saved').textContent = 'Autosaved ' + clock(Date.now());
}
$('#hText').addEventListener('input', () => { state.htmlTextDirty = true; clearTimeout(htmlTextTimer); htmlTextTimer = setTimeout(saveHtmlText, 1200); });
$('#hModeSeg').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-mode]'); if (!b || (b.dataset.mode === 'source') === !!state.htmlText) return;
  await saveHtmlText(); state.htmlText = !state.htmlText; $('#hFrame').dataset.src = ''; renderHtmlPage();
});
$('#hMore').addEventListener('click', (e) => {   // "…": the rarer actions, as on a markdown page
  e.stopPropagation(); const r = $('#hMore').getBoundingClientRect(), pid = state.pid, id = state.htmlId; if (!id) return;
  showCtx(Math.round(r.right - 220), Math.round(r.bottom + 4), [['Show in folder', () => window.api.showInFolder(pid, 'page', id + '.html')], ['Delete page…', () => deleteHtmlPage(pid, id), true]]);
});
async function deleteHtmlPage(pid, id) {
  const pg = htmlPageOf(pid, id);
  // step 18c (the maintainer, 2026-11-29): no "Are you sure?"; it goes to Recently deleted and the message offers Undo
  const r = await window.api.htmlPageDelete(pid, id);
  if (state.htmlId === id) { state.htmlId = null; await refreshProjects(); openProject(pid); } else { await refreshProjects(); renderLeft(); }
  refreshDeleted(true);
  if (r && r.batch) offerUndoHeld(r.batch, 1, `"${pg ? pg.title : id}" deleted. It is in Recently deleted.`);
}
// a row in the Files tab, under the project's pages
function htmlPageRow(p, pg, cur) {
  const isActive = cur && state.htmlId === pg.id;
  const { w, b } = tnode(2, { sel: isActive, dot: isTouched(p.id, 'html', pg.id), dotTip: touchedTip(p.id, 'html', pg.id) });
  b.set(null, kindIcon('html', 'c-page'), pg.title); b.title = 'An HTML page (shown in a sealed box). Right-click for more.';
  b.addEventListener('click', () => openHtmlPage(p.id, pg.id));
  w.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); showCtx(e.clientX, e.clientY, [['Open', () => openHtmlPage(p.id, pg.id)], ['Show source', () => openHtmlPage(p.id, pg.id, { text: true })], ['Show in folder', () => window.api.showInFolder(p.id, 'page', pg.id + '.html')], ['Delete…', () => deleteHtmlPage(p.id, pg.id), true]]); });
  return w;
}
// A web link clicked in the box (main/html-pages.js adds the script that sends it): opened in the browser, http and https only.
window.addEventListener('message', (e) => {
  const f = $('#hFrame'); if (!f || e.source !== f.contentWindow || !e.data || typeof e.data.doughnutOpen !== 'string') return;
  if (/^https?:\/\/[^\s]+$/i.test(e.data.doughnutOpen)) window.api.openUrl(e.data.doughnutOpen);
});
// Changed outside (an agent) while you were changing the source: nothing is saved over it until you choose.
function htmlClash(who) {
  state.htmlClash = true; clearTimeout(htmlTextTimer);
  $('#hClashText').textContent = 'This page was changed ' + (who ? 'by ' + who + ' ' : 'outside the app ') + 'while you were changing its source.';
  $('#hClash').classList.remove('hidden');
}
function endHtmlClash() { state.htmlClash = false; $('#hClash').classList.add('hidden'); }
$('#hTheirs').addEventListener('click', () => { endHtmlClash(); state.htmlTextDirty = false; $('#hText').blur(); reloadHtmlFrame(); renderHtmlPage(); status('Showing their version'); });
$('#hMine').addEventListener('click', () => { endHtmlClash(); saveHtmlText().then(() => status('Your version is saved')); });
// A link to another of the app's HTML pages opens it here (main/window.js catches it; a regression test 2026-11-07: they opened in the browser)
window.api.onOpenHtmlLink((n) => { if (n && n.pid && n.id) openHtmlPage(n.pid, n.id); });
