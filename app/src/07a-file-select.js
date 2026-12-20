// ----- Files tab multi-select: boards, pages and asset files can be selected and deleted together -----
// Cards and linked folders are left out on purpose: cards are not files, and unlinking a folder is not deleting it.
// Rows hidden by folding a folder drop out of the selection, so nothing unseen gets deleted.
// Works like Windows File Explorer: a plain click selects that row (and still opens boards, pages and cards), Ctrl+click adds.
// Every row can be selected except projects and linked folders. A file listed under a page is the same file as in assets, so both rows light up.
// Asset files open on double-click (they open in another program), so a single click just selects them.
const fileSel = makeSelection(), fileInfo = new Map();
const filesMany = () => fileSel.keys.size > 1;
const selShown = () => fileSel.keys.size > 0;
function clearFileSel() { fileSel.keys.clear(); paintFileSel(); }
// Repaint the selection in place: re-drawing the panel between the two clicks of a double-click would lose the double-click.
function paintFileSel() {
  document.querySelectorAll('#left .tw[data-sel]').forEach((w) => w.classList.toggle('msel', selShown() && fileSel.keys.has(w.dataset.sel)));
  $('#left').classList.toggle('has-msel', filesMany());   // the open board or page then keeps only its thin bar, so "open" does not look "selected"
  const lab = document.querySelector('#left .flabel'); if (lab) fillFileLabel(lab);
}
function fillFileLabel(lab) {
  lab.replaceChildren(el('span', '', selShown() ? fileSel.keys.size + ' selected' : 'Workspace'), el('span', 'sp'));
  if (selShown()) {
    const clr = el('button', '', 'Clear'); clr.title = 'Clear the selection (Esc)'; clr.addEventListener('click', clearFileSel);
    const gone = selDeleted();
    if (gone.length) {   // items in Recently deleted: put back, or on to the Recycle Bin now
      const res = el('button', '', 'Restore'); res.title = 'Put everything selected back where it was'; res.addEventListener('click', (e) => { e.stopPropagation(); restoreDeleted(selDeleted()); });
      const now = el('button', '', 'Delete now…'); now.title = 'Send everything selected to the Recycle Bin now (Delete key)'; now.addEventListener('click', (e) => { e.stopPropagation(); removeDeleted(selDeleted()); });
      lab.append(clr, res, now);
    } else {
      const del = el('button', '', 'Delete…'); del.title = 'Delete everything selected; it waits 30 days in Recently deleted (Delete key)'; del.addEventListener('click', (e) => { e.stopPropagation(); deleteSelectedFiles(); });
      lab.append(clr, del);
    }
  } else {
    const ca = el('button', '', 'Collapse all'); ca.title = 'Fold every project so only the titles show';
    ca.addEventListener('click', () => { state.open.clear(); renderLeft(); });
    lab.append(ca);
  }
}
function selectable(w, b, info) {
  const key = info.kind + '|' + info.pid + '|' + info.id;
  fileInfo.set(key, info); if (!fileSel.order.includes(key)) fileSel.order.push(key); w.dataset.sel = key;
  if (selShown() && fileSel.keys.has(key)) w.classList.add('msel');
  b.title += '\nCtrl+click or Shift+click to select several.';
  b.addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); });   // no text highlighting on Shift+click
  // These listeners capture, so they run before the row's own ones: a Ctrl or Shift click only selects, it does not open.
  b.addEventListener('click', (e) => { oneZone(key); if (selClick(fileSel, key, e)) e.stopImmediatePropagation(); paintFileSel(); }, true);
  b.addEventListener('dblclick', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) e.stopImmediatePropagation(); }, true);
  w.addEventListener('contextmenu', (e) => {
    if (!filesMany()) return;
    if (!fileSel.keys.has(key)) { fileSel.keys.clear(); paintFileSel(); return; }   // right-clicking outside the selection: that row's own menu
    e.preventDefault(); e.stopImmediatePropagation();
    const del = selDeleted();
    showCtx(e.clientX, e.clientY, [...(del.length ? deletedMenu(del) : [['Delete ' + fileSel.keys.size + ' selected…', deleteSelectedFiles, true]]), ['Clear selection', clearFileSel]]);
  }, true);
}
document.addEventListener('keydown', (e) => {
  if (!selShown() || state.leftTab === 'tools' || $('#dlg').open || !lb.classList.contains('hidden')) return;   // the viewer has its own keys
  const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;   // typing, or a terminal
  if (e.key === 'Escape') clearFileSel(); else if (e.key === 'Delete') { e.preventDefault(); deleteSelectedFiles(); }
  else if (e.key === ' ') {   // Space previews the selected file
    const key = [...fileSel.keys].find((k) => k.startsWith('asset|')), w = key && document.querySelector(`#left .tw[data-sel="${CSS.escape(key)}"]`);
    if (w && !w.dataset.dir) { e.preventDefault(); const [, pid, ...rest] = key.split('|'); openFilesViewer(pid, rest.join('|')); }
  }
});
// Everything goes to Recently deleted (30 days, then the Recycle Bin), cards included, with no question first (step 18c).
// Files still in use ask once: wherever they were used shows a "Missing file" placeholder instead (see 06-cards.js).
// Undo for a Files tab delete: the Undo button (8 s) or Ctrl+Z (2 minutes) puts the batch back, cards and all. After that
// the items can still be restored one by one from Recently deleted.
let heldUndo = null;   // { batch, at, timer }
const HOLD_MS = 120000;
function offerUndoHeld(batch, n, text) {
  if (heldUndo) clearTimeout(heldUndo.timer);   // only the newest batch can be undone; earlier ones stay in Recently deleted
  heldUndo = { batch, at: Date.now(), timer: setTimeout(() => { if (heldUndo && heldUndo.batch === batch) heldUndo = null; }, HOLD_MS) };
  undoToast(text || (n === 1 ? '1 item deleted. It is in Recently deleted.' : n + ' items deleted. They are in Recently deleted.'), undoHeld);
}
async function undoHeld() {
  const h = heldUndo; if (!h) return; heldUndo = null; clearTimeout(h.timer);
  const r = await window.api.restoreHeld(h.batch).catch(() => ({ restored: 0, clashes: ['(could not be put back)'], noProject: [] }));
  deletedStack = deletedStack.filter((d) => d.batch !== h.batch);
  if (state.board && state.bid) { try { state.board = (await window.api.loadBoard(state.pid, state.bid)).board; } catch { /* drawn from what it has */ } }
  await refreshProjects(); render(); refreshDeleted(true);
  if (!restoreProblems(r)) status(r.restored === 1 ? 'Put back' : r.restored + ' items put back');
}
// Says why something could not be put back; true if anything was left behind.
function restoreProblems(r) {
  const why = [r.clashes.length ? `Something new already has the name of ${r.clashes.join(', ')}. Rename or delete the new one, then restore again.` : '',
    (r.noProject || []).length ? `The project of ${r.noProject.join(', ')} is deleted too. Restore the project first.` : '',
    (r.noBoard || []).length ? `The board of ${r.noBoard.join(', ')} is not there any more. Restore the board first.` : ''].filter(Boolean);
  if (why.length) problemToast('Some items were not put back', why.join('\n\n') + '\n\nThey stay in Recently deleted, at the bottom of the Files tab.');
  return why.length > 0;
}

// ----- Recently deleted, at the bottom of the Files tab (feature area): Restore or Delete now, for 30 days -----
let deletedItems = [], deletedAt = 0;
async function refreshDeleted(now) {   // asks the background for the list; redraws only when it changed
  if (!now && Date.now() - deletedAt < 2000) return;
  deletedAt = Date.now();
  let list = []; try { list = await window.api.deletedList(); } catch { return; }
  if (JSON.stringify(list) === JSON.stringify(deletedItems)) return;
  deletedItems = list; if (state.leftTab !== 'tools') renderLeft();
}
// An agent deleted something: the list refreshes; many deletes by one session in a few minutes get a hint, never a pop-up.
window.api.onDeletedChanged((many) => {
  refreshDeleted(true);
  if (many) hint(`${many.who.replace(/, session.*/, '')} has deleted more than 5 things in the last few minutes. They are in Recently deleted, at the bottom of the Files tab.`);
});
const DELETED_ICON = { page: 'page', html: 'page', board: 'board', asset: 'file', card: 'note' };
// Pinned at the foot of the Files tab, above Open Workspace Folder (stage 10f), so it is never lost under a long tree;
// opened, its items show just above it in a list of their own.
function renderDeleted(foot) {
  refreshDeleted();
  if (!deletedItems.length) return;
  const open = !!state.settings.deletedOpen;
  const head = el('button', 'delhead deleted-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
  head.innerHTML = icon('trash-2', 15); head.append(el('span', '', 'Recently deleted'), el('span', 'tcnt', String(deletedItems.length)));
  head.title = 'Pages, boards, files and projects deleted in the last 30 days. Click an item to restore it or delete it now. After 30 days they go to the Recycle Bin.';
  head.addEventListener('click', () => { state.settings.deletedOpen = !open; persistSettings(); renderLeft(); });
  const l = el('div', 'dellist');
  foot.append(...(open ? [l] : []), head);
  if (!open) return;
  deletedItems.forEach((d) => {
    const { w: dw, b: db } = tnode(0, { cls: 'deleted' });
    const icon = d.kind === 'project' ? `<span class="ti c-proj">${svgIcon('proj')}</span>` : kindIcon(DELETED_ICON[d.kind] || 'file');
    db.set(null, icon, d.label, el('span', 'tcnt', d.daysLeft + 'd'));
    const when = whenAt(d.at);
    db.title = `${d.kind === 'card' ? 'A card: ' : ''}${d.label}${d.project ? ' (in ' + d.project + ')' : ''}\nDeleted ${when} by ${d.by || 'you'}. ${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'} left before it goes to the Recycle Bin.\nClick to restore it or delete it now.`;
    db.title += '\nDouble-click to restore it. Right-click for Restore or Delete now.';
    // Like the rest of the Files tab (the maintainer, 2026-10-23): a click selects, Ctrl or Shift adds, double-click restores.
    selectable(dw, db, { kind: 'deleted', pid: d.batch, id: String(d.index), label: d.label, item: d });
    db.addEventListener('dblclick', (e) => { if (!(e.ctrlKey || e.metaKey || e.shiftKey)) restoreDeleted([d]); });
    dw.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); showCtx(e.clientX, e.clientY, deletedMenu([d])); });
    l.append(dw);
  });
}
const deletedMenu = (list) => {
  const n = list.length === 1 ? '' : ' ' + list.length;
  return [['Restore' + n, () => restoreDeleted(list)], [`Delete${n} now…`, () => removeDeleted(list), true]];
};
// Several from one batch: the highest place in the list first, so the places of the others do not move.
const byPlace = (list) => [...list].sort((a, b) => (a.batch === b.batch ? b.index - a.index : a.batch < b.batch ? -1 : 1));
async function restoreDeleted(list) {
  const all = { restored: 0, clashes: [], noProject: [], noBoard: [] };
  for (const d of byPlace(list)) {
    const r = await window.api.deletedRestore(d.batch, d.index).catch(() => ({ restored: 0, clashes: [d.label], noProject: [] }));
    all.restored += r.restored; all.clashes.push(...r.clashes); all.noProject.push(...(r.noProject || [])); all.noBoard.push(...(r.noBoard || []));
  }
  clearFileSel(); await refreshProjects(); render(); refreshDeleted(true);
  if (!restoreProblems(all)) status(list.length === 1 ? `Put back: ${list[0].label}` : `${all.restored} items put back`);
}
async function removeDeleted(list) {
  const what = list.length === 1 ? `"${list[0].label}"` : `${list.length} items`;
  if (!(await confirmBox('Delete now?', `Send ${what} to the Recycle Bin now, instead of after the 30 days? You can still get ${list.length === 1 ? 'it' : 'them'} back from the Windows Recycle Bin.`, 'Delete now', true))) return;
  const failed = [];
  for (const d of byPlace(list)) { const r = await window.api.deletedRemove(d.batch, d.index).catch(() => ({ removed: 0 })); if (!r.removed) failed.push(d.label); }
  clearFileSel(); refreshDeleted(true);
  if (failed.length) problemToast('Not deleted', `These could not be sent to the Recycle Bin (perhaps a file in one is open in another program), so they stay in Recently deleted: ${failed.join(', ')}.`);
  else status(list.length === 1 ? `Sent to the Recycle Bin: ${list[0].label}` : `${list.length} items sent to the Recycle Bin`);
}
// A selection is either items in your projects or items in Recently deleted, never both (their actions differ).
const selDeleted = () => [...fileSel.keys].map((k) => fileInfo.get(k)).filter((x) => x && x.kind === 'deleted').map((x) => x.item);
function oneZone(key) {
  const del = key.startsWith('deleted|');
  [...fileSel.keys].forEach((k) => { if (k.startsWith('deleted|') !== del) fileSel.keys.delete(k); });
}
document.addEventListener('keydown', (e) => {
  if (!heldUndo || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || Date.now() - heldUndo.at > HOLD_MS) return;
  const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  e.preventDefault(); e.stopImmediatePropagation(); undoHeld();
}, true);   // first, so the board's own Ctrl+Z (cards) does not run as well

async function deleteSelectedFiles() {
  const binned = selDeleted(); if (binned.length) return removeDeleted(binned);   // the Delete key in Recently deleted: on to the Recycle Bin
  const list = [...fileSel.keys].map((k) => fileInfo.get(k)).filter(Boolean); if (!list.length) return;
  const of = (kind) => list.filter((x) => x.kind === kind);
  const going = new Set(list.map((x) => x.kind + '|' + x.pid + '|' + x.id));
  const cards = of('card').filter((x) => !going.has('board|' + x.pid + '|' + x.bid));   // cards on a board that is going anyway need no extra step
  const offBoard = cards.filter((x) => !(x.pid === state.pid && x.bid === state.bid && state.board));
  const usedBy = (x) => {   // what will still use this file after the boards and pages in this same batch are gone
    const p = state.projects.find((q) => q.id === x.pid) || {}, f = (filesOf(x.pid) || []).find((y) => y.name === x.id); if (!f) return [];
    return [...(f.boards || []).filter((b) => !going.has('board|' + x.pid + '|' + b)).map((b) => 'board "' + ((p.boards || []).find((q) => q.id === b) || { title: b }).title + '"'),
      ...f.pages.filter((pg) => !going.has('page|' + x.pid + '|' + pg)).map((pg) => 'page "' + pageTitleOf(x.pid, pg) + '"'),
      ...(f.groups || []).filter((g) => !going.has('asset|' + x.pid + '|' + g.id + '.versions.md')).map((g) => 'version group "' + g.name + '"'),
      ...(p.cover === x.id ? ['the project cover'] : [])];
  };
  const inUse = of('asset').map((x) => [x, usedBy(x)]).filter(([, u]) => u.length);
  // One way of deleting (step 18c, the maintainer 2026-11-29): no "Are you sure?", everything goes to Recently deleted, cards too, in
  // one batch that Undo brings back. The one question left: files still in use, because they leave a "Missing file" behind.
  if (inUse.length && !(await confirmBox('Delete files that are still in use?', 'These show a "Missing file" placeholder where they were used:\n' + inUse.map(([x, u]) => `• ${x.label} (${u.join(', ')})`).join('\n') + '\n\nThey wait in Recently deleted for 30 days.', 'Delete anyway', true))) return;
  let leave = false, gone = 0; const kept = [], failed = [];
  for (const x of of('page')) if (x.pid === state.pid && state.pageId === x.id) { clearTimeout(pageTimer); state.editing = false; leave = true; }   // so the open page is not saved again after it is deleted
  for (const x of of('board')) if (x.pid === state.pid && state.bid === x.id) leave = true;
  // cards: taken off their boards first (the open one in memory, others on disk), then kept whole with their place
  const held = [], here = cards.filter((x) => !offBoard.includes(x));
  here.forEach((x) => { const i = state.board.items.findIndex((it) => it.id === x.itemId); if (i >= 0) held.push({ pid: x.pid, kind: 'card', id: x.itemId, bid: x.bid, card: state.board.items.splice(i, 1)[0], index: i, label: x.label }); });
  if (here.length && !leave) await save();
  const byBoard = {}; offBoard.forEach((x) => { (byBoard[x.pid + '|' + x.bid] = byBoard[x.pid + '|' + x.bid] || []).push(x); });
  for (const group of Object.values(byBoard)) {
    const { pid, bid } = group[0], ids = new Set(group.map((x) => x.itemId));
    try {
      const r = await window.api.loadBoard(pid, bid), items = r.board.items || [];
      items.forEach((it, i) => { if (ids.has(it.id)) held.push({ pid, kind: 'card', id: it.id, bid, card: it, index: i, label: itemName(it) }); });
      r.board.items = items.filter((it) => !ids.has(it.id)); await window.api.saveBoard(pid, bid, r.board); delete state.cache[pid + '/' + bid];
    } catch { group.forEach((x) => failed.push(x.label)); }
  }
  const toHold = [...of('page'), ...of('board'), ...of('asset')].map((x) => ({ pid: x.pid, kind: x.kind, id: x.id, label: x.label }));
  let res = { batch: null, failed: [] };
  try { if (toHold.length || held.length) res = await window.api.holdDelete([...toHold, ...held]); } catch { res.failed = [...toHold, ...held].map((x) => String(x.id)); }
  [...toHold, ...held].forEach((x) => { if (res.failed.includes(String(x.id))) failed.push(x.label); else gone++; });
  fileSel.keys.clear(); await refreshProjects();
  if (leave) await openProject(state.pid); else render();
  // Pictures already shown may be kept in memory, so ask for the deleted ones again: the error then swaps in the placeholder.
  const deleted = new Set(inUse.map(([x]) => x.id));
  if (deleted.size) document.querySelectorAll('img').forEach((im) => { if (/^file:.*\/assets\//.test(im.src) && deleted.has(safeDec(im.src.split('/assets/').pop().split(/[?#]/)[0]))) im.src = im.src.split('?')[0] + '?gone=' + Date.now(); });
  status(gone + (gone === 1 ? ' item' : ' items') + ' deleted');
  if (res.batch) { if (held.length) deletedStack.push({ batch: res.batch, pid: state.pid, bid: state.bid, n: held.length, files: true }); offerUndoHeld(res.batch, gone); refreshDeleted(true); }
  if (kept.length || failed.length) {
    problemToast('Some items were not deleted', [kept.length ? `Still in use, so kept: ${kept.join(', ')}.` : '', failed.length ? `Could not be deleted (perhaps open in another program): ${failed.join(', ')}.` : ''].filter(Boolean).join('\n'));
  }
}

// ----- drag a box to select several rows (Files tab). A short drag does not count, so clicks still work. Ctrl+drag adds to the selection. -----
let marquee = null;
$('#left').addEventListener('mousedown', (e) => {
  if (e.button !== 0 || state.leftTab === 'tools' || e.target.closest('.lhead, input, textarea, .secplus')) return;
  const l = $('#left'), r = l.getBoundingClientRect();
  marquee = { x: e.clientX - r.left, y: e.clientY - r.top + l.scrollTop, add: e.ctrlKey || e.metaKey, base: new Set(fileSel.keys), box: null };
});
document.addEventListener('mousemove', (e) => {
  if (!marquee) return;
  const l = $('#left'), r = l.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top + l.scrollTop;
  if (!marquee.box) {
    if (Math.hypot(x - marquee.x, y - marquee.y) < 6) return;
    marquee.box = el('div', 'marquee'); l.append(marquee.box); l.classList.add('marq'); window.getSelection().removeAllRanges();
  }
  if (e.clientY < r.top + 24) l.scrollTop -= 14; else if (e.clientY > r.bottom - 24) l.scrollTop += 14;   // scroll while dragging near the edges
  const top = Math.min(y, marquee.y), bottom = Math.max(y, marquee.y);
  Object.assign(marquee.box.style, { left: Math.min(x, marquee.x) + 'px', top: top + 'px', width: Math.abs(x - marquee.x) + 'px', height: (bottom - top) + 'px' });
  fileSel.keys = new Set(marquee.add ? marquee.base : []);
  document.querySelectorAll('#left .tw[data-sel]').forEach((w) => {
    const wr = w.getBoundingClientRect(), wt = wr.top - r.top + l.scrollTop;
    if (wt < bottom && wt + wr.height > top) fileSel.keys.add(w.dataset.sel);
  });
  const keys = [...fileSel.keys];   // a box over both kinds keeps the project items (one kind at a time, see oneZone)
  if (keys.some((k) => k.startsWith('deleted|')) && keys.some((k) => !k.startsWith('deleted|'))) keys.forEach((k) => { if (k.startsWith('deleted|')) fileSel.keys.delete(k); });
  paintFileSel();
});
// Dragging a row out (onto a board or page) is not a box selection: drop the box and keep the selection as it was.
$('#left').addEventListener('dragstart', () => {
  if (!marquee) return;
  if (marquee.box) { marquee.box.remove(); $('#left').classList.remove('marq'); fileSel.keys = new Set(marquee.base); paintFileSel(); }
  marquee = null;
});
document.addEventListener('mouseup', () => {
  if (!marquee) return;
  const dragged = !!marquee.box;
  if (dragged) {
    marquee.box.remove(); $('#left').classList.remove('marq');
    // the mouse-up may also count as a click on a row; swallow it so the drag does not open anything
    const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, true), 0);
  }
  marquee = null;
});
