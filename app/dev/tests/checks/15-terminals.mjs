// Terminals and agent sessions as the background process starts them. A real PowerShell for the plain terminal; for the
// agents, small stand-in programs (fakebin/<cmd>.cmd) that only write down what they were given, called by their full
// path so a real agent can never start. What each agent received (its command line, session file, tools and settings
// in the environment) is compared with golden/agent-launches.txt.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Terminals and agent sessions';
export const needsApp = true;
const FAKE = (name) => [
  '@echo off',
  `> "%~dp0${name}.out" echo ARGS=%*`,
  `>> "%~dp0${name}.out" echo SESSION=%DOUGHNUT_SESSION%`,
  `>> "%~dp0${name}.out" echo OPENCODE_PERMISSION=%OPENCODE_PERMISSION%`,
  `>> "%~dp0${name}.out" echo OPENCODE_DISABLE_CLAUDE_CODE=%OPENCODE_DISABLE_CLAUDE_CODE%`,
  `>> "%~dp0${name}.out" echo XDG_DATA_HOME=%XDG_DATA_HOME%`,
  `>> "%~dp0${name}.out" echo OPENCODE_CONFIG_CONTENT=%OPENCODE_CONFIG_CONTENT%`,
  `if defined CLAUDECODE (>> "%~dp0${name}.out" echo CLAUDECODE=passed on) else (>> "%~dp0${name}.out" echo CLAUDECODE=removed)`,
  `if defined NO_COLOR (>> "%~dp0${name}.out" echo NO_COLOR=passed on) else (>> "%~dp0${name}.out" echo NO_COLOR=removed)`,
  `>> "%~dp0${name}.out" echo CWD=%CD%`, ''].join('\r\n');
export default async (t) => {
  const { page: p } = t, api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const AF = path.join(t.ROOT, 'Agent files'), sess = (id) => path.join(AF, 'Sessions', `session-${id}.txt`);
  const bin = path.join(t.RUN, 'fakebin'); fs.mkdirSync(bin, { recursive: true });
  await p.ev(`window.__kitPty = {}; window.__kitExit = {}; if (!window.__kitPtyOn) { window.__kitPtyOn = 1; window.api.onPtyData((id, d) => { window.__kitPty[id] = (window.__kitPty[id] || '') + d; }); window.api.onPtyExit((id, c) => { window.__kitExit[id] = c; }); } true`);
  const waitFor = async (fn, ms = 10000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };

  // the plain terminal
  const sh = await api(`ptyCreate({ cols: 100, rows: 30, pid: 'sample-project' })`);
  t.ok('pty-create: a PowerShell terminal starts in Agent files', sh.id > 0 && sh.cwd === AF && sh.project === 'Sample Project', J(sh));
  t.ok('its session file names the project and its folder', /^Project: Sample Project\r?\nFolder: \.\.\/Project files\/sample-project/.test(fs.readFileSync(sess(sh.id), 'utf8')));
  // Wait for the initial PowerShell prompt before typing on a cold Windows runner.
  await waitFor(() => p.ev(`(window.__kitPty[${sh.id}] || '').includes('Agent files>')`));
  await p.ev(`window.api.ptyWrite(${sh.id}, 'echo ("kit-" + (40 + 2))\\r'); true`);
  t.ok('pty-write and pty-data: a typed command runs and its answer comes back', await waitFor(() => p.ev(`(window.__kitPty[${sh.id}] || '').includes('kit-42')`)), (await p.ev(`(window.__kitPty[${sh.id}] || '').slice(-300)`)));
  await p.ev(`window.api.ptyResize(${sh.id}, 120, 40); true`);
  await p.ev(`window.api.ptyWrite(${sh.id}, 'echo ("cols-" + $Host.UI.RawUI.WindowSize.Width)\\r'); true`);
  t.ok('pty-resize: the terminal is the new width', await waitFor(() => p.ev(`(window.__kitPty[${sh.id}] || '').includes('cols-120')`)));
  const moved = await api(`ptyProject(${sh.id}, 'second-project')`);
  t.ok('pty-project: moving the tab rewrites its session file', moved === 'Second Project' && fs.readFileSync(sess(sh.id), 'utf8').startsWith('Project: Second Project'));
  await api(`ptyProject(${sh.id}, null)`);
  t.ok('and to "No project"', fs.readFileSync(sess(sh.id), 'utf8').startsWith('Project: none'));
  await p.ev(`window.api.ptyKill(${sh.id}); true`); await t.sleep(600);
  t.ok('pty-kill: the terminal ends and its session file goes', !fs.existsSync(sess(sh.id)));

  // the agents, through stand-in programs
  const launches = [['claude', 'auto', { conv: '11111111-2222-4333-8444-555555555555', title: 'Kit session' }], ['claude', 'ask', { conv: '11111111-2222-4333-8444-555555555555', resume: true }],
    ['codex', 'ask', {}], ['codex', 'auto', { conv: '22222222-2222-4333-8444-555555555555', resume: true }], ['antigravity', 'edits', {}], ['antigravity', 'bypass', { continueLast: true }],
    ['opencode', 'ask', {}], ['opencode', 'bypass', { conv: 'ses_kitkitkitkitkit', resume: true }]];
  const lines = [];
  for (const [aid, want, o] of launches) {
    const cmd = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === ${J(aid)}); return { cmd: a.cmd, lv: pickLevel(a.id, ${J(want)}), line: agentCommand(a, pickLevel(a.id, ${J(want)}), ${J(o)}) }; })()`);
    const out = path.join(bin, cmd.cmd + '.out'); fs.rmSync(out, { force: true });
    fs.writeFileSync(path.join(bin, cmd.cmd + '.cmd'), FAKE(cmd.cmd));
    const line = `"${path.join(bin, cmd.cmd + '.cmd')}"` + cmd.line.slice(cmd.cmd.length);
    const r = await api(`ptyCreate(${J({ cols: 100, rows: 30, pid: 'sample-project', command: line, agentId: aid, trust: cmd.lv })})`);
    const got = await waitFor(() => fs.existsSync(out) && fs.readFileSync(out, 'utf8').includes('CWD='));
    let text = got ? fs.readFileSync(out, 'utf8') : '(the stand-in never ran)';
    await api(`ptyConv(${r.id})`);   // which conversation it became: nothing here, but the look-up runs
    await p.ev(`window.api.ptyKill(${r.id}); true`);
    for (const [v, name] of [[t.RUN, '<RUN>'], [t.APP, '<APP>']]) for (const s of [v, v.replace(/\\/g, '\\\\'), v.replace(/\\/g, '/')]) text = text.split(s).join(name);
    text = text.replace(/session-\d+\.(txt|mcp\.json|status\.json)/g, 'session-N.$1').replace(/\r/g, '').trim();
    lines.push(`== ${aid}, asked for ${want} (gets ${cmd.lv}), ${J(o)}`, text, '');
  }
  const all = lines.join('\n');
  t.ok('every agent stand-in ran, in Agent files, with its session file', !all.includes('never ran') && (all.match(/CWD=<RUN>\\workspace\\Agent files/g) || []).length === launches.length && (all.match(/SESSION=<RUN>\\workspace\\Agent files\\Sessions\\session-N\.txt/g) || []).length === launches.length);
  t.ok('Claude Code\'s own session markers are removed before an agent starts', !all.includes('CLAUDECODE=passed on'));
  t.ok('an app started by Claude Code does not pass on its NO_COLOR, so agents keep their colours (the maintainer\'s test 2026-11-07)', all.includes('NO_COLOR=removed') && !all.includes('NO_COLOR=passed on'));
  t.ok('Codex is given the app\'s tools on its command line, with its session and a long tool timeout', /== codex[\s\S]*?mcp_servers\.doughnut\.command=[\s\S]*?DOUGHNUT_SESSION=[\s\S]*?tool_timeout_sec=660/.test(all));
  // OpenCode 2 (2026-11-14): its servers under mcp.servers with codemode off, its permission rules in the same config (it no
  // longer reads OPENCODE_PERMISSION), updates off, and each tab its own server (--standalone)
  t.ok('OpenCode 2 gets its tools, permission rules and data folders in its settings, on a server of its own', /OPENCODE_CONFIG_CONTENT=\{.*"mcp":\{"servers":\{"doughnut":\{"type":"local".*"codemode":false.*"timeout":\{"execution":660000\}/.test(all) && /"update":"disable"/.test(all) && /XDG_DATA_HOME=<RUN>\\Agent homes\\opencode/.test(all) && /OPENCODE_DISABLE_CLAUDE_CODE=1/.test(all) && /ARGS=--standalone/.test(all) && !/OPENCODE_PERMISSION=S/.test(all), all.split('== ').filter((s) => s.startsWith('opencode')).join('\n').slice(0, 900));
  // every agent may work in the projects without asking about "outside" folders (the maintainer, 2026-10-21: all agents to the same standard)
  const sect = (aid) => all.split('== ').filter((s) => s.startsWith(aid)).join('\n');
  t.ok('Codex and Antigravity are given the project folders to work in (--add-dir)', ['codex', 'antigravity'].every((aid) => /--add-dir "<RUN>\\workspace\\Project files"/.test(sect(aid))), sect('codex').slice(0, 300));
  t.ok('OpenCode asks before changes on Ask, allows the project folders and still asks about other outside folders', /"permissions":\[\{"action":"edit","resource":"\*","effect":"ask"\}.*\{"action":"external_directory","resource":"\*","effect":"ask"\},\{"action":"external_directory","resource":"<RUN>\/workspace\/Project files\/\*","effect":"allow"\}/.test(sect('opencode')), sect('opencode').slice(0, 900));
  // Antigravity (the maintainer's yes, 2026-11-14): its status line for that session only, and a reminder to use the app's tools as the
  // first message of a new conversation (not a resumed one)
  const agy = sect('antigravity').split('\n').filter((l) => l.startsWith('ARGS='));
  t.ok('Antigravity gets its status line through --settings, a file for that session only (tidied away with the session)', agy.length >= 2 && agy.every((l) => /--settings "<RUN>\\workspace\\Agent files\\Sessions\\session-N\.status\.json"/.test(l)), J(agy));
  t.ok('a new Antigravity conversation starts with the reminder to use the app\'s tools; a resumed one does not', /-i "\(Doughnut Workspace\) Before you start: you have the app's own tools/.test(agy[0]) && agy.some((l) => /--continue/.test(l) && !/Before you start/.test(l)), J(agy));
  // a regression test 2026-11-14: Antigravity ran the status command split at spaces ("Workspace app"), and asked before each app tool
  const sf = JSON.parse(await t.main.ev(`(() => { const T = process.mainModule.require(${J(path.resolve('main/terminals.js'))}), P = process.mainModule.require(${J(path.resolve('main/plugins.js'))}); const fl = T.statusFlag(P.agentById('antigravity'), 999, 'sample-project'); const F = process.mainModule.require('fs'), f = /"([^"]+)"/.exec(fl)[1], j = F.readFileSync(f, 'utf8'); F.unlinkSync(f); return j; })()`));
  t.ok('Antigravity\'s session settings: a status command with no spaces in it (it splits at spaces), and the app\'s own tools allowed', /^powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand [A-Za-z0-9+/=]+$/.test(sf.statusLine.command) && Buffer.from(sf.statusLine.command.split(' ').pop(), 'base64').toString('utf16le').includes("doughnut-notify.ps1' agy-status") && sf.permissions.allow.includes('mcp(doughnut/read_page)') && sf.permissions.allow.includes('mcp(doughnut/write_page)'), J(sf));
  t.golden('what each agent receives when it starts', 'agent-launches.txt', all + '\n');
  // a first message (the app's "design a project style" request): each agent takes it its own way, safely quoted
  const firsts = {};
  for (const aid of ['claude', 'codex', 'antigravity', 'opencode']) {
    const cmd = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === ${J(aid)}); return { cmd: a.cmd, line: agentCommand(a, pickLevel(a.id, 'ask'), {}) }; })()`);
    const out = path.join(bin, cmd.cmd + '.out'); fs.rmSync(out, { force: true });
    const r = await api(`ptyCreate(${J({ cols: 100, rows: 30, pid: 'sample-project', command: `"${path.join(bin, cmd.cmd + '.cmd')}"` + cmd.line.slice(cmd.cmd.length), agentId: aid, trust: 'ask', prompt: 'Design a "style" at 100% & more\nplease' })})`);
    await waitFor(() => fs.existsSync(out) && fs.readFileSync(out, 'utf8').includes('CWD='));
    firsts[aid] = fs.existsSync(out) ? (/ARGS=(.*)/.exec(fs.readFileSync(out, 'utf8')) || [])[1] || '' : '(never ran)';
    await p.ev(`window.api.ptyKill(${r.id}); true`);
  }
  const msg = '"Design a style at 100 & more please"';
  t.ok('a first message reaches each agent its own way (Claude Code and Codex last on the line, Antigravity -i, OpenCode --prompt), with quotes, % and line breaks left out',
    firsts.claude.trim().endsWith(msg) && firsts.codex.trim().endsWith(msg) && firsts.antigravity.includes('-i ' + msg.slice(0, -1) + ' (Doughnut Workspace) Before you start') && firsts.antigravity.trim().endsWith('never edit those files yourself."') && firsts.opencode.trim().endsWith('--prompt ' + msg), J(firsts));
  t.ok('session files are tidied when sessions end', await waitFor(() => !fs.readdirSync(path.join(AF, 'Sessions')).length, 4000), fs.readdirSync(path.join(AF, 'Sessions')).join(', '));

  // finding saved conversations (only those that ran in this test copy's Agent files count, so the lists are empty)
  for (const aid of ['claude', 'codex', 'opencode']) {
    const l = await api(`agentConvs(${J(aid)})`);
    t.ok(`agent-convs (${aid}): a list, with nothing from outside this workspace`, Array.isArray(l) && !l.length, `${l.length} found`);
  }
  // Shift+Enter: Claude Code, Codex and Antigravity take Esc+Enter as a new line (tried in a real terminal, 2026-11-07;
  // a regression tests: Shift+Enter sent the message instead). OpenCode is not set until it can be tried.
  const nl = await p.ev(`JSON.stringify(Object.fromEntries(AGENTS.map((a) => [a.id, a.shiftEnter || ''])))`);
  t.ok('Shift+Enter makes a new line in Claude Code, Codex and Antigravity (Esc+Enter); others are left alone', /"claude":"esc-enter"/.test(nl) && /"codex":"esc-enter"/.test(nl) && /"antigravity":"esc-enter"/.test(nl) && /"opencode":""/.test(nl), nl);
  // Codex at Ask is read-only and stops at once if given extra folders to work in (a regression test, 2026-11-12)
  const wd = JSON.parse(await t.main.ev(`(() => { const T = process.mainModule.require(${J(path.resolve('main/terminals.js'))}), P = process.mainModule.require(${J(path.resolve('main/plugins.js'))}), c = P.agentById('codex'); return JSON.stringify([T.workDirFlags(c, 'ask'), T.workDirFlags(c, 'auto'), T.workDirFlags(c, 'edits')]); })()`));
  t.ok('Codex starts at Ask without extra work folders, and with them at the other levels', wd[0] === '' && /--add-dir "/.test(wd[1]) && /--add-dir "/.test(wd[2]), J(wd));
  t.ok('conv-exists: a made-up conversation is not found', !(await api(`convExists('claude', '11111111-2222-4333-8444-555555555555')`)) && !(await api(`convExists('opencode', 'ses_kitkitkitkitkit')`)) && !(await api(`convExists('codex', 'not an id')`)));
};
