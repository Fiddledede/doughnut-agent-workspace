// The activity log (feature area, the maintainer 2026-10-23): every tool call through the app (reads, changes, refusals, your
// "no"s) and outside changes ("who is unknown"), one file per month kept three months, shown in a drawer with filters
// and links.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Activity log';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify, dir = path.join(t.ROOT, 'Activity');
  const month = () => { const d = new Date(); return path.join(dir, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}.jsonl`); };
  const lines = () => { try { return fs.readFileSync(month(), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const since = (n) => lines().slice(n), waitFor = async (fn, ms = 4000) => { for (let i = 0; i < ms / 100; i++) { if (await fn()) return true; await t.sleep(100); } return !!(await fn()); };
  const pages = path.join(t.ROOT, 'Project files', 'sample-project', 'pages');
  const a = t.agent();
  let sid = 0, b = null;
  try {
    let n = lines().length;
    await a.call('read_page', { project: 'Sample Project', page: 'Welcome' });
    let e = since(n);
    t.ok('a read through the app is logged: who, what, which project, a read', e.length === 1 && e[0].tool === 'read_page' && e[0].result === 'ok' && e[0].change === false && e[0].pid === 'sample-project' && e[0].target.name === 'Welcome' && e[0].who === '', J(e));
    n = lines().length;
    await a.call('read_page', { project: 'Sample Project', page: 'Nope' });
    e = since(n);
    t.ok('a refused call is logged with the reason it was given', e.length === 1 && e[0].result === 'refused' && /Welcome/.test(e[0].reason), J(e));
    n = lines().length;
    const pending = a.call('write_page', { project: 'Sample Project', page: 'Kit log page', content: '# Kit log page\n\nHello.' });
    if (await ui.waitDlg('trust level is unknown')) await ui.press('Deny');
    await pending; e = since(n);
    t.ok('your "no" is logged as a change you refused', e.length === 1 && e[0].tool === 'write_page' && e[0].result === 'denied' && e[0].change === true, J(e));
    n = lines().length;
    const pending2 = a.call('write_page', { project: 'Sample Project', page: 'Kit log page', content: '# Kit log page\n\nHello.' });
    if (await ui.waitDlg('trust level is unknown')) await ui.press('Write page');
    await pending2; await t.sleep(1200); e = since(n);
    t.ok('an allowed change is logged once, never again as an outside change', e.length === 1 && e[0].result === 'ok' && e[0].what === 'wrote the page', J(e));
    n = lines().length;
    fs.writeFileSync(path.join(pages, 'kit-outside.md'), '# Kit outside\n\nWritten by another program.');
    t.ok('a change from outside the app is logged as "who is unknown"', await waitFor(() => since(n).some((x) => x.outside && x.kind === 'page' && x.id === 'kit-outside' && !x.gone)), J(since(n)));
    // only looked at, not changed (a regression test 2026-10-27: an agent's "ls" logged six files)
    n = lines().length;
    fs.readFileSync(path.join(pages, 'kit-outside.md')); fs.readdirSync(pages); await t.sleep(1200);
    t.ok('reading a file it already logged adds nothing', since(n).length === 0, J(since(n)));
    const old = path.resolve('package.json');   // written long ago
    await t.main.ev(`process.mainModule.require(${J(path.resolve('main/activity.js'))}).fromOutside([{ pid: 'sample-project', kind: 'asset', id: 'old.png', exists: true, full: ${J(old)} }]); 1`);
    t.ok('a file written long ago that the watcher only saw being read is not logged', !since(n).some((x) => x.id === 'old.png'), J(since(n)));
    // a session in a tab: logged with its agent and the tab's title
    sid = await p.ev(`startSession('Kit logger', null, 'shell', 'sample-project').then(() => agentState.active)`);
    await p.ev(`saveSessions(); true`); await t.sleep(700);
    b = t.agent(path.join(t.ROOT, 'Agent files', 'Sessions', `session-${sid}.txt`));
    n = lines().length;
    await b.call('read_page', { project: 'Sample Project', page: 'Welcome' }); await b.call('read_page', { project: 'Sample Project', page: 'Kit log page' });
    e = since(n);
    t.ok('a session in the app is logged with its agent and its tab\'s title', e.length === 2 && e.every((x) => x.pty === sid && x.who === 'PowerShell' && x.title === 'Kit logger'), J(e));

    // the drawer
    await p.ev(`state.drawer = 'activity'; renderDrawer(); true`); await t.sleep(600);
    const text = () => p.ev(`$('#drawer').innerText`);
    let shown = await text();
    t.ok('the Activity drawer lists them, newest first, under Today', /Activity[\s\S]*Today/.test(shown) && shown.indexOf('PowerShell') < shown.indexOf('Someone outside the app'), shown.slice(0, 600));
    t.ok('reads in a row by one session are one line', /read 2 pages: Welcome, Kit log page/.test(shown), shown.slice(0, 600));
    t.ok('outside changes say who is unknown; your "no" and refusals say so', /Someone outside the app[\s\S]*changed the page Kit outside[\s\S]*who is unknown/.test(shown) && /asked to write the page Kit log page in Sample Project: you said no/.test(shown) && /refused/.test(shown), shown);
    t.ok('the footer says shell commands and direct edits are not seen by name', /Shell commands and files an agent edits directly/.test(shown));
    n = lines().length;
    fs.writeFileSync(path.join(pages, 'kit-outside.md'), '# Kit outside\n\nChanged again.');
    t.ok('a new line shows at once while the drawer is open', await waitFor(async () => (await p.ev(`$('#drawer').querySelectorAll('.actline').length`)) > 0 && since(n).length > 0 && (await text()).split('Someone outside the app').length > 2), await text());
    await p.ev(`(() => { const s = [...$('#drawer').querySelectorAll('select')][2]; s.value = 'changes'; s.dispatchEvent(new Event('change')); })(); true`); await t.sleep(300);
    shown = await text();
    t.ok('"Changes only" leaves the reads out', !/read 2 pages/.test(shown) && !/read the page/.test(shown) && /wrote the page/.test(shown), shown.slice(0, 600));
    await p.ev(`(() => { const s = [...$('#drawer').querySelectorAll('select')][0]; s.value = [...s.options].find((o) => /Kit logger/.test(o.text)).value; s.dispatchEvent(new Event('change')); const c = [...$('#drawer').querySelectorAll('select')][2]; c.value = 'all'; c.dispatchEvent(new Event('change')); })(); true`); await t.sleep(300);
    shown = await text();
    t.ok('the Agent filter shows one session', /Kit logger/.test(shown) && !/Someone outside the app\n/.test(shown.split('Show')[1] || '') && !/wrote the page/.test(shown), shown.slice(0, 600));
    await p.ev(`[...$('#drawer').querySelectorAll('.actwhat a')].find((x) => x.textContent === 'Kit log page').click(); true`); await t.sleep(600);
    t.ok('a line\'s link opens its page', (await p.ev(`state.pageId`)) === 'kit-log-page', await p.ev(`state.pageId`));
    await p.ev(`state.drawer = null; renderDrawer(); true`);

    // three months kept
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, '2020-01.jsonl'), '{}\n');
    await p.ev(`window.api.watchWorkspace()`);
    t.ok('months older than three go at the next start', !fs.existsSync(path.join(dir, '2020-01.jsonl')) && fs.existsSync(month()));
  } finally {
    a.end(); if (b) b.end();
    if (sid) await p.ev(`closeSession(${sid}); true`).catch(() => {});
    await p.ev(`state.drawer = null; renderDrawer(); true`).catch(() => {});
    for (const f of ['kit-outside.md', 'kit-log-page.md']) fs.rmSync(path.join(pages, f), { force: true });
  }
};
