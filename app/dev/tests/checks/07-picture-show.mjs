// page_picture (the agent checks its own page, drawn in a hidden window) and show_in_app (takes the person there when idle,
// offers a button when busy).
import fs from 'node:fs';
import path from 'node:path';
export const title = 'MCP: page pictures and show_in_app';
export const needsApp = true;
const pngSize = (b64) => { const b = Buffer.from(b64, 'base64'); return b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
export default async (t) => {
  const { page: p } = t, a = t.agent();
  try {
    for (const [width, px] of [['normal', 900], ['narrow', 420]]) {
      const r = await a.call('page_picture', { project: 'Sample Project', page: 'Welcome', width });
      const pics = r.content.filter((c) => c.type === 'image').map((c) => pngSize(c.data));
      t.ok(`page_picture ${width}: a PNG ${px} px wide`, !r.error && pics.length >= 1 && pics.every((s) => s && s[0] === px), r.text.slice(0, 200) + ' | sizes ' + JSON.stringify(pics));
    }
    // a regression test 2026-11-07: Codex said its pictures were "shown above", and a page's music played at every picture
    const seen = []; const pending = a.call('page_picture', { project: 'Sample Project', page: 'Welcome' });
    for (let i = 0; i < 40 && !seen.length; i++) { seen.push(...await t.main.ev(`process.mainModule.require('electron').webContents.getAllWebContents().filter((w) => w.isOffscreen()).map((w) => w.isAudioMuted())`)); await t.sleep(50); }
    const said = await pending;
    t.ok('page_picture tells the agent only it sees the pictures, and to show the person the page with show_in_app', /Only you see these pictures, not the person.*show_in_app \(page: "Welcome"\)/.test(said.text), said.text.slice(-250));
    t.ok('the hidden window that draws the picture is muted, so a page\'s music never plays', seen.length > 0 && seen.every(Boolean), JSON.stringify(seen));
    const miss = await a.call('page_picture', { project: 'Sample Project', page: 'Nope' });
    t.ok('page_picture of a missing page: a plain answer', !miss.content.some((c) => c.type === 'image') && miss.text.includes('Welcome'), miss.text.slice(0, 200));
    // idle: the app goes there (the test's own input must not count as the person being busy)
    await p.ev(`openProject('second-project'); true`); await t.sleep(600);
    await p.ev(`lastAct = 0; lastKey = 0; true`);
    let r = await a.call('show_in_app', { project: 'Sample Project', page: 'Welcome' });
    await t.sleep(600);
    t.ok('show_in_app when idle opens the page', (await p.ev(`state.pid + '/' + state.pageId`)) === 'sample-project/welcome', r.text + ' | now at ' + await p.ev(`state.pid + '/' + state.pageId`));
    r = await a.call('show_in_app', { project: 'Sample Project', board: 'Ideas', card: 'glaze' });
    let lit = false; for (let i = 0; i < 20 && !lit; i++) { await t.sleep(150); lit = await p.ev(`!!document.querySelector('.card.flash')`); }
    t.ok('show_in_app with a card opens the board and lights the card', lit && (await p.ev('state.bid')) === 'ideas', r.text);
    // a file, in the viewer (the maintainer, 2026-10-28: agents gave the person a path to find by hand)
    await p.ev(`lastAct = 0; lastKey = 0; true`);
    r = await a.call('show_in_app', { project: 'Sample Project', file: 'assets/sunrise.png' });
    let shown = false; for (let i = 0; i < 20 && !shown; i++) { await t.sleep(150); shown = await p.ev(`!$('#lightbox').classList.contains('hidden') && !!$('#lightbox img')`); }
    t.ok('show_in_app with a file opens it in the viewer', shown && /sunrise\.png/.test(r.text), r.text);
    await p.ev(`(closeViewer(), 1)`);
    // a file elsewhere (a browser tool's screenshot): copied into the project's assets and shown, in one call (a regression test 2026-10-28)
    const shot = path.join(t.RUN, 'fakebin', 'kit shot.png'); fs.mkdirSync(path.dirname(shot), { recursive: true });
    fs.copyFileSync(path.join(t.ROOT, 'Project files', 'sample-project', 'assets', 'sunrise.png'), shot);
    await p.ev(`lastAct = 0; lastKey = 0; true`);
    r = await a.call('show_in_app', { project: 'Sample Project', file: path.relative(path.join(t.ROOT, 'Agent files'), shot) });
    shown = false; for (let i = 0; i < 20 && !shown; i++) { await t.sleep(150); shown = await p.ev(`!$('#lightbox').classList.contains('hidden') && !!$('#lightbox img')`); }
    const copied = path.join(t.ROOT, 'Project files', 'sample-project', 'assets', 'kit-shot.png');
    t.ok('a file elsewhere (given by its path from Agent files) is copied into the project\'s assets and shown', shown && fs.existsSync(copied) && /copied into Sample Project's assets as kit-shot\.png/.test(r.text), r.text);
    await p.ev(`(closeViewer(), 1)`); fs.rmSync(copied, { force: true });
    r = await a.call('show_in_app', { project: 'Sample Project', file: 'C:/Windows/win.ini' });
    t.ok('a file from outside the workspace\'s folder is refused', r.error && /only shows files from inside/.test(r.text), r.text);
    r = await a.call('show_in_app', { project: 'Sample Project', file: path.join(t.ROOT, 'settings.json') });
    t.ok('and so is a kind the viewer does not show', r.error && /viewer shows pictures/.test(r.text), r.text);
    // busy: a pop-up is open, so it only offers
    await p.ev(`$('#dlg').replaceChildren(document.createTextNode('test')); $('#dlg').showModal(); true`);
    r = await a.call('show_in_app', { project: 'Sample Project', page: 'Welcome' });
    t.ok('when busy it only offers (the agent is told so)', /busy|offered|button/i.test(r.text) && (await p.ev('state.bid')) === 'ideas', r.text);
    t.ok('the green ribbon offers "Take me there"', await p.ev(`!document.getElementById('doneRibbon').classList.contains('hidden') && document.getElementById('doneRibbon').innerText.includes('Take me there')`));
    await t.ui.closeAll();
    await p.ev(`document.getElementById('doneRibbon').classList.add('hidden'); true`);
    // following the ribbon also shows that agent's tab (the maintainer, 2026-10-27): switched to with the drawer open, ready with it closed
    const sid = await p.ev(`startSession('Kit shower', null, 'shell', 'sample-project').then(() => agentState.active)`);
    const other = await p.ev(`startSession('Kit other', null, 'shell', 'sample-project').then(() => agentState.active)`);
    const b = t.agent(path.join(t.ROOT, 'Agent files', 'Sessions', `session-${sid}.txt`));
    const follow = async (drawer) => {
      await p.ev(`showSession(${other}); state.drawer = ${JSON.stringify(drawer)}; renderDrawer(); $('#dlg').replaceChildren(document.createTextNode('busy')); $('#dlg').showModal(); true`);
      await b.call('show_in_app', { project: 'Sample Project', page: 'Welcome' }); await t.ui.closeAll();
      await p.ev(`[...$('#doneRibbon').querySelectorAll('button')].find((x) => x.textContent === 'Take me there').click(); true`); await t.sleep(400);
      return p.ev(`agentState.active + '|' + state.drawer`);
    };
    try {
      t.ok('"Take me there" with the agent drawer open switches to that agent\'s tab', (await follow('agent')) === `${sid}|agent`);
      t.ok('with the drawer closed it stays closed, and that tab is the one it opens on', (await follow('files')) === `${sid}|files`);
    } finally { b.end(); await p.ev(`closeSession(${sid}); closeSession(${other}); document.getElementById('doneRibbon').classList.add('hidden'); true`).catch(() => {}); }
  } finally { a.end(); }
};
