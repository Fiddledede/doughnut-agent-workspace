// ---------- code and data files: the one file that uses the highlight.js library (BSD-3-Clause) ----------
// Code cards (plugins/code) and fenced code blocks on pages only ask highlightCode() / highlightBlocks(), so swapping the
// library means changing only this file (and the .hljs colour lines in styles.css). Loaded the first time it is needed.
let hljsPromise = null;
const HLJS_DIR = 'node_modules/@highlightjs/cdn-assets/';
const HLJS_EXTRA = ['powershell', 'dos', 'glsl', 'dart', 'cmake', 'dockerfile', 'properties'];   // not in the common set: loaded when first used
const HLJS_MAX = 300000;   // characters coloured; the rest of a very big file is shown plain, so the app never stalls
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('could not find ' + src)); }; document.head.append(s); });
}
function loadHighlighter() {
  if (!hljsPromise) {
    hljsPromise = loadScript(HLJS_DIR + 'highlight.min.js').then(() => {
      if (!window.hljs) throw new Error('the library loaded but did not start');
      window.hljs.registerLanguage('gdscript', gdscript);
      return window.hljs;
    });
    hljsPromise.catch(() => { hljsPromise = null; });
  }
  return hljsPromise;
}
const extraLoads = new Map();
async function hljsFor(lang) {
  const h = await loadHighlighter();
  if (lang && !h.getLanguage(lang) && HLJS_EXTRA.includes(lang)) {
    if (!extraLoads.has(lang)) extraLoads.set(lang, loadScript(HLJS_DIR + 'languages/' + lang + '.min.js').catch(() => {}));
    await extraLoads.get(lang);
  }
  return h;
}
// Text in, coloured HTML out (the library escapes the text). An unknown language comes back escaped and uncoloured.
async function highlightCode(text, lang) {
  const head = text.slice(0, HLJS_MAX), rest = text.slice(HLJS_MAX);
  let html;
  try {
    const h = await hljsFor(lang);
    html = lang && h.getLanguage(lang) ? h.highlight(head, { language: lang, ignoreIllegals: true }).value : mdEsc(head);
  } catch { html = mdEsc(head); }
  return html + mdEsc(rest);
}
// Fenced blocks on a page (```python …): coloured after the page is drawn.
function highlightBlocks(root) {
  root.querySelectorAll('pre code[data-lang]:not(.hljs)').forEach(async (c) => {
    const lang = c.dataset.lang.toLowerCase(), h = await hljsFor(lang).catch(() => null);
    if (!h || !h.getLanguage(lang) || !c.isConnected) return;
    c.innerHTML = await highlightCode(c.textContent, lang); c.classList.add('hljs');
  });
}

// GDScript (Godot 4), our own: Godot 4's words (await, super, @export…) were missing from the only add-on there is,
// @exercism/highlightjs-gdscript 0.0.1 (MIT, by dem4ron), which this follows in shape.
function gdscript(hljs) {
  return {
    name: 'GDScript', aliases: ['gd', 'godot'],
    keywords: {
      keyword: 'and as assert await break breakpoint class class_name const continue elif else enum extends for func if in is match not or pass preload return self signal static super var void when while',
      built_in: 'abs ceil clamp floor lerp load max min print print_debug printerr push_error push_warning randf randi range round sign sqrt str typeof is_instance_valid ' +
        'bool int float String StringName NodePath Vector2 Vector2i Vector3 Vector3i Vector4 Vector4i Rect2 Rect2i Transform2D Transform3D Plane Quaternion Basis Projection AABB Color RID Object Callable Signal Dictionary Array ' +
        'PackedByteArray PackedInt32Array PackedInt64Array PackedFloat32Array PackedFloat64Array PackedStringArray PackedVector2Array PackedVector3Array PackedColorArray',
      literal: 'true false null PI TAU INF NAN',
    },
    contains: [
      hljs.HASH_COMMENT_MODE, hljs.NUMBER_MODE,
      { scope: 'string', begin: /"""/, end: /"""/ }, hljs.QUOTE_STRING_MODE, hljs.APOS_STRING_MODE,
      { scope: 'meta', begin: /@[A-Za-z_]\w*/ },                    // @export, @onready, @tool…
      { scope: 'variable', begin: /[$%](?:"[^"]*"|[\w/]+)/ },      // $Node/Path, %UniqueName
      { match: [/\bfunc\s+/, /[A-Za-z_]\w*/], scope: { 1: 'keyword', 2: 'title.function' } },
      { match: [/\b(?:class_name|class|extends)\s+/, /[A-Za-z_]\w*/], scope: { 1: 'keyword', 2: 'title.class' } },
    ],
  };
}
