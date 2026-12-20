// The agents' delete tool (feature area, the maintainer 2026-10-23): pages, boards, cards and files, following the trust level like
// every other change, into Recently deleted with who did it. Never projects; a page needs the version the agent read; a file
// still used is refused unless the agent says even_if_used; many deletes by one session give a hint, never a pop-up.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Agents: the delete tool';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'del-agent'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Del Agent', created: Date.now() }));
  fs.writeFileSync(D('pages', 'a.md'), '# Page A\n\nAbout to go.'); fs.writeFileSync(D('pages', 'b.md'), '# Page B\n\nStays.');
  fs.writeFileSync(D('assets', 'used.png'), 'not really a picture'); fs.writeFileSync(D('assets', 'free.txt'), 'nobody uses me');
  const cards = [{ id: 'c1', type: 'note', text: 'First note\nsecond line', created: 3 }, { id: 'c2', type: 'image', file: 'used.png', created: 2 }, { id: 'c3', type: 'link', url: 'https://example.com', title: 'Example', created: 1 }];
  fs.writeFileSync(D('boards', 'cards.json'), J({ title: 'Cards', type: 'cards', created: 1, items: cards }));
  fs.writeFileSync(D('boards', 'spare.json'), J({ title: 'Spare', type: 'cards', created: 1, items: [] }));
  await p.ev(`refreshProjects().then(() => true)`);
  const a = t.agent(), mine = async () => (await api(`deletedList()`)).filter((d) => d.pid === 'del-agent');
  const asked = async (args, button) => {
    const pending = a.call('delete', args), shown = await ui.waitDlg('Delete '), text = await ui.dlg();
    if (shown) await ui.press(button);
    return { shown, text, r: await pending };
  };
  const ver = async (pg) => (/Version: ([0-9a-f]{10})/.exec((await a.call('read_page', { project: 'Del Agent', page: pg })).text) || [])[1];
  try {
    let r = await a.call('delete', { project: 'Del Agent', kind: 'page', name: 'Page A' });
    t.ok('a page without the version it read is refused, before any pop-up', r.error && /read_page/.test(r.text) && fs.existsSync(D('pages', 'a.md')) && !(await ui.dlg()), r.text);
    let x = await asked({ project: 'Del Agent', kind: 'page', name: 'Page A', version: await ver('Page A') }, 'Deny');
    t.ok('an agent on Ask gets a pop-up naming what goes and that it can be restored', x.shown && /Page A/.test(x.text) && /About to go/.test(x.text) && /30 days in Recently deleted/.test(x.text), x.text.slice(0, 400));
    t.ok('Deny: nothing deleted, and the agent is told', x.r.error && fs.existsSync(D('pages', 'a.md')));
    x = await asked({ project: 'Del Agent', kind: 'page', name: 'Page A', version: await ver('Page A') }, 'Delete');
    let list = await mine();
    t.ok('Allow: the page goes to Recently deleted, saying who deleted it', !x.r.error && !fs.existsSync(D('pages', 'a.md')) && list.some((d) => d.label === 'Page A' && d.by === 'an agent started outside the app'), J(list));
    t.ok('the agent is told it waits 30 days and can be restored', /30 days in Recently deleted/.test(x.r.text), x.r.text);
    const logged = fs.readFileSync(path.join(t.ROOT, '.recently-deleted', 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.items.some((i) => i.pid === 'del-agent'));
    t.ok('the deletion log records the agent', logged.length && logged[logged.length - 1].by && logged[logged.length - 1].by.label === 'an agent started outside the app', J(logged.slice(-1)));

    // cards by their number in read_board
    const shown = (await a.call('read_board', { project: 'Del Agent', board: 'Cards' })).text;
    const noteNo = Number((/(\d+)\. Note/.exec(shown) || [])[1]);
    r = await a.call('delete', { project: 'Del Agent', kind: 'card', board: 'Cards', card: 9 });
    t.ok('a card number that is not there is refused with the range', r.error && /1 to 3/.test(r.text), r.text);
    x = await asked({ project: 'Del Agent', kind: 'card', board: 'Cards', card: noteNo }, 'Delete');
    const after = JSON.parse(fs.readFileSync(D('boards', 'cards.json'), 'utf8')).items.map((i) => i.id);
    t.ok('deleting a card by its read_board number takes that card off the board', x.shown && /First note/.test(x.text) && !x.r.error && !after.includes('c1') && after.length === 2, J({ after, text: x.r.text }));
    const cd = (await mine()).find((d) => d.kind === 'card');
    t.ok('the card is in Recently deleted by its first line', !!cd && cd.label === 'First note', J(cd));
    r = await api(`deletedRestore(${J(cd.batch)}, ${cd.index})`);
    const back = JSON.parse(fs.readFileSync(D('boards', 'cards.json'), 'utf8')).items;
    t.ok('restoring the card puts it back on its board, in its old place, whole', r.restored === 1 && back[0].id === 'c1' && back[0].text === 'First note\nsecond line', J(back.map((i) => i.id)));

    // files: still used, even_if_used, free
    r = await a.call('delete', { project: 'Del Agent', kind: 'file', name: 'used.png' });
    t.ok('a file still used by a card is refused, saying where it is used', r.error && /board "Cards"/.test(r.text) && fs.existsSync(D('assets', 'used.png')) && !(await ui.dlg()), r.text);
    x = await asked({ project: 'Del Agent', kind: 'file', name: 'used.png', even_if_used: true }, 'Delete');
    t.ok('with even_if_used it asks, warning about "Missing file", and goes', x.shown && /Missing file/.test(x.text) && !fs.existsSync(D('assets', 'used.png')));
    x = await asked({ project: 'Del Agent', kind: 'file', name: 'assets/free.txt' }, 'Delete');
    t.ok('an unused file goes (an "assets/" in front of its name is fine)', !x.r.error && !fs.existsSync(D('assets', 'free.txt')), x.r.text);
    x = await asked({ project: 'Del Agent', kind: 'board', name: 'Spare' }, 'Delete');
    t.ok('a board goes, with its card count shown', x.shown && /0 cards/.test(x.text) && !fs.existsSync(D('boards', 'spare.json')));
    r = await a.call('delete', { project: 'Del Agent', kind: 'project', name: 'Del Agent' });
    t.ok('whole projects are refused: only the person deletes them', r.error && /only by the person/.test(r.text) && fs.existsSync(D('project.json')), r.text);

    // on Accept edits, Auto or Full bypass it goes straight through; many deletes give a hint, never a pop-up
    await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; hints.clear(); true`);
    for (let i = 0; i < 6; i++) fs.writeFileSync(D('assets', `bulk-${i}.txt`), 'x');
    for (let i = 0; i < 6; i++) await a.call('delete', { project: 'Del Agent', kind: 'file', name: `bulk-${i}.txt` });
    await t.sleep(300);
    const hs = await p.ev(`[...hints.keys()]`);
    t.ok('more than 5 deletes by one agent in a few minutes show one hint (repeats count up) pointing at Recently deleted', hs.length === 1 && /has deleted more than 5 things/.test(hs[0]) && /Recently deleted/.test(hs[0]) && !(await ui.dlg()), J(hs));
    t.ok('the screen list follows agent deletes by itself', (await p.ev(`deletedItems.filter((d) => d.pid === 'del-agent').length`)) >= 8);
    const rules = fs.readFileSync(path.join(t.ROOT, 'Agent files', 'CLAUDE.md'), 'utf8');
    t.ok('the rules tell agents to use the delete tool and only mention deletions when relevant', /use the delete tool/.test(rules) && /mention deletions only when you deleted something or I ask/.test(rules), rules.match(/Deleting:[^\n]*/)?.[0] || 'Deleting rule not found');
  } finally {
    a.end(); await ui.closeAll();
    await p.ev(`if (window.__realAsk) { askAgentChange = window.__realAsk; delete window.__realAsk; } hints.clear(); true`).catch(() => {});
    for (const d of [...await mine()].sort((x, y) => (x.batch === y.batch ? y.index - x.index : 0))) await api(`deletedRemove(${J(d.batch)}, ${d.index})`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => true)`).catch(() => {});
  }
};
