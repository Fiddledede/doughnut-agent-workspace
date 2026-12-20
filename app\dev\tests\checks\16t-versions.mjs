// Version groups and links (feature area, the maintainer 2026-11-06): a group is one plain file in assets ("<Name>.versions.md",
// order and pick); its card shows the pick and steps through versions without changing it; the "i" side shows a file's
// group, what it was made from (here, elsewhere on the PC with Open, or a website) and where it is used; dropping a card on
// the middle of another stacks them; pages show a group with ":::versions"; agents use the versions tool.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Version groups and links';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'vers'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Vers', created: Date.now() }));
  // a 1x1 PNG, so pictures really draw
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  ['v1.png', 'v2.png', 'v3.png', 'w1.png', 'w2.png'].forEach((f) => fs.writeFileSync(D('assets', f), png));
  fs.writeFileSync(D('assets', 'v2.png.md'), 'made from: A:\\Blender\\dragon.blend\n\n# V2\n\nBigger wings.\n');
  fs.writeFileSync(D('assets', 'v1.png.md'), 'made from: https://example.org/bat-wing\n\n# V1\n');
  const card = (id, file, extra = {}) => ({ id, type: 'image', file, created: Date.now(), edited: Date.now(), tags: [], ...extra });
  fs.writeFileSync(D('boards', 'b.json'), J({ title: 'Concepts', type: 'cards', created: 1, items: [card('w1', 'w1.png'), card('w2', 'w2.png'), card('v3', 'v3.png')] }));
  await p.ev(`refreshProjects().then(() => true)`);
  const a = t.agent(), gfile = D('assets', 'Dragon concept.versions.md');
  await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
  try {
    // agents: the versions tool
    let r = await a.call('versions', { project: 'Vers', group: 'Dragon concept' });
    t.ok('reading a group that does not exist says how to make one', r.error && /Give add/.test(r.text), r.text);
    r = await a.call('versions', { project: 'Vers', group: 'Dragon concept', add: 'v1.png', note: 'first sketch' });
    r = await a.call('versions', { project: 'Vers', group: 'Dragon concept', add: 'assets/v2.png', note: 'bigger wings', pick: 1 });
    const text = fs.readFileSync(gfile, 'utf8');
    t.ok('the tool makes the group file: heading, pick, numbered "file: note" lines', !r.error && text === '# Dragon concept\npick: 1\n\n1. v1.png: first sketch\n2. v2.png: bigger wings\n', J(text));
    r = await a.call('versions', { project: 'Vers', group: 'Dragon concept', add: 'v2.png' });
    t.ok('a file already in the group is refused', r.error && /already V2/.test(r.text), r.text);
    r = await a.call('versions', { project: 'Vers', group: 'Dragon concept', pick: 7 });
    t.ok('a pick out of range is refused', r.error && /1 to 2/.test(r.text), r.text);
    r = await a.call('add_card', { project: 'Vers', board: 'Concepts', kind: 'versions', group: 'Dragon concept' });
    const rb = (await a.call('read_board', { project: 'Vers', board: 'Concepts' })).text;
    t.ok('add_card puts a group card on a board, and read_board names its pick and file', !r.error && /Version group \(edited [^)]*\): "Dragon concept", 2 versions, showing V1 \(the pick\): assets\/v1\.png/.test(rb), rb);
    const acts = await api('activityList()');
    t.ok('reading a group is logged as a read, adding a version as a change', acts.some((x) => x.tool === 'versions' && !x.change) && acts.some((x) => x.tool === 'versions' && x.change));

    // the board: the group card, stepping, the pick
    await p.ev(`openProject('vers', 'b').then(() => true)`); await t.sleep(800);
    const badge = () => p.ev(`($('.card.vstack .vbadge') || {}).textContent || ''`);
    t.ok('the group card shows its pick, starred, with the count', /★ V1 of 2/.test(await badge()), await badge());
    await p.ev(`$('.card.vstack .vstrip button:last-child').click(); true`); await t.sleep(300);
    t.ok('› steps to the next version without changing the pick', /^V2 of 2/.test(await badge()) && /pick: 1/.test(fs.readFileSync(gfile, 'utf8')), await badge());
    // a tall board keeps its place when a version is stepped (a regression test 2026-11-06: it jumped to the top)
    await p.ev(`state.board.items.push(...Array.from({ length: 40 }, (x, k) => ({ id: 'fill' + k, type: 'note', text: 'Filler ' + k, created: 9e15 - k, edited: 9e15 - k, tags: [] }))); renderBoard(); true`); await t.sleep(400);
    const place = await p.ev(`(async () => { $('.card.vstack').scrollIntoView({ block: 'end' }); await new Promise((r) => setTimeout(r, 200)); const c = $('#content'), was = c.scrollTop; $('.card.vstack .vstrip button:first-child').click(); await new Promise((r) => setTimeout(r, 300)); return [was, c.scrollTop]; })()`);
    t.ok('stepping a version keeps the board where it was', place[0] > 0 && Math.abs(place[0] - place[1]) < 2, JSON.stringify(place));
    await p.ev(`state.board.items = state.board.items.filter((i) => !String(i.id).startsWith('fill')); $('.card.vstack .vstrip button:last-child').click(); true`); await t.sleep(300);

    // the information side
    await p.ev(`$('.card.vstack .infobtn').click(); true`); await t.sleep(1000);
    const back = await p.ev(`($('.card.vstack .cardback') || {}).innerText || ''`);
    t.ok('"i" turns the card to its information: part of the group, made from (outside, with Open), used in', /Part of\s+Dragon concept · V2 of 2/i.test(back) && /Made from\s+A:\\Blender\\dragon\.blend/i.test(back) && /outside the workspace/.test(back) && /Used in\s+Concepts/i.test(back) && /Bigger wings/.test(back) && !/made from:/.test(back), back);
    await p.ev(`[...document.querySelectorAll('.card.vstack .cardback button')].find((b) => b.textContent === 'Make this my pick').click(); true`); await t.sleep(800);
    t.ok('"Make this my pick" changes one number in the group file', /pick: 2/.test(fs.readFileSync(gfile, 'utf8')));
    r = await api(`openOutside('C:\\\\Windows\\\\notepad.exe')`);
    t.ok('"made from" Open never starts programs', /Blocked/.test(r), r);
    r = await api(`openOutside('relative\\\\file.blend')`);
    t.ok('"made from" Open needs a full path', /not a full path/.test(r), r);

    // the right-click menu makes and fills groups (a regression test 2026-11-06: dropping one card on another was too easy to miss)
    const menu = (id) => p.ev(`versionMenu(state.board.items.find((i) => i.id === ${J(id)})).map((m) => m[0])`);
    const pickMenu = (id, label) => p.ev(`(() => { const m = versionMenu(state.board.items.find((i) => i.id === ${J(id)})).find((x) => x[0] === ${J(label)}); if (!m) return false; m[1](); return true; })()`);
    t.ok('a picture card\'s right-click menu offers its project\'s groups and a new group', J(await menu('v3')) === J(['Add to “Dragon concept”', 'New version group…']), J(await menu('v3')));
    await pickMenu('v3', 'Add to “Dragon concept”'); await t.sleep(700);
    t.ok('"Add to" makes it the group\'s next version, and its loose card goes', /3\. v3\.png/.test(fs.readFileSync(gfile, 'utf8')) && !(await p.ev(`state.board.items.some((i) => i.id === 'v3')`)));
    await pickMenu('w1', 'New version group…');
    t.ok('"New version group…" asks for its name', await ui.waitDlg('New version group'));
    await p.ev(`$('#dlg input').value = 'Wing study'; $('#dlg form').requestSubmit(); true`); await t.sleep(900);
    await pickMenu('w2', 'Add to “Wing study”'); await t.sleep(800);
    t.ok('…and the group takes the card\'s place; a second card added joins it', /1\. w1\.png[\s\S]*2\. w2\.png/.test(fs.readFileSync(D('assets', 'Wing study.versions.md'), 'utf8')) && (await p.ev(`state.board.items.filter((i) => i.type === 'versions').length`)) === 2 && !(await p.ev(`state.board.items.some((i) => i.id === 'w1' || i.id === 'w2')`)));
    const wing = await p.ev(`state.board.items.find((i) => i.type === 'versions' && i.group === 'Wing study').id`);
    t.ok('a group card\'s menu offers the pick and taking the shown version out', J(await menu(wing)) === J(['Make V2 my pick', 'Compare versions…', 'Take V2 out of the group']), J(await menu(wing)));
    await pickMenu(wing, 'Take V2 out of the group'); await t.sleep(800);
    t.ok('taking a version out gives it its own card again, beside the group', /pick: 1/.test(fs.readFileSync(D('assets', 'Wing study.versions.md'), 'utf8')) && !/w2\.png/.test(fs.readFileSync(D('assets', 'Wing study.versions.md'), 'utf8')) && (await p.ev(`state.board.items.some((i) => i.file === 'w2.png')`)));
    t.ok('card pictures cannot be dragged on their own (a dragged picture used to come back as a copy)', await p.ev(`[...document.querySelectorAll('.card img.zoom')].every((i) => i.draggable === false)`));
    await p.ev(`$('#content').scrollTop = 0; $('#content').style.minHeight = '1px'; true`);
    const keep = await p.ev(`(async () => { const c = $('#content'); c.scrollTop = 40; const was = c.scrollTop; await reloadOpenBoard(); return [was, c.scrollTop]; })()`);
    t.ok('the board is not redrawn when its file was only read (the "i" side used to jump the board to the top)', keep[0] === keep[1], J(keep));

    // pages: the versions block, and "used in" finds pages too
    fs.writeFileSync(D('pages', 'sheet.md'), '# Dragon sheet\n\n:::versions Dragon concept\n:::\n');
    await p.ev(`refreshProjects().then(() => openPage('vers', 'sheet')).then(() => true)`); await t.sleep(900);
    const blk = await p.ev(`($('#pDoc .vblock') || {}).innerText || ''`);
    t.ok('a page shows a group with :::versions, its pick starred', /Dragon concept · 3 versions/.test(blk) && (await p.ev(`$('#pDoc .vblock figure.pick figcaption').textContent`)) === 'V2: bigger wings', blk);
    const used = await api(`usedIn('vers', 'v1.png')`);
    t.ok('"used in" lists the board and the page that show its group', used.some((u) => u.kind === 'board' && u.title === 'Concepts') && used.some((u) => u.kind === 'page' && u.title === 'Dragon sheet'), J(used));
    // an agent's page picture draws the group, not "Loading…" (picture windows may only read: main/fence.js)
    const shotText = await t.main.ev(`(async () => {
      const { BrowserWindow } = process.mainModule.require('electron'), path = process.mainModule.require('path'), { shotWins } = process.mainModule.require('./main/fence'), APP = process.mainModule.require('./main/state').S.APP;
      const w = new BrowserWindow({ show: false, width: 900, height: 900, webPreferences: { preload: path.join(APP, 'preload.js'), contextIsolation: true, nodeIntegration: false, offscreen: true } });
      shotWins.add(w.webContents.id);
      try { await w.loadFile(path.join(APP, 'index.html'), { query: { shot: '1' } }); await w.webContents.executeJavaScript("window.__shotPage('vers', 'sheet')"); return await w.webContents.executeJavaScript("($('#pDoc .vblock') || $('#pDoc')).innerText"); }
      finally { shotWins.delete(w.webContents.id); w.destroy(); }
    })()`);
    t.ok('an agent\'s picture of the page shows the version group, not "Loading…"', /Dragon concept · 3 versions/.test(shotText) && !/Loading/.test(shotText), shotText.slice(0, 200));
    // a file in a group counts as used: deleting it would leave a gap in the group
    r = await a.call('delete', { project: 'Vers', kind: 'file', name: 'v2.png' });
    t.ok('the delete tool refuses a file still in a group, naming the group', r.error && /V2 of the version group "Dragon concept"/.test(r.text) && fs.existsSync(D('assets', 'v2.png')), r.text);
    const row = (await api(`projectFiles('vers')`)).assets.find((x) => x.name === 'v2.png');
    t.ok('the Files tab knows which groups a file is in (for its "still in use" warning)', row && J(row.groups.map((g) => g.name)) === J(['Dragon concept']), J(row));

    // the viewer's "i"
    await p.ev(`openViewer([{ file: 'v1.png', name: 'v1' }], 0); $('#lbNotesBtn').click(); true`); await t.sleep(1000);
    const vi = await p.ev(`$('#lbNotes').innerText`);
    t.ok('the viewer\'s "i" shows the same information, with a website as its source', /Part of\s+Dragon concept · V1 of 3/i.test(vi) && /example\.org\/bat-wing/.test(vi) && /website/.test(vi), vi);
    await p.ev(`$('#lbNotesBtn').click(); closeViewer(); true`);
  } finally {
    a.end(); await ui.closeAll();
    await p.ev(`if (window.__realAsk) { askAgentChange = window.__realAsk; delete window.__realAsk; } true`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => goHome()).then(() => true)`).catch(() => {});
  }
};
