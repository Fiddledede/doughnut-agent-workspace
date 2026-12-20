// The Change tools through the real permission pop-up: an agent started outside the app counts as Ask, so every change
// asks. Allow, Deny with a reason, and the version check that stops one agent undoing another's page without seeing it.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'MCP: changes and the Ask pop-up';
export const needsApp = true;
export default async (t) => {
  const { ui } = t, a = t.agent();
  const proj = path.join(t.ROOT, 'Project files', 'sample-project');
  // starts the call, waits for its pop-up, presses a button, then returns the answer
  const asked = async (name, args, button, has, why) => {
    const pending = a.call(name, args);
    const shown = await ui.waitDlg(has);
    const text = await ui.dlg();
    if (why) await t.page.ev(`$('#dlg .askwhy').value = ${JSON.stringify(why)}`);
    if (shown) await ui.press(button);
    return { shown, text, r: await pending };
  };
  try {
    let x = await asked('create_board', { project: 'Sample Project', title: 'Test Board' }, 'Make board', 'Make a new board');
    t.ok('create_board asks first, naming the project and board', x.shown && x.text.includes('Test Board') && x.text.includes('Sample Project'), x.text.slice(0, 300));
    const boards = fs.readdirSync(path.join(proj, 'boards'));
    t.ok('after Allow the board file exists', !x.r.error && boards.some((f) => f !== 'ideas.json'), x.r.text + ' | ' + boards.join(', '));
    // create_project (a regression test)
    x = await asked('create_project', { title: 'Kit Made Project', description: 'Made by the kit', category: 'Test' }, 'Make project', 'Make a new project');
    const madeDir = path.join(t.ROOT, 'Project files', 'kit-made-project'), madeJ = fs.existsSync(path.join(madeDir, 'project.json')) ? JSON.parse(fs.readFileSync(path.join(madeDir, 'project.json'), 'utf8')) : {};
    t.ok('create_project asks first, then makes a project with no default board or page', x.shown && x.text.includes('Kit Made Project') && !x.r.error && madeJ.title === 'Kit Made Project' && madeJ.category === 'Test' && madeJ.toolsTip === true && fs.readdirSync(path.join(madeDir, 'boards')).length === 0 && !fs.existsSync(path.join(madeDir, 'pages', 'welcome.md')), x.text.slice(0, 200) + ' | ' + x.r.text);
    const dup = await a.call('create_project', { title: 'kit made project' });
    t.ok('a second project with the same name is refused, pointing to the one there', dup.error && /already a project called "Kit Made Project"/.test(dup.text), dup.text);
    fs.rmSync(madeDir, { recursive: true, force: true });
    x = await asked('add_card', { project: 'Sample Project', board: 'Test Board', kind: 'note', text: 'Hello from the test kit', tags: ['#Kit'] }, 'Add card', 'Add a card to the board');
    t.ok('add_card asks, showing the card\'s text', x.shown && x.text.includes('Hello from the test kit'), x.text.slice(0, 300));
    const r = await a.call('read_board', { project: 'Sample Project', board: 'Test Board' });
    t.ok('the card is on the board, tag cleaned to "kit"', r.text.includes('Hello from the test kit') && /\bkit\b/.test(r.text) && !r.text.includes('#Kit'), r.text.slice(0, 300));
    x = await asked('rename_board', { project: 'Sample Project', board: 'Test Board', title: 'Test Board Renamed' }, 'Rename board', 'Rename the board');
    const renamed = await a.call('read_board', { project: 'Sample Project', board: 'Test Board Renamed' });
    t.ok('rename_board asks for approval and keeps the board contents', x.shown && x.text.includes('Test Board') && x.text.includes('Test Board Renamed') && !x.r.error && renamed.text.includes('Hello from the test kit'), x.text.slice(0, 250) + ' | ' + renamed.text.slice(0, 250));
    const duplicateRename = await a.call('rename_board', { project: 'Sample Project', board: 'Test Board Renamed', title: 'Ideas' });
    t.ok('rename_board refuses an existing title before asking', duplicateRename.error && /already has a board called "Ideas"/.test(duplicateRename.text) && !(await ui.dlg()), duplicateRename.text);
    x = await asked('rename_board', { project: 'Sample Project', board: 'Test Board Renamed', title: 'Test Board' }, 'Rename board', 'Rename the board');
    t.ok('rename_board can be edited back in the same way', !x.r.error && (await a.call('read_board', { project: 'Sample Project', board: 'Test Board' })).text.includes('Hello from the test kit'), x.r.text);
    x = await asked('add_card', { project: 'Sample Project', board: 'Test Board', kind: 'note', text: 'Denied card' }, 'Deny', 'Add a card to the board', 'not today');
    t.ok('Deny: the agent is told no, with the reason typed', x.r.error && x.r.text.includes('not today'), x.r.text.slice(0, 200));
    t.ok('Deny: the card was not added', !(await a.call('read_board', { project: 'Sample Project', board: 'Test Board' })).text.includes('Denied card'));
    const bad = await a.call('add_card', { project: 'Sample Project', board: 'Test Board', kind: 'link', url: 'not a web address' });
    t.ok('a bad link is refused before any pop-up', bad.error && /http/.test(bad.text) && !(await ui.dlg()), bad.text);

    x = await asked('write_page', { project: 'Sample Project', page: 'Kit Page', content: 'Made by the test kit.' }, 'Write page', 'Write a new page');
    t.ok('write_page (new page) asks, then writes it with a "# Title" added', x.shown && !x.r.error && fs.readdirSync(path.join(proj, 'pages')).some((f) => fs.readFileSync(path.join(proj, 'pages', f), 'utf8').startsWith('# Kit Page')), x.r.text.slice(0, 200));
    const noVer = await a.call('write_page', { project: 'Sample Project', page: 'Kit Page', content: 'Replaced without reading.' });
    t.ok('replacing a page without its version is refused (read it first)', noVer.error && /read_page|version/i.test(noVer.text) && !(await ui.dlg()), noVer.text.slice(0, 200));
    const v = (/Version: ([0-9a-f]{10})/.exec((await a.call('read_page', { project: 'Sample Project', page: 'Kit Page' })).text) || [])[1];
    x = await asked('write_page', { project: 'Sample Project', page: 'Kit Page', content: '# Kit Page\n\nReplaced properly.', version: v }, 'Change page', 'Change the page');
    t.ok('replacing with the version: the pop-up shows red and green lines', x.shown && x.text.includes('Replaced properly') && x.text.includes('Made by the test kit'), x.text.slice(0, 300));
    t.ok('the page was replaced', (await a.call('read_page', { project: 'Sample Project', page: 'Kit Page' })).text.includes('Replaced properly'));
    const same = await a.call('write_page', { project: 'Sample Project', page: 'Kit Page', content: '# Kit Page\n\nReplaced properly.', version: (/Version: ([0-9a-f]{10})/.exec((await a.call('read_page', { project: 'Sample Project', page: 'Kit Page' })).text) || [])[1] });
    t.ok('writing the same text again changes nothing and asks nothing', !same.error && !(await ui.dlg()), same.text.slice(0, 200));
    x = await asked('edit_page', { project: 'Sample Project', page: 'Kit Page', old_text: 'Replaced properly.', new_text: 'Edited in place.' }, 'Change page', 'Change the page');
    t.ok('edit_page changes one passage', x.shown && !x.r.error && (await a.call('read_page', { project: 'Sample Project', page: 'Kit Page' })).text.includes('Edited in place.'), x.r.text.slice(0, 200));
    const miss = await a.call('edit_page', { project: 'Sample Project', page: 'Kit Page', old_text: 'nothing like this', new_text: 'x' });
    t.ok('edit_page with text that is not there is refused plainly', miss.error && !(await ui.dlg()), miss.text.slice(0, 200));
  } finally { a.end(); await ui.closeAll(); }
};
