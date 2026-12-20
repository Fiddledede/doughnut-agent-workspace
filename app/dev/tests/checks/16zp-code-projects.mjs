// feature area: code projects, part of the app since a regression test (2026-11-24). A linked folder becomes a project's code
// folder with a Run command (Project settings' switch, New project's switch, or an agent's setup, which asks first);
// agents' start lines carry the app's rules and Agent files (each agent's way, checked live 2026-11-24); a tab started on
// the project starts in the code folder; what changed comes from Git without touching the person's Git (a hidden store for
// a folder without Git); Run types the command in a Run tab and agents read its output; the side-by-side rows.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
export const title = 'Code projects (step 17)';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, PID = 'sample-project';
  const T = `process.mainModule.require(${J(path.resolve('main/terminals.js'))})`, P = `process.mainModule.require(${J(path.resolve('main/plugins.js'))})`, C = `process.mainModule.require(${J(path.resolve('main/code.js'))})`;
  const projFile = path.join(t.ROOT, 'Project files', PID, 'project.json'), keep = fs.readFileSync(projFile, 'utf8');
  const dir = path.join(path.dirname(t.ROOT), 'kit code folder'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'main.txt'), 'one\ntwo\nthree\n'); fs.writeFileSync(path.join(dir, 'gone.txt'), 'bye\n');
  const hasGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();
  try {
    // ----- part of the app: no add-on; a project without code has none -----
    t.ok('Code projects is part of the app, not an add-on', (await p.ev(`plugins.has('code-projects')`)) === false && (await p.ev(`SET_TABS.some((x) => x[0] === 'code')`)) === true);
    t.ok('a project without code has no code folder and no Run button', (await t.main.ev(`${C}.codeOf(${J(PID)})`)) === null && (await p.ev(`codeIcons(state.projects.find((x) => x.id === ${J(PID)})).length`)) === 0);
    t.ok('new code folders go in "Doughnut Code Projects" next to the workspace', (await t.main.ev(`${C}.codeHome()`)) === path.join(path.dirname(t.ROOT), 'Doughnut Code Projects'));
    const made = await p.ev(`window.api.codeMake(${J(PID)}, ${J(dir)}, 'echo kit-run-ok')`); await p.ev(`refreshProjects()`);
    const code = await t.main.ev(`${C}.codeOf(${J(PID)})`);
    t.ok('a folder you already have becomes the code folder (linked for you), with its Run command', made.ok && code && code.folder === path.resolve(dir) && code.run === 'echo kit-run-ok', J([made, code]));
    t.ok('the Files tab knows it too', (await p.ev(`(() => { const l = codeLink(state.projects.find((x) => x.id === ${J(PID)})); return l && l.run; })()`)) === 'echo kit-run-ok');

    // ----- Project settings: the switch, the folder, the Run command; switching off warns and keeps the folder -----
    await p.ev(`editProject(${J(PID)})`); await t.sleep(500);
    const dlg = await t.ui.dlg();
    t.ok('Project settings has a Code section: the switch on, the folder and the Run command', /this project has code/i.test(dlg) && dlg.includes(path.resolve(dir)) && /run command/i.test(dlg) && (await p.ev(`$('#dlg .cdswitch input').checked && [...document.querySelectorAll('#dlg .cdmore input')].some((i) => i.value === 'echo kit-run-ok')`)) === true, dlg.slice(0, 600));
    t.ok('an empty Run command does not look filled in (no example as its placeholder)', !/npm/.test(await p.ev(`[...document.querySelectorAll('#dlg .cdmore input')].map((i) => i.placeholder).join()`)));
    await p.ev(`(() => { const c = $('#dlg .cdswitch input'); c.checked = false; c.dispatchEvent(new Event('change')); })()`); await t.sleep(200);
    t.ok('switching it off warns that agents go back to Agent files and the code stays linked', /Agent files again/.test(await p.ev(`$('#dlg .cdwarn').textContent`)) && (await p.ev(`!$('#dlg .cdwarn').classList.contains('hidden')`)) === true);
    await p.ev(`$('#dlg form').requestSubmit()`); await t.sleep(800);
    const links = JSON.parse(fs.readFileSync(projFile, 'utf8')).links;
    t.ok('saved off: no code folder, but the folder stays linked and keeps its Run command', (await t.main.ev(`${C}.codeOf(${J(PID)})`)) === null && links.some((l) => l.path === path.resolve(dir) && !l.code && l.run === 'echo kit-run-ok'), J(links));
    await p.ev(`window.api.codeMake(${J(PID)}, ${J(dir)})`); await p.ev(`refreshProjects()`);
    t.ok('switched on again with the same folder, its Run command comes back', ((await t.main.ev(`${C}.codeOf(${J(PID)})`)) || {}).run === 'echo kit-run-ok');

    // ----- New project: "This project has code" makes a new folder named after it -----
    const home = path.join(path.dirname(t.ROOT), 'Doughnut Code Projects');
    p.ev(`newProject()`).catch(() => {}); await t.ui.waitDlg('New project', 5000);
    await p.ev(`(() => { const i = $('#dlg form input'); i.value = 'Kit Code: App?'; i.dispatchEvent(new Event('input')); const c = $('#dlg .cdswitch input'); c.checked = true; c.dispatchEvent(new Event('change')); })()`); await t.sleep(300);
    t.ok('New project shows where the new folder will be, named after the project', (await p.ev(`$('#dlg .cdmore .cdpath').title`)) === path.join(home, 'Kit Code App') && (await p.ev(`$('#dlg .cdmore .cdpath').textContent`)) === 'Doughnut Code Projects\\Kit Code App');
    await p.ev(`$('#dlg form').requestSubmit()`);
    let np = null; for (let i = 0; i < 30 && !(np && (np.links || []).length); i++) { await t.sleep(200); np = await p.ev(`(refreshProjects(), state.projects.find((x) => x.title === 'Kit Code: App?'))`).catch(() => null); }
    t.ok('…and after Create the project has that folder as its code folder', !!np && fs.existsSync(path.join(home, 'Kit Code App')) && (np.links || []).some((l) => l.code && l.path === path.join(home, 'Kit Code App')), J(np && np.links));
    if (np) { fs.rmSync(path.join(t.ROOT, 'Project files', np.id), { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => goHome())`).catch(() => {}); }

    // ----- each agent's start line in a code folder -----
    const lines = await t.main.ev(`(() => { const T = ${T}, P = ${P}, f = 'C:\\\\x\\\\session-5.rules.md', out = {};
      for (const id of ['claude', 'codex', 'opencode', 'goose', 'antigravity']) { const a = P.agentById(id); out[id] = { code: !!a.code, flags: T.codeFlags(a, f), env: a.code ? T.codeEnv(a, f, { ...(a.mcp && a.mcp.env ? { [a.mcp.env]: '{"update":"disable","mcp":{}}' } : {}) }) : {} }; }
      return out; })()`);
    t.ok('Claude Code gets the rules file, Agent files and its settings there on its start line', /--append-system-prompt-file "C:\\x\\session-5\.rules\.md"/.test(lines.claude.flags) && /--add-dir "[^"]*Agent files"/.test(lines.claude.flags) && /--settings "[^"]*Agent files\\\.claude\\settings\.local\.json"/.test(lines.claude.flags), lines.claude.flags);
    t.ok('Codex gets a sentence pointing to the rules file (its developer instructions)', /-c "developer_instructions='This tab belongs to Doughnut Workspace\. Before anything else, read its rules in the file C:\\x\\session-5\.rules\.md and follow them\.'"/.test(lines.codex.flags), lines.codex.flags);
    const oc = JSON.parse(lines.opencode.env.OPENCODE_CONFIG_CONTENT || '{}');
    t.ok('OpenCode gets the rules file in its config text (kept with what was there) and Agent files\\.opencode for its notices plugin', J(oc.instructions) === J(['C:/x/session-5.rules.md']) && oc.update === 'disable' && /Agent files\\\.opencode$/.test(lines.opencode.env.OPENCODE_CONFIG_DIR), J(lines.opencode.env));
    t.ok('Goose gets the rules file among its context files, as valid JSON', J(JSON.parse(lines.goose.env.CONTEXT_FILE_NAMES)) === J(['AGENTS.md', '.goosehints', 'C:/x/session-5.rules.md']));
    t.ok('Antigravity has no way in, so it keeps starting in Agent files', !lines.antigravity.code && lines.antigravity.flags === '');
    const rules = await t.main.ev(`(() => { const T = ${T}, a = ${P}.agentById('claude'), f = T.codeRules(9001, a, ${J(PID)}, ${C}.codeOf(${J(PID)})); const fs = process.mainModule.require('fs'), s = fs.readFileSync(f, 'utf8'); fs.unlinkSync(f); return s; })()`);
    t.ok('the tab\'s rules file says where it started and where the app\'s folders are, then holds the rules', rules.includes(path.resolve(dir)) && /Agent files .*is .*Agent files/.test(rules) && /code_project tool/.test(rules) && /# Rules for agents/.test(rules), rules.slice(0, 400));
    t.ok('…its Run command, and to keep it up to date', /Its Run command: `echo kit-run-ok`/.test(rules), rules.slice(0, 900));
    const progs = await t.main.ev(`${C}.programsLine()`);
    t.ok('the programs code often needs, found or not, so agents do not reach for a missing one', /Installed on this PC: Git |Not installed: .*Git/.test(progs) && /Node\.js/.test(progs) && /Python/.test(progs), progs);

    // ----- a tab on the project starts in the code folder; Run -----
    const sid = await p.ev(`startSession('Kit code shell', 'echo started', 'custom', ${J(PID)}).then(() => agentState.active)`);
    const s = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); return { cwd: s.cwd, code: s.code }; })()`);
    t.ok('a tab started on the project starts in the code folder', s.cwd === path.resolve(dir) && s.code === path.resolve(dir), J(s));
    await p.ev(`codeRun(${J(PID)})`);
    let out = '';
    for (let i = 0; i < 40 && !/kit-run-ok\s*$/m.test(out); i++) { await t.sleep(250); out = await t.main.ev(`(() => { const C = ${C}; return C.runText(C.runOf(${J(PID)}), 20); })()`); }
    t.ok('Run opens a Run tab in the code folder that types the Run command, its output kept for agents', /kit-run-ok/.test(out) && (await p.ev(`!!runTabOf(${J(PID)}) && runTabOf(${J(PID)}).cwd === ${J(path.resolve(dir))}`)), out);
    t.ok('the Run tab is not kept for the next start', (await p.ev(`agentState.sessions.filter((s) => !s.run).length === agentState.sessions.length - 1`)) === true);
    const A = t.agent(path.join(t.ROOT, 'Agent files', 'Sessions', `session-${sid}.txt`));
    const o = await A.call('code_project', { action: 'output', project: PID });
    t.ok('an agent reads the Run tab\'s output with code_project', !o.error && /kit-run-ok/.test(o.text), o.text);

    // ----- an agent sets the Run command; the web address it prints; who may open the browser -----
    await t.main.ev(`(${C}.openUrl = (u) => { (global.kitOpened = global.kitOpened || []).push(u); }, 1)`);   // a stand-in for the browser
    const opened = () => t.main.ev(`(global.kitOpened || []).length`);
    const URL_RUN = 'echo Local: http://localhost:%PORT%/ && echo kit-run-ok && ping -n 30 127.0.0.1 > nul';   // keeps running, as a dev server does
    let r = await A.call('code_project', { action: 'setup', run: URL_RUN });
    t.ok('an agent sets the Run command itself, without a pop-up', !r.error && ((await t.main.ev(`${C}.codeOf(${J(PID)})`)) || {}).run === URL_RUN && !(await p.ev(`$('#dlg').open`)), r.text);
    r = await A.call('code_project', { action: 'run', wait: 3 });
    t.ok('an agent\'s run finds the web address it printed, and does not open the browser', !r.error && /It is at http:\/\/localhost:\d+\//.test(r.text) && (await opened()) === 0, r.text);
    r = await A.call('code_project', { action: 'open' });
    t.ok('an agent opens it in the browser when it wants to show you', !r.error && (await opened()) === 1 && /localhost:\d+/.test(await t.main.ev(`global.kitOpened[0]`)), r.text);
    await p.ev(`setVal('codeAgentOpen', false)`); await t.sleep(600);
    r = await A.call('code_project', { action: 'open' });
    t.ok('with "Agents may open the app" off, it is refused', r.error && /switched off/.test(r.text) && (await opened()) === 1, r.text);
    await p.ev(`(delete state.settings.codeAgentOpen, persistSettings())`); await p.ev(`refreshProjects()`);
    await p.ev(`codeRun(${J(PID)})`);
    for (let i = 0; i < 40 && (await opened()) < 2; i++) await t.sleep(250);
    t.ok('pressing Run yourself opens it in the browser (Open the app when I press Run)', (await opened()) === 2);
    const browserUrl = await t.main.ev(`(global.kitOpened || [])[1] || ''`);
    let buttonUrl = '';
    for (let i = 0; i < 40; i++) {
      buttonUrl = await p.ev(`runUrls.get(${J(PID)}) || ''`);
      if (buttonUrl && buttonUrl === browserUrl) break;
      await t.sleep(100);
    }
    t.ok('the Run button then offers Open in browser', /^http:\/\/localhost:\d+\/$/.test(buttonUrl) && buttonUrl === browserUrl, J({ browserUrl, buttonUrl }));
    // making another project a code project always asks
    const P2 = path.join(t.ROOT, 'Project files', 'second-project', 'project.json'), keep2 = fs.readFileSync(P2, 'utf8');
    try {
      let pend = A.call('code_project', { action: 'setup', project: 'second-project', folder: 'new', why: 'It is a small app.' });
      t.ok('an agent making a project a code project asks you first, with the folder and its reason', await t.ui.waitDlg('Make Second Project a code project', 6000) && (await t.ui.dlg()).includes(path.join(home, 'Second Project')) && /small app/.test(await t.ui.dlg()), await t.ui.dlg());
      await t.ui.press('Not now'); r = await pend;
      t.ok('"Not now": nothing changes and the agent is told', r.error && /said no/.test(r.text) && !fs.existsSync(path.join(home, 'Second Project')), r.text);
      pend = A.call('code_project', { action: 'setup', project: 'second-project', folder: 'new' });
      await t.ui.waitDlg('Make Second Project a code project', 6000); await t.ui.press('Set it up'); r = await pend;
      t.ok('"Set it up": a new folder named after the project, as its code folder', !r.error && fs.existsSync(path.join(home, 'Second Project')) && ((await t.main.ev(`${C}.codeOf('second-project')`)) || {}).folder === path.join(home, 'Second Project'), r.text);
      // a regression test 2026-11-24: an agent could switch code on but not off
      pend = A.call('code_project', { action: 'setup', project: 'second-project', folder: 'none' });
      t.ok('an agent switching code off asks you too, saying the code stays linked', await t.ui.waitDlg('Switch off code for Second Project', 6000) && /still linked/.test(await t.ui.dlg()), await t.ui.dlg());
      await t.ui.press('Switch it off'); r = await pend;
      const l2 = JSON.parse(fs.readFileSync(P2, 'utf8')).links || [];
      t.ok('…and after yes it is no longer a code project, the folder still linked', !r.error && (await t.main.ev(`${C}.codeOf('second-project')`)) === null && l2.some((l) => l.path === path.join(home, 'Second Project') && !l.code), r.text);
      t.ok('the pop-up offers a folder of your own instead of the agent\'s', await (async () => {
        const q = A.call('code_project', { action: 'setup', project: 'second-project', folder: 'new' });
        await t.ui.waitDlg('Make Second Project a code project', 6000);
        const has = await p.ev(`[...document.querySelectorAll('#dlg button')].some((b) => b.textContent === 'Choose another folder…')`);
        await t.ui.press('Not now'); await q; return has;
      })());
      // the folder chosen there is the one used (the Windows folder window cannot be driven, so the answer stands in for it)
      const mine = path.join(path.dirname(t.ROOT), 'kit my own folder'); fs.mkdirSync(mine, { recursive: true });
      await p.ev(`(window.kitAsk = askCodeSetup, askCodeSetup = (n) => window.api.mcpAnswer(n, { ok: true, folder: ${J(mine)} }), 1)`);
      try { r = await A.call('code_project', { action: 'setup', project: 'second-project', folder: 'new' }); } finally { await p.ev(`(askCodeSetup = window.kitAsk, 1)`); }
      t.ok('a folder you choose in the pop-up is used instead, and the agent is told', !r.error && /the person chose this folder/.test(r.text) && ((await t.main.ev(`${C}.codeOf('second-project')`)) || {}).folder === mine, r.text);
      fs.rmSync(mine, { recursive: true, force: true });
    } finally { fs.writeFileSync(P2, keep2); }

    // ----- what changed, from Git, without touching the folder's own Git -----
    if (!hasGit) t.ok('(Git is not installed here, so the change list says so)', /Git is not installed/.test((await A.call('code_project', { action: 'changes', project: PID })).text));
    else {
      await t.sleep(1500);   // the tab's snapshot is taken as it starts
      fs.writeFileSync(path.join(dir, 'main.txt'), 'one\nTWO\nthree\nfour\n'); fs.writeFileSync(path.join(dir, 'new.txt'), 'hello\n'); fs.unlinkSync(path.join(dir, 'gone.txt'));
      const ch = await A.call('code_project', { action: 'changes', project: PID });
      t.ok('code_project lists what changed since the tab started: changed, new and deleted, with line counts', /main\.txt: changed \(\+2 −1\)/.test(ch.text) && /new\.txt: added/.test(ch.text) && /gone\.txt: deleted/.test(ch.text), ch.text);
      t.ok('a folder without Git gets nothing added to it (the app keeps its record elsewhere)', !fs.existsSync(path.join(dir, '.git')) && fs.readdirSync(dir).sort().join() === 'main.txt,new.txt');
      const both = await p.ev(`window.api.codeFile(${sid}, 'main.txt')`);
      t.ok('one file side by side: changed line paired, the new line on the right only', both.rows.some((r) => r.a === 'two' && r.b === 'TWO' && r.k === 'chg') && both.rows.some((r) => r.a === null && r.b === 'four' && r.k === 'add'), J(both.rows));
      await p.ev(`openChanges(agentState.sessions.find((x) => x.id === ${sid}))`); await t.ui.waitDlg('main.txt');
      t.ok('the tab\'s Changes lists the code folder\'s files', /In the code folder, since this tab started/.test(await t.ui.dlg()));
      await p.ev(`codeDiff(agentState.sessions.find((x) => x.id === ${sid}), 'main.txt')`); await t.sleep(300);
      t.ok('Compare shows the file side by side, read-only', (await p.ev(`$('#dlg .codediff .cdline.old') && $('#dlg .codediff .cdline.new') && !$('#dlg .codediff input, #dlg .codediff textarea')`)) === true);
      await p.ev(`$('#dlg').close()`);
      // a folder with its own Git: its staging is left exactly as it was
      const g = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
      g('init', '-q'); g('-c', 'user.name=kit', '-c', 'user.email=kit@example.invalid', 'add', 'main.txt'); g('-c', 'user.name=kit', '-c', 'user.email=kit@example.invalid', 'commit', '-q', '-m', 'kit');
      g('add', 'new.txt'); const staged = g('diff', '--cached', '--name-only'), status = g('status', '--porcelain');
      const sid2 = await p.ev(`startSession('Kit code shell 2', 'echo started', 'custom', ${J(PID)}).then(() => agentState.active)`);
      await t.sleep(1500); fs.writeFileSync(path.join(dir, 'main.txt'), 'changed again\n');
      const ch2 = await p.ev(`window.api.codeChanges(${sid2})`);
      t.ok('in a Git folder: the change since the tab started is found, and the person\'s staging is untouched', ch2.own && ch2.files.length === 1 && ch2.files[0].path === 'main.txt' && g('diff', '--cached', '--name-only') === staged, J(ch2));
      t.ok('…and the folder\'s own record shows only what the person did', /^ M main\.txt$/m.test(g('status', '--porcelain')) && /^A {2}new\.txt$/m.test(status) && /^A {2}new\.txt$/m.test(g('status', '--porcelain')) && !fs.readdirSync(path.join(path.dirname(t.ROOT), 'Doughnut Cache', 'code-git')).some((f) => f.startsWith('index-')), g('status', '--porcelain'));
      const line = await p.ev(`window.api.codeOf(${J(PID)})`);
      t.ok('the Git line: branch and files changed since the last commit', line.git.own && line.git.commits && line.git.changed === 2 && !!line.git.branch, J(line.git));
      await p.ev(`closeSession(${sid2})`);
    }
    A.end();

    // ----- the side-by-side helper; switching off -----
    t.ok('the side-by-side helper folds long unchanged stretches', await t.main.ev(`(() => { const r = process.mainModule.require(${J(path.resolve('main/diff.js'))}).sideBySide('a\\n'.repeat(30) + 'x\\n', 'a\\n'.repeat(30) + 'y\\n'); return r[0].skip === 27 && r.length === 5 && r[4].k === 'chg'; })()`));
    for (const id of await p.ev(`agentState.sessions.filter((s) => s.pid === ${J(PID)}).map((s) => s.id)`)) await p.ev(`closeSession(${id})`);
    await p.ev(`window.api.codeSet(${J(PID)}, null).then(() => refreshProjects())`);
    t.ok('switched off, there is no code folder and no Run button', (await t.main.ev(`${C}.codeOf(${J(PID)})`)) === null && (await p.ev(`codeIcons(state.projects.find((x) => x.id === ${J(PID)})).length`)) === 0);
    t.ok('Settings has a Code tab: where new folders go, opening the app, and Git', await (async () => { await p.ev(`openSettings('code')`); await t.sleep(500); const s = await p.ev(`$('#setdlg').innerText`); await p.ev(`$('#setdlg').close()`); return /New code folders go in/.test(s) && /Open the app when I press Run/.test(s) && /Agents may open the app to show me/.test(s) && /Git/.test(s); })());
  } finally {
    for (const id of await p.ev(`agentState.sessions.filter((s) => s.pid === ${J(PID)}).map((s) => s.id)`).catch(() => [])) await p.ev(`closeSession(${id})`).catch(() => {});
    fs.writeFileSync(projFile, keep);
    await t.main.ev(`(delete ${C}.openUrl, ${C}.openUrl = (u) => process.mainModule.require('electron').shell.openExternal(u).catch(() => {}), delete global.kitOpened, 1)`).catch(() => {});
    await p.ev(`refreshProjects()`).catch(() => {});
    await t.sleep(300);
    for (const d of [dir, path.join(path.dirname(t.ROOT), 'Doughnut Code Projects')]) for (let i = 0; i < 20; i++) { try { fs.rmSync(d, { recursive: true, force: true }); break; } catch { await t.sleep(250); } }   // a closing tab lets go of its folder a moment later
    fs.rmSync(path.join(path.dirname(t.ROOT), 'Doughnut Cache', 'code-git'), { recursive: true, force: true });
  }
};
