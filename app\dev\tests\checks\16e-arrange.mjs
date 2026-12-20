// Arranging a board (to-do 9, stage 1): the Sort button and its orders, dragging a card by its grip into your own order,
// agents reading cards in the order shown, and new cards under My order. The sample board is put back afterwards.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Boards: sort and drag';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const proj = path.join(t.ROOT, 'Project files', 'sample-project'), ideas = path.join(proj, 'boards', 'ideas.json'), ideasBefore = fs.readFileSync(ideas);
  const shown = () => p.ev(`orderedItems().map((i) => i.id).join(',')`);
  const onDisk = () => JSON.parse(fs.readFileSync(ideas, 'utf8'));
  const pickSort = async (label) => {
    await p.ev(`document.querySelector('#tags .sortbtn').click(); true`); await t.sleep(150);
    await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent.replace('✓ ', '') === ${J(label)}).click(); true`); await t.sleep(300);
  };
  try {
    await p.ev(`openProject('sample-project', 'ideas')`); await t.sleep(600);
    t.ok('a board shows a Sort button on its bar, newest first to begin with', (await p.ev(`(() => { const b = document.querySelector('.bbar #tags .sortbtn'); return b ? b.getAttribute('aria-label') : ''; })()`)) === 'Sort: Newest first');
    t.ok('newest first: the card added last comes first', (await shown()) === 'card0imag003,card0link002,card0note001', await shown());
    const btn = await p.ev(`(() => { const b = () => [...document.querySelectorAll('#board .morebtn, .morebtn')].map((x) => x.textContent).join(); const shut = b(); state.openNotes.add('card0note001'); renderBoard(); const open = b(); state.openNotes.delete('card0note001'); renderBoard(); return shut + '|' + open; })()`);
    t.ok('a note left unfolded still says "Show less" after the board is drawn again (the maintainer\'s test, 2026-11-12)', btn === 'Show more|Show less', btn);
    await pickSort('Oldest first');
    t.ok('Oldest first turns it round, and the board file remembers it', (await shown()) === 'card0note001,card0link002,card0imag003' && onDisk().sort === 'oldest');
    await pickSort('Name (A to Z)');
    t.ok('Name (A to Z): blender.org, Glaze…, sunrise', (await shown()) === 'card0link002,card0note001,card0imag003', await shown());
    await pickSort('Type (notes, links, pictures, models, files)');
    t.ok('Type: notes, then links, then pictures', (await shown()) === 'card0note001,card0link002,card0imag003', await shown());
    await p.ev(`document.querySelector('#tags .sortbtn').click(); true`); await t.sleep(150);
    await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent === 'Tags first…').click(); true`);
    await t.ui.waitDlg('Tags first');
    await p.ev(`[...document.querySelectorAll('#dlg .tagpicks input')].find((x) => x.value === 'sky').click(); true`); await t.ui.press('Sort'); await t.sleep(300);
    t.ok('Tags first: the tags you tick come first, and the button says which', (await shown()).startsWith('card0imag003,') && /Tags first \(#sky\)/.test(await p.ev(`document.querySelector('#tags .sortbtn').textContent`)) && J(onDisk().sortTags) === '["sky"]');

    // dragging by the handle (stage 10c): the pointer goes down on the handle and moves into the middle of another card;
    // a dashed space marks where it will land, and letting go there moves it (the target's place in the order)
    await pickSort('Newest first');
    const drag = (id, target) => p.ev(`(async () => {
      const c = document.querySelector('.card[data-id="${id}"]'), g = c.querySelector('.cardgrip'), gr = g.getBoundingClientRect();
      const at = (x, y) => ({ bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1 });
      g.dispatchEvent(new PointerEvent('pointerdown', at(gr.left + 5, gr.top + 5)));
      const tc = document.querySelector('.card[data-id="${target}"]'), r = tc.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      window.dispatchEvent(new PointerEvent('pointermove', at(x, y)));
      const marked = !!document.querySelector('#content .cardph') && !document.body.classList.contains('dragging');
      await new Promise((res) => setTimeout(res, 150));
      window.dispatchEvent(new PointerEvent('pointerup', at(x, y)));
      return marked;
    })()`);
    t.ok('every card in the Cards view has a grip to drag it by', (await p.ev(`[...document.querySelectorAll('#content .card .cardgrip')].filter((g) => g.getBoundingClientRect().width > 0).length`)) === 3);
    t.ok('dragging a card over another marks where it will land (no "drop files" overlay)', await drag('card0note001', 'card0imag003'));
    t.ok('dropping it there moves it, and the board switches to My order', (await shown()) === 'card0note001,card0imag003,card0link002' && onDisk().sort === 'mine' && J(onDisk().order) === J(['card0note001', 'card0imag003', 'card0link002']), await shown());
    t.ok('it says so, once', /now keeps your own order/.test(await p.ev(`$('#status').textContent`)));
    await drag('card0note001', 'card0link002');
    t.ok('dropping on a card further down puts it there', (await shown()) === 'card0imag003,card0link002,card0note001', await shown());
    t.ok('nothing was added or lost by dragging', onDisk().items.length === 3);

    // agents see the same order; a card an agent adds goes first under My order
    await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
    const ag = t.agent();
    try {
      let r = await ag.call('read_board', { project: 'Sample Project', board: 'Ideas' });
      const order = [...r.text.matchAll(/^\d+\. (\w+)/gm)].map((m) => m[1]).join(',');
      t.ok('read_board lists the cards in the order shown and names the sort', /in the order shown \(sorted: My order\)/.test(r.text) && order === 'Image,Link,Note', order + ' / ' + r.text.slice(0, 200));
      r = await ag.call('add_card', { project: 'Sample Project', board: 'Ideas', kind: 'note', text: 'Added by the kit agent' });
      await p.ev(`openProject('sample-project', 'ideas')`); await t.sleep(600);
      t.ok('a card an agent adds comes first under My order; the rest keep their places', (await p.ev(`orderedItems().map((i) => i.text || i.title || i.file).join(' | ')`)).startsWith('Added by the kit agent | sunrise.png | blender.org'), await p.ev(`orderedItems().map((i) => i.text || i.title || i.file).join(' | ')`));
    } finally { ag.end(); await p.ev(`askAgentChange = window.__realAsk; true`); }

    // "Move to the board …" (stage 10c, a regression test: the other board was saved wrapped and took its file's name)
    const other = path.join(proj, 'boards', 'kit-other.json');
    fs.writeFileSync(other, J({ title: 'Kit other board', type: 'cards', created: 1, items: [] }));
    try {
      await p.ev(`refreshProjects().then(() => openProject('sample-project', 'ideas')).then(() => true)`); await t.sleep(500);
      await p.ev(`moveCardToBoard(state.board.items.find((i) => i.id === 'card0link002'), { id: 'kit-other', title: 'Kit other board' }).then(() => true)`); await t.sleep(300);
      const o = JSON.parse(fs.readFileSync(other, 'utf8'));
      t.ok('a card moved to another board lands there, and that board keeps its name and shape', o.title === 'Kit other board' && !o.board && !o.assetsUrl && o.items.some((i) => i.id === 'card0link002') && !onDisk().items.some((i) => i.id === 'card0link002'), J(o).slice(0, 200));
    } finally { fs.rmSync(other, { force: true }); }
    await p.ev(`state.view = 'timeline'; renderBoard(); true`);
    t.ok('the Timeline (by date) has no grips; Sort and card size stay in place, dimmed with the reason (stage 10d)', (await p.ev(`document.querySelectorAll('#content .cardgrip').length`)) === 0 && (await p.ev(`$('#tags .sortbtn').getAttribute('aria-disabled') === 'true' && /always by date/.test($('#tags .sortbtn').title) && $('#sizeRange').disabled`)));
    await p.ev(`state.view = 'board'; renderBoard(); true`);

    // a file dragged from the Files tab into a page adds it to the page only (a slip from media stage 3a)
    fs.writeFileSync(path.join(proj, 'pages', 'kit-drop.md'), '# Kit drop\n\nText.\n'); await t.sleep(500);
    const before = onDisk().items.length;
    await p.ev(`refreshProjects().then(() => openPage('sample-project', 'kit-drop'))`); await t.sleep(600);
    await p.ev(`startEdit(); dropAsset({ pid: 'sample-project', name: 'sunrise.png', kind: 'image' }); true`); await t.sleep(300);
    t.ok('a file dragged from the Files tab into a page goes into the page, not onto a board as well', /!\[sunrise\]\(assets\/sunrise\.png\)/.test(await p.ev(`state.pageTexts['kit-drop'] + '\\n' + live.innerText + live.innerHTML`)) && onDisk().items.length === before, await p.ev(`live.innerHTML.slice(0, 300)`));
  } finally {
    await p.ev(`goHome(); true`); await t.sleep(600);
    fs.writeFileSync(ideas, ideasBefore); fs.rmSync(path.join(proj, 'pages', 'kit-drop.md'), { force: true });
  }
};
