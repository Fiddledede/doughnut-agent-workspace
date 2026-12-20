// Things that need the app to start again: an approved add-on changed while the app was closed is held back at start,
// a safe start (--safe-start) runs no plugins and changes no settings, and a normal start brings everything back.
// (The "did not finish starting last time" question is a Windows message box, which the kit cannot press.)
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Restarts: closed-app changes and safe start';
export const needsApp = true;
export default async (t) => {
  const bg = path.join(t.ADDONS, 'echo-tools', 'background.js');
  if (!fs.existsSync(bg)) { t.putAddon('echo-tools'); await t.ui.waitDlg('Echo tools'); await t.ui.press('Install'); await t.sleep(2000); }
  const guards = fs.existsSync(path.join(t.ADDONS, 'guard-tools'));
  await t.page.ev(`state.settings.theme = 'stone'; applyTheme('stone'); persistSettings(); true`); await t.sleep(500);

  // 1. changed while closed
  await t.stopApp();
  fs.writeFileSync(bg, fs.readFileSync(bg, 'utf8').replace("'echo-tools sees '", "'changed while closed: '"));
  let p = await t.restart();
  t.ok('an add-on changed while the app was closed is held for review at start', await t.ui.waitFor('Echo tools'), await t.ui.dlg());
  let a = t.agent(); let tools = await a.tools(); a.end();
  t.ok('and its tool is not offered meanwhile', !tools.includes('echo_test'), tools.join(', '));
  await t.ui.press('Undo change'); await t.sleep(2500);
  a = t.agent(); const r = await a.call('echo_test'); a.end();
  t.ok('Undo change: the approved code is back and its tool works', !r.error && r.text.includes('echo-tools sees'), r.text);
  if (guards) {
    a = t.agent(); const g = await a.call('test_ok'); a.end();
    t.ok('a plugin switched off for crashing works again after a restart', !g.error, g.text.slice(0, 150));
  }
  await t.ui.drain();

  // 2. safe start
  p = await t.restart(['--safe-start']);
  const list = (await p.ev('window.api.listPlugins()')).plugins;
  t.ok('safe start: every plugin and add-on is held back', list.length > 0 && list.every((x) => x.blocked), list.filter((x) => !x.blocked).map((x) => x.id).join(', '));
  a = t.agent(); tools = await a.tools(); a.end();
  t.ok('safe start: agents get only the app\'s own tools (no find, no add-on tools)', !tools.includes('find') && !tools.includes('echo_test') && tools.includes('read_page'), tools.join(', '));
  t.ok('safe start: the saved theme is left alone (Stone, from a plugin)', (await p.ev('state.settings.theme')) === 'stone', await p.ev('state.settings.theme'));
  await t.ui.drain();
  await p.ev(`openSettings('addons')`); await t.sleep(800);
  const safeRow = await t.ui.row('Safe start');
  t.ok('Settings > Add-ons says it is a safe start, with Restart', /Restart/.test(safeRow), safeRow);
  await p.ev(`$('#setdlg').close(); true`);

  // 3. back to normal
  p = await t.restart();
  a = t.agent(); tools = await a.tools(); a.end();
  t.ok('a normal start afterwards: find and the add-on tool are back', tools.includes('find') && tools.includes('echo_test'), tools.join(', '));
  t.ok('and the Stone theme is in use again', (await p.ev(`state.settings.theme + ' ' + THEME_ORDER.includes('stone')`)) === 'stone true');
  await t.ui.drain();
  await p.ev(`state.settings.theme = 'midnight'; applyTheme('midnight'); persistSettings(); true`);
};
