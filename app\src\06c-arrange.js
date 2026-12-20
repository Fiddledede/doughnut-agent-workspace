// ---------- arranging a board (to-do 9, stage 1): a Sort button, and dragging cards into your own order ----------
// The order rules are in 06b-board-order.js. Cards are dragged by their grip (⠿, bottom left), so typing in a note,
// a video's controls and a waveform keep their own clicks. Dragging works in the Cards view; the Timeline is by date.
const CARD_DRAG = 'application/x-doughnut-card';
function sortButton() {
  const b = el('button', 'sortbtn iconword'), name = boardSortName(state.board), tl = state.view !== 'board' || state.board.items.length < 2; b.type = 'button';
  b.innerHTML = icon('arrow-up-down', 16) + '<span class="lbl"></span>' + icon('chevron-down', 14, 'chev'); b.querySelector('.lbl').textContent = name;
  b.setAttribute('aria-label', 'Sort: ' + name);
  b.title = state.view !== 'board' ? 'The timeline is always by date' : tl ? 'Nothing to sort yet' : 'Sort: ' + name + '. Dragging a card by its grip switches to My order.';
  if (tl) b.setAttribute('aria-disabled', 'true');   // dimmed with its reason, not hidden (stage 10d)
  b.addEventListener('click', (e) => {
    e.stopPropagation(); if (tl) { hint(b.title); return; } const r = b.getBoundingClientRect(), now = state.board.sort || 'newest';
    showCtx(r.left, r.bottom + 4, BOARD_SORTS.map(([id, label]) => [(id === now ? '✓ ' : '') + label, () => setBoardSort(id)]));
  });
  return b;
}
async function setBoardSort(id) {
  const b = state.board; if (!b) return;
  if (id === 'tags') {
    const tags = Object.keys(tagCounts()).sort();
    if (!tags.length) { hint('This board has no tags yet. Add #tags to cards first.'); return; }
    const picked = await pickTags(tags, b.sortTags || []); if (!picked) return;
    if (!picked.length) { hint('Pick at least one tag to put first.'); return; }
    b.sortTags = picked;
  }
  if (id === 'mine' && !Array.isArray(b.order)) b.order = boardOrder(b.items, b).map((i) => i.id);   // start from what is shown now
  b.sort = id; save(); renderBoard(); status('Sorted: ' + boardSortName(b));
}
function pickTags(tags, chosen) {   // a short list of the board's tags with tick boxes
  return new Promise((resolve) => {
    const d = $('#dlg'); d.replaceChildren(); d.style.width = '';
    const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', 'Tags first'), el('p', 'msg', 'Cards with these tags come first (the more of them, the higher); the rest follow, newest first.'));
    const list = el('div', 'tagpicks'); const boxes = tags.map((t) => { const l = el('label', 'tagopt'), cb = el('input'); cb.type = 'checkbox'; cb.value = t; cb.checked = chosen.includes(t); l.append(cb, el('span', '', '#' + t)); list.append(l); return cb; });
    const row = el('div', 'row'), cancel = el('button', '', 'Cancel'), ok = el('button', 'primary', 'Sort'); cancel.type = 'button'; ok.type = 'submit'; row.append(ok, cancel);
    f.append(list, row); d.append(f);
    let done = false; const finish = (v) => { if (done) return; done = true; if (d.open) d.close(); resolve(v); };
    cancel.addEventListener('click', () => finish(null)); d.addEventListener('cancel', () => finish(null), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish(boxes.filter((x) => x.checked).map((x) => x.value)); });
    d.showModal(); ok.focus();
  });
}
// Move a card before or after another (ids), switching the board to My order. Hidden cards (filtered out) keep their places.
function moveCard(id, targetId, after) {
  const b = state.board; if (!b || id === targetId) return;
  const ids = boardOrder(b.items, b).map((i) => i.id).filter((x) => x !== id);
  const at = ids.indexOf(targetId); if (at < 0) return;
  ids.splice(at + (after ? 1 : 0), 0, id);
  const was = b.sort || 'newest'; b.order = ids; b.sort = 'mine'; save(); renderBoard();
  status(was === 'mine' ? 'Card moved' : 'Card moved. The board now keeps your own order (Sort: My order)');
}
// The handle (stage 10c, agreed with the maintainer 2026-11-15): a faint row of dots along the card's top, always there, a full bar on
// hover (NN/g: hover-only handles are hard to find). Drag it: the card follows the pointer, a dashed space shows where it
// will land, and the other cards slide aside in 100 ms. A card moves when the pointer is well inside it (not at its edge)
// and not straight back for a moment, so nothing jitters. Keyboard: Tab to the handle, Space to pick up, arrow keys, Space to
// put down (WCAG 2.5.7: every drag has another way; "Move to…" in the card's "…" is the third).
const GRIP_SVG = '<svg viewBox="0 0 18 12" width="18" height="12" fill="currentColor" aria-hidden="true"><circle cx="5" cy="3.5" r="1.3"/><circle cx="9" cy="3.5" r="1.3"/><circle cx="13" cy="3.5" r="1.3"/><circle cx="5" cy="8.5" r="1.3"/><circle cx="9" cy="8.5" r="1.3"/><circle cx="13" cy="8.5" r="1.3"/></svg>';
let cardHeld = null;   // keyboard: the id of the card picked up
function addGrip(c, item) {
  if (state.view !== 'board') return;
  const g = el('button', 'cardgrip'); g.type = 'button'; g.innerHTML = GRIP_SVG; g.title = 'Drag to move (or Space, then the arrow keys)'; g.setAttribute('aria-label', 'Move this card');
  g.addEventListener('pointerdown', (e) => { if (e.button === 0) startCardDrag(e, c, item); });
  g.addEventListener('keydown', (e) => cardKey(e, item));
  c.prepend(g);
  if (cardHeld === item.id) c.classList.add('held');
}
// the cards shown, as columns of real elements: laid out again from an order, with the others sliding to their places
function boardCols() { return [...document.querySelectorAll('#content .grid .gcol')]; }
function relayoutCards(order, animate) {
  const cols = boardCols(); if (!cols.length) return;
  const els = new Map([...document.querySelectorAll('#content .grid .card, #content .grid .cardph')].map((x) => [x.dataset.id, x]));
  const was = animate ? new Map([...els].map(([k, x]) => [k, x.getBoundingClientRect()])) : null;
  const h = cols.map(() => 0);
  for (const id of order) { const x = els.get(id); if (!x) continue; const k = h.indexOf(Math.min(...h)); cols[k].append(x); h[k] += x.offsetHeight + 12; }
  if (!was || state.settings.calm || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [k, x] of els) { const a = was.get(k), b = x.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top; if ((dx || dy) && !x.classList.contains('cardph')) x.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 100, easing: 'cubic-bezier(.65, 0, .35, 1)' }); }
}
function startCardDrag(e, c, item) {
  e.preventDefault(); const r0 = c.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top;
  let order = boardOrder(visibleItems(), state.board).map((i) => i.id), moved = false, last = null, lit = null;
  const ph = el('div', 'cardph'); ph.dataset.id = item.id; ph.style.height = r0.height + 'px';
  const ghost = c.cloneNode(true); ghost.classList.add('cardghost'); ghost.style.cssText = `position:fixed;left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;margin:0;pointer-events:none;z-index:70`;
  const start = { x: e.clientX, y: e.clientY };
  const begin = () => { moved = true; c.replaceWith(ph); document.body.append(ghost); document.body.classList.add('carddragging'); };
  const move = (ev) => {
    if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return; if (!moved) begin();
    ghost.style.left = ev.clientX - dx + 'px'; ghost.style.top = ev.clientY - dy + 'px';
    // over an agent's tab or terminal: it lights up, as a dragged file always made it (10f-send-files.js)
    const u = document.elementFromPoint(ev.clientX, ev.clientY), drop = u && !u.closest('#content') ? u.closest('.atab') || (state.drawer === 'agent' && !agentState.glance && agentState.sessions.some((s) => s.id === agentState.active) ? u.closest('#drawer') : null) : null;
    if (drop !== lit) { if (lit) lit.classList.remove('filedrop'); lit = drop; if (lit) { dropLabel(lit, lit.classList.contains('atab') ? Number(lit.dataset.sid) : agentState.active); lit.classList.add('filedrop'); } }
    const over = [...document.querySelectorAll('#content .grid .card')].find((x) => { const r = x.getBoundingClientRect(), ix = r.width / 4, iy = Math.min(r.height / 4, 40);
      return ev.clientX > r.left + ix && ev.clientX < r.right - ix && ev.clientY > r.top + iy && ev.clientY < r.bottom - iy; });
    if (!over || (last && last.id === over.dataset.id && Date.now() - last.t < 300)) return;
    last = { id: over.dataset.id, t: Date.now() };
    const from = order.indexOf(item.id), to = order.indexOf(over.dataset.id); if (from < 0 || to < 0 || from === to) return;
    order.splice(from, 1); order.splice(to, 0, item.id); relayoutCards(order, true);
  };
  const up = (ev) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (lit) lit.classList.remove('filedrop');
    if (!moved) return; ghost.remove(); document.body.classList.remove('carddragging');
    // let go outside the board (an agent's tab or terminal): handed over as before, through the drop it already takes (10f-send-files.js)
    const under = ev && ev.type === 'pointerup' ? document.elementFromPoint(ev.clientX, ev.clientY) : null;
    if (under && !under.closest('#content')) { const to = lit; renderBoard(); if (to) { const dt = new DataTransfer(); dt.setData(CARD_DRAG, item.id); to.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); } return; }
    const at = order.indexOf(item.id), prev = order[at - 1], next = order[at + 1];
    if (prev) moveCard(item.id, prev, true); else if (next) moveCard(item.id, next, false); else renderBoard();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function cardKey(e, item) {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault(); cardHeld = cardHeld === item.id ? null : item.id;
    document.querySelectorAll('#content .card.held').forEach((x) => x.classList.remove('held'));
    if (cardHeld) document.querySelector(`#content .card[data-id="${item.id}"]`)?.classList.add('held');
    status(cardHeld ? 'Card picked up: arrow keys to move it, Space to put it down' : 'Card put down'); return;
  }
  if (cardHeld !== item.id || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const order = boardOrder(visibleItems(), state.board).map((i) => i.id), i = order.indexOf(item.id), j = i + (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1);
  if (j < 0 || j >= order.length) return;
  moveCard(item.id, order[j], j > i);
  requestAnimationFrame(() => { document.querySelector(`#content .card[data-id="${item.id}"] .cardgrip`)?.focus(); status(`Place ${j + 1} of ${order.length}`); });
}
// "Move to…" in a card's "…": the front or end of this board, or another board of the project
function moveToMenu(item) {
  const order = boardOrder(state.board.items, state.board).map((i) => i.id).filter((x) => x !== item.id), p = state.projects.find((x) => x.id === state.pid);
  const boards = ((p && p.boards) || []).filter((b) => b.id !== state.bid && b.type !== 'tasks');
  return [['Move to the front', () => order.length && moveCard(item.id, order[0], false)], ['Move to the end', () => order.length && moveCard(item.id, order[order.length - 1], true)],
    ...boards.map((b) => [`Move to the board "${b.title || b.id}"`, () => moveCardToBoard(item, b)])];
}
async function moveCardToBoard(item, b) {
  const pid = state.pid, from = state.bid;
  try {
    const r = await window.api.loadBoard(pid, b.id), target = r && r.board;   // the loader answers { board, assetsUrl }
    if (!target || !Array.isArray(target.items || []) || !target.title) throw new Error('that board could not be read');
    target.items = target.items || []; const copy = { ...item, edited: Date.now() }; if (target.items.some((x) => x.id === copy.id)) copy.id = uid();
    target.items.push(copy); if (Array.isArray(target.order)) target.order.unshift(copy.id);
    await window.api.saveBoard(pid, b.id, target);
    if (state.pid !== pid || state.bid !== from) return;
    state.board.items = state.board.items.filter((x) => x !== item); save(); renderBoard();
    status(`Card moved to the board "${b.title || b.id}"`);
  } catch (err) { problem('Could not move the card', err.message); }
}
