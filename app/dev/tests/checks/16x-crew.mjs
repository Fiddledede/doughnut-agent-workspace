// Crews (feature area, the maintainer 2026-11-06): an agent proposes a crew with its tasks; the setup pop-up recommends a crew (free
// agents first, spread across agents, never an agent without Auto or with a known problem); Start opens fresh tabs that
// must check in (the roll call); the app hands each the next ready task; the referee rules (one agent per task, nothing
// before what it waits on is approved, never two on one page, 15 minutes of silence); Needs you; the full crew view in the
// main area, and one crew tab in the agent drawer with a compact view; when all is approved, the crew ends and its tabs close.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Crews';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'ck'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Ck', created: Date.now() }));
  await p.ev(`refreshProjects().then(() => true)`);
  const lead = await p.ev(`startSession('Kit lead', null, 'shell', 'ck').then(() => agentState.active)`);
  const sess = (id) => path.join(t.ROOT, 'Agent files', 'Sessions', `session-${id}.txt`);
  const A = t.agent(sess(lead)), C = { project: 'Ck', crew: 'Title screen' };
  const run = () => JSON.parse(fs.readFileSync(D('crews', 'Title screen.json'), 'utf8'));
  const task = (n) => run().items[n - 1];
  const main = (js) => t.main.ev(`(() => { const C = process.mainModule.require('./main/crews'); ${js} })()`);
  const key = J('ck|Title screen');
  const members = [];
  try {
    let r = await A.call('crew', { ...C, tasks: [{ title: 'Draw three title-art styles', touches: ['art.png'] }, { title: 'Find an ambient track' }, { title: 'Build the menu page', waits_on: [1, 2], touches: ['Menu'] }] });
    t.ok('an agent proposes a crew: a run file in the project\'s crews folder (not a board), waiting to start, led by that agent', !r.error && run().state === 'setup' && run().items.length === 3 && run().lead.pty === lead && !fs.readdirSync(D('boards')).length && /Do not take its tasks yourself/.test(r.text), r.text);
    t.ok('the setup pop-up opens for the person', await ui.waitDlg('Start a crew: Title screen'));
    r = await A.call('task', { ...C, task: 1, action: 'claim' });
    t.ok('nothing can be claimed before the crew starts', r.error && /not running yet/.test(r.text), r.text);
    // the recommendation: free first, spread across agents, as many as can start now; agents without Auto or with a known problem left out
    const rec = await p.ev(`(() => { const run = crews.get(${key}); const c = [{ a: { id: 'paidone', cost: 'paid' }, ok: true }, { a: { id: 'freeone', cost: 'free tier' }, ok: true }, { a: { id: 'broken' }, ok: false }]; return crewRecommend(run, c); })()`);
    t.ok('the recommendation: as many tabs as tasks that can start now (2), spread across the working agents, none for one that cannot join', J(rec.rec) === J({ paidone: 1, freeone: 1, broken: 0 }) && rec.ready === 2 && rec.left === 3, J(rec));
    const ag = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === 'antigravity'), o = AGENTS.find((x) => x.id === 'opencode'); return [!!(a && a.known.some((k) => k.crew === false)), !!(o && 'auto' in (TRUST_FLAGS.opencode || {}))]; })()`);
    t.ok('the app knows Antigravity\'s known problem (from its profile), and that OpenCode has an Auto level (since the crew test, 2026-11-15)', J(ag) === J([true, true]), J(ag));
    // signed in? (a regression test 2026-11-07: signed-out Codex tabs were recommended); the check comes only from a checked profile
    const sig = await t.main.ev(`(() => { const P = process.mainModule.require('./main/plugins'), a = P.allAgents().find((x) => x.id === 'codex'), base = { id: 'zz', name: 'Zz', cmd: 'zz' }; return [a && a.signedIn, P.agentProblem({ ...base, signedIn: 'login status' }, []), /signedIn/.test(P.agentProblem({ ...base, signedIn: 'status & del x' }, []))]; })()`);
    t.ok('Codex\'s profile says how to ask whether it is signed in; a "signedIn" with shell characters is refused', J(sig) === J(['login status', '', true]), J(sig));
    t.ok('an agent with no sign-in check answers "cannot tell", so it is not left out (Antigravity; Claude Code has one since stage 10b)', await p.ev(`window.api.agentSignedIn('antigravity').then((x) => x === null)`));
    const lead1 = await p.ev(`document.querySelector('#dlg .crewsub').textContent`);
    t.ok('the setup names the lead as your tab, with no tab number', /\(your tab\) proposed it/.test(lead1) && !/\(tab \d/.test(lead1), lead1);
    const rows = await p.ev(`[...document.querySelectorAll('#dlg .crewrow')].map((r) => r.querySelector('.crewname').textContent + '|' + r.classList.contains('out'))`);
    t.ok('agents that cannot join show, set apart, with their reason (Antigravity); OpenCode can join now', rows.every((x) => !/^Antigravity\|false$/.test(x)) && rows.includes('OpenCode|false'), J(rows));
    // Try it again: a remembered roll-call failure can be forgotten by the person (a regression test 2026-11-07)
    const realRetry = await p.ev(`(async () => { const id = '__crew_retry_test__', cmd = '__crew_retry_test__', a = { id, name: 'Retry test agent', cmd, builtin: false, signedIn: false, cost: 'free', known: [] }, oldFails = state.settings.crewFails, oldDetected = agentState.detected[cmd], oldTrust = TRUST_FLAGS[id]; try { AGENTS.push(a); agentState.detected[cmd] = true; TRUST_FLAGS[id] = { auto: '' }; state.settings.crewFails = { [id]: { t: Date.now(), why: 'Did not check in' } }; const c = (await crewCandidates()).find((x) => x.a.id === id); return c ? [c.ok, c.retry] : null; } finally { AGENTS.splice(AGENTS.indexOf(a), 1); if (oldDetected === undefined) delete agentState.detected[cmd]; else agentState.detected[cmd] = oldDetected; if (oldTrust === undefined) delete TRUST_FLAGS[id]; else TRUST_FLAGS[id] = oldTrust; if (oldFails === undefined) delete state.settings.crewFails; else state.settings.crewFails = oldFails; } })()`);
    t.ok('an agent left out only for a recent failed roll call offers Try it again', J(realRetry) === J([false, true]) || realRetry === 'claude not found here', J(realRetry));
    t.ok('Recommended is hidden while the crew matches the recommendation', await p.ev(`[...document.querySelectorAll('#dlg button')].find((b) => b.textContent === 'Recommended').classList.contains('gone')`));
    await p.ev(`[...document.querySelectorAll('#dlg button')].find((b) => b.textContent === 'Cancel').click(); true`); await t.sleep(600);
    t.ok('Cancel: the crew is not started, and the lead is told', run().state === 'cancelled');

    // a second proposal, started with two plain terminals standing in for agents
    fs.rmSync(D('crews'), { recursive: true, force: true });
    await A.call('crew', { ...C, tasks: [{ title: 'Draw three title-art styles', about: 'Three different styles for the title art, each as a picture in assets, with a short note on what makes each one different from the others.', touches: ['art.png'] }, { title: 'Find an ambient track' }, { title: 'Build the menu page', waits_on: [1, 2], touches: ['Menu'] }] });
    await ui.waitDlg('Start a crew'); await p.ev(`$('#dlg').close(); true`); await t.sleep(300);
    await main(`return C.change('ck', 'Title screen', (b) => { b.state = 'setup'; return true; }).then(() => 1);`);   // the close above counted as Cancel; put it back to test Start
    await p.ev(`loadCrew(${key}).then(() => startCrew(${key}, [[AGENTS.find((a) => a.id === 'shell'), 2]])).then(() => true)`);
    const ms = run().members; ms.forEach((m) => members.push(m.pty));
    t.ok('Start crew opens fresh tabs for the crew, each asked to check in', ms.length === 2 && ms.every((m) => m.state === 'calling') && run().state === 'running', J(ms));
    t.ok('crew tabs are named so the person can match them up ("<agent> 1", "<agent> 2"), never by the app\'s own tab number', /^.+ 1$/.test(ms[0].name) && /^.+ 2$/.test(ms[1].name) && !ms.some((m) => /\(tab/.test(m.name)), J(ms.map((m) => m.name)));
    t.ok('the roll call pop-up shows who has checked in', await ui.waitDlg('Roll call'));
    t.ok('no empty box under the roll call while nobody has failed (hidden really hides)', await p.ev(`getComputedStyle($('#dlg .crewshort')).display === 'none'`));
    await t.sleep(1200);
    const rc = await p.ev(`(() => { const a = document.querySelector('#dlg .crewcall.wait .anote.working'); const s1 = a; return new Promise((r) => setTimeout(() => r([!!s1, document.querySelector('#dlg .crewcall.wait .anote.working') === s1, /inside the crew tab/.test($('#dlg').innerText) && !!$('#dlg .crewtag .cico svg'), /left/.test($('#dlg .crewcall.wait .tnote').textContent)]), 1300)); })()`);
    t.ok('the roll call: a spinner for a tab still checking in that keeps turning (not re-made each second), the time left, and where the new tabs are', J(rc) === J([true, true, true, true]), J(rc));
    t.ok('the crew\'s tabs live inside one crew tab, not in the tab row', await p.ev(`document.querySelectorAll('.atab.crewtab').length === 1 && ![...document.querySelectorAll('.atab:not(.crewtab) .plabel')].some((x) => /^Title screen \\d/.test(x.textContent))`));
    const M1 = t.agent(sess(members[0]));
    r = await M1.call('task', { ...C, action: 'ready' });
    t.ok('a crew tab checks in with the task tool', !r.error && run().members[0].state === 'ready', r.text);
    r = await M1.call('show_in_app', { project: 'Ck', page: 'Anything' });
    t.ok('a crew tab cannot take over the screen mid-run: told to name it in its finish line instead', r.error && /finish line/.test(r.text), r.text);
    r = await A.call('task', { ...C, action: 'ready' });
    t.ok('a tab that is not in the crew cannot check in', r.error && /not one of the crew/.test(r.text), r.text);
    await t.sleep(400);
    t.ok('the app offers the checked-in tab the next ready task', run().members[0].offer === task(1).id, J(run().members[0]));
    await main(`return C.change('ck', 'Title screen', (b) => { b.members[1].at = Date.now() - 3 * 60 * 1000; return true; }).then(() => { C.sweep(); return 1; });`); await t.sleep(1500);
    t.ok('a tab that does not check in within 2 minutes is left out, with the reason', run().members[1].state === 'failed' && /No answer in 2 minutes/.test(run().members[1].why), J(run().members[1]));
    t.ok('a short crew gets choices: carry on, or open another tab', await (async () => { for (let i = 0; i < 20; i++) { const s = await ui.dlg(); if (/Crew is 1 of 2/.test(s) && /Carry on with 1/.test(s)) return true; await t.sleep(200); } return false; })(), await ui.dlg());
    await p.ev(`[...document.querySelectorAll('#dlg button')].find((b) => /Carry on/.test(b.textContent)).click(); true`); await t.sleep(600);
    t.ok('carrying on opens the full crew view in the main area', await p.ev(`state.toolId === 'crew:ck|Title screen' && document.querySelectorAll('#toolView .crewcols .taskcol').length === 4`));
    // round 2 (a regression test 2026-11-07): progress bar, icon to minimise, a red Stop, short cards with the whole task behind "i"
    const look = await p.ev(`(() => { const v = $('#toolView'); return [!!v.querySelector('.crewprog .crewbar.live'), /0 of 3 done/.test(v.querySelector('.crewproghead').textContent), !!v.querySelector('.crewhead .crewicobtn svg') && ![...v.querySelectorAll('.crewhead button')].some((b) => b.textContent === 'Minimise'), !!v.querySelector('.crewhead button.danger'), v.querySelectorAll('.task .tabout.clamp').length > 0, v.querySelectorAll('.task .crewinfo').length === 3]; })()`);
    t.ok('the full view: a moving progress bar with its counts, a shrink icon (not the word), a red Stop crew, two-line cards each with an "i"', J(look) === J([true, true, true, true, true, true]), J(look));
    t.ok('the crew view uses the whole main area, not the 820 px of settings-like tools (the maintainer\'s test: it stayed small in a maximised window)', await p.ev(`getComputedStyle($('#toolView')).maxWidth === 'none'`));
    await p.ev(`document.querySelector('#toolView .task .crewinfo').click(); true`); await t.sleep(200);
    const peek = await p.ev(`(() => { const x = document.querySelector('.crewpeek'); return x ? /Draw three title-art styles/.test(x.innerText) : false; })()`);
    await p.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`); await t.sleep(100);
    t.ok('"i" opens the whole task in a small panel beside it; Esc closes it', peek && await p.ev(`!document.querySelector('.crewpeek')`));
    t.ok('the person is remembered to avoid an agent that did not check in (for the next recommendation)', await p.ev(`!!(state.settings.crewFails || {}).shell`));
    await p.ev(`(() => { delete state.settings.crewFails; persistSettings(); return 1; })()`);

    // the referee, with the crew running
    r = await M1.call('task', { ...C, task: 1, action: 'claim' });
    const A2 = await A.call('task', { ...C, task: 1, action: 'claim' });
    t.ok('the crew tab claims its task; an agent outside the crew\'s claim is refused while it is held', !r.error && task(1).status === 'doing' && A2.error, A2.text);
    r = await M1.call('task', { ...C, task: 3, action: 'claim' });
    t.ok('a task waiting on unfinished work cannot be claimed', r.error && /not done yet/.test(r.text), r.text);
    // timers (a regression test 2026-11-07: the board and the drawer showed different times): one ticking clock, the same in both
    const durs = await p.ev(`[crewDur(50e3), crewDur(201e3), crewDur(3981e3), crewDur(187402e3)]`);
    t.ok('time taken grows units as needed: 50s, 3m 21s, 1h 6m 21s, 2d 4h 3m 22s', J(durs) === J(['50s', '3m 21s', '1h 6m 21s', '2d 4h 3m 22s']), J(durs));
    await p.ev(`(async () => { await loadCrew(${key}); openCrewView(${key}); state.drawer = 'agent'; agentState.crewTab = ${key}; agentState.crewMember = null; renderDrawer(); return 1; })()`); await t.sleep(500);
    const clk = () => p.ev(`[...document.querySelectorAll('#toolView .taskcol .task .crewclock, .crewcompact .crewnow .crewclock')].map((c) => c.textContent)`);
    const c1 = await clk(); await t.sleep(2100); const c2 = await clk();
    t.ok('a Doing card and the drawer\'s Working now show the same clock, and it ticks', c1.length === 2 && c1[0] === c1[1] && c2[0] !== c1[0] && /^\d+s$/.test(c2[0]), J([c1, c2]));
    // too long is refused with its length, never cut mid-sentence (a regression test: a finish note was cut off in the crew record)
    r = await M1.call('task', { ...C, task: 1, action: 'note', text: 'word '.repeat(260) });
    t.ok('crew text that is too long is refused, saying how long it is and the limit', r.error && /is 1299 characters: keep it under 1200/.test(r.text), r.text);
    // minimising goes back to the HTML page that was open (a regression test 2026-11-07: an empty project showed instead)
    fs.writeFileSync(D('pages', 'kit-crewback.html'), '<!doctype html><html><head><title>Back here</title></head><body><p>Back</p></body></html>');
    await p.ev(`refreshProjects().then(() => openHtmlPage('ck', 'kit-crewback')).then(() => true)`); await t.sleep(400);
    await p.ev(`openCrewView(${key}); true`); await t.sleep(400);
    await p.ev(`document.querySelector('#toolView .crewicobtn').click(); true`); await t.sleep(500);
    t.ok('minimising the crew view goes back to the HTML page you had open', await p.ev(`!state.toolId && state.htmlId === 'kit-crewback'`), await p.ev(`String(state.htmlId) + ' ' + String(state.toolId)`));
    fs.rmSync(D('pages', 'kit-crewback.html'), { force: true });
    await p.ev(`openCrewView(${key}); true`); await t.sleep(400);
    fs.writeFileSync(D('assets', 'art.png'), 'x');
    const fin = await M1.call('task', { ...C, task: 1, action: 'finish', text: 'Three styles in assets', made: ['assets/art.png', 'assets/style-*'] });
    // approve by exception (the maintainer, 2026-11-07): a plain finish goes straight to Done
    t.ok('a plain finish goes straight to Done (no approval), with what it made as links (a file) or plain text (a pattern)', !fin.error && task(1).status === 'done' && J(task(1).made) === J([{ kind: 'file', file: 'art.png', label: 'assets/art.png' }, { kind: 'text', label: 'assets/style-*' }]), J(task(1).made));
    await p.ev(`loadCrew(${key}).then(() => { renderTool(); return 1; })`); await t.sleep(200);
    await p.ev(`document.querySelector('#toolView .taskcol[data-col="done"] .crewinfo').click(); true`); await t.sleep(200);
    const peekDone = await p.ev(`(() => { const x = document.querySelector('.crewpeek'); return x ? [/says it made/i.test(x.innerText), /Three styles in assets/.test(x.innerText), !!x.querySelector('.tlinks .linkish')] : null; })()`);
    await p.ev(`document.querySelectorAll('.crewpeek').forEach((x) => x.remove()); true`);
    t.ok('a done task\'s "i" shows what the agent says it made, with its links', J(peekDone) === J([true, true, true]), J(peekDone));
    await p.ev(`(() => { closeTool(); return 1; })()`);   // away from the crew view, so a question shows a ribbon
    await M1.call('task', { ...C, task: 2, action: 'claim' });
    r = await M1.call('task', { ...C, task: 2, action: 'ask', text: 'The free track loops badly: use a shorter one?' });
    t.ok('"ask" puts a question in Needs you and keeps the task the agent\'s', !r.error && task(2).status === 'you' && /loops badly/.test(task(2).question) && task(2).claim && task(2).claim.pty === members[0], r.text);
    t.ok('away from the crew view, a ribbon gives the question, with Show me', await (async () => { for (let i = 0; i < 20; i++) { const s = await p.ev(`document.body.innerText`); if (/asks about "Find an ambient track": The free track loops badly/.test(s) && /Show me/.test(s)) return true; await t.sleep(150); } return false; })());
    await p.ev(`openCrewView(${key}, 'you'); true`); await t.sleep(400);
    const ask = await p.ev(`(() => { const c = document.querySelector('#toolView .taskcol.you .task'); return c ? [/asks/i.test(c.innerText), !!c.querySelector('textarea'), [...c.querySelectorAll('button')].some((b) => b.textContent === 'Answer'), ![...c.querySelectorAll('button')].some((b) => b.textContent === 'Approve')] : null; })()`);
    t.ok('a question\'s card: who asks, a box for the answer and Answer (no Approve)', J(ask) === J([true, true, true, true]), J(ask));
    const greyed = await p.ev(`(() => { const c = document.querySelector('#toolView .taskcol.you .task'), b = [...c.querySelectorAll('button')].find((x) => x.textContent === 'Answer'), ta = c.querySelector('textarea'); const before = b.disabled; ta.value = '   '; ta.dispatchEvent(new Event('input')); const spaces = b.disabled; ta.value = 'yes'; ta.dispatchEvent(new Event('input')); const after = b.disabled; ta.value = ''; ta.dispatchEvent(new Event('input')); return [before, spaces, after]; })()`);
    t.ok('Answer stays greyed until something is written (the maintainer\'s test 2026-11-12)', J(greyed) === J([true, true, false]), J(greyed));
    const locked = await p.ev(`(() => { const c = document.querySelector('#toolView .taskcol.you .task'), b = [...c.querySelectorAll('button')].find((x) => x.textContent === 'Answer'), ta = c.querySelector('textarea'); ta.value = 'Yes, the shorter one'; ta.dispatchEvent(new Event('input')); b.click(); return [b.disabled, ta.disabled, b.textContent]; })()`);
    t.ok('pressing Answer locks the card at once, so it cannot be sent twice (the maintainer\'s test 2026-11-12)', J(locked) === J([true, true, 'Sending…']), J(locked));
    for (let i = 0; i < 20 && task(2).status !== 'doing'; i++) await t.sleep(150);
    t.ok('answering types it into the agent\'s tab and the task goes back to Doing, still its', task(2).status === 'doing' && !task(2).question && task(2).claim.pty === members[0] && task(2).log.some((l) => /answered: Yes, the shorter one/.test(l.text)), J(task(2)));
    r = await M1.call('task', { ...C, task: 2, action: 'finish', text: 'cave-loop.ogg', check: 'Used a 20-second loop instead of the full track' });
    t.ok('a finish with "check" waits in Needs you for a decision', !r.error && task(2).status === 'you' && /20-second loop/.test(task(2).flag), r.text);
    await p.ev(`loadCrew(${key}).then(() => { renderTool(); return 1; })`); await t.sleep(200);
    const flag = await p.ev(`(() => { const c = document.querySelector('#toolView .taskcol.you .task'); return c ? [/Needs your decision/i.test(c.innerText), /20-second loop/.test(c.innerText), [...c.querySelectorAll('button')].some((b) => b.textContent === 'Approve')] : null; })()`);
    t.ok('its card says what needs deciding, then what was made, with Approve and Send back', J(flag) === J([true, true, true]), J(flag));
    // the compact crew tab: counts that open their column
    await p.ev(`(() => { state.drawer = 'agent'; agentState.crewTab = ${key}; agentState.crewMember = null; renderDrawer(); return 1; })()`); await t.sleep(300);
    const counts = await p.ev(`[...document.querySelectorAll('.crewcompact .crewcount')].map((b) => b.innerText.replace(/\\s+/g, ' '))`);
    t.ok('the crew tab shows the four counts', J(counts) === J(['1 To do', '0 Doing', '1 Needs you', '1 Done']), J(counts));
    const tabLook = await p.ev(`(() => { const t = document.querySelector('.atab.crewtab'); return [!!t.querySelector('.cico svg'), getComputedStyle(t).borderTopWidth, getComputedStyle(t.querySelector('button')).outlineStyle, !!document.querySelector('.crewcompact .crewprog .crewbar')]; })()`);
    t.ok('the crew tab: a people icon, one 2px outline (not two lines), and a progress bar in its view', J(tabLook) === J([true, '2px', 'none', true]), J(tabLook));
    const toolBefore = await p.ev(`state.toolId`);
    await p.ev(`document.querySelector('.crewcompact .crewcount.you').click(); true`); await t.sleep(400);
    t.ok('clicking Needs you opens that column in the drawer itself, with its cards; the main area stays as it was', await p.ev(`state.toolId === ${J(toolBefore)} && !!document.querySelector('.crewcompact .crewccol[data-col="you"] .task') && document.querySelector('.crewcompact .crewcount.you').classList.contains('on')`));
    await p.ev(`document.querySelector('.crewcompact .crewcount.you').click(); true`); await t.sleep(300);
    t.ok('clicked again, the column folds', await p.ev(`!document.querySelector('.crewcompact .crewccol[data-col="you"]')`));
    await p.ev(`openCrewView(${key}, 'you'); true`); await t.sleep(400);
    // the person approves the flagged one; the menu can then be claimed; when all are done the crew ends and its tabs close
    await p.ev(`crewAct(${key}, ${J(task(2).id)}, 'approve').then(() => true)`);
    r = await M1.call('task', { ...C, task: 3, action: 'claim' });
    t.ok('once what it waits on is done, the task can be claimed', !r.error, r.text);
    await M1.call('task', { ...C, task: 3, action: 'note', text: 'Laying out the menu' });
    // 15 minutes of silence frees it
    await main(`C.lastSeen.set(${members[0]}, Date.now() - 16 * 60 * 1000); C.sweep(); return 1;`); await t.sleep(1200);
    t.ok('a claim with 15 minutes of silence runs out: the task goes back with why', task(3).status === 'todo' && /went quiet for 15 minutes/.test(task(3).back), J(task(3).back));
    await M1.call('task', { ...C, task: 3, action: 'claim' }); await M1.call('task', { ...C, task: 3, action: 'finish', text: 'Menu page built' }); await t.sleep(1200);
    t.ok('when every task is done the crew finishes by itself and its tabs close (the lead is asked to sum up)', run().state === 'finished' && await p.ev(`!agentState.sessions.some((s) => s.crew === ${key})`));
    const what = await p.ev(`(async () => { await loadCrew(${key}); openCrewView(${key}); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('#toolView .crewhap').innerText; })()`);
    t.ok('the crew view keeps its Activity, written by the app', /^Activity/.test(what) && /finished: Menu page built/.test(what) && /approved/.test(what), what.slice(0, 300));
    const done = await p.ev(`(() => { const v = $('#toolView'), b = [...v.querySelectorAll('.crewdone button')].map((x) => x.textContent); return [v.querySelector('.crewdone > b').textContent, J(b), getComputedStyle(v.querySelector('.crewcols')).display === 'none']; function J(x) { return JSON.stringify(x); } })()`);
    t.ok('finished: "All 3 tasks done" with Take me to the result and Continue, the columns put away', done[0] === 'All 3 tasks done' && done[1] === J(['Take me to the result', 'Continue']) && done[2] === true, J(done));
    const leadMsg = String(fs.readFileSync(new URL('../../../main/crews.js', import.meta.url), 'utf8').match(/tell me here in a few short lines what was made and changed[^)]*/) || '');   // the crew's message (a hand-over's comes first since step 15)
    t.ok('the lead sums up in its terminal, with no question about a page', /Do not make a summary page or ask about one/.test(leadMsg) && !/offer_choices/.test(leadMsg), leadMsg);
    t.ok('a "Make a summary page" tick, unticked', await p.ev(`(() => { const x = document.querySelector('#toolView .crewtick input'); return !!x && !x.checked; })()`));
    await p.ev(`(() => { document.querySelector('#toolView .crewtick input').checked = true; [...document.querySelectorAll('#toolView .crewdone button')].find((b) => b.textContent === 'Continue').click(); return 1; })()`); await t.sleep(600);
    t.ok('ticked, Continue asks the lead for the page (once) and goes back to what was open before', !!run().summaryAsked && await p.ev(`!state.toolId`), J(run().summaryAsked));
    const log = await p.ev(`window.api.activityList()`);
    t.ok('the activity log shows the proposal and claims as changes, check-ins and notes as reads', log.some((x) => x.tool === 'crew' && x.change) && log.some((x) => x.tool === 'task' && x.change && /claimed task 1/.test(x.what)) && log.some((x) => x.tool === 'task' && !x.change && /checked in/.test(x.what)));
    M1.end();
  } finally {
    A.end();
    await ui.closeAll().catch(() => {});
    await p.ev(`(() => { closeTool(); agentState.crewTab = null; return 1; })()`).catch(() => {});
    for (const id of [lead, ...members]) await p.ev(`closeSession(${id}); true`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => goHome()).then(() => true)`).catch(() => {});
  }
};
