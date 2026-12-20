// Recently deleted (feature area, the maintainer 2026-10-23): pages, boards, files and projects wait 30 days in the workspace's
// .recently-deleted folder with Restore and "Delete now", then go on to the Recycle Bin; a log records every step.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Recently deleted';
export const needsApp = true;
export default async (t) => {
  const { page: p, main } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const PF = path.join(t.ROOT, 'Project files'), hold = path.join(t.ROOT, '.recently-deleted');
  const trashed = () => (fs.existsSync(t.TRASH) ? fs.readdirSync(t.TRASH) : []);
  const logLines = () => { try { return fs.readFileSync(path.join(hold, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } };
  const mkProject = (id, title) => {
    const d = path.join(PF, id); ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(path.join(d, x), { recursive: true }));
    fs.writeFileSync(path.join(d, 'project.json'), J({ title, created: Date.now() }));
    fs.writeFileSync(path.join(d, 'pages', 'a.md'), '# Page A\n\nHello.');
    fs.writeFileSync(path.join(d, 'boards', 'b.json'), J({ title: 'Board B', type: 'cards', created: Date.now(), items: [] }));
    fs.writeFileSync(path.join(d, 'assets', 'f.txt'), 'a file'); fs.writeFileSync(path.join(d, 'assets', 'f.txt.md'), '# Its notes');
    return (...a) => path.join(d, ...a);
  };
  const mine = async (pid) => (await api(`deletedList()`)).filter((d) => d.pid === pid);
  const keepOpen = await p.ev(`state.settings.deletedOpen === undefined ? null : state.settings.deletedOpen`);
  const A = mkProject('bin-test', 'Bin Test'), B = mkProject('bin-two', 'Bin Two');
  try {
    await p.ev(`refreshProjects().then(() => true)`);
    const r = await api(`holdDelete([{ pid: 'bin-test', kind: 'page', id: 'a' }, { pid: 'bin-test', kind: 'board', id: 'b' }, { pid: 'bin-test', kind: 'asset', id: 'f.txt' }])`);
    let list = await mine('bin-test');
    t.ok('one delete of three items makes one batch, out of the project', !!r.batch && !r.failed.length && !fs.existsSync(A('pages', 'a.md')) && !fs.existsSync(A('boards', 'b.json')) && !fs.existsSync(A('assets', 'f.txt')) && !fs.existsSync(A('assets', 'f.txt.md')));
    t.ok('the list names each by its title, with its project, who and 30 days left', list.length === 3 && ['Page A', 'Board B', 'f.txt'].every((l) => list.some((d) => d.label === l)) && list.every((d) => d.project === 'Bin Test' && d.by === null && d.daysLeft === 30), J(list));
    const last = logLines().pop() || {};
    t.ok('the log records the delete: what, from where and when', last.event === 'deleted' && last.batch === r.batch && last.items.length === 3 && last.at > Date.now() - 60000, J(last));

    // restoring one item leaves the rest
    const pg = list.find((d) => d.label === 'Page A');
    let rr = await api(`deletedRestore(${J(pg.batch)}, ${pg.index})`);
    list = await mine('bin-test');
    t.ok('Restore puts one item back and leaves the others in the list', rr.restored === 1 && fs.readFileSync(A('pages', 'a.md'), 'utf8').startsWith('# Page A') && list.length === 2 && !list.some((d) => d.label === 'Page A'), J(rr));
    t.ok('the log records the restore', (logLines().pop() || {}).event === 'restored');

    // never over something new with the same name
    fs.writeFileSync(A('boards', 'b.json'), J({ title: 'A new board B', type: 'cards', items: [] }));
    const bd = list.find((d) => d.label === 'Board B');
    rr = await api(`deletedRestore(${J(bd.batch)}, ${bd.index})`);
    t.ok('a restore never overwrites something new with the same name: it says so and stays in the list', rr.restored === 0 && rr.clashes.includes('Board B') && JSON.parse(fs.readFileSync(A('boards', 'b.json'), 'utf8')).title === 'A new board B' && (await mine('bin-test')).some((d) => d.label === 'Board B'), J(rr));
    fs.rmSync(A('boards', 'b.json'));
    rr = await api(`deletedRestore(${J(bd.batch)}, ${bd.index})`);
    t.ok('once the name is free, it comes back', rr.restored === 1 && JSON.parse(fs.readFileSync(A('boards', 'b.json'), 'utf8')).title === 'Board B');

    // a page cannot come back into a project that is itself deleted
    await api(`holdDelete([{ pid: 'bin-two', kind: 'page', id: 'a' }])`);
    await api(`deleteProject('bin-two')`);
    list = await mine('bin-two');
    const pg2 = list.find((d) => d.kind === 'page'), pj = list.find((d) => d.kind === 'project');
    t.ok('a deleted project is listed by its title', !!pj && pj.label === 'Bin Two' && !fs.existsSync(B('project.json')), J(list));
    rr = await api(`deletedRestore(${J(pg2.batch)}, ${pg2.index})`);
    t.ok('a page whose project is deleted is not restored on its own (it would come back as a broken project)', rr.restored === 0 && rr.noProject.includes('Page A') && !fs.existsSync(B('pages', 'a.md')), J(rr));
    rr = await api(`deletedRestore(${J(pj.batch)}, ${pj.index})`);
    const rr2 = await api(`deletedRestore(${J(pg2.batch)}, ${pg2.index})`);
    t.ok('after the project is restored, its page can follow', rr.restored === 1 && rr2.restored === 1 && fs.existsSync(B('project.json')) && fs.existsSync(B('pages', 'a.md')));

    // Delete now
    const tBefore = trashed().length;
    const fl = (await mine('bin-test')).find((d) => d.label === 'f.txt');
    const rm = await api(`deletedRemove(${J(fl.batch)}, ${fl.index})`);
    t.ok('Delete now sends the file and its notes to the Recycle Bin and out of the list', rm.removed === 1 && trashed().length === tBefore + 2 && !(await mine('bin-test')).length && !fs.existsSync(path.join(hold, fl.batch)));
    t.ok('the log records it', (logLines().pop() || {}).event === 'deleted-now');

    // after 30 days
    await api(`holdDelete([{ pid: 'bin-test', kind: 'page', id: 'a' }])`);
    const old = (await mine('bin-test'))[0], hj = path.join(hold, old.batch, 'held.json'), j = JSON.parse(fs.readFileSync(hj, 'utf8'));
    j.at = Date.now() - 31 * 86400000; fs.writeFileSync(hj, J(j));
    await main.ev(`process.mainModule.require('./main/deleted').expireOld()`);
    t.ok('after 30 days an item goes on to the Recycle Bin by itself, and the log says why', !(await mine('bin-test')).length && trashed().length === tBefore + 3 && (logLines().pop() || {}).event === 'expired');

    // the first holding folder's lists (2026-10-21) still read
    const legacy = path.join(hold, 'legacy1'); fs.mkdirSync(path.join(legacy, 'Project files', 'bin-test', 'assets'), { recursive: true });
    fs.writeFileSync(path.join(legacy, 'Project files', 'bin-test', 'assets', 'old.txt'), 'old'); fs.writeFileSync(path.join(legacy, 'held.json'), J([path.join('Project files', 'bin-test', 'assets', 'old.txt')]));
    const lg = (await mine('bin-test')).find((d) => d.label === 'old.txt');
    rr = lg ? await api(`deletedRestore('legacy1', 0)`) : { restored: 0 };
    t.ok('an item held by the earlier version of the holding folder is listed and can be restored', !!lg && rr.restored === 1 && fs.existsSync(A('assets', 'old.txt')), J(lg));

    // a held.json edited by hand cannot send a file outside the workspace
    const evil = path.join(hold, 'evil1'); fs.mkdirSync(evil, { recursive: true }); fs.writeFileSync(path.join(evil, 'x.txt'), 'x');
    fs.writeFileSync(path.join(evil, 'held.json'), J({ v: 2, at: Date.now(), by: null, items: [{ kind: 'asset', pid: 'bin-test', id: 'x.txt', label: 'x.txt', paths: ['../x.txt'] }] }));
    rr = await api(`deletedRestore('evil1', 0)`);
    t.ok('a place outside the workspace in held.json is refused', rr.restored === 0 && !fs.existsSync(path.join(path.dirname(t.ROOT), 'x.txt')));
    fs.rmSync(evil, { recursive: true, force: true });

    // on screen: the section at the bottom of the Files tab, and the delete messages
    fs.writeFileSync(A('pages', 'a.md'), '# Page A\n\nHello again.');   // the one above went on to the Recycle Bin
    await api(`holdDelete([{ pid: 'bin-test', kind: 'page', id: 'a' }])`);
    await p.ev(`state.leftTab = 'files'; state.settings.deletedOpen = true; refreshDeleted(true).then(() => { renderLeft(); return true; })`);
    const shown = await p.ev(`(() => { const h = document.querySelector('#left .deleted-head'); return { head: h ? h.innerText : '', rows: [...document.querySelectorAll('#left .tw.deleted')].map((r) => r.innerText) }; })()`);
    t.ok('the Files tab shows Recently deleted with its count and each item with its days left', /Recently deleted/.test(shown.head) && shown.rows.some((r) => /Page A/.test(r) && /30d/.test(r)), J(shown));
    const d = (await mine('bin-test'))[0];
    await p.ev(`restoreDeleted([${J(d)}]).then(() => true)`); await t.sleep(300);
    t.ok('Restore from the Files tab puts it back', fs.existsSync(A('pages', 'a.md')) && !(await mine('bin-test')).length);

    // the rows work like the rest of the Files tab (the maintainer, 2026-10-23): click selects, Ctrl+click adds, double-click restores, Delete key
    fs.writeFileSync(A('pages', 'c.md'), '# Page C'); fs.writeFileSync(A('pages', 'd.md'), '# Page D'); fs.writeFileSync(A('pages', 'e.md'), '# Page E');
    await api(`holdDelete([{ pid: 'bin-test', kind: 'page', id: 'c' }, { pid: 'bin-test', kind: 'page', id: 'd' }, { pid: 'bin-test', kind: 'page', id: 'e' }])`);
    await p.ev(`refreshProjects().then(() => openProject('bin-test')).then(() => { state.leftTab = 'files'; clearFileSel(); return refreshDeleted(true); }).then(() => { renderLeft(); return true; })`); await t.sleep(300);
    const rowBtn = (label) => `[...document.querySelectorAll('#left .tw.deleted button')].find((b) => b.innerText.includes(${J(label)}))`;
    const clickRow = (label, mods = {}, type = 'click') => p.ev(`${rowBtn(label)}.dispatchEvent(new MouseEvent(${J(type)}, { bubbles: true, cancelable: true, ...${J(mods)} })); true`);
    await clickRow('Page C'); await clickRow('Page D', { ctrlKey: true });
    const sel = await p.ev(`({ keys: [...fileSel.keys], label: document.querySelector('#left .flabel').innerText, menu: !!document.getElementById('ctx') })`);
    t.ok('a click selects a row (no menu pops up), and Ctrl+click adds a second', sel.keys.length === 2 && sel.keys.every((k) => k.startsWith('deleted|')) && !sel.menu, J(sel));
    t.ok('the label row then offers Restore and Delete now for them', /2 selected/.test(sel.label) && /Restore/.test(sel.label) && /Delete now/.test(sel.label), sel.label);
    await p.ev(`(() => { const b = [...document.querySelectorAll('#left .tw:not(.deleted) button')].find((x) => x.closest('.tw').dataset.sel && !x.closest('.tw').dataset.sel.startsWith('deleted|')); b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); return true; })()`);
    const mixed = await p.ev(`[...fileSel.keys]`);
    t.ok('Ctrl+clicking a project item starts a new selection: never deleted and project items together', mixed.length === 1 && !mixed[0].startsWith('deleted|'), J(mixed));
    await p.ev(`clearFileSel(); true`); await clickRow('Page C'); await clickRow('Page E', { shiftKey: true });
    t.ok('Shift+click picks a range', (await p.ev(`fileSel.keys.size`)) === 3);
    await p.ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); true`);
    await t.ui.waitDlg('Delete now?'); const nowMsg = await p.ev(`$('#dlg').innerText`); await t.ui.press('Cancel'); await t.sleep(200);
    t.ok('the Delete key asks before sending the selection on to the Recycle Bin', /Send 3 items to the Recycle Bin now/.test(nowMsg), nowMsg);
    await p.ev(`clearFileSel(); refreshDeleted(true).then(() => { renderLeft(); return true; })`); await t.sleep(200);
    await clickRow('Page D', {}, 'dblclick'); await t.sleep(500);
    t.ok('double-click restores that item', fs.existsSync(A('pages', 'd.md')) && !(await mine('bin-test')).some((x) => x.label === 'Page D'));
    await p.ev(`refreshDeleted(true).then(() => { renderLeft(); return true; })`); await t.sleep(200);
    await clickRow('Page C'); await clickRow('Page E', { ctrlKey: true });
    await p.ev(`(() => { const r = ${rowBtn('Page E')}.getBoundingClientRect(); ${rowBtn('Page E')}.closest('.tw').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 })); return true; })()`);
    const cm = await p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`);
    t.ok('right-click on a selection offers Restore 2 and Delete 2 now', cm.includes('Restore 2') && cm.includes('Delete 2 now…'), J(cm));
    await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent === 'Restore 2').click(); true`); await t.sleep(600);
    t.ok('Restore 2 puts both back', fs.existsSync(A('pages', 'c.md')) && fs.existsSync(A('pages', 'e.md')) && !(await mine('bin-test')).length);
    // step 18c (the maintainer, 2026-11-29): no "Are you sure?"; the page goes at once, the message says where, and Undo brings it back
    await p.ev(`openProject('bin-test').then(() => deletePageById('bin-test', 'a')).then(() => true)`); await t.sleep(500);
    const msg = await p.ev(`({ dlg: $('#dlg').open, toast: $('#toast').classList.contains('hidden') ? '' : $('#toast').innerText })`);
    t.ok('deleting a page asks nothing; the message says it is in Recently deleted, with Undo', !msg.dlg && /in Recently deleted/.test(msg.toast) && /Undo/.test(msg.toast) && !fs.existsSync(A('pages', 'a.md')), J(msg));
    await p.ev(`[...$('#toast').querySelectorAll('button')].find((b) => b.textContent === 'Undo').click(); true`); await t.sleep(800);
    t.ok('…and Undo puts it back', fs.existsSync(A('pages', 'a.md')));
    // a card: straight to Recently deleted too, kept whole, and Undo puts it back on its board
    fs.writeFileSync(path.join(PF, 'bin-test', 'boards', 'cards.json'), J({ title: 'Cards', type: 'cards', created: Date.now(), items: [{ id: 'c1', type: 'note', text: 'Keep me', tags: [], added: Date.now() }, { id: 'c2', type: 'note', text: 'Other', tags: [], added: Date.now() }] }));
    await p.ev(`refreshProjects().then(() => openProject('bin-test', 'cards')).then(() => deleteItem(state.board.items.find((i) => i.id === 'c1'))).then(() => true)`); await t.sleep(600);
    const held = (await mine('bin-test')).filter((d) => d.kind === 'card');
    const onDisk = () => JSON.parse(fs.readFileSync(path.join(PF, 'bin-test', 'boards', 'cards.json'), 'utf8')).items.map((i) => i.id).join();
    t.ok('a deleted card goes straight to Recently deleted, and off its saved board', held.length === 1 && onDisk() === 'c2' && /Recently deleted/.test(await p.ev(`$('#toast').innerText`)), J(held));
    await p.ev(`undoDelete().then(() => true)`); await t.sleep(600);
    t.ok('…and Undo (or Ctrl+Z) puts it back at its old place', onDisk() === 'c1,c2' && (await p.ev(`state.board.items.map((i) => i.id).join()`)) === 'c1,c2' && !(await mine('bin-test')).some((d) => d.kind === 'card'));
  } finally {
    for (const d of [...await mine('bin-test'), ...await mine('bin-two')].reverse()) await api(`deletedRemove(${J(d.batch)}, ${d.index})`).catch(() => {});
    fs.rmSync(path.join(PF, 'bin-test'), { recursive: true, force: true }); fs.rmSync(path.join(PF, 'bin-two'), { recursive: true, force: true });
    await p.ev(`(() => { ${keepOpen === null ? 'delete state.settings.deletedOpen' : `state.settings.deletedOpen = ${J(keepOpen)}`}; persistSettings(); return refreshProjects().then(() => { goHome(); return true; }); })()`).catch(() => {});
  }
};
