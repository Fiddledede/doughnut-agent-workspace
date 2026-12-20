// The agents' programs (feature area, the maintainer 2026-11-14): Settings > Agents shows each agent's version and the
// newest, and Install or Update runs in a visible terminal tab after a confirmation that shows the exact command; nothing
// updates by itself, and the agents' own updaters are off in the app's tabs.
import path from 'node:path';
export const title = 'Agent programs';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, M = (f) => `process.mainModule.require(${J(path.resolve(f))})`;
  const v = JSON.parse(await t.main.ev(`(() => { const A = ${M('main/agent-programs.js')}; return JSON.stringify({ a: A.versionOf('codex-cli 0.169.0'), b: A.versionOf('2.1.325 (Claude Code)'), c: A.versionOf('opencode v2.2.7'), d: A.versionOf('nothing'), n1: A.newer('1.10.0', '1.9.9'), n2: A.newer('0.169.0', '0.169.0'), n3: A.newer('2.2.7', '2.3.0') }); })()`));
  t.ok('a version is read from what each agent prints, and compared by number (1.10 is newer than 1.9)', v.a === '0.169.0' && v.b === '2.1.325' && v.c === '2.2.7' && v.d === '' && v.n1 && !v.n2 && !v.n3, J(v));
  const fl = JSON.parse(await t.main.ev(`JSON.stringify(Object.fromEntries(${M('main/plugins.js')}.allAgents().map((a) => [a.id, ${M('main/agent-programs.js')}.longFlags(a)])))`));
  t.ok('after an update the app looks for the options it starts each agent with, leaving out -c settings', fl.opencode.includes('--standalone') && fl.opencode.includes('--auto') && fl.claude.includes('--permission-mode') && fl.codex.includes('--sandbox') && !fl.codex.some((x) => /check_for_update/.test(x)), J(fl));
  const prof = JSON.parse(await t.main.ev(`JSON.stringify(${M('main/plugins.js')}.allAgents().map((a) => ({ id: a.id, update: a.update, latest: a.latest, env: a.env, trust: a.trust })))`));
  const by = (id) => prof.find((x) => x.id === id) || {};
  t.ok('every agent says how to update it, and where npm has it, its package', by('claude').update === 'claude update' && by('codex').update === 'codex update' && by('antigravity').update === 'agy update' && /@opencode\/cli/.test(by('opencode').update) && by('codex').latest.npm === '@openai/codex' && by('opencode').latest.npm === '@opencode/cli' && by('claude').latest.npm === '@anthropic-ai/claude-code' && !by('antigravity').latest, J(prof.map((x) => [x.id, x.update, x.latest])));
  t.ok('their own updaters are off in the app\'s tabs (the maintainer, 2026-11-14)', by('claude').env.DISABLE_AUTOUPDATER === '1' && by('antigravity').env.AGY_CLI_DISABLE_AUTO_UPDATE === 'true' && /"update":"disable"/.test(by('opencode').env.OPENCODE_CONFIG_CONTENT) && Object.values(by('codex').trust).every((l) => /check_for_update_on_startup=false/.test(typeof l === 'string' ? l : l.flags)), J([by('claude').env, by('antigravity').env]));
  const bad = await t.main.ev(`${M('main/plugins.js')}.agentProblem({ id: 'kitbad', name: 'Kit', cmd: 'kit', update: 'kit update & del x' }, [])`);
  t.ok('a profile whose update command has characters the app will not run is refused', /update/.test(bad), bad);

  // ----- Settings > Agents -----
  const list = await p.ev('window.api.agentPrograms({})');
  t.ok('the background lists every agent with whether it is installed (the test kit never asks the internet)', Array.isArray(list) && ['claude', 'codex', 'antigravity', 'opencode'].every((id) => list.some((x) => x.id === id && typeof x.installed === 'boolean' && x.latest === '')), J(list.map((x) => [x.id, x.installed, x.version])));
  await p.ev(`openSettings('agents'); true`); await t.sleep(1200);
  const txt = await p.ev(`document.querySelector('#setdlg .agprogs') ? document.querySelector('#setdlg .agprogs').innerText : ''`);
  t.ok('Settings > Agents opens with each agent\'s program: its version or "Not installed", with one button, Check (no newer version known)', /Claude Code/.test(txt) && /Codex/.test(txt) && /OpenCode/.test(txt) && /(Version|Not installed)/.test(txt) && /Check/.test(txt) && !/Update…/.test(txt), txt);
  // Check (a regression test 2026-11-14): a spinner while it looks, then a ribbon, the button held until it goes
  await p.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .agprog')].find((x) => /Claude Code/.test(x.textContent)); [...r.querySelectorAll('button')].find((b) => b.textContent === 'Check').click(); return true; })()`);
  const during = await p.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .agprog')].find((x) => /Claude Code/.test(x.textContent)); return { spin: !!r.querySelector('.agpmark.spin'), off: [...r.querySelectorAll('button:not(.agpname)')].every((b) => b.disabled) }; })()`);
  await t.sleep(1500);
  const after = await p.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .agprog')].find((x) => /Claude Code/.test(x.textContent)); return { spin: !!r.querySelector('.agpmark.spin'), off: [...r.querySelectorAll('button:not(.agpname)')].every((b) => b.disabled), hint: [...document.querySelectorAll('.htoast .hmsg')].map((h) => h.textContent).join('|') }; })()`);
  t.ok('Check shows a spinner on its row, then a short ribbon, with the button held until it goes', during.spin && during.off && !after.spin && after.off && /Claude Code/.test(after.hint), J({ during, after }));
  // a newer version: "Update available" first on that agent's usage line, the same as Update
  const upd = await p.ev(`(() => { AGENT_UPDATES.codex = { id: 'codex', name: 'Codex', version: '0.169.0', latest: '0.170.0', newer: true, update: 'codex update' }; const r = usageRow({ id: 987654, agentId: 'codex' }); const b = r.querySelector('.uitems > *'); delete AGENT_UPDATES.codex; return b ? { cls: b.className, text: b.textContent, tip: b.title } : null; })()`);
  t.ok('a newer version puts "Update available" first on that agent\'s usage line with clear version wording', upd && upd.cls === 'uupd' && /Update available/.test(upd.text) && /Version 0\.170\.0 is available; you have 0\.169\.0/.test(upd.tip) && !/is out/.test(upd.tip), J(upd));
  // "Check all" above the list becomes "Update x" while x agents have a newer version (the maintainer, 2026-11-14)
  const topBtn = () => p.ev(`(() => { const b = document.querySelector('#setdlg .agpall button'); return b ? b.textContent : ''; })()`);
  const before = await topBtn();
  await p.ev(`(() => { for (const id of ['codex', 'opencode']) { const a = progList.find((x) => x.id === id); a.installed = true; a.update = a.update || 'kit update'; a.version = '1.0.0'; } noteUpdates([{ ...progList.find((x) => x.id === 'codex'), newer: true, latest: '9.9.9' }, { ...progList.find((x) => x.id === 'opencode'), newer: true, latest: '9.9.9' }]); return true; })()`);
  const afterBtn = await topBtn();
  t.ok('"Check all" above the list becomes "Update 2" when two agents have a newer version (from any check)', before === 'Check all' && afterBtn === 'Update 2', J([before, afterBtn]));
  // Update: a warning that the agent's tabs close (History keeps them), then a terminal tab that ends with 0 or 1
  await p.ev(`window.__kitStart = startSession; window.__kitActive = agentState.active; window.__kitConfirm = confirmBox; window.__kitRuns = []; window.__kitAsked = ''; confirmBox = (title, msg, ok) => { window.__kitAsked = title + '|' + msg + '|' + ok; return Promise.resolve(true); }; startSession = (title, cmd, aid) => { window.__kitRuns.push([title, cmd, aid]); agentState.active = -999; return Promise.resolve(); };   /* no real tab: the wait for it ends at once (a tab left open by an earlier group kept it waiting 15 minutes) */ true`);
  try {
    // a Codex tab with a saved conversation (a stand-in: no real terminal) is paused in its place, not closed (a regression test)
    await p.ev(`agentState.sessions.push({ id: 987001, key: 'kitpausekey', title: 'Kit pause', agentId: 'codex', conv: 'kit-conv-1', pid: '', term: { dispose() {} }, box: document.createElement('div'), exited: false }), true`);
    await p.ev(`runAgentProgram({ id: 'codex', name: 'Codex', update: 'codex update', install: 'npm install -g @openai/codex' }, 'update').then(() => true)`);
    const asked1 = await p.ev('window.__kitAsked');
    const paused = await p.ev(`(() => { const z = agentState.sessions.find((x) => x.key === 'kitpausekey'); const r = z ? { asleep: !!z.asleep, conv: z.conv } : null; agentState.sessions = agentState.sessions.filter((x) => x.key !== 'kitpausekey'); saveSessions(); return r; })()`);
    t.ok('an update pauses a tab with a saved conversation in its place (and, as this update did not finish, leaves it paused to Resume)', paused && paused.asleep && paused.conv === 'kit-conv-1', J(paused));
    await p.ev(`delete PROG.codex; runAgentProgram({ id: 'antigravity', name: 'Antigravity', update: 'agy update', install: 'irm https://antigravity.google/cli/install.ps1 | iex' }, 'install').then(() => true)`);
    const runs = await p.ev('window.__kitRuns');
    t.ok('Update says its tabs stop while it updates, with OK and Cancel', /^Update Codex\?\|Codex's tabs stop while it updates, then start again with their conversations/.test(asked1) && /\|OK$/.test(asked1), asked1);
    t.ok('…then runs in a tab of its own through cmd\'s "call" (so it is not taken for the agent), ending with 0 or 1 so the app knows how it went', runs[0] && runs[0][0] === 'Update Codex' && runs[0][1] === 'call codex update && exit 0 || exit 1' && runs[0][2] === 'custom', J(runs));
    t.ok('an installer with a pipe runs in PowerShell', runs[1] && runs[1][1] === 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://antigravity.google/cli/install.ps1 | iex" && exit 0 || exit 1', J(runs[1]));
    // Update 2: one question naming both, then each in turn
    await p.ev(`window.__kitRuns = []; Object.keys(PROG).forEach((k) => delete PROG[k]); for (const id of ['codex', 'opencode']) Object.assign(progList.find((x) => x.id === id), { installed: true, newer: true, latest: '9.9.9' }); updateAllPrograms().then(() => true)`);
    const runsAll = await p.ev('window.__kitRuns'), askedAll = await p.ev('window.__kitAsked');
    t.ok('"Update 2" asks once, naming both agents and that their tabs pause, then updates each in turn', /^Update 2 agents\?\|Codex and OpenCode\.\n\nTheir tabs stop while they update, then start again/.test(askedAll) && runsAll.length === 2 && runsAll[0][0] === 'Update Codex' && runsAll[1][0] === 'Update OpenCode', askedAll + J(runsAll));
  } finally { await p.ev(`startSession = window.__kitStart; confirmBox = window.__kitConfirm; agentState.active = window.__kitActive; $('#setdlg').close(); true`); }
};
