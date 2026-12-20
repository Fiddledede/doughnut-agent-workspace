// Stage 10f, first half (the maintainer 2026-11-16): the launch page (its drawer, the greeting in Young Serif, Continue, tips, cards
// all one size, a teaching empty state), New project (Standard or Custom, the brief folded), Jump to (recent places, groups,
// actions with shortcuts, ">" for actions only, Settings tabs), the status bar and toasts, the menu's words, Help, and a
// lean starting set of MCP servers (told once to the first agent; switching one on in a project asks where).
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Launch page, New project, Jump to and the frame (stage 10f)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const waitFor = async (fn, ms = 6000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const keepName = await p.ev(`state.settings.userName || ''`), keepTips = await p.ev(`!!state.settings.tipsHidden`), keepLeft = await p.ev(`!!state.settings.leftHidden`);
  const made = [];
  try {
    await ui.closeAll(); await p.ev(`(state.settings.leftHidden = false, state.settings.tipsHidden = false, state.settings.userName = 'Kit', goHome().then(() => true))`); await t.sleep(500);
    // the launch page
    t.ok('the Files and Tools drawer shows on the launch page too', await p.ev(`getComputedStyle($('#left')).display !== 'none' && $('#left').offsetWidth > 100 && !!$('#left .ltabs')`));
    t.ok('the greeting uses the name from About you, in Young Serif, beside the app\'s icon', await p.ev(`/^Good (morning|afternoon|evening), Kit\\.$/.test($('#home .greet').textContent) && /Young Serif/.test(getComputedStyle($('#home .greet')).fontFamily) && /icon\\.png$/.test($('#home .homelogo').src)`));
    t.ok('…and its font file has loaded', await waitFor(() => p.ev(`document.fonts.check('34px "Young Serif"') && [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Young Serif' && f.status === 'loaded')`)));
    await p.ev(`(state.settings.userName = '', renderHome(), 1)`);
    t.ok('with no name set, it just says the time of day', await p.ev(`/^Good (morning|afternoon|evening)\\.$/.test($('#home .greet').textContent)`));
    t.ok('three tips about things to try, with Hide tips', await p.ev(`document.querySelectorAll('#home .htip').length === 3 && /Hide tips/.test($('#home .htips').textContent)`));
    await p.ev(`$('#home .htips .linkish').click(); true`); await t.sleep(200);
    t.ok('Hide tips puts them away for good (a setting), saying where they still are', await p.ev(`!$('#home .htips') && state.settings.tipsHidden === true`) && /What you can ask for/.test(await p.ev(`$('#toasts').innerText`)));
    t.ok('project cards are all one size, with a cover or a band in its category colour', await p.ev(`(() => { const c = [...document.querySelectorAll('#homeList .pcard:not(.newc)')]; return c.length >= 2 && c.every((x) => x.offsetHeight === c[0].offsetHeight) && c.every((x) => x.querySelector('.cover')) && c.some((x) => x.querySelector('.cover.band')); })()`));
    t.ok('pin and options sit over the cover, and the counts and date share one line', await p.ev(`(() => { const c = document.querySelector('#homeList .pcard:not(.newc)'); return !!c.querySelector('.cover .tools .more') && !!c.querySelector('.foot .fcnt') && !!c.querySelector('.foot .fdate'); })()`));
    t.ok('a New project card ends the grid', await p.ev(`(() => { const g = [...document.querySelectorAll('#homeList .cards')].pop(); return !!g && g.lastElementChild.classList.contains('newc'); })()`));
    t.ok('projects are one list, newest first, not grouped by category (the maintainer: few projects looked empty); each card names its category', await p.ev(`document.querySelectorAll('#homeList .cards').length === 1 && !document.querySelector('#homeList .group') && [...document.querySelectorAll('#homeList .pcard:not(.newc)')].every((c) => c.querySelector('.chip'))`));
    t.ok('the chips narrow it: All, then each category (no "Recent": the list is newest first already)', await p.ev(`(() => { const c = [...document.querySelectorAll('#home .hchips button')].map((b) => b.textContent); return c[0] === 'All' && !c.includes('Recent'); })()`));
    // a problem: a toast that stays, with Details, not a pop-up
    await p.ev(`(problemToast('Kit problem', 'Something could not be done, for a test.'), 1)`);
    t.ok('a problem shows as a toast that stays (no pop-up), with Details and a ×', await p.ev(`(() => { const b = [...document.querySelectorAll('#toasts .ptoast')].find((x) => /Kit problem/.test(x.textContent)); return !!b && !$('#dlg').open && /Details/.test(b.textContent) && !!b.querySelector('.hx'); })()`));
    await p.ev(`(problemToast('Kit problem', 'Something could not be done, for a test.'), 1)`);
    t.ok('the same problem again counts up instead of stacking', await p.ev(`[...document.querySelectorAll('#toasts .ptoast')].filter((x) => /Kit problem/.test(x.textContent)).length === 1 && /2/.test([...document.querySelectorAll('#toasts .ptoast')].find((x) => /Kit problem/.test(x.textContent)).querySelector('.hcount').textContent)`));
    await p.ev(`[...document.querySelectorAll('#toasts .ptoast')].find((x) => /Kit problem/.test(x.textContent)).querySelector('.linkish').click(); true`);
    t.ok('Details opens the whole message, and the toast goes', await ui.waitDlg('Kit problem') && await p.ev(`![...document.querySelectorAll('#toasts .ptoast')].some((x) => /Kit problem/.test(x.textContent))`));
    await ui.closeAll(); await p.ev(`$('#status').click(); true`);
    t.ok('Recent messages lists them newest first, each kind with its icon', await ui.waitDlg('Recent messages') && await p.ev(`/Kit problem/.test($('#dlg .recent').textContent) && !!$('#dlg .recent .rsign.r-problem svg')`));
    await ui.closeAll();
    // no projects yet: a teaching empty state, here and in the drawer
    await p.ev(`(window.__keepP = state.projects, state.projects = [], renderHome(), renderLeft(), 1)`);
    t.ok('with no projects: what a project is, three steps and one button', await p.ev(`!!$('#home .hempty') && $('#home .hempty ol').children.length === 3 && /Create your first project/.test($('#home .hempty').textContent)`));
    t.ok('…and the drawer says "No projects yet" with Create project', await p.ev(`/No projects yet[\\s\\S]*Create project/.test(($('#left .lempty') || {}).textContent || '')`));
    await p.ev(`(state.projects = window.__keepP, delete window.__keepP, renderHome(), renderLeft(), 1)`);

    // New project
    await p.ev(`newProject(); true`); await ui.waitDlg('New project');
    t.ok('New project: Name, Category with its chips, Standard or Custom with a line saying it can change, the brief folded', await p.ev(`(() => { const d = $('#dlg'); return /Name/.test(d.textContent) && d.querySelectorAll('[aria-label="Style"] .npopt').length === 2 && /change this later/.test(d.textContent) && d.querySelector('.npfold').getAttribute('aria-expanded') === 'false' && d.querySelector('.npfield textarea').hidden; })()`));
    await p.ev(`$('#dlg .npfold').click(); true`);
    t.ok('the brief opens when asked', await p.ev(`!$('#dlg .npfield textarea').hidden && $('#dlg .npfold').getAttribute('aria-expanded') === 'true'`));
    await p.ev(`(() => { const d = $('#dlg'); d.querySelector('input').value = 'Kit launch project'; d.querySelector('.npfield textarea').value = 'A test brief.'; d.querySelector('form').requestSubmit(); return true; })()`);
    const pid = await waitFor(() => p.ev(`state.projects.some((x) => x.title === 'Kit launch project')`)) && await p.ev(`state.projects.find((x) => x.title === 'Kit launch project').id`);
    if (pid) made.push(pid);
    const pj = pid ? JSON.parse(fs.readFileSync(path.join(t.ROOT, 'Project files', pid, 'project.json'), 'utf8')) : {};
    const projectDir = path.join(t.ROOT, 'Project files', pid);
    t.ok('Create keeps the brief, marks the project new, and leaves boards and pages empty', pj.brief === 'A test brief.' && pj.toolsTip === true && fs.readdirSync(path.join(projectDir, 'boards')).length === 0 && !fs.existsSync(path.join(projectDir, 'pages', 'welcome.md')), J(pj));

    // A project with no board or page still gives its first agent context from list_projects.
    const firstSession = path.join(t.RUN, 'session-19001.txt'); fs.writeFileSync(firstSession, 'Project: Kit launch project\n');
    const ag = t.agent(firstSession);
    try {
      let r = await ag.call('list_projects');
      t.ok('the first agent is told the project is new: up to three approved servers, each opened in the Catalogue, fewer is better', /This project is new[\s\S]*up to three[\s\S]*show_in_app \(catalogue[\s\S]*Fewer is better/.test(r.text), r.text.slice(0, 600));
      const secondSession = path.join(t.RUN, 'session-19002.txt'); fs.writeFileSync(secondSession, 'Project: Kit launch project\n');
      const ag2 = t.agent(secondSession);
      try { r = await ag2.call('list_projects'); } finally { ag2.end(); }
      t.ok('…once only', !/This project is new/.test(r.text) && !JSON.parse(fs.readFileSync(path.join(t.ROOT, 'Project files', pid, 'project.json'), 'utf8')).toolsTip, r.text.slice(0, 300));
    } finally { ag.end(); }

    // switching a server on in a project asks where
    await p.ev(`(state.tools.tools.push({ name: 'kit-scope', label: 'Kit scope', on: false, agents: [], builtin: false }), 1)`);
    const scope = p.ev(`onScope(state.tools.tools.find((x) => x.name === 'kit-scope'))`);
    t.ok('switching a server on in a project asks: Every project, or this project only (the main button)', await ui.waitDlg('Switch Kit scope on for') && await p.ev(`/Kit launch project only/.test($('#dlg .row .primary').textContent) && /Every project/.test($('#dlg').textContent)`), await ui.dlg());
    await ui.press('Cancel');
    t.ok('Cancel leaves it off', (await scope) === false);
    await p.ev(`(state.tools.tools = state.tools.tools.filter((x) => x.name !== 'kit-scope'), 1)`);

    // Jump to
    await p.ev(`goHome().then(() => openJump())`); await t.sleep(300);
    const groups = () => p.ev(`[...document.querySelectorAll('#dlg .jgroup')].map((g) => g.textContent)`);
    t.ok('Jump to opens on recent places and actions, each with an icon, actions with their shortcut', J(await groups()).includes('"Recent"') && J(await groups()).includes('"Actions"') && await p.ev(`[...document.querySelectorAll('#dlg .jrow')].every((r) => r.querySelector('.jic svg')) && [...document.querySelectorAll('#dlg .jrow')].some((r) => r.querySelector('kbd') && /Ctrl\\+N/.test(r.textContent))`), J(await groups()));
    await p.ev(`(() => { const q = $('#dlg .jq input'); q.value = 'launch'; q.dispatchEvent(new Event('input')); return true; })()`); await t.sleep(150);
    t.ok('typing finds projects and their boards, grouped, the words marked', /Projects/.test(J(await groups())) && await p.ev(`/Kit launch project/.test($('#dlg .jlist').textContent) && !!$('#dlg .jrow mark')`), J(await groups()));
    await p.ev(`(() => { const q = $('#dlg .jq input'); q.value = 'storage'; q.dispatchEvent(new Event('input')); return true; })()`); await t.sleep(150);
    t.ok('it finds Settings tabs too', /Settings: Storage/.test(await p.ev(`$('#dlg .jlist').textContent`)));
    // step 18c (the builder's walkthrough: "theme" found nothing): every setting by name and by its words
    await p.ev(`(() => { const q = $('#dlg .jq input'); q.value = 'theme'; q.dispatchEvent(new Event('input')); return true; })()`); await t.sleep(150);
    t.ok('it finds single settings by their words: "theme" finds Theme, under Settings > Appearance', await p.ev(`[...document.querySelectorAll('#dlg .jrow')].some((r) => /^Theme/.test(r.textContent.trim()) && /Settings > Appearance/.test(r.textContent))`));
    await p.ev(`(() => { const q = $('#dlg .jq input'); q.value = '> home'; q.dispatchEvent(new Event('input')); return true; })()`); await t.sleep(150);
    t.ok('">" looks at actions only', J(await groups()) === J(['Actions']) && /Home/.test(await p.ev(`$('#dlg .jlist').textContent`)), J(await groups()));
    await p.ev(`(() => { const q = $('#dlg .jq input'); q.value = 'zzqx'; q.dispatchEvent(new Event('input')); return true; })()`);
    let nothing = ''; for (let i = 0; i < 20 && !/Nothing matches/.test(nothing); i++) { await t.sleep(150); nothing = await p.ev(`$('#dlg .jlist').textContent`); }   // after the look inside pages (stage 5a)
    t.ok('nothing found says where it looked and what to try', /Nothing matches "zzqx" in names or inside pages, cards and notes\. Try/.test(nothing), nothing);
    await ui.closeAll();

    // the status bar and toasts
    await p.ev(`(status('Kit status line'), 1)`);
    t.ok('the status bar keeps the last message with its time and a clock, and opens Recent messages', await p.ev(`/Kit status line · \\d\\d:\\d\\d/.test($('#status').textContent) && !!$('#status svg') && $('#status').getAttribute('role') === 'button'`));
    await p.ev(`(NOTICE.set(-901, { state: 'working' }), NOTICE.set(-902, { state: 'working' }), statusWork(), 1)`);
    t.ok('…and says how many agents are working', await p.ev(`!$('#working').hidden && /^2 agents working$/.test($('#working').textContent)`));
    await p.ev(`(NOTICE.delete(-901), NOTICE.delete(-902), statusWork(), 1)`);
    t.ok('…and nothing when none are', await p.ev(`$('#working').hidden`));
    await p.ev(`(undoToast('Kit undo', () => {}), 1)`);
    t.ok('the Undo toast sits with the others in one corner, with its icon, Undo, a × and a bar for the time left', await p.ev(`(() => { const t = $('#toast'); return t.parentElement === $('#toasts') && !t.classList.contains('hidden') && !!t.querySelector('.tsign svg') && !!t.querySelector('.tx') && !!t.querySelector('.tbar') && [...t.querySelectorAll('button')].some((b) => b.textContent === 'Undo'); })()`));
    await p.ev(`$('#toast .tx').click(); true`);
    t.ok('× closes it', await p.ev(`$('#toast').classList.contains('hidden')`));
    t.ok('the corner is the bottom right', await p.ev(`(() => { const r = $('#toasts').getBoundingClientRect(); return r.right > innerWidth - 40; })()`));

    // the menu's words and Help
    const menu = JSON.parse(await t.main.ev(`JSON.stringify(process.mainModule.require('electron').Menu.getApplicationMenu().items.map((m) => [m.label, m.submenu.items.map((i) => i.label + (i.accelerator ? ' ' + i.accelerator : ''))]))`));
    const items = Object.fromEntries(menu);
    t.ok('View says Files and Tools, Side Panel, Agents, Home, Jump to (Ctrl+K shown)', ['Files and Tools CmdOrCtrl+Shift+B', 'Side Panel CmdOrCtrl+Shift+D', 'Agents CmdOrCtrl+1', 'Home CmdOrCtrl+Shift+H', 'Jump to... CmdOrCtrl+K'].every((x) => items.View.includes(x)) && !items.View.some((x) => /Navigator|Drawer|Toggle Developer/.test(x)), J(items.View));
    t.ok('Settings is in File with Ctrl+,; a Help menu has What You Can Ask For, Keyboard Shortcuts, Troubleshooting and About', items.File.includes('Settings... CmdOrCtrl+,') && ['What You Can Ask For', 'Keyboard Shortcuts', 'Troubleshooting', 'About Doughnut Workspace'].every((x) => (items.Help || []).includes(x)), J([items.File, items.Help]));
    await p.ev(`(menuAction('help-ask'), 1)`); await ui.waitDlg('What you can ask for');
    t.ok('What you can ask for lists features with a line each, and offers the launch page tips back', await p.ev(`document.querySelectorAll('#dlg .helprow').length >= 6 && /Show the tips on the launch page again/.test($('#dlg').textContent)`));
    await ui.closeAll(); await p.ev(`(menuAction('help-keys'), 1)`); await ui.waitDlg('Keyboard shortcuts');
    t.ok('Keyboard shortcuts lists them with keys', await p.ev(`document.querySelectorAll('#dlg .helpkey kbd').length >= 10 && /Ctrl\\+K/.test($('#dlg').textContent)`));
    await ui.closeAll();
  } finally {
    await ui.closeAll();
    for (const id of made) { await p.ev(`window.api.deleteProject ? true : true`); fs.rmSync(path.join(t.ROOT, 'Project files', id), { recursive: true, force: true }); }
    await p.ev(`(state.settings.userName = ${J(keepName)}, state.settings.tipsHidden = ${keepTips}, state.settings.leftHidden = ${keepLeft}, persistSettings(), refreshProjects().then(() => goHome()).then(() => true))`);
  }
};
