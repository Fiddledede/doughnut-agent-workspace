// Tools per project (feature area, the maintainer 2026-10-23): a server can be limited to some projects; a tab gets the set for the
// project it starts in. Claude Code gets a file of its own per session (--mcp-config, --strict-mcp-config), Codex its start
// command, OpenCode its settings variable; Antigravity reads one list for the whole workspace and keeps every server.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
export const title = 'Tools per project';
export const needsApp = true;
const FAKE = (name) => ['@echo off', `> "%~dp0${name}.out" echo ARGS=%*`, `>> "%~dp0${name}.out" echo OPENCODE_CONFIG_CONTENT=%OPENCODE_CONFIG_CONTENT%`, `>> "%~dp0${name}.out" echo CWD=%CD%`, ''].join('\r\n');
export default async (t) => {
  const { page: p, main } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const AF = path.join(t.ROOT, 'Agent files'), bin = path.join(t.RUN, 'fakebin'); fs.mkdirSync(bin, { recursive: true });
  const waitFor = async (fn, ms = 10000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const prog = path.join(bin, 'proj-tool.cmd'); fs.writeFileSync(prog, '@echo off\r\n');
  await api(`toolSave(${J({ name: 'proj-kit', label: 'Project kit', command: prog })})`);
  await api(`toolAgents('mcp', 'proj-kit', ['claude', 'codex', 'antigravity', 'opencode'])`);
  const one = async () => (await api(`syncTools()`)).tools.find((x) => x.name === 'proj-kit');
  const servers = (pid) => main.ev(`Object.keys(process.mainModule.require('./main/tools').sessionServers('claude', ${J(pid)}, 'claude'))`);

  t.ok('a server is for every project to begin with', !('projects' in (await one())) && (await servers('sample-project')).includes('proj-kit'));
  await api(`toolProjects('proj-kit', ['second-project', 'no-such-project'])`);
  t.ok('tool-projects: only the chosen projects, ones that do not exist dropped', J((await one()).projects) === '["second-project"]', J((await one()).projects));
  t.ok('a session in another project does not get it; the app\'s own server is in every project', !(await servers('sample-project')).includes('proj-kit') && (await servers('sample-project')).includes('doughnut'));
  t.ok('a session in a chosen project, or with no project, gets it', (await servers('second-project')).includes('proj-kit') && (await servers(null)).includes('proj-kit'));
  const agy = JSON.parse(fs.readFileSync(path.join(AF, '.agents', 'mcp_config.json'), 'utf8')).mcpServers;
  t.ok('Antigravity\'s one workspace list keeps it', !!agy['proj-kit']);

  // real starts, through stand-ins
  const start = async (aid, pid) => {
    const cmd = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === ${J(aid)}); return { cmd: a.cmd, line: agentCommand(a, 'ask', {}) }; })()`);
    const out = path.join(bin, cmd.cmd + '.out'); fs.rmSync(out, { force: true }); fs.writeFileSync(path.join(bin, cmd.cmd + '.cmd'), FAKE(cmd.cmd));
    const r = await api(`ptyCreate(${J({ cols: 100, rows: 30, pid, command: `"${path.join(bin, cmd.cmd + '.cmd')}"` + cmd.line.slice(cmd.cmd.length), agentId: aid, trust: 'ask' })})`);
    await waitFor(() => fs.existsSync(out) && fs.readFileSync(out, 'utf8').includes('CWD='));
    return { id: r.id, text: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '(never ran)' };
  };
  const sessMcp = (id) => path.join(AF, 'Sessions', `session-${id}.mcp.json`);
  const readMcp = (id) => { try { return Object.keys(JSON.parse(fs.readFileSync(sessMcp(id), 'utf8')).mcpServers); } catch { return null; } };
  const kill = (id) => p.ev(`window.api.ptyKill(${id}); true`);
  let s = await start('claude', 'sample-project');
  t.ok('Claude Code is given its own file for the session, and only that list', s.text.includes(`--mcp-config "${sessMcp(s.id)}" --strict-mcp-config`), s.text);
  t.ok('the file has the project\'s servers only', J(readMcp(s.id)) === '["doughnut"]', J(readMcp(s.id)));
  await kill(s.id); await t.sleep(600);
  t.ok('and it goes when the tab closes', !fs.existsSync(sessMcp(s.id)));
  s = await start('claude', 'second-project');
  t.ok('a tab started in a chosen project gets the server', (readMcp(s.id) || []).includes('proj-kit'), J(readMcp(s.id)));
  await kill(s.id);
  s = await start('codex', 'sample-project');
  const s2 = await start('codex', 'second-project');
  t.ok('Codex: left off the start command in another project, there in a chosen one', !s.text.includes('mcp_servers.proj-kit') && s2.text.includes('mcp_servers.proj-kit') && s.text.includes('mcp_servers.doughnut'), s.text + '\n' + s2.text);
  await kill(s.id); await kill(s2.id);
  s = await start('opencode', 'sample-project');
  t.ok('OpenCode: left out of its settings in another project', /OPENCODE_CONFIG_CONTENT=.*doughnut/.test(s.text) && !s.text.includes('proj-kit'), s.text);
  await kill(s.id);

  // the maintainer's concern (2026-10-28): a project should not go without a server it needs. The tab's session file lists what it did
  // not get, and the agent can ask for one (ask_for_tool): always a pop-up, then switched on for the tab's project.
  const { ui } = t, sessTxt = (id) => fs.readFileSync(path.join(AF, 'Sessions', `session-${id}.txt`), 'utf8');
  s = await start('claude', 'sample-project');
  t.ok('the session file lists the servers this tab did not get, and how to ask for one', /installed but off[\s\S]*Project kit \("proj-kit"\)/.test(sessTxt(s.id)) && /ask_for_tool/.test(sessTxt(s.id)), sessTxt(s.id));
  // agents never opened the session file on their own (a regression test 2026-10-28), so the app's own server says it in its greeting
  const hello = await new Promise((resolve) => {
    const cfg = JSON.parse(fs.readFileSync(path.join(AF, '.mcp.json'), 'utf8')).mcpServers.doughnut;
    const c = spawn(cfg.command, cfg.args, { env: { ...process.env, ...cfg.env, DOUGHNUT_SESSION: path.join(AF, 'Sessions', `session-${s.id}.txt`) } });
    let buf = ''; const done = (v) => { c.kill(); resolve(v); }; setTimeout(() => done(''), 8000);
    c.stdout.on('data', (d) => { buf += d; const i = buf.indexOf('\n'); if (i >= 0) { try { done(JSON.parse(buf.slice(0, i)).result.instructions || ''); } catch { done(''); } } });
    c.stdin.write(J({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
  });
  t.ok('the app\'s own server names them in its greeting, which agents read at the start', /installed but off[\s\S]*ask_for_tool[\s\S]*Project kit \("proj-kit"\)/.test(hello), hello);
  const ag = t.agent(path.join(AF, 'Sessions', `session-${s.id}.txt`));
  try {
    let r = await ag.call('ask_for_tool', { server: 'nope', why: 'x' });
    t.ok('an unknown server: told which are installed', r.error && /Project kit \("proj-kit"\)/.test(r.text), r.text);
    // the maintainer's crew test 2026-11-14: Codex asked for the app's own server and was told it did not exist
    r = await ag.call('ask_for_tool', { server: 'doughnut', why: 'x' });
    t.ok('asking for the app\'s own server says its tools are already yours, to use directly', !r.error && /already yours/.test(r.text) && /write_page/.test(r.text), r.text);
    let pend = ag.call('ask_for_tool', { server: 'Project kit', why: 'To test the kit.' });
    t.ok('asking always shows a pop-up, with the reason', await ui.waitDlg('asks for Project kit', 6000) && /To test the kit/.test(await ui.dlg()), await ui.dlg());
    await ui.press('Not now'); r = await pend;
    t.ok('"Not now": the agent is told no, nothing changes', r.error && /said no/.test(r.text) && J((await one()).projects) === '["second-project"]', r.text);
    pend = ag.call('ask_for_tool', { server: 'proj-kit', why: 'To test the kit.' });
    await ui.waitDlg('asks for Project kit', 6000); await ui.press('Switch it on'); r = await pend;
    t.ok('"Switch it on": added for the tab\'s project, and the agent is told to stop so the tab can restart', !r.error && /switched on Project kit for Sample Project/.test(r.text) && /restarts/.test(r.text) && J((await one()).projects) === '["second-project","sample-project"]', r.text);
    r = await ag.call('ask_for_tool', { server: 'proj-kit', why: 'again' });
    t.ok('asking for one it already has: told to restart the tab instead', r.error && /already on/.test(r.text), r.text);
    await api(`toolSwitch('proj-kit', false)`); await api(`toolProjects('proj-kit', null)`);
    pend = ag.call('ask_for_tool', { server: 'proj-kit', why: 'off everywhere' });
    await ui.waitDlg('asks for Project kit', 6000); await ui.press('Switch it on'); r = await pend; const o = await one();
    t.ok('a server that was off goes on for this project only', !r.error && o.on && J(o.projects) === '["sample-project"]', J(o));
  } finally { ag.end(); await kill(s.id); }
  r0: {
    // the restart: a real tab (through the screen) restarts with its conversation when the agent finishes
    const line = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === 'claude'); return agentCommand(a, 'ask', { conv: '33333333-2222-4333-8444-555555555555' }); })()`);
    fs.writeFileSync(path.join(bin, 'claude.cmd'), FAKE('claude'));
    await p.ev(`startSession('Kit restart', ${J(`"${path.join(bin, 'claude.cmd')}"` + line.slice('claude'.length))}, 'claude', 'sample-project', 'ask', { conv: '33333333-2222-4333-8444-555555555555' })`);
    const before = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.title === 'Kit restart'); return { id: s.id, key: s.key }; })()`);
    await api(`toolSwitch('proj-kit', false)`); await api(`toolProjects('proj-kit', null)`);
    const ag2 = t.agent(path.join(AF, 'Sessions', `session-${before.id}.txt`));
    const pend2 = ag2.call('ask_for_tool', { server: 'proj-kit', why: 'restart test' });
    t.ok('from a real tab of an agent that says when it has finished, the pop-up offers the restart, ticked', await ui.waitDlg('asks for Project kit', 6000) && await p.ev(`!!$('#dlg .askchk input')?.checked`), await ui.dlg());
    await ui.press('Switch it on'); const r2 = await pend2; ag2.end();
    t.ok('and the agent is told the app restarts the tab when it finishes', /as soon as you finish this reply/.test(r2.text), r2.text);
    await main.ev(`process.mainModule.require('./main/util').toWin('agent-state', ${before.id}, { state: 'finished' })`);
    const after = await waitFor(() => p.ev(`(() => { const s = agentState.sessions.find((x) => x.key === ${J(before.key)}); return !!s && s.id !== ${before.id} && !s.asleep; })()`));
    t.ok('"finished" after a yes restarts the tab in its place, same tab, a fresh start', after, J(before));
    t.ok('the tab menu offers Restart (keeps the conversation)', await p.ev(`typeof restartSession === 'function'`));
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.key === ${J(before.key)}); if (s) closeSession(s.id); return 1; })()`);
    break r0;
  }

  // on screen
  await p.ev(`(state.leftTab = 'tools', state.pid = 'sample-project', renderLeft(), openTool('proj-kit'), 1)`);
  await api(`toolSwitch('proj-kit', true)`); await api(`toolProjects('proj-kit', ['second-project'])`); await p.ev(`(async () => { applyTools(await window.api.syncTools()); openTool('proj-kit'); })()`);
  t.ok('the Tools tab says it is not for the open project', await p.ev(`[...document.querySelectorAll('.tn')].some((b) => /Project kit/.test(b.textContent) && /not here/.test(b.textContent))`));
  t.ok('its entry has a Projects row with the choice', await p.ev(`/Every project, new ones too/.test($('#toolView').innerText) && /Second Project/.test($('#toolView').innerText)`));
  await api(`toolProjects('proj-kit', null)`);
  t.ok('null: every project again', !('projects' in (await one())) && (await servers('sample-project')).includes('proj-kit'));
  await api(`toolRemove('proj-kit')`); await p.ev(`(closeTool(), 1)`);
};
