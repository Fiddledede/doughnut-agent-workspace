// Stage 10e (design pass, the maintainer 2026-11-16): Settings reorganised into eleven tabs with cards and switches, the agent list and
// each agent's own page, Storage, Add-ons in folding groups, About; the small pop-ups with Cancel at the right end; Project
// settings with its cover as a picture and its style as tiles. Settings are put back as they were.
export const title = 'Settings and pop-ups (stage 10e)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const waitFor = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const keep = await p.ev(`JSON.stringify({ planLimitsOff: state.settings.planLimitsOff, pageW: state.settings.pageW, pageFull: state.settings.pageFull })`);
  const names = () => p.ev(`[...document.querySelectorAll('#setdlg .setmain .sname')].map((x) => x.textContent)`);
  try {
    await p.ev(`(openSettings('appearance'), 1)`); await t.sleep(300);
    t.ok('twelve tabs, each with its icon: Agents split into Agents, Permissions and Notifications; About you, Storage and About; Code (step 17)', J(await p.ev(`[...document.querySelectorAll('#setdlg .setnav button')].map((b) => b.textContent)`)) === J(['Appearance', 'Pages and boards', 'Code', 'Agents', 'Permissions', 'Notifications', 'About you', 'Accounts', 'Storage', 'Add-ons', 'Troubleshooting', 'About']) && (await p.ev(`[...document.querySelectorAll('#setdlg .setnav button')].every((b) => b.querySelector('svg'))`)));
    t.ok('rows sit in cards, and on/off settings are switches', await p.ev(`document.querySelectorAll('#setdlg .scard').length >= 2 && [...document.querySelectorAll('#setdlg input.stoggle')].every((c) => c.getAttribute('role') === 'switch')`));
    t.ok('Appearance: no spell check here any more (it is about writing)', !(await names()).includes('Spell check'));
    await p.ev(`(openSettings('pages'), 1)`); await t.sleep(200);
    t.ok('Pages and boards: spell check under Writing; no Card size (it is on every board\'s bar)', (await names()).includes('Spell check') && !(await names()).includes('Card size'));
    await p.ev(`(() => { delete state.settings.pageW; delete state.settings.pageFull; persistSettings(); return 1; })()`);
    await p.ev(`openPage('sample-project', 'welcome').then(() => true)`); await t.sleep(300);
    t.ok('a new reading view defaults to the full window with a 1,000 px fixed-width option', await p.ev(`$('#pDoc').classList.contains('full') && getComputedStyle($('#pageView')).getPropertyValue('--w').trim() === '1000px' && state.settings.pageFull !== false`));
    await p.ev(`(openSettings('pages'), 1)`); await t.sleep(200);
    t.ok('Fill the window is on by default, and Reading width is disabled until it is switched off', await p.ev(`(() => { const fill = [...document.querySelectorAll('#setdlg .srow')].find((r) => r.querySelector('.sname')?.textContent === 'Fill the window'), width = $('#rwRange'); return fill.querySelector('input').checked && width.input.disabled; })()`));
    await p.ev(`(openSettings('permissions'), 1)`); await t.sleep(200);
    const perm = await names();
    t.ok('Permissions holds the default level, the careful ones, approved programs, the everyday ones and the rules file', ['Default permissions', 'Approved programs', 'Check in every', 'Rules agents read'].every((n) => perm.includes(n)), J(perm));
    await p.ev(`(openSettings('notifications'), 1)`); await t.sleep(200);
    t.ok('Notifications holds the Windows notices and the sounds', ['Sound', 'Windows notification when an agent finishes'].every((n) => (perm.includes(n) ? false : true)) && (await names()).includes('Sound'));
    await p.ev(`(openSettings('agents'), 1)`); await t.sleep(1500);
    t.ok('Agents lists the agents; each row opens the agent\'s own page', await p.ev(`document.querySelectorAll('#setdlg .agprog.agopen').length >= 1`));
    const first = await p.ev(`(() => { const r = document.querySelector('#setdlg .agprog.agopen .agpinfo'); const n = r.querySelector('.agpname, b').textContent; r.click(); return n; })()`); await t.sleep(800);
    t.ok('an agent\'s page: the path back, its program, sign-in, its own switch and its trust levels', await p.ev(`!!$('#setdlg .crumb') && $('#setdlg .crumb').textContent.includes(${J(first)}) && document.querySelectorAll('#setdlg .agprog').length === 1 && !$('#setdlg .agpall') && /Signed in/.test($('#setdlg .setmain').textContent) && /Trust levels/i.test($('#setdlg .setmain').textContent)`));
    const id = await p.ev(`setAgent`);
    await p.ev(`(() => { const c = [...document.querySelectorAll('#setdlg .setmain input.stoggle')][0]; if (!c.checked) c.click(); c.click(); return 1; })()`); await t.sleep(300);
    t.ok('its own switch turns its plan limits off for it alone', (await p.ev(`(state.settings.planLimitsOff || {})[${J(id)}] === true && state.settings.planLimits !== false`)));
    const back = await p.ev(`(() => { $('#setdlg .crumbback').click(); return { crumb: !!$('#setdlg .crumb'), agents: document.querySelectorAll('#setdlg .agprog').length, selected: setAgent }; })()`);
    t.ok('the path back returns to the list', !back.crumb && !back.selected && await waitFor(() => p.ev(`document.querySelectorAll('#setdlg .agprog').length > 1`)), J(back));
    await p.ev(`(openSettings('workspace'), 1)`); await t.sleep(1500);
    const store = await p.ev(`[...document.querySelectorAll('#setdlg .storerow')].map((r) => r.querySelector('b').textContent + '|' + (r.querySelector('.permtag') ? 'size' : '') + '|' + [...r.querySelectorAll('button')].map((b) => b.textContent).join('+'))`);
    t.ok('Storage lists every folder, the size beside its name, Open, Move for the workspace', store.some((s) => /^Workspace\|size\|Open\+Move…$/.test(s)) && store.some((s) => s.startsWith('Page history|')) && store.some((s) => s.startsWith('Backups|')), J(store));
    await p.ev(`(openSettings('addons'), 1)`); await t.sleep(400);
    t.ok('Add-ons: groups that fold (open to begin with), no "switches at once"', await p.ev(`document.querySelectorAll('#setdlg .sfold').length >= 2 && [...document.querySelectorAll('#setdlg .sfold')].every((b) => b.getAttribute('aria-expanded') === 'true') && !/switches at once/.test($('#setdlg .setmain').textContent)`));
    const addonsHelp = await p.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === 'Add-on help'); return r?.innerText || ''; })()`);
    t.ok('Add-on settings explain official installs, Agent help, manual folder contents and third-party review', /official releases/.test(addonsHelp) && /in-app Agent/.test(addonsHelp) && /plugin\.json and plugin\.js/.test(addonsHelp) && /does not install third-party/.test(addonsHelp) && await p.ev(`!![...document.querySelectorAll('#setdlg button')].find((b) => b.textContent === 'Open Doughnut Add-ons folder')`), addonsHelp);
    await p.ev(`[...document.querySelectorAll('#setdlg .sfold')].find((b) => /Themes/.test(b.textContent)).click(); true`); await t.sleep(200);
    t.ok('…a group folds away', !(await names()).includes('Standard themes'));
    await p.ev(`[...document.querySelectorAll('#setdlg .sfold')].find((b) => /Themes/.test(b.textContent)).click(); true`); await t.sleep(200);
    t.ok('…and opens again', (await names()).includes('Standard themes'));
    await p.ev(`(openSettings('about'), 1)`); await t.sleep(500);
    t.ok('About: the version and what the app is made with, with licences', await p.ev(`/Version \\d/.test($('#setdlg .setmain').textContent) && document.querySelectorAll('#setdlg .storerow.credit').length >= 8 && /SIL Open Font License/.test($('#setdlg .setmain').textContent)`));
    await ui.closeAll();

    // the small pop-ups: the action, then Cancel at the right end; a deleting one starts on Cancel
    await p.ev(`(window.__c = confirmBox('Delete board?', 'Delete the board?', 'Delete board', true), 1)`); await t.sleep(200);
    t.ok('a confirm: the action first, Cancel at the right end; deleting starts on Cancel and is solid red', await p.ev(`(() => { const b = [...$('#dlg .row').querySelectorAll('button')]; return b.map((x) => x.textContent).join('|') === 'Delete board|Cancel' && document.activeElement === b[1] && getComputedStyle(b[0]).backgroundColor !== getComputedStyle(b[1]).backgroundColor; })()`));
    await ui.closeAll();
    await p.ev(`(window.__c = confirmBox('Restart?', 'Restart now?', 'Restart'), 1)`); await t.sleep(200);
    t.ok('a confirm that does not delete starts on its action', await p.ev(`document.activeElement && document.activeElement.textContent === 'Restart'`));
    await ui.closeAll();
    await p.ev(`(window.__c = ask('Rename board', [{ key: 'title', label: 'Board name', value: 'Ideas' }], 'Rename'), 1)`); await t.sleep(200);
    t.ok('a question: Rename, then Cancel', (await p.ev(`[...$('#dlg .row').querySelectorAll('button')].map((x) => x.textContent).join('|')`)) === 'Rename|Cancel');
    await ui.closeAll();
    await p.ev(`(window.__c = choiceBox('Which version?', 'Keep one.', ['Theirs', 'Mine']), 1)`); await t.sleep(200);
    t.ok('a choice: its options, then Cancel at the right end, starting on the main one', await p.ev(`(() => { const b = [...$('#dlg .row').querySelectorAll('button')]; return b.map((x) => x.textContent).join('|') === 'Theirs|Mine|Cancel' && document.activeElement === b[1]; })()`));
    await ui.closeAll();

    // Project settings: the cover as a picture, the style as tiles, Save then Cancel
    await p.ev(`(editProject('sample-project'), 1)`); await t.sleep(800);
    t.ok('Project settings: the cover as a picture with Change, the style as two tiles, Save then Cancel', await p.ev(`!!$('#dlg .pdcoverpic') && document.querySelectorAll('#dlg .pdstyle').length === 2 && [...$('#dlg form > .row').querySelectorAll('button')].map((x) => x.textContent).join('|') === 'Save|Cancel'`));
    await ui.closeAll();

    // a regression test: a cropped cover spilled over the whole pop-up; going back to Standard needed an agent
    const fs = await import('node:fs'), path = await import('node:path');
    const dir = path.join(t.ROOT, 'Project files', 'cvr'); fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    const png = Buffer.from(await p.ev(`(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#c96'; x.fillRect(0, 0, 300, 600); return c.toDataURL('image/png').split(',')[1]; })()`), 'base64');
    fs.writeFileSync(path.join(dir, 'assets', 'tall.png'), png);
    fs.writeFileSync(path.join(dir, 'project.json'), J({ title: 'Cover kit', created: Date.now(), coverPick: 'tall.png', coverCrop: { file: 'tall.png', cx: 0.5, cy: 0.14, vw: 0.99 } }));
    fs.writeFileSync(path.join(dir, 'kit.css'), ':root { --k-accent: #2a7; }\n');
    try {
      await p.ev(`refreshProjects().then(() => { editProject('cvr'); return true; })`); await t.sleep(900);
      t.ok('a cropped cover stays inside its frame in Project settings (the form shows)', await p.ev(`(() => { const f = $('#dlg .pdcoverpic').getBoundingClientRect(), im = $('#dlg .pdcoverpic img'); const r = im.getBoundingClientRect(), x = document.elementFromPoint(f.left + f.width / 2, f.bottom + 30); return !!im && $('#dlg .pdcoverpic').contains(document.elementFromPoint(f.left + 5, f.top + 5)) && !im.contains(x) && getComputedStyle($('#dlg .pdcoverpic')).position === 'relative' && r.width > 0; })()`));
      t.ok('the style tiles preview a page: Custom with the project\'s own look, on', await p.ev(`(() => { const t = [...document.querySelectorAll('#dlg .pdstyle')]; return t.length === 2 && t[1].getAttribute('aria-pressed') === 'true' && t.every((x) => { const fr = x.querySelector('.pdth iframe'); return fr && fr.getAttribute('sandbox') === '' && /Opening day/.test(fr.srcdoc); }) && /#2a7/.test(t[1].querySelector('iframe').srcdoc) && !/#2a7/.test(t[0].querySelector('iframe').srcdoc); })()`));
      await p.ev(`document.querySelector('#dlg .pdstyle').click(); true`); await t.sleep(300);
      t.ok('Standard warns that the project\'s own style cannot be brought back here', /cannot be brought back/.test(await p.ev(`(document.querySelector('dialog.ontop') || {}).textContent || ''`)));
      await p.ev(`[...document.querySelectorAll('dialog.ontop button')].find((b) => b.textContent === 'Use the standard style').click(); true`); await t.sleep(1500);
      t.ok('…and the app removes it itself (kit.css to the Recycle Bin), no agent needed', !fs.existsSync(path.join(dir, 'kit.css')) && !(await p.ev(`(state.projects.find((x) => x.id === 'cvr') || {}).look`)));
    } finally { await ui.closeAll(); fs.rmSync(dir, { recursive: true, force: true }); await p.ev(`refreshProjects().then(() => true)`); }

    // Settings' room (step 18c, the maintainer 2026-11-29): the whole window under the top bar; the tab's title, search and × above it;
    // one short line per setting, the rest behind More; every control named; search puts the best match first
    await p.ev(`(openSettings('agents'), 1)`); await t.sleep(600);
    t.ok('Settings fills the window under the top bar, with the tab\'s title, the search and × at the top', await p.ev(`(() => { $('#setdlg').getAnimations().forEach((a) => a.finish()); const r = $('#setdlg').getBoundingClientRect(); return Math.round(r.top) === 44 && Math.round(r.width) === innerWidth && Math.round(r.bottom) === innerHeight && $('#setdlg .sethead .settitle').textContent === 'Agents' && !!$('#setdlg .sethead .setsearch') && !$('#setdlg .setmain .settitle'); })()`));
    const more = await p.ev(`(() => { const row = [...document.querySelectorAll('#setdlg .srow')].find((x) => /Jump to what an agent just changed/.test(x.textContent)); const b = row.querySelector('.smore'), long = row.querySelector('.smoretext'); const before = long.hidden; b.click(); return { sum: row.querySelector('.ssum').textContent, before, after: long.hidden, exp: b.getAttribute('aria-expanded'), tips: document.querySelectorAll('#setdlg .sinfo').length }; })()`);
    t.ok('a long explanation shows one short line, the rest opens under it with More; no hover "i" tips', more.sum.length < 100 && more.before === true && more.after === false && more.exp === 'true' && more.tips === 0, J(more));
    t.ok('every switch, list and box in a settings row is named for screen readers', await p.ev(`(() => { for (const tab of ['appearance', 'pages', 'agents', 'permissions', 'notifications', 'code']) { openSettings(tab); if ([...document.querySelectorAll('#setdlg .sctl input, #setdlg .sctl select')].some((x) => !x.getAttribute('aria-label') && !x.labels.length)) return tab; } return true; })()`));
    const found = await p.ev(`(() => { setQuery = 'sound'; openSettings(); const g = [...document.querySelectorAll('#setdlg .setgroup')].map((x) => x.textContent), n = document.querySelector('#setdlg .sname').textContent; setQuery = ''; return [g[0], n]; })()`);
    t.ok('searching "sound" shows the Sound switch first, before Accounts (which only matches "Freesound")', found[0] === 'Notifications' && found[1] === 'Sound', J(found));
    await p.ev(`(openSettings('agents'), 1)`); await t.sleep(1500);
    t.ok('the agent list: each name is a button that opens its page; what an agent costs is on its own page, not the list', await p.ev(`(() => { return document.querySelectorAll('#setdlg .agpname').length >= 1 && !document.querySelector('#setdlg .agprog[role=button]') && !document.querySelector('#setdlg .agpcost'); })()`));
    // Windows high contrast (emulated): the picked section and an on switch look different from the rest (step 18)
    await p.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'forced-colors', value: 'active' }] }); await t.sleep(300);
    const hc = await p.ev(`(() => { openSettings('notifications'); const bg = (e) => getComputedStyle(e).backgroundColor; const on = $('#setdlg .setnav button.on'), off = [...document.querySelectorAll('#setdlg .setnav button')].find((b) => !b.classList.contains('on')); const sw = [...document.querySelectorAll('#setdlg input.stoggle')]; const a = sw.find((x) => x.checked), b = sw.find((x) => !x.checked); return { nav: bg(on) !== bg(off), sw: !a || !b || bg(a) !== bg(b) }; })()`);
    await p.send('Emulation.setEmulatedMedia', { media: '', features: [] });
    t.ok('in Windows high contrast the picked Settings section and an on switch still stand out', hc.nav && hc.sw, J(hc));
    await p.ev(`openSettings('agents')`); await t.sleep(150);
    await p.ev(`window.__realShowMenu = window.api.showMenu; window.api.showMenu = () => {}; $('#menuBtn').click(); true`); await t.sleep(150);
    t.ok('the top menu can be clicked while Settings remains open', await p.ev(`$('#setdlg').open && setTab === 'agents'`));
    await p.ev(`window.api.showMenu = window.__realShowMenu; delete window.__realShowMenu; true`);
  } finally {
    await p.ev(`(() => { const k = ${keep}; if (k.planLimitsOff === undefined) delete state.settings.planLimitsOff; else state.settings.planLimitsOff = k.planLimitsOff; if (k.pageW === undefined) delete state.settings.pageW; else state.settings.pageW = k.pageW; if (k.pageFull === undefined) delete state.settings.pageFull; else state.settings.pageFull = k.pageFull; persistSettings(); setAgent = ''; return 1; })()`);
    await ui.closeAll();
  }
};
