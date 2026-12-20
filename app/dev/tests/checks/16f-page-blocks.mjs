// Richer page blocks (to-do 9, stage 2): tabs, stats, badges, a ★ pick in galleries, before-and-after, progress, steps,
// colours, link cards, showing part of another page, and the small inline extras (highlight, crossed out, keys,
// footnotes, bare links), nested lists, headings 4 to 6 and table alignment. A kit page is drawn and then removed.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Pages: richer blocks';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const proj = path.join(t.ROOT, 'Project files', 'sample-project'), pages = path.join(proj, 'pages');
  const md = (s) => p.ev(`mdBlocks(${J(s)}, { pid: 'sample-project', assetsUrl: state.assetsUrl || '' })`);
  const page = ['# Kit blocks', '', ':::tabs', 'Above the tabs.', '## First', 'One.', '## Second', 'Two.', ':::', '', ':::stats', 'Triangles: 12,400 : under budget', 'Bones: 48', ':::', '',
    ':::badges', 'Done · Needs review · Blocked · Blender 5.2', ':::', '', ':::gallery', '![A](assets/sunrise.png)', '![B](assets/sunrise.png) ★', ':::', '',
    ':::compare', '![Before](assets/sunrise.png)', '![After](assets/sunrise.png)', ':::', '', ':::progress', 'UVs: 80%', 'Mesh: 3/3', ':::', '',
    ':::steps', '[x] Concept : 3 sketches', '[>] Sculpt', '[ ] Texture', ':::', '', ':::colours', '#F2A7BE Glaze pink', '#fff;background:url(x) Sneaky', ':::', '',
    ':::cards', '[[Welcome]] : the start', '[Ideas](boards/ideas) : the board', ':::', '', '![[Welcome]]', '',
    'Bake at ==180==, not ~~200~~. Save with ++Ctrl+S++.[^a] See https://blender.org.', '', '[^a]: A footnote.', '',
    '- one', '  - inside', '    - deeper', '- two', '', '#### Small heading', '', '| L | C | R |', '|:--|:-:|--:|', '| a | b | c |', '', '%%', 'Hidden text', '%%'].join('\n');
  try {
    fs.writeFileSync(path.join(pages, 'kit-blocks.md'), page); await t.sleep(500);
    await p.ev(`refreshProjects().then(() => openPage('sample-project', 'kit-blocks'))`); await t.sleep(900);
    const q = (sel) => p.ev(`[...document.querySelectorAll('#pDoc ${sel}')].map((x) => x.textContent.trim()).join('|')`);
    t.ok('a page with Windows line ends still draws its lists and headings', (() => { const ok = (h) => /<ul>/.test(h) && /<ol>/.test(h) && (h.match(/<li/g) || []).length === 5 && !h.includes('\r'); return md('# T\r\n\r\n- one\r\n  - inside\r\n- two\r\n\r\n1. a\r\n2. b\r\n').then(ok); })());
    t.ok('tabs: each ## heading is a tab, the first one shown', (await q('.pgtabs .tabbar button')) === 'First|Second' && (await p.ev(`[...document.querySelectorAll('#pDoc .pgtabs .tabpanel')].map((x) => x.hidden).join()`)) === 'false,true' && /Above the tabs/.test(await q('p')));
    await p.ev(`document.querySelectorAll('#pDoc .pgtabs .tabbar button')[1].click(); true`);
    t.ok('clicking a tab shows it', (await p.ev(`[...document.querySelectorAll('#pDoc .pgtabs .tabpanel')].map((x) => x.hidden).join()`)) === 'true,false');
    t.ok('the tab names stay out of the contents list', !(await p.ev(`headingsOf(state.pageTexts['kit-blocks']).map((h) => h.text).join('|')`)).includes('First'));
    t.ok('stats: value, label and note', (await q('.stat')) === '12,400Trianglesunder budget|48Bones');
    t.ok('badges: coloured by their wording', (await p.ev(`[...document.querySelectorAll('#pDoc .badge')].map((b) => b.className.replace('badge', '').trim() || 'plain').join()`)) === 'ok,warn,bad,plain');
    t.ok('gallery: ★ marks the pick', (await p.ev(`document.querySelectorAll('#pDoc .gal figure.pick .star').length`)) === 1);
    await p.ev(`(() => { const r = document.querySelector('#pDoc .compare input'); r.value = 30; r.dispatchEvent(new Event('input')); })(); true`);
    t.ok('compare: two pictures, labelled, and the slider moves the cut', (await p.ev(`document.querySelectorAll('#pDoc .compare img').length`)) === 2 && (await q('.compare .cl')) === 'Before|After' && (await p.ev(`document.querySelector('#pDoc .compare').style.getPropertyValue('--cut')`)) === '30%');
    const bars = await p.ev(`[...document.querySelectorAll('#pDoc .track i')].map((i) => i.style.width + (i.classList.contains('done') ? ' done' : '')).join()`);
    const flow = await md(':::steps down green\nSilhouette : one flat colour\nShading\n:::');
    t.ok('steps without marks are a way of working (every step alike), "down" stacks them, and a colour word uses the theme\'s green (the maintainer, 2026-10-21)',
      /<ol class="steps flow down" style="--sc:var\(--ok\)">/.test(flow) && !/class="(done|now)"/.test(flow) && (await md(':::steps purple; background:url(x)\nA\n:::')).includes('--sc:var(--secondary)') && !(await md(':::steps url(x)\nA\n:::')).includes('style='), flow.slice(0, 200));
    t.ok('progress: bars at their share, full ones green', bars === '80%,100% done' && (await q('.progrow .pct')) === '80%|3/3', bars + ' / ' + (await q('.progrow .pct')));
    t.ok('steps: done, in progress, to come', (await p.ev(`[...document.querySelectorAll('#pDoc .steps li')].map((l) => l.className || 'todo').join()`)) === 'done,now,todo' && /3 sketches/.test(await q('.steps li')));
    t.ok('colours: a swatch per hex code, and anything else is left out (nothing can get into the page\'s styles)', (await p.ev(`document.querySelectorAll('#pDoc .swatch').length`)) === 1 && !(await p.ev(`document.querySelector('#pDoc .swatches').innerHTML`)).includes('url('));
    t.ok('cards: what each link is, with its note', (await p.ev(`[...document.querySelectorAll('#pDoc .lcard')].map((c) => c.querySelector('.k').textContent + ':' + c.querySelector('p').textContent).join()`)) === 'Page:the start,Board:the board');
    t.ok('![[Page]] shows that page here, saying where it came from', /From\s*Welcome/.test(await q('.embed .from')) && (await p.ev(`document.querySelector('#pDoc .embed').children.length`)) > 1);
    t.ok('inline: highlight, crossed out, keys', (await q('mark')) === '180' && (await q('s')) === '200' && (await q('kbd')) === 'Ctrl|S');
    t.ok('footnotes: a numbered mark and the note at the end', (await q('.fnref')) === '1' && (await q('.footnotes li')) === 'A footnote.' && !(await q('p')).includes('[^a]'));
    t.ok('a bare web address becomes a link (without the full stop after it)', (await p.ev(`[...document.querySelectorAll('#pDoc a.ext')].map((a) => a.dataset.href).join()`)) === 'https://blender.org');
    t.ok('lists inside lists, by indent', (await p.ev(`document.querySelectorAll('#pDoc ul ul ul li').length`)) === 1 && (await p.ev(`document.querySelector('#pDoc ul').children.length`)) === 2);
    t.ok('headings 4 to 6 and table column alignment', (await q('h4')) === 'Small heading' && (await p.ev(`[...document.querySelectorAll('#pDoc td')].map((c) => c.style.textAlign || 'none').join()`)) === 'none,center,right');
    t.ok('%% … %% hides text', !(await p.ev(`document.querySelector('#pDoc').textContent`)).includes('Hidden text'));

    // the blocks' own looks win over the app's other parts with similar names (.bar, .dot and .sw clashed while building)
    const looks = await p.ev(`(() => { const sw = document.querySelector('#pDoc .swatch i').getBoundingClientRect(), line = getComputedStyle(document.querySelector('#pDoc .steps .sdot'), '::after'), bar = getComputedStyle(document.querySelector('#pDoc .progrow'));
      return [Math.round(sw.height), line.content !== 'none' && line.height, bar.borderBottomWidth].join(' '); })()`);
    t.ok('blocks look as designed (swatches full size, step lines drawn, no table lines under progress bars)', looks === '52 2px 0px', looks);

    // safety: words in blocks are escaped like the rest of the page
    const esc = await md(':::badges\n<img src=x onerror=alert(1)> · Done\n:::\n\n:::stats\n<b>x</b>: <script>1</script>\n:::\n\n:::cards\n[x](javascript:alert(1)) : note\n:::');
    t.ok('blocks escape what is written in them (no HTML or script gets through)', !/<img|<script|<b>x|href="javascript/.test(esc), esc.slice(0, 300));
    t.ok('a block missing its parts says what it needs', /needs two pictures/.test(await md(':::compare\n![Only](assets/a.png)\n:::')));
    t.ok('a page shown inside another is not shown again inside that (no loops)', /not again here/.test(await p.ev(`embedPage('Welcome', { pid: 'sample-project', assetsUrl: '' }, { seen: {}, hid: 0, embedding: true })`)));

    // ----- stage 2b: the cheat sheet, the Blocks menu and Page blocks.md, all from one list (BLOCK_GUIDE) -----
    const guide = path.join(t.ROOT, 'Agent files', 'Guides', 'Page blocks.md');
    const names = await p.ev(`BLOCK_GUIDE.map((b) => b.name)`), gtext = fs.existsSync(guide) ? fs.readFileSync(guide, 'utf8') : '';
    t.ok('agents get "Page blocks.md" in Agent files, with every block and its example', names.length >= 20 && names.every((n) => gtext.includes('## ' + n)) && gtext.includes(':::stats\nTriangles: 12,400'));
    const rules = fs.readFileSync(path.join(t.ROOT, 'Agent files', 'CLAUDE.md'), 'utf8');
    t.ok('and the rules point to it in one line instead of describing each block', /`Guides\/Page blocks\.md`: read it before using layout blocks/.test(rules) && !rules.includes('`:::columns` puts 2 to 4 columns'));
    t.ok('every example in the guide draws without a problem', (await p.ev(`BLOCK_GUIDE.filter((b) => /blockerr|Not found/.test(mdBlocks(b.md, { pid: 'sample-project', assetsUrl: '' })) && b.id !== 'embed').map((b) => b.id).join()`)) === '');
    t.ok('reading a page shows no Blocks or Cheat sheet buttons (they belong to editing, the maintainer)', await p.ev(`$('#pEditTools').classList.contains('hidden')`));
    await p.ev(`startEdit(); true`); await t.sleep(300);
    t.ok('while editing, the Blocks button and the cheat sheet icon appear as one split button', await p.ev(`!$('#pBlockBtns').classList.contains('hidden') && $('#pBlockBtns').children.length === 2`));
    await p.ev(`$('#pHelp').click(); true`); await t.sleep(300);
    t.ok('Cheat sheet opens beside the page, in place of the contents, with a live preview of each block', (await p.ev(`!$('#pSheet').classList.contains('hidden') && $('#pTocBox').classList.contains('hidden') && document.querySelectorAll('#pSheetList .bsentry').length`)) === names.length && (await p.ev(`document.querySelectorAll('#pSheetList .bsprev .stat').length`)) === 3);
    await p.ev(`(() => { const f = $('#pSheetFind'); f.value = 'hex'; f.dispatchEvent(new Event('input')); })(); true`);
    t.ok('its search finds blocks by name or wording', (await p.ev(`[...document.querySelectorAll('#pSheetList .bsentry b')].map((b) => b.textContent).join()`)).startsWith('Colours'));
    await t.main.ev(`__kit.clip = ''; 1`);
    await p.ev(`[...document.querySelectorAll('#pSheetList .bsentry button')].find((b) => b.textContent === 'Copy').click(); true`); await t.sleep(200);
    t.ok('Copy puts the example on the clipboard, and each block has Insert', /^:::colours\n#F2A7BE/.test(await t.main.ev('__kit.clip')) && (await p.ev(`[...document.querySelectorAll('#pSheetList button')].some((b) => b.textContent === 'Insert')`)));
    await p.ev(`$('#pBlocks').click(); true`); await t.sleep(150);
    t.ok('the Blocks menu lists the blocks, with a way to the cheat sheet', /Tabs[\s\S]*Stats[\s\S]*Open the cheat sheet/.test(await p.ev(`$('#ctx').innerText`)));
    await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => (b.querySelector('.bmn') || {}).textContent === 'Tabs').click(); true`); await t.sleep(200);
    // an unclosed code fence (a regression test): Enter after it adds the closing line, and a block inserted from inside goes after it
    await p.ev(`(() => { const d = document.createElement('div'); d.textContent = '\x60\x60\x60python'; live.append(d); applyStyle(d, false); setCaret(d, d.textContent.length);
      live.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })(); true`); await t.sleep(100);
    t.ok('Enter after an opening ``` adds its closing line, so the rest of the page stays text', (await p.ev(`[...live.children].slice(-3).map((d) => d.textContent).join('|')`)) === '```python||```');
    await p.ev(`insertPageMd(':::badges\\nDone\\n:::'); true`);
    t.ok('a block inserted while the cursor is inside code goes after the code block', (await p.ev(`[...live.children].slice(-6).map((d) => d.textContent).join('|')`)) === '```python||```|:::badges|Done|:::' && (await p.ev(`live.lastElementChild.className`)) !== 'code');
    await p.ev(`$('#pDone').click(); true`); await t.sleep(600);
    const after = fs.readFileSync(path.join(pages, 'kit-blocks.md'), 'utf8');
    t.ok('picking one puts its example in the page, line by line', /\n:::tabs\n## Overview\nWhat it is\.\n## Details\nThe longer story\.\n:::/.test(after), after.slice(-200));
    t.ok('leaving editing closes the cheat sheet and brings the contents back', await p.ev(`$('#pSheet').classList.contains('hidden') && !$('#pTocBox').classList.contains('hidden')`));
  } finally {
    await p.ev(`goHome(); true`); await t.sleep(400);
    fs.rmSync(path.join(pages, 'kit-blocks.md'), { force: true });
  }
};
