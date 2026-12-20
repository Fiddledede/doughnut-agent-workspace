// ---------- page comments: finding the words a comment is on (feature area; the rest is 12g-comments.js) ----------
// A comment keeps the words it is on (the quote) and a few words before and after, the way the W3C "text quote selector"
// does (design notes H2), so it is found again after the page changes; if the words are gone
// it is "on text that has changed", never guessed at. The same kit runs on the page view (#pDoc) and, sent by the
// background process (main/comments.js), inside a sealed HTML page, so it must use nothing outside this function.
// Marks are drawn with the CSS Custom Highlight API, which colours text without changing the page's own HTML.
/* global module */
function commentAnchorKit() {
  const CTX = 32, SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|SELECT|BUTTON)$/;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ');
  // Markdown marks an agent may copy from a page's source, which the page view does not show
  const loose = (s) => norm(s).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\[|\]\]|\*\*|__|~~|`/g, '').replace(/(^|\s)(#{1,6}|>|[-*+]|\d+\.)\s/g, '$1').trim();
  let ranges = new Map();   // comment id -> its range, from the last paint
  // The page's text, with each run of white space as one space, and where each of its characters is in the page
  function index(root) {
    const map = []; let text = '';
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode(n) {
      for (let p = n.parentNode; p && p !== root.parentNode; p = p.parentNode) if (SKIP.test(p.nodeName) || (p.dataset && p.dataset.nocomment !== undefined)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    } });
    // text in a different block (another cell, item or paragraph) is kept apart by a space, so words never run together
    const blocks = new Map(), blockOf = (n) => { for (let p = n.parentElement; p && p !== root; p = p.parentElement) { if (!blocks.has(p)) blocks.set(p, !/^inline|^contents/.test(getComputedStyle(p).display)); if (blocks.get(p)) return p; } return root; };
    let lastBlock = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const d = n.data, b = blockOf(n);
      if (lastBlock && b !== lastBlock && text && text[text.length - 1] !== ' ' && /\S/.test(d)) { text += ' '; map.push([n, 0]); }
      if (/\S/.test(d)) lastBlock = b;
      for (let i = 0; i < d.length; i++) {
        if (/\s/.test(d[i])) { if (!text || text[text.length - 1] === ' ') continue; text += ' '; } else text += d[i];
        map.push([n, i]);
      }
    }
    return { text, map };
  }
  // The selection inside root: its words, with a little before and after, or null
  function selection(root) {
    const s = getSelection(); if (!s || !s.rangeCount || s.isCollapsed) return null;
    const r = s.getRangeAt(0); if (!root.contains(r.commonAncestorContainer)) return null;
    const { text, map } = index(root), at = (want) => { let lo = 0, hi = map.length; while (lo < hi) { const m = (lo + hi) >> 1; if (r.comparePoint(map[m][0], map[m][1]) < want) lo = m + 1; else hi = m; } return lo; };
    let a = at(0), b = at(1);
    while (a < b && text[a] === ' ') a++; while (b > a && text[b - 1] === ' ') b--;
    if (b <= a) return null;
    return { quote: text.slice(a, b), prefix: text.slice(Math.max(0, a - CTX), a), suffix: text.slice(b, b + CTX) };
  }
  // Where a comment's words are now: the place whose surroundings match best, or null
  function locate(ix, c) {
    const tries = [[norm(c.quote).trim(), norm(c.prefix), norm(c.suffix)], [loose(c.quote), loose(c.prefix), loose(c.suffix)]];
    for (const [q, pre, suf] of tries) {
      if (!q) continue;
      let best = -1, score = -1;
      for (let i = ix.text.indexOf(q); i >= 0; i = ix.text.indexOf(q, i + 1)) {
        let s = 0;
        while (s < pre.length && ix.text[i - 1 - s] === pre[pre.length - 1 - s]) s++;
        let t = 0;
        while (t < suf.length && ix.text[i + q.length + t] === suf[t]) t++;
        if (s + t > score) { score = s + t; best = i; }
      }
      if (best >= 0) {
        const r = document.createRange(), a = ix.map[best], z = ix.map[best + q.length - 1];
        r.setStart(a[0], a[1]); r.setEnd(z[0], z[1] + 1);
        return { range: r, at: best };
      }
    }
    return null;
  }
  // ----- comments on a thing (a picture, video, sound, 3D model or file) or on a part (a paragraph, heading, table…) -----
  // (a regression test 2026-11-13: a comment may be about a picture, or a misaligned margin, not only words.) A thing is found by
  // its file name (which one, if it is shown more than once); a part by its opening words, then outlined whole.
  const MEDIA = 'img, video, audio, picture, object, embed, .model3d, .mediabox, [data-file]';
  const fileName = (s) => { try { return decodeURIComponent(String(s || '').split(/[?#]/)[0].split('/').pop()); } catch { return String(s || '').split('/').pop(); } };
  function fileOf(el) {
    if (el.dataset && (el.dataset.file || el.dataset.name)) return el.dataset.file || el.dataset.name;
    const src = el.getAttribute('src') || el.getAttribute('data') || (el.querySelector('source[src]') || { getAttribute: () => '' }).getAttribute('src');
    return src && !/^(data|blob):/i.test(src) ? fileName(src) : '';
  }
  const thingLabel = (file, el) => (/\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(file) || el.nodeName === 'IMG' ? 'picture' : /\.(mp4|webm|mov|mkv)$/i.test(file) ? 'video'
    : /\.(mp3|wav|ogg|oga|opus|flac|m4a)$/i.test(file) ? 'sound' : /\.(glb|gltf)$/i.test(file) ? '3D model' : 'file');
  const outer = (el) => { let m = el && el.closest(MEDIA); while (m && m.parentElement && m.parentElement.closest(MEDIA)) m = m.parentElement.closest(MEDIA); return m; };   // a player inside its box counts as the box
  const things = (root, file) => [...root.querySelectorAll(MEDIA)].filter((el) => outer(el) === el && fileOf(el) === file);
  const PARTS = { P: 'paragraph', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading', LI: 'list item', UL: 'list', OL: 'list', TABLE: 'table', TR: 'table row', BLOCKQUOTE: 'quote', PRE: 'code', FIGURE: 'figure', SECTION: 'section', ARTICLE: 'section', ASIDE: 'section', HEADER: 'header', FOOTER: 'footer', NAV: 'menu', FORM: 'form', DETAILS: 'section' };
  const isBlock = (el) => { const d = getComputedStyle(el).display; return !/^inline|^contents|^none/.test(d); };
  // the part around an element: the nearest block-like element below root that has words in it
  function partOf(root, el) {
    const table = el && el.closest && el.closest('table'); if (table && root.contains(table) && table !== root) return table;   // a table as a whole, not one cell
    for (let p = el; p && p !== root && root.contains(p); p = p.parentElement) if (p.nodeType === 1 && isBlock(p) && norm(p.textContent).trim()) return p;
    return null;
  }
  // What a right-click with nothing selected is on: a thing, or else the part around it
  function pick(root, el) {
    if (!el || !root.contains(el)) return null;
    const media = outer(el);
    if (media && root.contains(media)) { const file = fileOf(media); if (file) { const list = things(root, file); return { on: 'file', file, nth: Math.max(0, list.indexOf(media)), label: thingLabel(file, media), quote: file, prefix: '', suffix: '' }; } }
    const part = partOf(root, el); if (!part) return null;
    const ix = index(root), r = document.createRange(); r.selectNodeContents(part);
    let a = 0; while (a < ix.map.length && r.comparePoint(ix.map[a][0], ix.map[a][1]) < 0) a++;
    let b = a; while (b < ix.map.length && r.comparePoint(ix.map[b][0], ix.map[b][1]) === 0) b++;
    const words = ix.text.slice(a, b).trim(), quote = words.length > 160 ? words.slice(0, 160).replace(/\s\S*$/, '') : words;
    if (!quote) return null;
    return { on: 'part', label: PARTS[part.nodeName] || 'part', quote, prefix: ix.text.slice(Math.max(0, a - CTX), a), suffix: ix.text.slice(a + quote.length, a + quote.length + CTX) };
  }
  // Every thing on a right-click, not only the top one: a video behind the text, a picture under an overlay (a regression test
  // 2026-11-13: the Meadow video sat behind the title); then the part around the pointer
  function options(root, el, x, y) {
    const out = [], seen = new Set(), top = outer(el);
    if (top && root.contains(top)) { seen.add(top); const p = pick(root, top); if (p && p.on === 'file') out.push({ ...p, behind: false }); }   // the thing right-clicked comes first
    for (const u of document.elementsFromPoint(x, y)) {
      const m = outer(u); if (!m || !root.contains(m) || seen.has(m)) continue; seen.add(m);
      const p = pick(root, m); if (p && p.on === 'file') out.push({ ...p, behind: m !== top });
    }
    // the part only when the right-click was on the page itself, not on a thing (the maintainer's round 3: "this part" beside the
    // video read as the same thing in other words)
    if (!top) { const part = pick(root, el); if (part && part.on === 'part') out.push(part); }
    return out;
  }
  // While the right-click menu is open, what an item would comment on is outlined (dashed), so you can see it first
  let tried = null;
  function preview(root, o) {
    if (tried) { tried.removeAttribute('data-dwc-try'); tried = null; }
    if (!o || (o.on !== 'file' && o.on !== 'part')) return false;
    const h = place(root, index(root), o); if (!h || !h.el) return false;
    tried = h.el; tried.setAttribute('data-dwc-try', ''); return true;
  }
  // The pictures, sounds and videos a page uses, for a comment on one that cannot be right-clicked (music with only a play
  // button, a background): the ones in the page, then the ones its scripts loaded
  const MEDIA_FILE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|mp4|webm|mov|mkv|mp3|wav|ogg|oga|opus|flac|m4a|glb|gltf)$/i;
  function media(root) {
    const out = new Map();
    for (const el of root.querySelectorAll(MEDIA)) { if (outer(el) !== el) continue; const f = fileOf(el); if (f && !out.has(f)) out.set(f, thingLabel(f, el)); }
    for (const el of root.querySelectorAll('[poster]')) { const f = fileName(el.getAttribute('poster')); if (f && !out.has(f)) out.set(f, 'picture'); }
    try { for (const r of performance.getEntriesByType('resource')) { const f = fileName(r.name); if (MEDIA_FILE.test(f) && !/^(data|blob):/.test(r.name) && !out.has(f)) out.set(f, thingLabel(f, root)); } } catch { /* none */ }
    return [...out].map(([file, label]) => ({ on: 'file', file, nth: 0, label, quote: file, prefix: '', suffix: '' }));
  }
  // Where a comment is now: its words (a range), or its thing or part (an element); the whole page is always there, and a
  // file the page uses with nothing to outline (music played by a script) is there without an outline
  function place(root, ix, c) {
    if (c.on === 'page') return { at: -1 };
    if (c.on === 'file') {
      const list = things(root, c.file), el = list[c.nth] || list[0];
      if (!el) return media(root).some((m) => m.file === c.file) ? { at: ix.text.length } : null;
      const r = document.createRange(); r.selectNode(el);
      let at = 0; while (at < ix.map.length && r.comparePoint(ix.map[at][0], ix.map[at][1]) < 0) at++;
      return { el, at };
    }
    const hit = locate(ix, c); if (!hit) return null;
    if (c.on !== 'part') return hit;
    const s = hit.range.startContainer, el = partOf(root, s.nodeType === 1 ? s : s.parentElement);
    return el ? { el, at: hit.at } : null;
  }
  // Marks every open comment (and the chosen one more strongly); answers where each was found, by id
  let marked = [];
  function paint(root, list, active) {
    const ix = index(root), found = {}, all = [], on = [];
    ranges = new Map(); marked.forEach((el) => el.removeAttribute('data-dwc')); marked = [];
    for (const c of list || []) {
      const hit = place(root, ix, c); if (!hit) continue;
      found[c.id] = hit.at; ranges.set(c.id, hit);
      if (c.open === false) continue;
      if (hit.el) { hit.el.setAttribute('data-dwc', c.id === active ? 'on' : '1'); marked.push(hit.el); } else if (hit.range) (c.id === active ? on : all).push(hit.range);
    }
    if (typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function') {
      CSS.highlights.set('dwc', new Highlight(...all)); CSS.highlights.set('dwc-on', new Highlight(...on));
    }
    return found;
  }
  // The open comment under a point on screen (a click), or ''
  function hit(x, y, list) {
    const p = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null, under = document.elementFromPoint(x, y);
    for (const c of list || []) {
      const h = ranges.get(c.id); if (c.open === false || !h) continue;
      if (h.range && p && h.range.isPointInRange(p.startContainer, p.startOffset)) return c.id;
      if (h.el && under && h.el.contains(under)) return c.id;
      if (h.el && !h.range && document.elementsFromPoint(x, y).includes(h.el)) return c.id;   // a thing behind others
    }
    return '';
  }
  const scrollTo = (id) => { const h = ranges.get(id); if (!h || (!h.el && !h.range)) return false; const el = h.el || (h.range.startContainer.nodeType === 1 ? h.range.startContainer : h.range.startContainer.parentElement); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return true; };
  return { index, selection, locate, pick, options, preview, media, paint, hit, scrollTo, loose, norm };
}
const CommentAnchor = typeof document !== 'undefined' ? commentAnchorKit() : null;
if (typeof module !== 'undefined') module.exports = { commentAnchorKit };
