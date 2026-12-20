// ---------- live updates: things an agent creates or changes show up straight away ----------
// What the app can know: a board or page file changed on disk, and it was not this app that wrote it.
// What it cannot know: which agent did it, or whether the agent has finished.
state.touched = new Set();     // "pid|board|id" or "pid|page|id": changed outside the app and not looked at yet
let lastKey = 0;
window.addEventListener('keydown', () => { lastKey = Date.now(); }, true);
const touchKey = (pid, kind, id) => pid + '|' + kind + '|' + id;
const isTouched = (pid, kind, id) => state.touched.has(touchKey(pid, kind, id));
// Changes made through the app's own MCP tools say who made them: "Codex, session 'UV practice'"
state.touchedBy = new Map();
const touchedTip = (pid, kind, id) => { const w = state.touchedBy.get(touchKey(pid, kind, id)); return w ? 'Changed by ' + w : 'Changed outside the app'; };
const projectTouched = (pid) => { for (const k of state.touched) if (k.startsWith(pid + '|')) return true; return false; };
const kindTouched = (pid, kind) => { for (const k of state.touched) if (k.startsWith(pid + '|' + kind + '|')) return true; return false; };

// True while the person is typing (in a note or page, or recently in a terminal), so nothing should jump around.
function userBusy() {
  const a = document.activeElement, tag = a && a.tagName;
  const field = a && (tag === 'TEXTAREA' || tag === 'INPUT' || a.isContentEditable) && !a.closest('.termbox');
  return !!field || Date.now() - lastKey < 3000 || !!state.editing;
}

let pendingFocus = null, focusTimer = null;
function tryFocusPending() {
  clearTimeout(focusTimer); focusTimer = null;
  if (!pendingFocus) return;
  if (userActive()) { focusTimer = setTimeout(tryFocusPending, 1500); return; }   // the same busy check as show_in_app (15c)
  const f = pendingFocus; pendingFocus = null;
  if (f.kind === 'board') openProject(f.pid, f.id); else openPage(f.pid, f.id);
}

let boardReloadTimer = null;
let boardReloadWho = '';
async function reloadOpenBoard() {
  clearTimeout(boardReloadTimer); boardReloadTimer = null;
  if (!state.pid || !state.bid || state.pageId) return;
  if (userBusy()) { boardReloadTimer = setTimeout(reloadOpenBoard, 1500); return; }
  const pid = state.pid, bid = state.bid;
  try {
    const r = await window.api.loadBoard(pid, bid);
    if (state.pid !== pid || state.bid !== bid || !r || !r.board) return;
    r.board.items = r.board.items || [];
    if (JSON.stringify(r.board) === JSON.stringify(state.board)) { boardReloadWho = ''; return; }   // nothing really changed: leave the board (and where you are on it) alone
    state.board = r.board; state.cache[pid + '/' + bid] = state.board.items;
    renderBoard(); renderLeft();   // renderBoard keeps your place (06-cards.js) status(boardReloadWho ? 'Board updated by ' + boardReloadWho : 'This board was updated outside the app'); boardReloadWho = '';
  } catch { /* leave what is on screen */ }
}

window.api.onWorkspaceChanged(async (list) => {
  let newest = null, boardOpenChanged = false, notesChanged = false, htmlOpenChanged = false, kitChanged = false;
  list.forEach((c) => {
    if (c.kind === 'asset') { if (c.pid === state.pid) notesChanged = true; return; }
    if (c.kind === 'kit') { if (c.pid === state.pid) kitChanged = true; return; }   // the project's look: its pages are drawn again below   // a file or its notes changed: the cards' notes marks are looked at again
    const open = c.pid === state.pid && ((c.kind === 'board' && !state.pageId && c.id === state.bid) || (c.kind === 'page' && c.id === state.pageId) || (c.kind === 'html' && c.id === state.htmlId));
    if (open && c.kind === 'html' && !c.self && c.exists) htmlOpenChanged = c.who || true;
    if (c.self) return;
    if (!c.exists) { state.touched.delete(touchKey(c.pid, c.kind, c.id)); return; }
    if (c.kind === 'board' && c.pid === state.pid && c.id === state.bid && !state.pageId) { boardOpenChanged = true; boardReloadWho = c.who || ''; }
    if (!open) { state.touched.add(touchKey(c.pid, c.kind, c.id)); if (c.who) state.touchedBy.set(touchKey(c.pid, c.kind, c.id), c.who); else state.touchedBy.delete(touchKey(c.pid, c.kind, c.id)); }
    else if (c.kind === 'page') status(c.who ? 'Page updated by ' + c.who : 'This page was updated outside the app');   // as an open board says (step 18c)
    newest = c;
  });
  Object.values(state.fcache).forEach((f) => { f.stale = true; });
  if (notesChanged) loadNotes(state.pid);
  try { await refreshProjects(); } catch { return; }
  state.cache = Object.fromEntries(Object.entries(state.cache).filter(([k]) => !list.some((c) => c.kind === 'board' && !c.self && k === c.pid + '/' + c.id)));
  if (!state.pid) renderHome(); else { renderLeft(); renderTop(); }
  if (kitChanged) { if (state.htmlId && !state.htmlText) reloadHtmlFrame(); else if (state.pageId && !state.editing) renderPage(); }
  if (htmlOpenChanged && state.htmlId) { if (!state.htmlTextDirty) { reloadHtmlFrame(); renderHtmlPage(); } else htmlClash(htmlOpenChanged === true ? '' : htmlOpenChanged); status(htmlOpenChanged === true ? 'This page was updated outside the app' : 'Page updated by ' + htmlOpenChanged); }
  if (boardOpenChanged) reloadOpenBoard();
  if (newest && state.settings.autoFocusChanged && !(newest.pid === state.pid && (newest.kind === 'board' ? newest.id === state.bid && !state.pageId : newest.id === state.pageId))) {
    pendingFocus = { pid: newest.pid, kind: newest.kind, id: newest.id }; tryFocusPending();
  }
});
