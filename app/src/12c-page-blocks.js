// ---------- richer page blocks (to-do 9, stage 2): ":::name" … ":::" blocks that read as tidy text outside the app ----------
// tabs, stats, badges, compare, progress, steps, colours, cards (gallery, columns, details and callouts are in
// 12-markdown.js). Each takes the block's lines and gives HTML; mdBlocks (12-markdown.js) calls PAGE_BLOCKS[kind].
// Tabs and the before/after slider come alive in hydratePageBlocks, after the page is drawn. Mock-ups agreed with the maintainer:
// [design reference removed]
const lineNote = (t) => { const k = t.indexOf(' : '); return k < 0 ? [t.trim(), ''] : [t.slice(0, k).trim(), t.slice(k + 3).trim()]; };   // "text : note"
const BADGE_OK = /^(done|approved|complete[d]?|ready|final|pass(ed)?|ok|yes|shipped|live|fixed|tested)\b/i;
const BADGE_WARN = /^(needs?\b|wip\b|in progress|review|to ?do|draft|pending|waiting|maybe|testing|untested)/i;
const BADGE_BAD = /^(blocked|broken|fail(ed)?|rejected|bug|no\b|missing|error|cancel+ed|unusable)/i;
// Words after a block's name (":::steps down green"): a layout word, and a colour word that picks one of the theme's own
// colours, so it reads well in every theme (an exact colour would suit one theme and clash in another). Since stage 10d
// (the maintainer, 2026-11-16) the words name a job, not a colour: "pink" meant nothing in Stone, where the accent is terracotta. The
// old colour names keep working so no page breaks; the cheat sheet and the agents' guide teach only the job words.
const BLOCK_COLOURS = { main: 'accent', second: 'secondary', good: 'ok', caution: 'warn', alert: 'bad', quiet: 'muted',
  pink: 'accent', accent: 'accent', purple: 'secondary', violet: 'secondary', green: 'ok', amber: 'warn', orange: 'warn', yellow: 'warn', red: 'bad', grey: 'muted', gray: 'muted' };
const blockWords = (args) => { const w = {}; String(args || '').toLowerCase().split(/[\s,;]+/).filter(Boolean).forEach((x) => { w[x] = true; }); return w; };
const blockColour = (args) => { const c = Object.keys(blockWords(args)).map((x) => BLOCK_COLOURS[x]).find(Boolean); return c ? ` style="--sc:var(--${c})"` : ''; };
const PAGE_BLOCKS = {
  // "## Heading" lines start each tab; anything before the first one is shown above the tabs
  tabs(lines, ctx, at, st) {
    const tabs = []; let lead = [];
    lines.forEach((t, k) => { const m = t.match(/^##\s+(.*)/); if (m) tabs.push({ title: m[1], lines: [], at: at + k + 1 }); else (tabs.length ? tabs[tabs.length - 1].lines : lead).push(t); });
    if (!tabs.length) return mdBlocks(lines.join('\n'), ctx, at, st);
    const id = 'tb' + (st.tabs = (st.tabs || 0) + 1);
    return (lead.join('').trim() ? mdBlocks(lead.join('\n'), ctx, at, st) : '') + `<div class="pgtabs" data-tabs="${id}"><div class="tabbar" role="tablist">` +
      tabs.map((x, k) => `<button type="button" role="tab" aria-selected="${k === 0}">${mdInline(x.title, ctx)}</button>`).join('') + '</div>' +
      tabs.map((x, k) => `<div class="tabpanel" role="tabpanel"${k ? ' hidden' : ''}>${mdBlocks(x.lines.join('\n'), ctx, x.at, st)}</div>`).join('') + '</div>';
  },
  // "Label: value" or "Label: value : note"
  stats(lines, ctx) {
    const tiles = lines.map((t) => t.trim()).filter(Boolean).map((t) => {
      const k = t.indexOf(': '); if (k < 0) return `<div class="stat"><b>${mdInline(t, ctx)}</b></div>`;
      const [val, note] = lineNote(t.slice(k + 2));
      return `<div class="stat"><b>${mdInline(val, ctx)}</b><span>${mdInline(t.slice(0, k), ctx)}</span>${note ? `<small>${mdInline(note, ctx)}</small>` : ''}</div>`;
    });
    return '<div class="stats">' + tiles.join('') + '</div>';
  },
  // separated by " · ", commas or new lines; coloured by their first word
  badges(lines, ctx) {
    const words = lines.join('\n').split(/\s*(?:·|,|\n)\s*/).map((x) => x.trim()).filter(Boolean);
    return '<div class="badges">' + words.map((w) => `<span class="badge${BADGE_OK.test(w) ? ' ok' : BADGE_WARN.test(w) ? ' warn' : BADGE_BAD.test(w) ? ' bad' : ''}">${mdInline(w, ctx)}</span>`).join('') + '</div>';
  },
  // two pictures in one frame with a slider (wireframe and render, V1 and V2)
  compare(lines, ctx) {
    const pics = lines.map((t) => t.trim()).filter((t) => /^!\[[^\]]*\]\([^)\s]+\)$/.test(t)).slice(0, 2);
    if (pics.length < 2) return '<p class="blockerr">A before-and-after block needs two pictures, one per line: ![Before](assets/a.png) and ![After](assets/b.png)</p>';
    const alt = (t) => mdEsc(unesc(t.match(/^!\[([^\]]*)\]/)[1]));
    return `<div class="compare" style="--cut:50%"><div class="cside">${mdInline(pics[0], ctx)}</div><div class="cside cb">${mdInline(pics[1], ctx)}</div>` +
      `<span class="cl cl1">${alt(pics[0])}</span><span class="cl cl2">${alt(pics[1])}</span><div class="knob"></div>` +
      '<input type="range" min="0" max="100" value="50" aria-label="Slide between the two pictures"></div>';
  },
  // "Label: 80%" or "Label: 3/5"
  progress(lines, ctx, at, st, args) {
    const bars = lines.map((t) => t.trim()).filter(Boolean).map((t) => {
      const m = t.match(/^(.*?):\s*(\d+(?:\.\d+)?)\s*(%|\/\s*(\d+(?:\.\d+)?))\s*$/); if (!m) return `<div class="progrow"><span>${mdInline(t, ctx)}</span></div>`;
      const pct = Math.max(0, Math.min(100, m[4] ? (Number(m[2]) / Number(m[4] || 1)) * 100 : Number(m[2]))), shown = m[4] ? `${m[2]}/${m[4]}` : Math.round(pct) + '%';
      return `<div class="progrow"><span>${mdInline(m[1], ctx)}</span><div class="track"><i${pct >= 100 ? ' class="done"' : ''} style="width:${pct.toFixed(1)}%"></i></div><span class="pct">${shown}</span></div>`;
    });
    return `<div class="bars"${blockColour(args)}>` + bars.join('') + '</div>';   // ":::progress second": the bars in that job's colour
  },
  // "[x] done", "[>] in progress", "[ ] to come", each with an optional " : note"
  // With marks it tracks progress; plain lines are a way of working (every step alike, never "unfinished", a regression test).
  // Words after the name: "down" stacks the steps for longer notes; a colour word picks one of the theme's colours.
  steps(lines, ctx, at, st, args) {
    let n = 0; const rows = lines.map((t) => t.trim()).filter(Boolean), marked = rows.some((t) => /^\[( |x|X|>)\]/.test(t));
    const items = rows.map((t) => {
      const m = t.match(/^\[( |x|X|>)\]\s*(.*)$/), state = !m ? '' : m[1] === '>' ? 'now' : m[1] === ' ' ? '' : 'done', [name, note] = lineNote(m ? m[2] : t); n++;
      return `<li class="${state}"><div class="sdot"><b>${state === 'done' ? '✓' : n}</b></div><span class="stx">${mdInline(name, ctx)}</span>${note ? `<small>${mdInline(note, ctx)}</small>` : ''}</li>`;
    });
    return `<ol class="${['steps', marked ? '' : 'flow', blockWords(args).down ? 'down' : ''].filter(Boolean).join(' ')}"${blockColour(args)}>` + items.join('') + '</ol>';
  },
  // "#F2A7BE Glaze pink" (3, 6 or 8 hex digits only, so nothing else can get into the page's styles)
  colours(lines, ctx) {
    const sw = lines.map((t) => t.trim()).filter(Boolean).map((t) => {
      const m = t.match(/^(#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8}))(?:\s+(.*))?$/i); if (!m) return '';
      return `<div class="swatch"><i style="background:${m[1]}"></i><div>${m[2] ? mdInline(m[2], ctx) + '<br>' : ''}<code>${m[1].toUpperCase()}</code></div></div>`;
    });
    return '<div class="swatches">' + sw.join('') + '</div>';
  },
  // "[[Page]] : note", "[Board](boards/x) : note", "[File](assets/x.png) : note", or a web link
  cards(lines, ctx) {
    const cards = lines.map((t) => t.trim()).filter(Boolean).map((t) => {
      const [link, note] = lineNote(t), html = mdInline(link, ctx);
      const kind = /class="wl/.test(html) ? 'Page' : /data-rel="board"/.test(html) ? 'Board' : /data-rel="page"/.test(html) ? 'Page'
        : /data-rel="asset"[^>]*data-name="[^"]*\.(glb|gltf)"/i.test(html) ? '3D model' : /data-rel="asset"/.test(html) ? 'File' : /class="ext"/.test(html) ? 'Web link' : '';
      return `<div class="lcard">${kind ? `<span class="k">${kind}</span>` : ''}<b>${html}</b>${note ? `<p>${mdInline(note, ctx)}</p>` : ''}</div>`;
    });
    return '<div class="cardgrid">' + cards.join('') + '</div>';
  },
  // ":::versions Dragon concept" (feature area): a version group from assets, every version with the pick starred. The page
  // names the group, not a file, so a new pick shows here without anyone editing the page (06e-version-cards.js).
  versions(lines, ctx, at, st, args) {
    if (verState.pid !== ctx.pid) { loadVersions(ctx.pid); return `<p class="tnote">Loading the version group “${mdEsc(args)}”…</p>`; }
    const g = groupByName(args);
    if (!g) return `<p class="tnote">There is no version group called “${mdEsc(args)}” in this project.</p>`;
    const figs = g.list.map((v, i) => `<figure${g.pick === i + 1 ? ' class="pick"' : ''}>${mdInline(`![V${i + 1}](assets/${mdFile(v.file)})`, ctx)}${g.pick === i + 1 ? '<span class="star">★ My pick</span>' : ''}<figcaption>V${i + 1}${v.note ? ': ' + mdEsc(v.note) : ''}</figcaption></figure>`);
    return `<div class="vblock"><div class="vbname">${mdEsc(g.name)} · ${g.list.length} version${g.list.length === 1 ? '' : 's'}</div><div class="gal">${figs.join('')}</div></div>`;
  },
};
PAGE_BLOCKS.colors = PAGE_BLOCKS.colours;

// "![[Page]]" or "![[Page#Heading]]" on its own line: that page (or that heading's section) shown here, kept up to date.
// One level only, so two pages showing each other cannot loop.
function embedPage(name, ctx, st) {
  const [pageName, head] = unesc(name).split('#').map((x) => x.trim());
  const f = resolvePage(ctx.pid, pageName), text = f && (state.pageTexts || {})[f.id];
  const title = mdEsc(f ? f.title || pageName : pageName) + (head ? ' › ' + mdEsc(head) : '');
  if (!f || text == null) return `<div class="embed missing"><div class="from">Not found: <b>${title}</b></div></div>`;
  if (st.embedding) return `<div class="embed"><div class="from">From <a class="wl" data-page="${mdEsc(f.id)}">${title}</a> (shown inside another page, so not again here)</div></div>`;
  let part = text.replace(/^\s*<!--\s*doughnut:[^>]*-->\s*/i, '');
  if (head) {
    const L = part.split('\n'), k = L.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s+/, '').replace(/[*`]/g, '').trim().toLowerCase() === head.toLowerCase());
    if (k < 0) return `<div class="embed missing"><div class="from">No heading “${mdEsc(head)}” in <a class="wl" data-page="${mdEsc(f.id)}">${mdEsc(f.title || pageName)}</a></div></div>`;
    const lvl = L[k].match(/^#+/)[0].length; let e = k + 1; while (e < L.length && !(L[e].match(/^(#{1,6})\s/) && L[e].match(/^#+/)[0].length <= lvl)) e++;
    part = L.slice(k + 1, e).join('\n');
  }
  const inner = mdBlocks(part, { ...ctx, fn: [] }, 0, { seen: {}, hid: 1000 + (st.hid || 0), embedding: true });   // its own footnotes
  return `<div class="embed"><div class="from">From <a class="wl" data-page="${mdEsc(f.id)}">${title}</a></div>${inner.replace(/ data-ln="\d+"/g, ' disabled')}</div>`;   // its tick boxes belong to the other page
}

// After a page is drawn: tabs switch, the before/after slider slides, footnote marks jump to their note.
function hydratePageBlocks(root) {
  root.querySelectorAll('.pgtabs:not([data-done])').forEach((t) => {
    t.dataset.done = '1'; const tabs = [...t.querySelector('.tabbar').children], panels = [...t.children].filter((x) => x.classList.contains('tabpanel'));
    tabs.forEach((b, i) => b.addEventListener('click', () => { tabs.forEach((x, k) => x.setAttribute('aria-selected', String(k === i))); panels.forEach((p, k) => { p.hidden = k !== i; }); }));
  });
  root.querySelectorAll('.compare:not([data-done])').forEach((c) => {
    c.dataset.done = '1'; const r = c.querySelector('input');
    r.addEventListener('input', () => c.style.setProperty('--cut', r.value + '%'));
    c.querySelectorAll('img').forEach((img) => img.removeAttribute('data-file'));   // the slider takes the clicks, not the viewer
  });
}
