// ---------- the order of a board's cards: one set of rules for the screen and for agents (main/mcp-tools.js) ----------
// A board file may say how it is sorted: "sort" (one of BOARD_SORTS; newest first when missing) and, for "My order",
// "order" (card ids, first to last; cards not in it yet, just added by you or an agent, come first, newest first) or,
// for "Tags first", "sortTags". Dragging a card switches the board to My order (06c-arrange.js).
/* global module */
const BOARD_SORTS = [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['edited', 'Recently changed'], ['name', 'Name (A to Z)'],
  ['type', 'Type (notes, links, pictures, models, files)'], ['tags', 'Tags first…'], ['mine', 'My order']];
function boardOrder(items, how) {
  how = how || {};
  const list = items.slice(), newest = (a, b) => (b.created || 0) - (a.created || 0);
  const name = (i) => String((i.type === 'note' ? String(i.text || '').split('\n')[0] : i.title || i.url || String(i.file || '').replace(/^\d+-/, '')) || '').trim().toLowerCase();
  const kind = (i) => ({ note: 0, link: 1, image: 2, model: 3 }[i.type] ?? 4) + '|' + (i.file ? String(i.file).split('.').pop().toLowerCase() : '');
  switch (how.sort) {
    case 'oldest': return list.sort((a, b) => newest(b, a));
    case 'edited': return list.sort((a, b) => (b.edited || b.created || 0) - (a.edited || a.created || 0));
    case 'name': return list.sort((a, b) => name(a).localeCompare(name(b)) || newest(a, b));
    case 'type': return list.sort((a, b) => kind(a).localeCompare(kind(b)) || newest(a, b));
    case 'tags': { const t = how.sortTags || [], hits = (i) => t.filter((x) => (i.tags || []).includes(x)).length; return list.sort((a, b) => hits(b) - hits(a) || newest(a, b)); }
    case 'mine': {
      const at = new Map((how.order || []).map((id, k) => [id, k]));
      return list.sort((a, b) => { const x = at.has(a.id), y = at.has(b.id); return x && y ? at.get(a.id) - at.get(b.id) : x !== y ? (x ? 1 : -1) : newest(a, b); });
    }
    default: return list.sort(newest);
  }
}
const boardSortName = (how) => { const s = (how && how.sort) || 'newest'; return s === 'tags' && how.sortTags && how.sortTags.length ? 'Tags first (' + how.sortTags.map((t) => '#' + t).join(', ') + ')' : (BOARD_SORTS.find((x) => x[0] === s) || BOARD_SORTS[0])[1].replace('…', ''); };
if (typeof module !== 'undefined') module.exports = { BOARD_SORTS, boardOrder, boardSortName };
