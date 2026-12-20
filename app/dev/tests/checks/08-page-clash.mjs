// The person is editing a page on screen when an agent changes it: autosave must wait, and "Keep mine" keeps the person's
// text (the agent's version stays in the page's history).
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Page clash on screen';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, file = path.join(t.ROOT, 'Project files', 'sample-project', 'pages', 'welcome.md'), disk = () => fs.readFileSync(file, 'utf8');
  await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
  const a = t.agent(path.join(t.RUN, 'session-903.txt'));
  try {
    await p.ev(`openPage('sample-project', 'welcome', { edit: true }); true`); await t.sleep(800);
    await p.send('Input.insertText', { text: 'QQ' }); await t.sleep(1800);
    t.ok('typing on screen autosaves', disk().includes('QQ'));
    const r = await a.call('edit_page', { project: 'Sample Project', page: 'Welcome', old_text: '## Steps', new_text: '## Steps (agent)' });
    await t.sleep(1200);
    t.ok('the agent\'s edit lands', !r.error && disk().includes('(agent)'), r.text.slice(0, 200));
    const banner = await p.ev(`$('#pBanner').classList.contains('hidden') ? '' : $('#pBanner').innerText`);
    t.ok('a banner says the page changed, with Keep mine', /Keep mine/.test(banner), banner);
    await p.ev(`live.focus(); true`); await p.send('Input.insertText', { text: 'ZZ' }); await t.sleep(2500);
    t.ok('more typing does not autosave over the agent\'s version', disk().includes('(agent)') && !disk().includes('ZZ'));
    await p.ev(`[...$('#pBanner').querySelectorAll('button')].find((x) => x.textContent.startsWith('Keep mine')).click(); true`); await t.sleep(1500);
    t.ok('Keep mine saves the person\'s text', disk().includes('ZZ') && !disk().includes('(agent)'));
    const kept = await p.ev(`window.api.historyList('sample-project', 'page', 'welcome').then((l) => Promise.all(l.map((v) => window.api.historyShow('sample-project', 'page', 'welcome', v.n))).then((s) => s.some((x) => x && /\\(agent\\)/.test(x.text || ''))))`);
    t.ok('the agent\'s version is kept in the page\'s history, and nothing goes to Recently deleted', kept && !(await p.ev(`window.api.deletedList()`)).some((d) => d.id === 'welcome'));
    await p.ev(`doneEdit(); true`); await t.sleep(400);
  } finally { a.end(); await p.ev(`askAgentChange = window.__realAsk; true`); }
};
