// Stage 10d (design pass, the maintainer 2026-11-16): the page bar and its one side panel, the board's bar in one row, colour words for
// page blocks by job, the "i" side as tiles with "Show more", and the viewer's bar. Its own project, removed afterwards.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Bars for pages and boards (stage 10d)';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'bars'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Bars', created: Date.now() }));
  fs.writeFileSync(D('pages', 'plan.md'), '# Plan\n\nSee [[Menu]].\n\n## Where it stands\n\nText.\n');
  fs.writeFileSync(D('pages', 'menu.md'), '# Menu\n\nNothing links from here.\n');
  fs.writeFileSync(D('pages', 'alone.md'), '# Alone\n\nNo links either way.\n');
  fs.writeFileSync(D('assets', 'pic.png'), Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex'));
  fs.writeFileSync(D('assets', 'pic.png.md'), '# A picture\n\n' + 'A long note about where this picture came from and how to use it well. '.repeat(6) + '\n');
  const now = Date.now();
  fs.writeFileSync(D('boards', 'b.json'), J({ title: 'B', type: 'cards', created: 1, items: [
    { id: 'c1', type: 'note', text: 'One #red', tags: ['red'], created: now, edited: now }, { id: 'c2', type: 'note', text: 'Two', tags: [], created: now, edited: now },
    { id: 'c3', type: 'image', file: 'pic.png', w: 1, h: 1, tags: [], created: now, edited: now }] }));
  const keep = await p.ev(`JSON.stringify({ pageSide: state.settings.pageSide, commentsOpen: state.settings.commentsOpen })`);
  const pressed = () => p.ev(`['#pToc', '#pLinksBtn', '#pCmt', '#pHist'].map((s) => $(s).getAttribute('aria-pressed') === 'true' ? 1 : 0).join('')`);
  try {
    await p.ev(`refreshProjects().then(() => openPage('bars', 'plan')).then(() => true)`); await t.sleep(700);
    await p.ev(`state.settings.commentsOpen = false; state.settings.pageSide = 'contents'; renderPage(); true`);
    t.ok('the page bar: four side-panel icons as one group, "…" and Edit as the main button, no Aa or Source buttons', await p.ev(`$('.pbar .sidegrp').children.length === 4 && !!$('#pMore') && $('#pEdit').classList.contains('primary') && !$('#pAa') && !$('#pSrc')`));
    t.ok('Contents is open and lit', (await pressed()) === '1000' && !(await p.ev(`$('#pTocBox').classList.contains('hidden')`)));
    await p.ev(`$('#pLinksBtn').click(); true`); await t.sleep(200);
    t.ok('Links takes its place: one view at a time', (await pressed()) === '0100' && (await p.ev(`$('#pTocBox').classList.contains('hidden') && !$('#pBackBox').classList.contains('hidden')`)));
    await p.ev(`$('#pCmt').click(); true`); await t.sleep(400);
    t.ok('Comments takes the panel next', (await pressed()) === '0010' && (await p.ev(`$('#pBackBox').classList.contains('hidden') && !$('#cmtPanel').classList.contains('hidden')`)));
    await p.ev(`$('#pCmt').click(); true`); await t.sleep(300);
    t.ok('pressing the lit icon again closes the side panel', (await pressed()) === '0000' && (await p.ev(`$('#pSide').classList.contains('hidden')`)));
    await p.ev(`$('#pToc').click(); true`); await t.sleep(200);
    const wide = await p.ev(`$('#pMain').offsetWidth + $('#pSide').offsetWidth`); await p.ev(`$('#pHist').click(); true`); await t.sleep(500);
    t.ok('History opens in the side panel, in place of Contents: no right-hand column, the page bar keeps its width (the maintainer\'s test)', (await pressed()) === '0001' && (await p.ev(`!$('#pSide').classList.contains('hidden') && !$('#histSide').classList.contains('hidden') && $('#histSide').querySelectorAll('.hver').length > 0 && $('#pTocBox').classList.contains('hidden') && !document.body.classList.contains('drawer-open') && state.drawer === 'history'`)) && (await p.ev(`$('#pMain').offsetWidth + $('#pSide').offsetWidth`)) === wide);
    await p.ev(`$('#pToc').click(); true`); await t.sleep(300);
    t.ok('a side icon closes History and brings its view back', (await pressed()) === '1000' && (await p.ev(`state.drawer !== 'history' && !$('#pSide').classList.contains('hidden')`)));
    t.ok('a page with links has Links ready', (await p.ev(`$('#pLinksBtn').getAttribute('aria-disabled')`)) === null);
    await p.ev(`openPage('bars', 'alone').then(() => true)`); await t.sleep(500);
    t.ok('a page with no links either way dims Links, and its hover tip says how to make one (the maintainer)', await p.ev(`$('#pLinksBtn').getAttribute('aria-disabled') === 'true' && /\\[\\[Page name\\]\\]/.test($('#pLinksBtn').title)`));
    await p.ev(`$('#pLinksBtn').click(); true`); await t.sleep(200);
    t.ok('…and pressing it changes nothing', (await pressed()) === '1000');
    await p.ev(`$('#pMore').click(); true`); await t.sleep(200);
    t.ok('"…" holds Page text options, Rename, Show in folder and Delete', J(await p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`)) === J(['Page text options…', 'Rename page…', 'Show in folder', 'Delete page…']));
    await p.ev(`closeCtx(); true`);
    await p.ev(`$('#pEdit').click(); true`); await t.sleep(400);
    t.ok('editing: Edit becomes Done and Cancel (Cancel at the right end), with the editing tools and Page | Source', await p.ev(`$('#pEdit').classList.contains('hidden') && !$('#pDone').classList.contains('hidden') && $('#pDone').nextElementSibling === $('#pCancel') && !$('#pEditTools').classList.contains('hidden') && $('#pModeSeg [data-mode=page]').getAttribute('aria-pressed') === 'true'`));
    await p.ev(`$('#pModeSeg [data-mode=source]').click(); true`); await t.sleep(300);
    t.ok('Source shows the markdown, and the switch says so', await p.ev(`state.srcMode && !$('#pSrcTa').classList.contains('hidden') && $('#pModeSeg [data-mode=source]').getAttribute('aria-pressed') === 'true'`));
    await p.ev(`$('#pModeSeg [data-mode=page]').click(); true`); await t.sleep(300);
    t.ok('…and Page goes back', await p.ev(`!state.srcMode && !$('#pLive').classList.contains('hidden')`));
    await p.ev(`$('#pDone').click(); true`); await t.sleep(600);
    t.ok('the bar names who last changed the page', /changed by .+, /.test(await p.ev(`$('#pMeta').textContent`)), await p.ev(`$('#pMeta').textContent`));

    // colour words by job (main, second, good, caution, alert, quiet), the old colour names still working
    const html = await p.ev(`mdBlocks(':::steps good\\n[x] A\\n[ ] B\\n:::\\n\\n:::progress second\\nX: 50%\\n:::\\n\\n:::steps pink\\nA\\nB\\n:::', pctx())`);
    t.ok('colour words name a job: "good" and "second" pick the theme\'s own colours; the old "pink" still works', /--sc:var\(--ok\)/.test(html) && /class="bars" style="--sc:var\(--secondary\)"/.test(html) && /--sc:var\(--accent\)/.test(html), html.slice(0, 300));
    t.ok('the cheat sheet teaches the job words', await p.ev(`BLOCK_GUIDE.find((b) => b.id === 'steps').what.includes('main, second, good, caution, alert, quiet')`));

    // the board's bar
    await p.ev(`openProject('bars', 'b').then(() => true)`); await t.sleep(700);
    t.ok('the board\'s bar is one row: add, Search, Sort, Filter, Cards | Timeline, card size, History, "…"', await p.ev(`(() => { const b = $('#boardView > .bbar'); return !!b && ['#quick', '#addBtn', '#query', '#tags .sortbtn', '#tags .tagfilter', '#viewSeg', '#sizeRange', '#boardHist', '#boardMenuBtn'].every((s) => b.querySelector(s)); })()`));
    t.ok('"…" no longer has Project settings (the maintainer) or Board history (it is on the bar)', await p.ev(`!$('#boardMenu').textContent.includes('Project settings') && !$('#boardMenu').textContent.includes('Board history')`));
    t.ok('Search says what it searches', (await p.ev(`$('#query').placeholder`)) === 'Search this board');
    await p.ev(`setTags(['red']); true`); await t.sleep(200);
    t.ok('Filter shows how many tags are ticked and lights up', await p.ev(`$('#tags .tagfilter').classList.contains('on') && $('#tags .tagfilter .tagbadge').textContent === '1'`));
    await p.ev(`setTags([]); true`); await t.sleep(200);
    await p.ev(`$('#boardHist').click(); true`); await t.sleep(400);
    t.ok('History on the bar opens the board\'s history, lit', await p.ev(`state.drawer === 'history' && $('#boardHist').getAttribute('aria-pressed') === 'true'`));
    await p.ev(`$('#boardHist').click(); true`); await t.sleep(300);
    await p.ev(`$('#boardView > .bbar').style.width = '700px'; true`); await t.sleep(200);
    t.ok('a narrow bar keeps Sort and Filter as icons and moves card size into "…"', await p.ev(`getComputedStyle($('#sizeSeg')).display === 'none' && getComputedStyle($('#tags .tagfilter .lbl')).display === 'none' && getComputedStyle($('#boardMenu .menusize')).display === 'flex'`));
    await p.ev(`$('#boardView > .bbar').style.width = ''; true`);

    // the "i" side as tiles, long notes folded
    await p.ev(`document.querySelector('.card[data-id="c3"] .infobtn').click(); true`); await t.sleep(900);
    t.ok('the "i" side shows short facts as tiles, links and "used in" across the whole row', await p.ev(`(() => { const b = document.querySelector('.card[data-id="c3"] .cardback'); return !!b.querySelector('.inforows.tiles') && !!b.querySelector('.inforow.wide') && !b.textContent.includes('Front'); })()`));
    t.ok('long notes show a few lines and "Show more"', await p.ev(`(() => { const b = document.querySelector('.card[data-id="c3"] .cardback'); const m = b.querySelector('.showmore'); if (!m || !b.querySelector('.infonotes.clamped')) return false; m.click(); return !b.querySelector('.infonotes.clamped') && m.textContent === 'Show less'; })()`));

    // the viewer's bar
    await p.ev(`openViewer([{ file: 'pic.png', name: 'pic.png' }], 0); true`); await t.sleep(500);
    t.ok('the viewer: the name, the help as a hover tip, arrows on the sides (hidden at the ends), icons for information and close', await p.ev(`$('#lbCap b').textContent === 'pic.png' && /zoom/.test($('#lbCap').title) && $('#lbPrev').disabled && getComputedStyle($('#lbPrev')).visibility === 'hidden' && !!$('#lbClose svg') && !!$('#lbNotesBtn svg')`));
    await p.ev(`closeViewer(); true`);
  } finally {
    await p.ev(`(() => { const k = ${keep}; state.settings.pageSide = k.pageSide; state.settings.commentsOpen = k.commentsOpen; persistSettings(); state.drawer = null; renderDrawer(); return goHome(); })()`); await t.sleep(500);
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
