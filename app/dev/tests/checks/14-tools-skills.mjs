// Agent tools (MCP servers) and skills, as the Tools tab drives them: adding, switching, choosing agents, testing,
// removing; anything put into an agent's config or skills folder from outside is taken out at once and held until
// approved; Claude Code's "use this server?" answer; the approved programs list.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Agent tools and skills';
export const needsApp = true;
export default async (t) => {
  const { page: p, main, ui } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const AF = path.join(t.ROOT, 'Agent files'), cfg = (f) => { try { return JSON.parse(fs.readFileSync(path.join(AF, f), 'utf8')).mcpServers || {}; } catch { return {}; } };
  const CL = '.mcp.json', AG = path.join('.agents', 'mcp_config.json');
  const bin = path.join(t.RUN, 'fakebin'); fs.mkdirSync(bin, { recursive: true });
  const prog = path.join(bin, 'kit-tool.cmd'); fs.writeFileSync(prog, '@echo off\r\n');
  const waitFor = async (fn, ms = 6000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };

  let r = await api(`syncTools()`);
  t.ok('a fresh workspace starts with only the app\'s own MCP server', r.tools.length === 1 && r.tools[0].builtin && r.tools[0].name === 'doughnut' && r.tools[0].on, J(r.tools.map((x) => x.name)));
  r = await api(`toolSave(${J({ name: 'Kit Tool!', label: 'Kit tool', command: prog, args: ['--serve'], env: { KIT_VAR: '1', 'bad key': 'x' }, info: 'javascript:alert(1)' })})`);
  const kt = r.tools.find((x) => x.name === 'kit-tool');
  t.ok('tool-save: name tidied, bad env names and non-web info links dropped', kt && kt.on && kt.found && !('bad key' in kt.env) && kt.env.KIT_VAR === '1' && kt.info === '', J(kt));
  t.ok('a new tool is given to Claude Code only, written into its .mcp.json', cfg(CL)['kit-tool'] && cfg(CL)['kit-tool'].command === prog && !cfg(AG)['kit-tool']);
  t.ok('a new tool with a name already in use is refused (it would overwrite that tool)', /already exists/.test(await api(`toolSave(${J({ name: 'kit-tool', command: prog })}).then(() => 'saved', (e) => e.message)`)));
  r = await api(`toolSave(${J({ name: 'blender', label: 'Blender MCP', command: prog, args: ['-c', 'from blmcp import main; main()'] })})`);
  t.ok('adding Blender MCP manually creates one entry, with no unused default beside it', r.tools.filter((x) => x.name === 'blender' || x.label === 'Blender MCP').length === 1 && r.tools.find((x) => x.name === 'blender').found, J(r.tools.filter((x) => x.name === 'blender' || x.label === 'Blender MCP')));
  await api(`toolRemove('blender')`);
  await api(`toolAgents('mcp', 'kit-tool', ['claude', 'antigravity'])`);
  t.ok('tool-agents: ticking Antigravity writes its config too', !!cfg(AG)['kit-tool'] && cfg(AG)['kit-tool'].type === undefined);
  await api(`toolSwitch('kit-tool', false)`);
  t.ok('tool-switch off: taken out of both configs', !cfg(CL)['kit-tool'] && !cfg(AG)['kit-tool']);
  await api(`toolsSwitchMany([{ kind: 'mcp', name: 'kit-tool', on: true }])`);
  t.ok('tools-switch-many: back on', !!cfg(CL)['kit-tool'] && !!cfg(AG)['kit-tool']);
  t.ok('tool-test: the program is there', /program is there/.test((await api(`toolTest('kit-tool')`)).msg));
  t.ok('tool-test: the app\'s own server is listening', /listening/.test((await api(`toolTest('doughnut')`)).msg));
  await main.ev(`__kit.picks.push(${J(prog)}); 1`);
  t.ok('tool-browse returns the chosen program', (await api(`toolBrowse()`)) === prog);

  // changes from outside the app
  await ui.drain(800);
  const outside = { ...JSON.parse(fs.readFileSync(path.join(AF, CL), 'utf8')) };
  outside.mcpServers.sneaky = { type: 'stdio', command: prog, args: ['--sneak'], env: {} };
  outside.mcpServers['kit-tool'] = { ...outside.mcpServers['kit-tool'], args: ['--changed'] };
  fs.writeFileSync(path.join(AF, CL), JSON.stringify(outside, null, 2));
  t.ok('a server added to .mcp.json from outside is taken out at once', await waitFor(() => !cfg(CL).sneaky), J(Object.keys(cfg(CL))));
  t.ok('and a managed one changed from outside is put back', await waitFor(() => J(cfg(CL)['kit-tool']?.args) === '["--serve"]'), J(cfg(CL)['kit-tool']));
  t.ok('the person is asked about the new one in a pop-up', await ui.waitFor('sneaky', 6000), await ui.dlg());
  await ui.closeAll();
  r = await api(`syncTools()`);
  t.ok('it waits in the pending list, with which agent it was for', r.pending.some((x) => x.id === 'claude:sneaky' && x.targetLabel === 'Claude Code'), J(r.pending.map((x) => x.id)));
  await api(`toolApprove('claude:sneaky')`);
  t.ok('tool-approve: on the list and back in .mcp.json', !!cfg(CL).sneaky && (await api(`syncTools()`)).tools.some((x) => x.name === 'sneaky' && x.on));
  const ag = JSON.parse(fs.readFileSync(path.join(AF, AG), 'utf8')); ag.mcpServers.other = { command: prog, args: [], env: {} };
  fs.writeFileSync(path.join(AF, AG), JSON.stringify(ag, null, 2));
  await waitFor(() => !cfg(AG).other); await ui.drain(1500);
  t.ok('Antigravity\'s file is watched the same way', !cfg(AG).other && (await api(`syncTools()`)).pending.some((x) => x.id === 'antigravity:other'));
  await api(`toolReject('antigravity:other')`);
  t.ok('tool-reject: gone from the pending list, not added', !(await api(`syncTools()`)).pending.length && !cfg(AG).other);
  await api(`toolRemove('sneaky')`); await api(`toolRemove('kit-tool')`);
  r = await api(`syncTools()`);
  t.ok('tool-remove: gone from the list and the configs, and not asked about as a new tool (a bug until 2026-10-28)', !r.tools.some((x) => ['sneaky', 'kit-tool'].includes(x.name)) && !cfg(CL)['kit-tool'] && !cfg(AG)['kit-tool'] && !r.pending.length, J(r.pending.map((x) => x.id)));
  t.ok('only the app\'s own server is protected from removal', (await api(`toolRemove('doughnut')`)).error === 'Not found' && (await api(`syncTools()`)).tools.some((x) => x.builtin) && !(await api(`syncTools()`)).tools.some((x) => x.name === 'blender'));

  // In-app agents can manage MCP entries, but every add/edit is approved separately, even on Auto.
  const sid = 9907, sess = path.join(t.RUN, `session-${sid}.txt`); fs.writeFileSync(sess, 'Project: Sample Project\n');
  await main.ev(`(() => { const T = process.mainModule.require(${J(path.join(t.APP || process.cwd(), 'main', 'terminals.js'))}); T.ptys.set(${sid}, { agentId: 'claude', agentName: 'Claude Code', toolsPid: 'sample-project', notices: true }); return true; })()`);
  await p.ev(`agentState.sessions.push({ id: ${sid}, agentId: 'claude', title: 'MCP manager test', trust: 'auto', key: 'kit-mcp-manager' }); true`);
  const manager = t.agent(sess);
  try {
    const listed = await manager.call('manage_mcp_server', { action: 'list' });
    t.ok('manage_mcp_server lists names and scope without exposing command, arguments or environment values', (await manager.tools()).includes('manage_mcp_server') && !listed.error && listed.text.includes('doughnut') && !listed.text.includes('doughnut-mcp.js') && !listed.text.includes('KIT_VAR'), listed.text.slice(0, 300));
    const adding = manager.call('manage_mcp_server', { action: 'add', name: 'agent-kit', label: 'Agent kit', command: prog, args: ['--agent'], about: 'Added by the test kit.' });
    const addShown = await ui.waitDlg('Add Agent kit'), addText = await ui.dlg();
    t.ok('an Auto agent must get a separate approval showing the exact program and arguments', addShown && addText.includes(prog) && addText.includes('["--agent"]') && !addText.includes('Allow for this session'), addText.slice(0, 500));
    t.ok('the server is not saved before approval and restart is offered for this agent tab', !(await api(`syncTools()`)).tools.some((x) => x.name === 'agent-kit') && await p.ev(`!!$('#dlg .askchk input')?.checked`));
    await ui.press('Add server'); let managed = await adding;
    let agentTool = (await api(`syncTools()`)).tools.find((x) => x.name === 'agent-kit');
    t.ok('approval adds it for just this agent and project, enabled for the next session', !managed.error && agentTool && agentTool.on && J(agentTool.agents) === '["claude"]' && J(agentTool.projects) === '["sample-project"]' && /restart your tab/.test(managed.text), J({ agentTool, reply: managed.text }));

    const staleEdit = manager.call('manage_mcp_server', { action: 'edit', name: 'agent-kit', args: ['--stale'] });
    const editShown = await ui.waitDlg('Change Agent kit'), editText = await ui.dlg();
    agentTool = (await api(`syncTools()`)).tools.find((x) => x.name === 'agent-kit');
    await p.ev(`window.api.toolSave(${J({ ...agentTool, args: ['--person'] })}, 'agent-kit')`);
    await ui.press('Save changes'); const staleReply = await staleEdit;
    t.ok('an edit approved after the person changed the same server is refused instead of overwriting their change', editShown && editText.includes('Current settings') && staleReply.error && /changed while you were deciding/.test(staleReply.text) && J((await api(`syncTools()`)).tools.find((x) => x.name === 'agent-kit').args) === '["--person"]', staleReply.text);

    const editing = manager.call('manage_mcp_server', { action: 'edit', name: 'agent-kit', label: 'Agent kit revised', args: ['--updated'], about: 'Updated by the test kit.' });
    const editShown2 = await ui.waitDlg('Change Agent kit'), editText2 = await ui.dlg();
    t.ok('an edit shows both the current and proposed settings and still requires approval', editShown2 && editText2.includes('Current settings') && editText2.includes('Proposed settings') && editText2.includes('["--person"]') && editText2.includes('["--updated"]'));
    await ui.press('Save changes'); managed = await editing;
    agentTool = (await api(`syncTools()`)).tools.find((x) => x.name === 'agent-kit');
    t.ok('approved edits save and preserve the existing agent and project assignments', !managed.error && agentTool.label === 'Agent kit revised' && J(agentTool.args) === '["--updated"]' && J(agentTool.agents) === '["claude"]' && J(agentTool.projects) === '["sample-project"]', J(agentTool));
    const secrets = await manager.call('manage_mcp_server', { action: 'edit', name: 'agent-kit', env: { API_KEY: 'TEST_ONLY' } });
    t.ok('environment values are refused without opening an approval dialog', secrets.error && /Environment variables are not accepted/.test(secrets.text) && !(await ui.dlg()), secrets.text);
    await api(`toolRemove('agent-kit')`);
  } finally {
    manager.end(); await ui.closeAll();
    await p.ev(`agentState.sessions = agentState.sessions.filter((x) => x.id !== ${sid}); true`);
    await main.ev(`process.mainModule.require(${J(path.join(t.APP || process.cwd(), 'main', 'terminals.js'))}).ptys.delete(${sid}); true`);
    try { fs.unlinkSync(sess); } catch { /* already removed */ }
  }

  // Claude Code's answer to "use this server?"
  const local = path.join(AF, '.claude', 'settings.local.json');
  const before = fs.existsSync(local) ? fs.readFileSync(local, 'utf8') : null;
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, J({ enableAllProjectMcpServers: false, disabledMcpjsonServers: ['doughnut'] }));
  t.ok('a "no" to the app\'s own server in Claude Code is noticed', await waitFor(async () => (await api(`syncTools()`)).tools.find((x) => x.builtin).claudeChoice === 'off'));
  t.ok('and the person is told in a pop-up', await ui.waitFor("won't use", 6000), await ui.dlg());
  await ui.closeAll();
  await api(`claudeAskAgain('doughnut')`);
  const after = JSON.parse(fs.readFileSync(local, 'utf8'));
  t.ok('claude-ask-again takes it off the "no" list only (never adds a "yes")', !after.disabledMcpjsonServers && !after.enabledMcpjsonServers && after.enableAllProjectMcpServers === false, J(after));
  if (before === null) fs.unlinkSync(local); else fs.writeFileSync(local, before);
  await ui.drain(1000);

  // skills
  const SK = path.join(t.ROOT, 'Skills'), CC = path.join(AF, '.claude', 'skills'), AGS = path.join(AF, '.agents', 'skills');
  const sa = (await api(`syncTools()`)).skillAgents;
  t.ok('one skills tick box per folder: Codex shares Antigravity\'s (its own box would undo the other one)', !sa.some((x) => x.id === 'codex') && /Codex/.test((sa.find((x) => x.id === 'antigravity') || {}).label || ''), J(sa));
  r = await api(`skillCreate('Kit Skill', 'Use when testing the kit')`);
  t.ok('skill-create: approved copy in Skills, copied for Claude Code and for Antigravity and Codex', fs.existsSync(path.join(SK, 'kit-skill', 'SKILL.md')) && fs.existsSync(path.join(CC, 'kit-skill', 'SKILL.md')) && fs.existsSync(path.join(AGS, 'kit-skill', 'SKILL.md')));
  t.ok('a bad skill name is refused plainly', /lower-case/.test(await api(`skillCreate('!!', '').then(() => 'made', (e) => e.message)`)));
  await api(`skillSave('kit-skill', '---\\nname: kit-skill\\ndescription: Changed\\n---\\nNew steps')`);
  t.ok('skill-save: every copy follows', fs.readFileSync(path.join(CC, 'kit-skill', 'SKILL.md'), 'utf8').includes('New steps') && fs.readFileSync(path.join(AGS, 'kit-skill', 'SKILL.md'), 'utf8').includes('New steps'));
  t.ok('the description is read from the skill', (await api(`syncTools()`)).skills.find((x) => x.name === 'kit-skill').description === 'Changed');
  await api(`toolAgents('skill', 'kit-skill', ['claude'])`);
  t.ok('tool-agents for a skill: unticked agents lose their copy', fs.existsSync(path.join(CC, 'kit-skill')) && !fs.existsSync(path.join(AGS, 'kit-skill')));
  await api(`skillSwitch('kit-skill', false)`);
  t.ok('skill-switch off: no copies left, the approved one kept', !fs.existsSync(path.join(CC, 'kit-skill')) && fs.existsSync(path.join(SK, 'kit-skill')));
  await api(`skillSwitch('kit-skill', true)`); await api(`toolAgents('skill', 'kit-skill', ['claude', 'antigravity'])`);
  await t.sleep(1800);   // past the app's own quiet moment after writing copies
  await ui.drain(500);
  fs.writeFileSync(path.join(CC, 'kit-skill', 'SKILL.md'), 'changed from outside');
  t.ok('a skill changed from outside: the approved version is put back for agents', await waitFor(() => fs.readFileSync(path.join(CC, 'kit-skill', 'SKILL.md'), 'utf8').includes('New steps')));
  t.ok('and the change is held for review', (await api(`syncTools()`)).skillPending.some((x) => x.name === 'kit-skill' && x.kind === 'changed' && x.newText === 'changed from outside'));
  await ui.drain(1500);
  await api(`skillReject('kit-skill')`);
  t.ok('skill-reject (Undo change): the held copy goes, the approved one stays', !(await api(`syncTools()`)).skillPending.length && fs.readFileSync(path.join(SK, 'kit-skill', 'SKILL.md'), 'utf8').includes('New steps'));
  fs.mkdirSync(path.join(AGS, 'agent-made'), { recursive: true }); fs.writeFileSync(path.join(AGS, 'agent-made', 'SKILL.md'), '---\nname: agent-made\ndescription: From an agent\n---\nSteps');
  t.ok('a new skill folder from outside is moved out of reach and held', await waitFor(() => !fs.existsSync(path.join(AGS, 'agent-made'))) && (await api(`syncTools()`)).skillPending.some((x) => x.name === 'agent-made' && x.kind === 'new'));
  await ui.drain(1500);
  await api(`skillApprove('agent-made')`);
  t.ok('skill-approve: on the list and copied for agents', (await api(`syncTools()`)).skills.some((x) => x.name === 'agent-made' && x.on) && fs.existsSync(path.join(CC, 'agent-made', 'SKILL.md')));
  t.ok('skill-folder opens the approved copy\'s folder', (await api(`skillFolder('agent-made')`)) === '' && JSON.parse(await main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'openPath' && o[1].endsWith('agent-made')));
  await api(`skillRemove('agent-made')`); await api(`skillRemove('kit-skill')`);
  t.ok('skill-remove: gone from the list, every copy and the Skills folder', !(await api(`syncTools()`)).skills.length && !fs.existsSync(path.join(SK, 'kit-skill')) && !fs.existsSync(path.join(CC, 'agent-made')));
  await ui.drain(1000);

  // looking again after the app's own writes must settle, never loop: count tools-changed messages while nothing happens
  await t.sleep(3500);
  await p.ev(`window.__kitTC = 0; if (!window.__kitTCon) { window.__kitTCon = 1; window.api.onToolsChanged(() => { window.__kitTC++; }); } true`);
  await api(`skillCreate('quiet-check', 'x')`); await t.sleep(5000);
  const n1 = await p.ev('window.__kitTC'); await t.sleep(4000); const n2 = await p.ev('window.__kitTC');
  t.ok('after a change the app settles: no endless re-checking of its own writes', n2 === n1 && n1 <= 3, `${n1} messages in the first 5 s, ${n2 - n1} in the next 4 s`);
  await api(`skillRemove('quiet-check')`); await ui.drain(1000);

  // the approved programs list
  const exe = path.join(bin, 'Fakeprogram.exe'); fs.writeFileSync(exe, 'not really a program');
  await main.ev(`__kit.picks.push(${J(exe)}); 1`);
  t.ok('pick-program names the chosen program', J(await api(`pickProgram()`)) === J({ name: 'Fakeprogram', path: exe }));
  t.ok('launch-program: a program not on the list is refused', /not on your approved programs/.test((await api(`launchProgram('Nothing')`)).msg));
  const s = await p.ev('JSON.stringify(state.settings)');
  await api(`saveSettings(${J({ ...JSON.parse(s), programs: [{ name: 'Fakeprogram', path: exe }], perm: { ...(JSON.parse(s).perm || {}), openPrograms: false } })})`);
  await main.ev(`__kit.answers.push(1); 1`);   // the "Open program?" question: Cancel
  t.ok('launch-program on the list but not allowed to open by itself: asks first, Cancel stops it', (await api(`launchProgram('fakeprogram')`)).msg === 'Cancelled' && JSON.parse(await main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'message' && /Fakeprogram/.test(o[1])));
  await api(`saveSettings(${s})`);
};
