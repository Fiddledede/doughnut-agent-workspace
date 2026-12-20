// Changes and page history (feature area, the maintainer 2026-11-06): every version of pages, boards and files is kept, whoever made
// it (you, an agent through the tools, or a program writing the file directly); restoring and undoing add a new version;
// agents can read history and bring a version back; agent page changes no longer put copies in the Recycle Bin.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Changes and page history';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'hist'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Hist', created: Date.now() }));
  const recipe = '# Cookies\n\nMakes about 16.\n\nBake for 10 minutes.\n\nCool on a rack.\n';
  fs.writeFileSync(D('pages', 'cookies.md'), recipe);
  fs.writeFileSync(D('boards', 'b.json'), J({ title: 'B', type: 'cards', created: 1, items: [{ id: 'k1', type: 'note', text: 'Keep me', created: 1, tags: [] }] }));
  fs.writeFileSync(D('assets', 'pic.txt'), 'first file');
  const recycled = () => { try { return fs.readdirSync(t.TRASH).length; } catch { return 0; } };
  const list = (kind, id) => api(`historyList('hist', ${J(kind)}, ${J(id)})`), settle = () => t.sleep(1300);
  await p.ev(`refreshProjects().then(() => true)`); await settle();
  const a = t.agent();
  await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
  try {
    let v = await list('page', 'cookies');
    t.ok('a page a program made while the app is open gets its first version, from outside the app', v.length === 1 && v[0].by === 'outside', J(v));

    // an agent's edit: kept with who did it, and no copy in the Recycle Bin any more
    const bin = recycled();
    let r = await a.call('edit_page', { project: 'Hist', page: 'Cookies', old_text: 'Bake for 10 minutes.', new_text: 'Bake for 9 minutes.' });
    await settle(); v = await list('page', 'cookies');
    t.ok('an agent change is a version naming the agent, with lines added and removed', !r.error && v[0].by === 'agent' && v[0].sum.add === 1 && v[0].sum.rem === 1, J(v[0]));
    t.ok('the agent is told the old version is kept in its history, and nothing goes to the Recycle Bin', /kept in its history/.test(r.text) && recycled() === bin, r.text);
    const agentN = v[0].n;

    // you, then an outside program
    const mine = recipe.replace('Bake for 10 minutes.', 'Bake for 9 minutes.').replace('Makes about 16.', 'Makes about 18.');
    await api(`savePage('hist', 'cookies', ${J(mine)})`); await settle();
    await api(`savePage('hist', 'cookies', ${J(mine.replace('Cool on a rack.', 'Cool on a wire rack.'))})`); await t.sleep(4500);   // the app's own saves count as yours for 4 s
    v = await list('page', 'cookies');
    t.ok('your saves are versions by "You", and quick saves in a row are one version', v[0].by === 'you' && v[1].by === 'agent', J(v.slice(0, 3).map((x) => x.by)));
    fs.writeFileSync(D('pages', 'cookies.md'), fs.readFileSync(D('pages', 'cookies.md'), 'utf8') + '\nStore in a tin.\n'); await settle();
    v = await list('page', 'cookies');
    t.ok('a program writing the file directly is a version from outside the app, with the open tabs noted', v[0].by === 'outside' && Array.isArray(v[0].open), J(v[0]));

    // showing a version: its changes against the one before
    const shown = await api(`historyShow('hist', 'page', 'cookies', ${agentN})`);
    t.ok('a version shows its text and its changes (added and removed parts)', /Bake for 9/.test(shown.text) && shown.parts.some((x) => x.a && /9/.test(x.t)) && shown.parts.some((x) => x.r && /10/.test(x.t)), J(shown.parts));

    // undoing only the agent's part keeps the later changes
    let plan = await api(`historyPlan('hist', 'page', 'cookies', [${agentN}])`);
    t.ok('undoing the agent change: others changed it since, and undoing only its part is possible', plan.later.includes('You') && plan.part, J(plan));
    r = await api(`historyUndo('hist', 'page', 'cookies', [${agentN}], 'part')`); await settle();
    let text = fs.readFileSync(D('pages', 'cookies.md'), 'utf8');
    t.ok('undo (only its part): the agent change is gone, your edit and the outside one stay', !r.error && /Bake for 10/.test(text) && /about 18/.test(text) && /Store in a tin/.test(text), text);
    v = await list('page', 'cookies');
    t.ok('the undo is a new version saying what it undid', v[0].note && /Undid/.test(v[0].note) && J(v[0].undoes) === J([agentN]), J(v[0]));

    // restore an old version, then undo the restore
    const firstN = v[v.length - 1].n;
    r = await api(`historyRestore('hist', 'page', 'cookies', ${firstN})`); await settle();
    t.ok('restoring brings the old text back as the newest version', !r.error && fs.readFileSync(D('pages', 'cookies.md'), 'utf8') === recipe && /Restored the version/.test(r.v.note), J(r));
    v = await list('page', 'cookies');
    t.ok('nothing was lost: every earlier version is still listed', v.length >= 6, String(v.length));

    // agents: history and restore_version
    r = await a.call('history', { project: 'Hist', kind: 'page', name: 'Cookies' });
    t.ok('the history tool lists versions newest first with who and how much', !r.error && /#\d+ · /.test(r.text) && /outside the app \(who is unknown\)/.test(r.text) && /\+1 −1 lines/.test(r.text) && /restore_version/.test(r.text), r.text);
    r = await a.call('restore_version', { project: 'Hist', kind: 'page', name: 'Cookies', number: agentN });
    t.ok('restore_version brings a version back and says its new number', !r.error && /Bake for 9/.test(fs.readFileSync(D('pages', 'cookies.md'), 'utf8')) && /it is now version #\d+/.test(r.text), r.text);
    r = await a.call('restore_version', { project: 'Hist', kind: 'page', name: 'Cookies', number: 999 });
    t.ok('a version that does not exist is refused, pointing at history', r.error && /history/.test(r.text), r.text);

    // boards: card by card
    r = await a.call('add_card', { project: 'Hist', board: 'B', kind: 'note', text: 'Agent note' }); await settle();
    fs.writeFileSync(D('boards', 'b.json'), J({ ...JSON.parse(fs.readFileSync(D('boards', 'b.json'), 'utf8')), items: [...JSON.parse(fs.readFileSync(D('boards', 'b.json'), 'utf8')).items, { id: 'k9', type: 'note', text: 'Later note', created: 9, tags: [] }] })); await settle();
    v = await list('board', 'b');
    const addN = v.find((x) => x.by === 'agent').n;
    t.ok('a board version counts the cards added', v.find((x) => x.by === 'agent').sum.added === 1, J(v));
    r = await api(`historyUndo('hist', 'board', 'b', [${addN}], 'part')`); await settle();
    let items = JSON.parse(fs.readFileSync(D('boards', 'b.json'), 'utf8')).items.map((i) => i.text);
    t.ok('undoing the agent card takes only that card off; the later one stays', !r.error && !items.includes('Agent note') && items.includes('Later note') && items.includes('Keep me'), J(items));
    const bs = await api(`historyShow('hist', 'board', 'b', ${addN})`);
    t.ok('a board version lists its card changes', bs.cards.some((c) => c.kind === 'added' && c.name === 'Agent note'), J({ cards: bs.cards, v }));

    // files: the replaced one is kept and can come back
    fs.writeFileSync(D('assets', 'pic.txt'), 'second file'); await settle();
    v = await list('asset', 'pic.txt');
    r = await api(`historyRestore('hist', 'asset', 'pic.txt', ${v[v.length - 1].n})`); await settle();
    t.ok('a replaced file is kept and restoring brings the old one back', !r.error && fs.readFileSync(D('assets', 'pic.txt'), 'utf8') === 'first file', J(r));

    // a delete, then undo
    const ver = (/Version: ([0-9a-f]{10})/.exec((await a.call('read_page', { project: 'Hist', page: 'Cookies' })).text) || [])[1];
    r = await a.call('delete', { project: 'Hist', kind: 'page', name: 'Cookies', version: ver }); await settle();
    v = await list('page', 'cookies');
    t.ok('an agent delete is a version too, naming the agent', !r.error && v[0].gone && v[0].by === 'agent', J(v[0]));
    r = await api(`historyUndo('hist', 'page', 'cookies', [${v[0].n}], 'whole')`); await settle();
    t.ok('undoing the delete brings the page back, out of Recently deleted', !r.error && fs.existsSync(D('pages', 'cookies.md')) && !(await api('deletedList()')).some((d) => d.pid === 'hist' && d.id === 'cookies'), J(r));

    // one session's changes (an agent outside the app is session 0)
    const ch = await api('historySession(0)');
    t.ok('the session list groups its changes per thing, with what undoing would mean', ch.some((c) => c.kind === 'page' && c.id === 'cookies' && c.plan) && ch.some((c) => c.kind === 'board'), J(ch.map((c) => [c.kind, c.id, c.ns])));

    // the screens: the History drawer, a version shown in the page, a board's card changes, a tab's Changes list
    await p.ev(`refreshProjects().then(() => openPage('hist', 'cookies')).then(() => { openHistoryDrawer(); return true; })`); await t.sleep(800);
    t.ok('the History drawer lists the open page\'s versions', (await p.ev(`document.querySelectorAll('#histSide .hver').length`)) >= 6);
    await p.ev(`hv.sel = ${agentN}; renderHistory(histHost(), true); histShowPage(); true`); await t.sleep(800);
    const marks = await p.ev(`[...document.querySelectorAll('#pDoc ins.hvmark, #pDoc del.hvmark')].map((x) => x.tagName + ':' + x.textContent)`);
    t.ok('a picked version shows in the page, its changes marked (added and removed)', marks.some((m) => /^INS:.*9/.test(m)) && marks.some((m) => /^DEL:.*10/.test(m)) && !(await p.ev(`$('#pHistBar').classList.contains('hidden')`)), J(marks));
    t.ok('the picked version has Restore and Undo this change', /Restore/.test(await p.ev(`$('#histSide .hver.on').textContent`)) && /Undo this change/.test(await p.ev(`$('#histSide .hver.on').textContent`)));
    await p.ev(`state.drawer = null; renderDrawer(); true`); await t.sleep(300);
    t.ok('closing the drawer shows the page as it is now again', (await p.ev(`document.querySelectorAll('#pDoc .hvmark').length`)) === 0 && (await p.ev(`$('#pHistBar').classList.contains('hidden')`)));
    await p.ev(`openProject('hist', 'b').then(() => true)`); await t.sleep(300);
    await p.ev(`openHistoryDrawer(); true`); await t.sleep(800);
    await p.ev(`hv.sel = ${addN}; hv.shown = null; renderHistory($('#drawer'), true); true`); await t.sleep(800);
    t.ok('the drawer follows to the board, and a board version lists its card changes with Undo', /Agent note/.test(await p.ev(`($('#drawer .hvdetail') || {}).textContent || ''`)) && (await p.ev(`document.querySelectorAll('#drawer .hvcard button').length`)) >= 1);
    await p.ev(`state.drawer = null; renderDrawer(); openChanges({ id: 0, agentId: 'none', title: 'Kit' }); true`); await t.sleep(800);
    const chText = await ui.dlg();
    t.ok('a tab\'s Changes pop-up lists what it changed, with Undo all', /changed/.test(chText) && /Cookies/.test(chText) && /Undo all from this session/.test(chText), chText.slice(0, 400));
    await ui.closeAll();

    const sp = await api('historySpace()');
    t.ok('the space used is counted', sp.versions > 5 && sp.text > 0 && sp.files > 0, J(sp));
    t.ok('history lives in the workspace (it moves and is backed up with it)', fs.existsSync(path.join(t.ROOT, 'History', 'changes.jsonl')));
  } finally {
    a.end(); await ui.closeAll();
    await p.ev(`if (window.__realAsk) { askAgentChange = window.__realAsk; delete window.__realAsk; } true`).catch(() => {});
    for (const d of (await api('deletedList()')).filter((x) => x.pid === 'hist')) await api(`deletedRemove(${J(d.batch)}, ${d.index})`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => true)`).catch(() => {});
  }
};
