// Two agents on the same page: version stamps, edits to different parts both landing, two whole-page replaces at the
// same instant (one must be refused), the warning to the second agent, and the "two agents" notice on screen.
// The permission pop-up is answered at once here (05 tests the real one).
import path from 'node:path';
export const title = 'MCP: two agents on one page';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t;
  await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
  const A = t.agent(path.join(t.RUN, 'session-901.txt')), B = t.agent(path.join(t.RUN, 'session-902.txt'));
  const P = { project: 'Sample Project', page: 'Scratch' };
  const ver = async (who) => (/Version: ([0-9a-f]{10})/.exec((await who.call('read_page', P)).text) || [])[1];
  try {
    const v1 = await ver(B);
    let r = await A.call('write_page', { ...P, content: '# Scratch\n\n## Part A\nA says hello.\n\n## Part B\nB says hello.\n\nA was here.', version: await ver(A) });
    t.ok('A replaces the page with its version', !r.error, r.text.slice(0, 200));
    r = await B.call('write_page', { ...P, content: '# Scratch\n\nB overwrites.', version: v1 });
    t.ok('B with the version it read before A\'s change is refused', r.error && /changed|read it again/i.test(r.text), r.text.slice(0, 250));
    r = await B.call('read_page', P);
    t.ok('B reading it now is warned that another session changed it', /changed this/i.test(r.text), r.text.slice(0, 300));
    const [ea, eb] = await Promise.all([A.call('edit_page', { ...P, old_text: 'A says hello.', new_text: 'A says hello, edited by A.' }),
      (async () => { await t.sleep(200); return B.call('edit_page', { ...P, old_text: 'B says hello.', new_text: 'B says hello, edited by B.' }); })()]);
    const now = (await A.call('read_page', P)).text;
    t.ok('edits to different parts at the same time both land', !ea.error && !eb.error && now.includes('edited by A') && now.includes('edited by B'), ea.text.slice(0, 120) + ' | ' + eb.text.slice(0, 120));
    t.ok('the second editor is told the first also changed it', /also changed/i.test(eb.text), eb.text.slice(0, 300));
    t.ok('the screen says two agents are working on the same thing', await ui.waitDlg('Two agents', 4000), await ui.dlg());
    await ui.closeAll();   // the notice is closed first: changes on Ask wait behind an open pop-up
    const v = await ver(A);
    const [wa, wb] = await Promise.all([A.call('write_page', { ...P, content: '# Scratch\n\nA whole.', version: v }), B.call('write_page', { ...P, content: '# Scratch\n\nB whole.', version: v })]);
    t.ok('two whole-page replaces at the same instant: exactly one is refused', wa.error !== wb.error, `A: ${wa.text.slice(0, 100)} | B: ${wb.text.slice(0, 100)}`);
    // one agent following another is not an overlap: an agent in a real tab writes, then says it has finished (a regression test 2026-10-27)
    const id = await p.ev(`startSession('Kit sharing', null, 'shell', 'sample-project').then(() => agentState.active)`);
    const C = t.agent(path.join(t.ROOT, 'Agent files', 'Sessions', `session-${id}.txt`));
    try {
      await C.call('edit_page', { ...P, old_text: 'Scratch', new_text: 'Scratch (C)' });
      await t.main.ev(`process.mainModule.require('./main/notices').fromAgent({ agent: 'codex', payload: JSON.stringify({ type: 'agent-turn-complete' }) }, ${id})`);
      const after = await B.call('read_page', P), eb2 = await B.call('edit_page', { ...P, old_text: 'Scratch (C)', new_text: 'Scratch (B after C)' });
      t.ok('an agent that has finished its turn does not count as working on the same thing', !/changed this/i.test(after.text) && !/also changed/i.test(eb2.text) && !(await ui.dlg()), after.text.slice(0, 200) + ' | ' + eb2.text.slice(0, 200));
    } finally { C.end(); await p.ev(`closeSession(${id}); true`).catch(() => {}); }
  } finally {
    A.end(); B.end(); await ui.closeAll();
    await p.ev(`askAgentChange = window.__realAsk; true`);
  }
};
