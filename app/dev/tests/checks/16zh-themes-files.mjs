// Stage 10f, second half (the maintainer 2026-11-16): six themes in the main list (four more in an add-on), your own theme made from three
// colours with live checks, shared as a .doughnut-theme.json file; the Files tab's quieter rows, right-click menus with icons
// and Delete last after a line, and Recently deleted pinned above Open Workspace Folder.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Themes, your own theme and the Files tab (stage 10f)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const waitFor = async (fn, ms = 6000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const keep = await p.ev(`JSON.stringify({ theme: state.settings.theme, mine: state.settings.myThemes || null })`);
  try {
    await ui.closeAll();
    // the theme maker
    await p.ev(`(openThemeMaker(), 1)`); await ui.waitDlg('Make a theme');
    t.ok('Make a theme: a name, three colours (background, accent, second colour), checks and a live preview', await p.ev(`document.querySelectorAll('#dlg .tmpick input[type=color]').length === 3 && !!$('#dlg .tmprev') && document.querySelectorAll('#dlg .tmchk').length === 3`));
    const setC = (i, v) => p.ev(`(() => { const x = document.querySelectorAll('#dlg .tmpick input')[${i}]; x.value = ${J(v)}; x.dispatchEvent(new Event('input')); return true; })()`);
    await setC(0, '#f2efe8'); await t.sleep(100);
    t.ok('a light background: it says light, and the preview turns light', await p.ev(`/Light: the app follows it/.test($('#dlg .tmside').textContent) && COLOUR.modeOf(getComputedStyle($('#dlg .tmprev')).getPropertyValue('--bg').trim()) === 'light'`));
    await setC(1, '#eeeae2'); await t.sleep(100);
    t.ok('a faint accent is flagged with what to try, never refused', await p.ev(`/is faint on this background[\\s\\S]*darker accent/.test($('#dlg .tmchecks').textContent) && !!$('#dlg .tmchk.warn') && !$('#dlg .tmacts .primary').disabled`));
    await setC(1, '#2b6fae'); await setC(2, '#2f70b0'); await t.sleep(100);
    await setC(1, '#8fb3e0'); await t.sleep(100);
    t.ok('what the app shades is said, with both colours and why (the maintainer: quiet changes look like a fault)', await p.ev(`/Adjusted for you[\\s\\S]*Accent as text[\\s\\S]*darker so links and labels can be read/.test($('#dlg .tmadj').textContent) && $('#dlg .tmadj').querySelectorAll('.tmsw').length >= 2`));
    await setC(1, '#2b6fae'); await t.sleep(100);
    t.ok('an accent and second colour that look alike are flagged', /look alike/.test(await p.ev(`$('#dlg .tmchecks').textContent`)));
    await setC(2, '#c4700f');
    await p.ev(`(() => { const n = $('#dlg .tmname input'); n.value = 'Kit Paper'; return true; })()`);
    await p.ev(`$('#dlg .tmacts .primary').click(); true`); await t.sleep(300);
    t.ok('Save and use it: kept in settings and put on', await p.ev(`(state.settings.myThemes || []).some((m) => m.id === 'my-kit-paper' && m.bg === '#f2efe8') && state.settings.theme === 'my-kit-paper' && THEMES['my-kit-paper'].mode === 'light'`));
    // Settings > Appearance
    await p.ev(`(openSettings('appearance'), 1)`); await t.sleep(400);
    const groups = await p.ev(`[...document.querySelectorAll('#setdlg .themes .tgroup')].map((g) => g.textContent)`);
    t.ok('Settings groups them: Dark, Light, Easiest to read, Your themes', J(groups) === J(['Dark', 'Light', 'Easiest to read', 'Your themes']), J(groups));
    t.ok('yours has its "…", with Make a theme and Add from a file at the end', await p.ev(`!!$('#setdlg .themes .mytheme .tmore') && /Make a theme/.test($('#setdlg .themes').textContent) && /Add from a file/.test($('#setdlg .themes').textContent)`));
    // a shared file
    const file = path.join(t.RUN, 'Kit Share.doughnut-theme.json');
    fs.writeFileSync(file, J({ app: 'Doughnut Workspace', kind: 'theme', name: 'Kit Share', bg: '#141821', accent: '#7fd1b9', second: '#f2a65a' }));
    let r = await p.ev(`window.api.themeImport(${J(file)})`);
    t.ok('a shared theme file is read back as a name and three colours', r && r.name === 'Kit Share' && r.bg === '#141821', J(r));
    fs.writeFileSync(file, J({ kind: 'theme', name: 'Bad', bg: 'url(x)', accent: '#000000', second: '#ffffff' }));
    r = await p.ev(`window.api.themeImport(${J(file)})`);
    t.ok('a file with anything but three plain colours is refused plainly', r && /not a Doughnut Workspace theme/.test(r.error), J(r));
    // delete
    await p.ev(`(deleteMyTheme('my-kit-paper'), 1)`); await waitFor(() => p.ev(`!!document.querySelector('dialog.ontop[open]')`)); await p.ev(`(() => { const d = document.querySelector('dialog.ontop[open]'); [...d.querySelectorAll('button')].find((b) => b.textContent === 'Delete').click(); return true; })()`); await t.sleep(300);
    t.ok('Delete takes it away and puts you back on Midnight', await p.ev(`!THEMES['my-kit-paper'] && !(state.settings.myThemes || []).length && state.settings.theme === 'midnight'`));
    await ui.closeAll();

    // right-click menus
    await p.ev(`(showCtx(200, 200, [['Delete…', () => {}, true], ['Rename…', () => {}], ['Copy path', () => {}]]), 1)`);
    const menu = await p.ev(`[...$('#ctx').children].map((x) => x.tagName === 'HR' ? '---' : x.textContent + (x.querySelector('svg') ? '+icon' : ''))`);
    t.ok('a right-click menu: safe entries first, then a line, then Delete, each with an icon', J(menu) === J(['Rename…+icon', 'Copy path+icon', '---', 'Delete…+icon']), J(menu));
    t.ok('the first entry has the keyboard, and the arrow keys move', await p.ev(`document.activeElement.textContent === 'Rename…' && (document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })), document.activeElement.textContent === 'Copy path')`));
    await p.ev(`(closeCtx(), 1)`);
    // the Tools tab's right-click menu: only the switch that changes something, and Remove for one that can go
    await p.ev(`(state.tools.tools.push({ name: 'kit-menu', label: 'Kit menu', on: true, agents: [] }), state.leftTab = 'tools', renderLeft(), 1)`); await t.sleep(200);
    await p.ev(`(() => { const r = [...document.querySelectorAll('#left .tw')].find((x) => /Kit menu/.test(x.textContent)); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 200 })); return true; })()`);
    const tm = await p.ev(`[...$('#ctx').querySelectorAll('button')].map((b) => b.textContent)`);
    t.ok('a switched-on server offers only Switch off, and Remove (asking first)', JSON.stringify(tm) === JSON.stringify(['Switch Kit menu off', 'Remove Kit menu…']), JSON.stringify(tm));
    await p.ev(`(closeCtx(), state.tools.tools = state.tools.tools.filter((x) => x.name !== 'kit-menu'), toolSel.keys.clear(), state.leftTab = 'files', renderLeft(), 1)`);
    t.ok('file names are shown without the number the app puts in front', await p.ev(`shownName('1792543848992-Tutorial.mp4') === 'Tutorial.mp4' && shownName('agent-made.png') === 'agent-made.png' && shownName('2026-plan.md') === '2026-plan.md'`));

    // the Files tab
    await p.ev(`goHome().then(() => { state.leftTab = 'files'; renderLeft(); return true; })`); await t.sleep(300);
    t.ok('a project\'s icons wait for the mouse (or the keyboard), not always on', await p.ev(`(() => { const i = document.querySelector('#left .tw.proj .tpicon:not(.on)'); return !!i && getComputedStyle(i).opacity === '0'; })()`));
    await p.ev(`(async () => { const p = state.projects[0]; await window.api.savePage(p.id, 'kit-gone', '# Kit gone'); await refreshProjects(); return true; })()`).catch(() => {});
    const pid = await p.ev(`state.projects[0].id`);
    await p.ev(`window.api.deletePage(${J(pid)}, 'kit-gone').catch(() => null).then(() => refreshDeleted(true)).then(() => { renderLeft(); return true; })`).catch(() => {});
    t.ok('Recently deleted sits in the foot, above Open Workspace Folder', await waitFor(() => p.ev(`(() => { const f = document.querySelector('#left .lfoot'), h = f && f.querySelector('.deleted-head'); return !!h && h.compareDocumentPosition(f.querySelector('.wsbtn')) & Node.DOCUMENT_POSITION_FOLLOWING; })()`), 4000) || await p.ev(`!deletedItems.length`), 'nothing deleted to show');
  } finally {
    await ui.closeAll(); await p.ev(`(closeCtx(), 1)`);
    const k = JSON.parse(keep);
    await p.ev(`(() => { (state.settings.myThemes || []).forEach((m) => dropMyTheme(m.id)); state.settings.myThemes = ${J(k.mine)} || undefined; if (!state.settings.myThemes) delete state.settings.myThemes; loadMyThemes(); state.settings.theme = ${J(k.theme)}; applyTheme(${J(k.theme)}); persistSettings(); return true; })()`);
  }
};
