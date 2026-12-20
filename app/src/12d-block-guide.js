// ---------- the cheat sheet for page blocks (to-do 9, stage 2b): one list, three places ----------
// BLOCK_GUIDE feeds the Blocks menu in the page editor (puts an example where the cursor is), the cheat sheet beside the
// page (search, preview, Copy, Insert), and "Page blocks.md" in Agent files, which the rules point agents to before they
// write a page. A new block (Mermaid diagrams, later) needs one entry here to appear in all three.
// menu: offered in the Blocks menu, with its short line. preview: false when the example needs your own pictures or pages to show anything.
const BLOCK_GUIDE = [
  { id: 'tabs', short: 'Sections you switch between', name: 'Tabs', icon: '▤', what: 'Sections you switch between. Each ## heading inside is a tab; text before the first one shows above the tabs.', menu: true,
    md: ':::tabs\n## Overview\nWhat it is.\n## Details\nThe longer story.\n:::' },
  { id: 'stats', short: 'Number tiles', name: 'Stats', icon: '#', what: 'Number tiles: "Label: value", with an optional note after " : ".', menu: true,
    md: ':::stats\nTriangles: 12,400 : under budget\nMaterials: 3\nBones: 48\n:::' },
  { id: 'badges', short: 'Status labels: Done, Needs review…', name: 'Badges', icon: '●', what: 'Status labels in a row, separated by " · ", commas or new lines. Done, Approved, Ready turn green; Needs…, WIP, Draft amber; Blocked, Broken, Failed red.', menu: true,
    md: ':::badges\nDone · Needs review · Blocked · Blender 5.2\n:::' },
  { id: 'progress', short: 'How far along each part is', name: 'Progress', icon: '▰', what: 'How far along each part is: "Label: 80%" or "Label: 3/5". Full bars turn green. Add a colour word after the name (main, second, good, caution, alert, quiet) to colour the bars.', menu: true,
    md: ':::progress\nModelling: 100%\nUVs: 80%\nTexturing: 2/5\n:::' },
  { id: 'steps', short: 'A pipeline, done and to come', name: 'Steps', icon: '→', what: 'Steps in order, each with an optional " : note". For a how-to or workflow, write plain lines: every step looks the same. Only for real work in progress, mark them [x] done, [>] in progress, [ ] to come. ":::steps down" stacks them for longer notes; add a colour word for its job (main, second, good, caution, alert, quiet) to change the colour; each is the theme\'s own, so it reads in every theme.', menu: true,
    md: ':::steps down\nSilhouette : one flat colour\nBase colours : from your palette\nShading : one light source\n:::\n\n:::steps\n[x] Concept : 3 sketches\n[>] Sculpt\n[ ] Texture\n:::' },
  { id: 'compare', short: 'Two pictures with a slider', name: 'Before and after', icon: '◐', what: 'Two pictures in one frame with a slider (wireframe and render, V1 and V2). Exactly two picture lines.', menu: true, preview: false,
    md: ':::compare\n![Before](assets/before.png)\n![After](assets/after.png)\n:::' },
  { id: 'gallery', short: 'Pictures in a grid, ★ for your pick', name: 'Gallery', icon: '▦', what: 'A grid of pictures with captions. A ★ after one marks your pick.', menu: true, preview: false,
    md: ':::gallery\n![Concept A](assets/a.png)\n![Concept B](assets/b.png) ★\n:::' },
  { id: 'versions', short: 'A version group, its pick starred', name: 'Versions', icon: '❐', what: 'Every version of a version group from assets, its pick starred. Name the group, not a file, so a new pick shows here by itself.', menu: true, preview: false,
    md: ':::versions Dragon concept\n:::' },
  { id: 'colours', short: 'A palette with hex codes', name: 'Colours', icon: '◑', what: 'A palette: a hex code (#RRGGBB) and a name on each line.', menu: true,
    md: ':::colours\n#F2A7BE Glaze pink\n#C68A57 Baked dough\n#5B3A29 Chocolate\n:::' },
  { id: 'cards', short: 'Links to pages, boards and files', name: 'Link cards', icon: '▣', what: 'A grid of links to pages, boards, files or websites, each with a " : note".', menu: true, preview: false,
    md: ':::cards\n[[Character brief]] : who she is\n[Concept board](boards/concepts) : the sketches\n:::' },
  { id: 'columns', short: 'Side by side', name: 'Columns', icon: '▥', what: '2 to 4 columns side by side, split by a line of |||. ":::columns 2:1" for uneven widths. They stack on narrow screens.', menu: true,
    md: ':::columns\nLeft side.\n|||\nRight side.\n:::' },
  { id: 'callout', short: 'A note, tip or warning box', name: 'Callout', icon: '!', what: 'A coloured box: :::note, :::tip, :::warning or :::important, with an optional title after the name.', menu: true,
    md: ':::tip Good to know\nShort and useful.\n:::' },
  { id: 'details', short: 'A section that opens on click', name: 'Collapsible section', icon: '▸', what: ':::details Title starts closed; :::open Title starts open. Good for long steps.', menu: true,
    md: ':::details Show the steps\n1. First\n2. Second\n:::' },
  { id: 'embed', short: 'Another page, shown here', name: 'Part of another page', icon: '⧉', what: 'Shows another page, or one heading\'s section of it, here, kept up to date. On its own line.', menu: true, preview: false,
    md: '![[Character brief#Personality]]' },
  { id: 'code', short: 'Coloured code', name: 'Code', icon: '{}', what: 'A code block, coloured when you name its language after the ```.', menu: true,
    md: '```gdscript\nfunc _ready() -> void:\n\tprint("hello")\n```' },
  { id: 'tasks', short: 'Tasks to tick', name: 'Tick-box list', icon: '☑', what: 'Tasks you can tick on the page. Indent by two spaces to put a list inside a list.', menu: true,
    md: '- [x] Block-out\n- [ ] Sculpt\n  - [ ] Back plates' },
  { id: 'table', short: 'Rows and columns', name: 'Table', icon: '▦', what: 'Columns with | between them. In the line of dashes, :--: centres a column and --: puts it on the right.', menu: true,
    md: '| Part | Status | Tris |\n|:--|:-:|--:|\n| Body | Done | 8,200 |' },
  { id: 'inline', name: 'In a line of text', icon: 'Aa', what: '**bold**, *italic*, ==highlight==, ~~crossed out~~, ++Ctrl+S++ for keys, `code`. Web addresses become links by themselves.',
    md: '**Bold**, ==highlight==, ~~old~~, press ++Ctrl+S++, see https://blender.org' },
  { id: 'footnotes', name: 'Footnotes', icon: '¹', what: 'A mark [^1] in the text, and the note on its own line anywhere; notes are listed at the end of the page.',
    md: 'A claim that needs a source.[^1]\n\n[^1]: Where it came from.' },
  { id: 'links', name: 'Links, tags and files', icon: '⇢', what: '[[Page name]] links a page (creating it if new), #tag tags it, [text](boards/name) opens a board, [text](pages/name.html) an HTML page, ![Caption](assets/file) shows a picture, 3D model, video, sound or any file.', preview: false,
    md: 'See [[Character brief]] and the [concepts](boards/concepts). #arachne\n\n![Turnaround](assets/turnaround.png)' },
  { id: 'hidden', name: 'Hidden text', icon: '%', what: 'Text between %% marks stays in the file but is not shown: %%inline%%, or lines between two %% lines.', preview: false,
    md: 'Shown. %%Not shown.%%' },
  { id: 'look', name: 'The page\'s own look', icon: '⚙', what: 'One line at the very top sets this page\'s width (full or 480-1600), font (sans, serif, mono), size (13-24) and spacing (1.2-2.4).', preview: false,
    md: '<!-- doughnut: width=full, font=serif, size=18 -->' },
  { id: 'project-look', name: 'The project\'s own look', icon: '◆', what: 'A whole project can have its own accent colour, heading font and background, for its markdown and HTML pages alike: it lives in kit.css in the project\'s folder. Ask an agent, for example "give this project a dark green, spidery look". Without one, pages follow your theme.', preview: false,
    md: ':root {\n  --k-accent: #8fe3b0;\n  --k-head: Georgia, serif;\n}' },
];

// "Page blocks.md" for agents: the same list as plain markdown (written at start; the rules point to it).
function blockGuideText() {
  return ['# Page blocks', '', 'How to write the blocks Doughnut Workspace pages can show. Every block reads as tidy text outside the app too. Blocks start with a line like `:::name` and end with a line of only `:::`; everything inside is normal markdown, and blocks can sit inside each other. Check the result with page_picture.', '',
    ...BLOCK_GUIDE.flatMap((b) => [`## ${b.name}`, b.what, '', '````', b.md, '````', ''])].join('\n');
}
function writeBlockGuide() { return window.api.agentFileWrite('Page blocks.md', blockGuideText()).catch(() => {}); }

// The Blocks menu (while editing): an example goes in where the cursor is.
function openBlocksMenu(anchor) {
  closeCtx();
  const m = el('div', 'pop blockmenu'); m.id = 'ctx'; m.setAttribute('role', 'menu');
  m.append(el('div', 'bmh', 'Insert a block'));
  BLOCK_GUIDE.filter((b) => b.menu).forEach((b) => {
    const bt = el('button'); bt.type = 'button'; bt.setAttribute('role', 'menuitem');
    const t = el('span'); t.append(el('span', 'bmn', b.name), el('small', '', b.short || b.what));
    bt.append(el('i', '', b.icon), t); bt.addEventListener('click', () => { closeCtx(); insertPageMd(b.md); status(b.name + ' added: change the example to your own'); });
    m.append(bt);
  });
  const more = el('button', 'bmmore', 'Open the cheat sheet'); more.type = 'button'; more.addEventListener('click', () => { closeCtx(); showBlockSheet(true); }); m.append(more);
  document.body.append(m);
  const r = anchor.getBoundingClientRect(); m.style.cssText = `position:fixed;top:${r.bottom + 4}px;left:${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px;z-index:50`;
}
// The cheat sheet, in the page's side panel: search, an example and a preview of each, Copy, and Insert while editing.
let blockSheetOn = false;
function showBlockSheet(on) {
  blockSheetOn = on; $('#pHelp').classList.toggle('on', on);
  $('#pSheet').classList.toggle('hidden', !on); renderPageSide();
  if (on) { renderBlockSheet(''); $('#pSheetFind').value = ''; $('#pSheetFind').focus(); }
}
function renderBlockSheet(q) {
  const list = $('#pSheetList'); list.replaceChildren(); q = q.trim().toLowerCase();
  const hits = BLOCK_GUIDE.filter((b) => !q || (b.name + ' ' + b.what + ' ' + b.md).toLowerCase().includes(q));
  if (!hits.length) list.append(el('div', 'none', 'No block matches'));
  hits.forEach((b) => {
    const e = el('div', 'bsentry'), top = el('div', 'bstop');
    const copy = el('button', '', 'Copy'); copy.type = 'button'; copy.addEventListener('click', () => window.api.clipboardWrite(b.md).then(() => status('Copied: ' + b.name)));
    top.append(el('b', '', b.name), copy);
    { const ins = el('button', '', 'Insert'); ins.type = 'button'; ins.addEventListener('click', () => { insertPageMd(b.md); status(b.name + ' added: change the example to your own'); }); top.append(ins); }
    const ex = el('pre'); ex.textContent = b.md;
    e.append(top, el('p', '', b.what), ex);
    if (b.preview !== false) { const pv = el('div', 'doc bsprev'); pv.innerHTML = mdBlocks(b.md, { pid: state.pid, assetsUrl: state.assetsUrl }); pv.querySelectorAll('input').forEach((x) => { x.disabled = true; x.removeAttribute('data-ln'); }); e.append(pv); hydratePageBlocks(pv); highlightBlocks(pv); }
    list.append(e);
  });
}
$('#pHelp').addEventListener('click', () => showBlockSheet(!blockSheetOn));
$('#pBlocks').addEventListener('click', (e) => { e.stopPropagation(); openBlocksMenu($('#pBlocks')); });
$('#pSheetFind').addEventListener('input', (e) => renderBlockSheet(e.target.value));
$('#pSheetClose').addEventListener('click', () => showBlockSheet(false));
