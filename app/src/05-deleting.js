// Pages, boards, files and projects are not sent straight to the Recycle Bin: they wait in Recently deleted (main/deleted.js).
// ---------- deleting cards (with undo) ----------
// One way of deleting everywhere (step 18c, the maintainer 2026-11-29): a deleted card goes straight to Recently deleted, like a page,
// a board or a file, and stays there 30 days; its picture or model stays in the project's files. Undo (8 s), Ctrl+Z and
// the board's "…" > Restore deleted card bring back the newest ones from this session; Recently deleted has them all.
let deletedStack = [];   // [{ batch, pid, bid, n }], newest last: what this session can undo
const deletedHere = () => deletedStack.filter((d) => d.pid === state.pid && d.bid === state.bid);
function commitDelete() { $('#toast').classList.add('hidden'); }   // leaving a board: nothing waits in memory any more
let toastTimer = null;
// Cards on the open board, already taken off it: saves the board, then keeps them in Recently deleted. Returns the batch.
async function holdCards(list, pid = state.pid, bid = state.bid) {
  await save();
  const r = await window.api.holdDelete(list.map((d) => ({ pid, kind: 'card', id: d.item.id, bid, card: d.item, index: d.index, label: itemName(d.item) }))).catch(() => null);
  if (!r || !r.batch) {   // could not be kept: put them back rather than lose them
    list.slice().reverse().forEach((d) => state.board.items.splice(Math.min(d.index, state.board.items.length), 0, d.item));
    await save(); renderBoard(); problemToast('The card was not deleted', 'It could not be moved to Recently deleted, so it stays on the board.'); return null;
  }
  deletedStack.push({ batch: r.batch, pid, bid, n: list.length }); refreshDeleted(true); return r.batch;
}
async function deleteItem(item) {
  const index = state.board.items.findIndex((i) => i.id === item.id); if (index < 0) return;
  state.board.items.splice(index, 1); renderBoard();
  if (await holdCards([{ item, index }])) undoToast('Card deleted. It is in Recently deleted.');
}
function undoToast(text, onUndo = undoDelete, label = 'Undo') {   // onUndo: what Undo does (cards by default; other lists pass their own)
  const t = $('#toast'), sign = el('span', 'tsign'); sign.innerHTML = icon(label === 'Undo' ? 'undo-2' : 'info', 16);
  t.replaceChildren(sign, el('span', 'tmsg', text));
  const u = el('button', '', label); u.type = 'button'; u.addEventListener('click', () => { t.classList.add('hidden'); onUndo(); });
  const x = el('button', 'tx'); x.type = 'button'; x.innerHTML = icon('x', 14); x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => t.classList.add('hidden'));
  t.append(u, x, el('span', 'tbar'));
  onTop[0].append(t); placeToasts();   // one corner for every toast (stage 10f), inside a pop-up when one is open
  t.classList.add('hidden'); void t.offsetWidth; t.classList.remove('hidden');   // the bar starts again
  const arm = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), TOAST_MS); };
  t.onmouseenter = () => clearTimeout(toastTimer); t.onmouseleave = () => { const b = t.querySelector('.tbar'); if (b) { b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; } arm(); };
  arm();
}
const TOAST_MS = 8000;
// Undo, Ctrl+Z and Restore deleted card: the newest batch deleted on this board comes back, cards at their old places.
async function undoDelete() {
  const d = deletedHere().pop(); if (!d) return;
  deletedStack.splice(deletedStack.indexOf(d), 1); $('#toast').classList.add('hidden');
  const r = await window.api.restoreHeld(d.batch).catch(() => ({ restored: 0, clashes: ['(could not be put back)'], noProject: [] }));
  if (state.pid === d.pid && state.bid === d.bid) { try { state.board = (await window.api.loadBoard(d.pid, d.bid)).board; } catch { /* drawn from what it has */ } renderBoard(); }
  renderLeft(); refreshDeleted(true);
  if (!restoreProblems(r)) status(r.restored === 1 ? 'Card restored' : r.restored + ' cards restored');
}
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
  const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (!state.board || $('#boardView').classList.contains('hidden')) return;
  e.preventDefault(); undoDelete();
});
