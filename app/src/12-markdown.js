// ---------- markdown: turning a page's text into HTML (headings, lists, tables, callouts, columns, fenced blocks) ----------
// Used by the page view (12-pages.js), picture windows and the jump list. Pictures and 3D models become boxes that
// 12a-models.js and the page view fill in.
const unesc = (t) => t.replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const mdEsc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeDec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function mdInline(t, ctx) {
  const stash = []; const put = (x) => { stash.push(x); return '\u0000' + (stash.length - 1) + '\u0000'; };
  let h = mdEsc(String(t).replace(/%%.*?%%/g, '')).replace(/`([^`]+)`/g, (m, c) => put('<code>' + c + '</code>'));   // %%hidden%% is not shown
  h = h.replace(/\[\^([\w-]{1,30})\]/g, (m, id) => {   // a footnote mark; the notes are listed at the end of the page (mdBlocks)
    const fn = ctx.fn || (ctx.fn = []); if (!fn.includes(id)) fn.push(id);
    return put(`<sup class="fnref"><a class="anc" data-anchor="fn-${mdEsc(id.toLowerCase())}">${fn.indexOf(id) + 1}</a></sup>`);
  });
  h = h.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => {
    const am = src.match(/^(?:\.{0,2}\/)*assets\/(.+)$/);
    if (am && /\.(glb|gltf)$/i.test(safeDec(am[1]))) return put(`<span class="model3d" data-name="${mdEsc(safeDec(am[1]))}" data-alt="${alt}"><span class="m3msg">Loading 3D model...</span></span>`);
    if (am && !/.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(safeDec(am[1]))) return put(`<span class="mediabox" data-name="${mdEsc(safeDec(am[1]))}" data-alt="${alt}"></span>`);   // video, sound, PDF or any other file: its player or card (12-pages.js)
    if (am) return put(`<img src="${ctx.assetsUrl}${encodeURIComponent(safeDec(am[1]))}${assetQ(safeDec(am[1]))}" alt="${alt}" data-file="${mdEsc(safeDec(am[1]))}" loading="lazy">`);
    if (/^https:\/\//.test(src)) return put(`<img src="${src}" alt="${alt}" loading="lazy">`);
    return put(`<span class="imgph">${alt || 'image'}</span>`);
  });
  h = h.replace(/\[\[([^\]]+)\]\]/g, (m, name) => {
    const f = resolvePage(ctx.pid, unesc(name));
    return put(f ? `<a class="wl" data-page="${mdEsc(f.id)}">${name}</a>` : `<a class="wl missing" data-new="${name}" title="Page does not exist yet. Click to create it.">${name}</a>`);
  });
  h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    if (/^https?:\/\//.test(url)) return put(`<a class="ext" data-href="${url}">${label}</a>`);
    if (/^launch:/i.test(url)) return put(`<a class="launch" data-prog="${mdEsc(safeDec(url.slice(7)))}">${label}</a>`);
    if (url[0] === '#') return put(`<a class="anc" data-anchor="${mdEsc(safeDec(url.slice(1)).toLowerCase())}">${label}</a>`);
    let r;
    if ((r = url.match(/^(?:\.{0,2}\/)*assets\/(.+)$/))) return put(`<a class="rel" data-rel="asset" data-name="${mdEsc(safeDec(r[1]))}">${label}</a>`);
    if ((r = url.match(/^(?:\.{0,2}\/)*boards\/([^/#]+?)(?:\.json)?(?:#.*)?$/))) return put(`<a class="rel" data-rel="board" data-name="${mdEsc(safeDec(r[1]))}">${label}</a>`);
    if ((r = url.match(/^(?:\.{0,2}\/)*(?:pages\/)?([^/#]+?)\.html?(?:#.*)?$/))) return put(`<a class="rel" data-rel="html" data-name="${mdEsc(safeDec(r[1]))}">${label}</a>`);   // an HTML page (12e-html-pages.js)
    if ((r = url.match(/^(?:\.{0,2}\/)*(?:pages\/)?([^/#]+?)(?:\.md)?(?:#.*)?$/)) && /\.md(#.*)?$|^(?:\.{0,2}\/)*pages\//.test(url)) return put(`<a class="rel" data-rel="page" data-name="${mdEsc(safeDec(r[1]))}">${label}</a>`);
    return m;
  });
  h = h.replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,;:!?)'"])/g, (m, pre, url) => pre + put(`<a class="ext" data-href="${url}">${url}</a>`));   // a bare web address
  h = h.replace(/\+\+(\S(?:[^+]|\+(?!\+))*?)\+\+/g, (m, keys) => keys.split('+').map((k) => `<kbd>${k.trim()}</kbd>`).join('+'))   // ++Ctrl+S++
    .replace(/~~([^~]+)~~/g, '<s>$1</s>').replace(/==([^=]+)==/g, '<mark>$1</mark>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/(^|\s)#([A-Za-z][\w-]*)/g, '$1<span class="tag">#$2</span>');
  return h.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[Number(i)]);
}

function slugOf(t, seen) {   // same rule GitHub uses, so agent-written contents links work
  let g = t.replace(/[*`_]/g, '').toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
  const n = seen[g] = (seen[g] === undefined ? 0 : seen[g] + 1); return n ? g + '-' + n : g;
}
// An agent (or you) can set how ONE page looks with a single line at the very top:
//   <!-- doughnut: width=full, font=serif, size=18, spacing=1.8 -->
// width: full or a number of pixels (480-1600). font: sans, serif or mono. size: 13-24. spacing: 1.2-2.4.
function pageOpts(text) {
  const m = String(text).match(/^\s*<!--\s*doughnut:\s*([^>]*?)\s*-->/i), o = {}; if (!m) return o;
  const fonts = { sans: '"Segoe UI", sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'Consolas, "Cascadia Mono", monospace' };
  const num = (v, lo, hi) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined; };
  m[1].split(/[,;]/).forEach((kv) => {
    const [k, v = ''] = kv.split('=').map((x) => x.trim().toLowerCase());
    if (k === 'width') { if (v === 'full') o.full = true; else { const n = num(v, 480, 1600); if (n !== undefined) { o.w = n; o.full = false; } } }
    else if (k === 'font' && fonts[v]) o.ff = fonts[v];
    else if (k === 'size') { const n = num(v, 13, 24); if (n !== undefined) o.fs = n; }
    else if (k === 'spacing') { const n = num(v, 1.2, 2.4); if (n !== undefined) o.lh = Math.round(n * 10); }
  });
  return o;
}
// Page blocks: ":::name" ... ":::" (columns, details, open, gallery, note/tip/warning/important). Lines inside are ordinary markdown.
const CALLOUTS = { note: 'Note', tip: 'Tip', warning: 'Warning', important: 'Important' };
function fenceEnd(L, from) {   // the line holding the ":::" that closes the block opened just before "from"
  let depth = 1, code = false;
  for (let k = from; k < L.length; k++) {
    if (/^```/.test(L[k])) code = !code;
    if (code) continue;
    if (/^:::\s*$/.test(L[k])) { if (--depth === 0) return k; }
    else if (/^:::\w/.test(L[k])) depth++;
  }
  return L.length;
}
function splitColumns(lines) {   // columns are separated by a line of |||
  const cols = [[]]; let depth = 0, code = false;
  lines.forEach((t) => {
    if (/^```/.test(t)) code = !code;
    if (!code && /^:::\w/.test(t)) depth++; else if (!code && /^:::\s*$/.test(t)) depth--;
    if (!code && depth === 0 && /^\|\|\|\s*$/.test(t)) cols.push([]); else cols[cols.length - 1].push(t);
  });
  return cols;
}
// A list, with lists inside it by indent (two or more spaces); tick boxes keep their line number for clicking.
const LIST_LINE = /^(\s*)([-*]|\d+\.) (.*)$/;
function mdList(L, i, base, ctx, indent) {
  const ordered = /\d/.test(L[i].match(LIST_LINE)[2]), start = parseInt(L[i].match(LIST_LINE)[2], 10), items = [];
  while (i < L.length) {
    const m = L[i].match(LIST_LINE); if (!m) break;
    const ind = m[1].replace(/\t/g, '    ').length;
    if (ind < indent) break;
    if (ind > indent) { if (!items.length) break; const [h, j] = mdList(L, i, base, ctx, ind); items[items.length - 1].sub += h; i = j; continue; }
    if (/\d/.test(m[2]) !== ordered) break;
    const k = m[3].match(/^\[( |x)\] (.*)/), ln = base + i;
    items.push({ html: k ? `<input type="checkbox" data-ln="${ln}" ${k[1] === 'x' ? 'checked' : ''} aria-label="Toggle task">${mdInline(k[2], ctx)}` : mdInline(m[3], ctx), task: k ? (k[1] === 'x' ? ' class="task done"' : ' class="task"') : '', sub: '' });
    i++;
  }
  // numbered lists keep the page's own numbers (<ol start>), so steps split by text in between do not restart at 1
  const open = ordered ? (start > 1 ? `<ol start="${start}">` : '<ol>') : '<ul>';
  return [open + items.map((x) => `<li${x.task}>${x.html}${x.sub}</li>`).join('') + (ordered ? '</ol>' : '</ul>'), i];
}
function mdBlocks(src, ctx, base = 0, st = { seen: {}, hid: 0 }) {
  // Windows line ends too: a page saved by another program (or by Git) with them made every list fail (found 2026-11-12, when the test kit's own sample pages arrived with them)
  const L = src.split(/\r?\n/), out = [], seen = st.seen; let i = 0;
  const top = !st.started; st.started = true; st.fnDefs = st.fnDefs || {};
  const isBlockStart = (l) => /^(#{1,6} |```|> ?|\s*[-*] |\d+\. |\||---+$|:::\w|%%\s*$|!\[\[[^\]]+\]\]\s*$|\[\^[\w-]+\]: )/.test(l);
  const callout = (kind, title, bodyHtml) => `<div class="callout k-${kind}"><div class="ctitle">${mdInline(title || CALLOUTS[kind], ctx)}</div>${bodyHtml}</div>`;
  while (i < L.length) {
    const l = L[i]; let m;
    if ((m = l.match(/^:::(\w+)\s*(.*?)\s*$/))) {
      const kind = m[1].toLowerCase(), args = m[2], end = fenceEnd(L, i + 1), inner = L.slice(i + 1, end), at = base + i + 1;
      if (kind === 'columns') {
        const cols = splitColumns(inner).slice(0, 4); let off = at;
        const ws = /^\d+(:\d+){1,3}$/.test(args) ? args.split(':').map((x) => x + 'fr').join(' ') : 'repeat(' + cols.length + ', 1fr)';
        out.push(`<div class="cols" style="--cols:${ws}">` + cols.map((c) => { const h = `<div class="col">${mdBlocks(c.join('\n'), ctx, off, st)}</div>`; off += c.length + 1; return h; }).join('') + '</div>');
        i = end + 1; continue;
      }
      if (kind === 'details' || kind === 'open') { out.push(`<details${kind === 'open' ? ' open' : ''}><summary>${mdInline(args || 'More', ctx)}</summary>${mdBlocks(inner.join('\n'), ctx, at, st)}</details>`); i = end + 1; continue; }
      if (kind === 'gallery') {   // a ★ after a picture marks "my pick"
        const figs = inner.map((t) => t.trim().match(/^(!\[([^\]]*)\]\(([^)\s]+)\))\s*(★)?$/)).filter(Boolean)
          .map((m) => `<figure${m[4] ? ' class="pick"' : ''}>${mdInline(m[1], ctx)}${m[4] ? '<span class="star">★ My pick</span>' : ''}${m[2] ? `<figcaption>${mdEsc(unesc(m[2]))}</figcaption>` : ''}</figure>`);
        out.push('<div class="gal">' + figs.join('') + '</div>'); i = end + 1; continue;
      }
      if (PAGE_BLOCKS[kind]) { out.push(PAGE_BLOCKS[kind](inner, ctx, at, st, args)); i = end + 1; continue; }   // tabs, stats, badges… (12c-page-blocks.js)
      if (CALLOUTS[kind]) { out.push(callout(kind, args, mdBlocks(inner.join('\n'), ctx, at, st))); i = end + 1; continue; }
    }
    if (/^```/.test(l)) {   // ```python gives the block's language, coloured later by highlightBlocks (12b-code.js)
      const lang = (/^```\s*([\w+#.-]{1,20})\s*$/.exec(l) || [])[1], buf = []; i++; while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]); i++;
      out.push('<pre><code' + (lang ? ' data-lang="' + mdEsc(lang) + '"' : '') + '>' + mdEsc(buf.join('\n')) + '</code></pre>'); continue;
    }
    if (/^%%\s*$/.test(l)) { i++; while (i < L.length && !/^%%\s*$/.test(L[i])) i++; i++; continue; }   // a %% … %% block is hidden
    if ((m = l.match(/^!\[\[([^\]]+)\]\]\s*$/))) { out.push(embedPage(m[1], ctx, st)); i++; continue; }   // another page shown here (12c-page-blocks.js)
    if ((m = l.match(/^\[\^([\w-]{1,30})\]: (.*)$/))) { st.fnDefs[m[1]] = m[2]; i++; continue; }   // a footnote, listed at the end
    if ((m = l.match(/^(#{1,6}) (.*)/))) { const slug = slugOf(m[2], seen); out.push(`<h${m[1].length} id="ph${st.hid++}" data-slug="${slug}">${mdInline(m[2], ctx)}</h${m[1].length}>`); i++; continue; }
    if (/^---+$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^> ?/.test(l)) {
      const b = []; while (i < L.length && /^> ?/.test(L[i])) b.push(L[i++].replace(/^> ?/, ''));
      const cm = b[0].match(/^\[!(\w+)\]\s*(.*)/);
      if (cm && CALLOUTS[cm[1].toLowerCase()]) { out.push(callout(cm[1].toLowerCase(), cm[2], b.length > 1 ? '<p>' + mdInline(b.slice(1).join(' '), ctx) + '</p>' : '')); continue; }
      out.push('<blockquote>' + mdInline(b.join(' '), ctx) + '</blockquote>'); continue;
    }
    if (/^\s*([-*]|\d+\.) /.test(l)) { const ind = l.match(/^\s*/)[0].replace(/\t/g, '    ').length, [h, j] = mdList(L, i, base, ctx, ind); out.push(h); i = j; continue; }
    if (/^\|/.test(l) && /^\|?[\s|:-]+\|?$/.test(L[i + 1] || '') && /-/.test(L[i + 1] || '')) {   // |:--| left, |:-:| centre, |--:| right
      const row = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const al = row(L[i + 1]).map((c) => (/^:-+:$/.test(c) ? ' style="text-align:center"' : /^-+:$/.test(c) ? ' style="text-align:right"' : ''));
      const head = row(l); i += 2; const rows = []; while (i < L.length && /^\|/.test(L[i])) rows.push(row(L[i++]));
      out.push('<table><tr>' + head.map((c, k) => `<th${al[k] || ''}>${mdInline(c, ctx)}</th>`).join('') + '</tr>' + rows.map((r) => '<tr>' + r.map((c, k) => `<td${al[k] || ''}>${mdInline(c, ctx)}</td>`).join('') + '</tr>').join('') + '</table>'); continue;
    }
    if (!l.trim() || /^\s*<!--.*-->\s*$/.test(l)) { i++; continue; }   // blank lines and one-line comments are not shown
    const b = []; while (i < L.length && L[i].trim() && !isBlockStart(L[i])) b.push(L[i++]);
    if (!b.length) b.push(L[i++]);
    out.push('<p>' + mdInline(b.join(' '), ctx) + '</p>');
  }
  if (top && ctx.fn && ctx.fn.length) {   // footnotes, in the order they were first marked
    out.push('<ol class="footnotes">' + ctx.fn.map((id) => `<li data-slug="fn-${mdEsc(id.toLowerCase())}">${st.fnDefs[id] != null ? mdInline(st.fnDefs[id], ctx) : '<i>(no note written for [^' + mdEsc(id) + '])</i>'}</li>`).join('') + '</ol>');
    ctx.fn = [];
  }
  return out.join('\n');
}
// The contents list: headings 1 to 3, leaving out code, hidden %% blocks and the ## lines that name tabs
const headingsOf = (text) => {
  const res = [], blocks = []; let fence = false, hidden = false;
  text.split(/\r?\n/).forEach((l) => {
    if (/^```/.test(l)) fence = !fence; if (fence) return;
    if (/^%%\s*$/.test(l)) { hidden = !hidden; return; } if (hidden) return;
    const b = l.match(/^:::(\w+)/); if (b) { blocks.push(b[1].toLowerCase()); return; } if (/^:::\s*$/.test(l)) { blocks.pop(); return; }
    const m = l.match(/^(#{1,3}) (.*)/); if (!m || (m[1] === '##' && blocks[blocks.length - 1] === 'tabs')) return;
    res.push({ level: m[1].length, text: m[2].replace(/[*`]/g, '') });
  });
  return res;
};
