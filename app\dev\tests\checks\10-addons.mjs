// Add-ons: nothing runs until approved in the review pop-up. A content add-on (a theme), a change to it (Undo change,
// then Keep change), a power add-on whose agent tool reads the workspace, and one that breaks the rules.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Add-ons and their approval';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, theme = path.join(t.ADDONS, 'sunset-theme', 'plugin.js');
  const recolour = (from, to) => fs.writeFileSync(theme, fs.readFileSync(theme, 'utf8').replace(from, to));
  t.putAddon('sunset-theme');
  t.ok('a new add-on brings up the review pop-up', await ui.waitDlg('Sunset'), await ui.dlg());
  t.ok('before approval it does not run', !(await p.ev(`THEME_ORDER.includes('sunset')`)));
  t.ok('its code is folded under "Show code" (the maintainer, step 14), and opens to show it', !(await ui.dlg()).includes('d.themes.add') && /Show code \(\d+ files?\)/.test(await ui.dlg()) && await p.ev(`($('#dlg details.codefold').open = true, $('#dlg').innerText.includes('d.themes.add'))`), (await ui.dlg()).slice(0, 300));
  await ui.press('Install'); await t.sleep(800);
  t.ok('Install: the theme is there at once', await p.ev(`THEME_ORDER.includes('sunset')`));
  recolour('hsl(20 30% 20%)', 'hsl(20 60% 30%)');
  t.ok('a change to an approved add-on asks again, as a change', await ui.waitDlg('Undo change'), await ui.dlg());
  await ui.press('Undo change'); await t.sleep(800);
  t.ok('Undo change puts the approved file back', fs.readFileSync(theme, 'utf8').includes('hsl(20 30% 20%)'));
  await t.sleep(2000);
  t.ok('and does not ask again about its own undo', !(await ui.dlg()), await ui.dlg());
  recolour('hsl(20 30% 20%)', 'hsl(20 60% 30%)');
  await ui.waitDlg('Keep change'); await ui.press('Keep change'); await t.sleep(800);
  t.ok('Keep change: the new colour is in use', (await p.ev(`THEMES.sunset && THEMES.sunset.vars['--bg']`)) === 'hsl(20 60% 30%)');

  t.putAddon('echo-tools');
  const pop = await ui.waitDlg('Echo tools') ? await ui.dlg() : '';
  t.ok('a power add-on\'s review names its powers', /read-workspace|read your workspace|power/i.test(pop), pop.slice(0, 300));
  await ui.press('Install'); await t.sleep(2500);
  const a = t.agent(); const tools = await a.tools(); const r = await a.call('echo_test', { say: 'hi' }); a.end();
  t.ok('its agent tool is offered to a new session and reads the workspace', tools.includes('echo_test') && r.text.includes('2 projects'), r.text);

  t.putAddon('bad-content');
  let bad = ''; for (let i = 0; i < 40 && !/cannot be used/.test(bad); i++) { await t.sleep(200); bad = await p.ev(`[...document.querySelectorAll(".ptoast")].map((x) => x.textContent).join(" || ")`); }   // a problem is a toast since stage 10f
  t.ok('a content add-on with a background part is refused with the reason', /cannot be used/.test(bad) && /power add-on/.test(bad) && !(await p.ev(`plugins.has('bad-content')`)), bad.slice(0, 300));
  await ui.closeAll();
  fs.rmSync(path.join(t.ADDONS, 'bad-content'), { recursive: true, force: true });

  await p.ev(`openSettings('addons')`); await t.sleep(800);
  const row = await ui.row('Sunset theme');
  t.ok('Settings > Add-ons shows it as a content add-on from the add-ons folder', /Content add-on/i.test(row) && /Add-ons folder/.test(row), row);
  // Uninstall is in its "…" since stage 10e
  await p.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === 'Sunset theme'); r.querySelector('button[aria-label^="More for"]').click(); })()`); await t.sleep(200);
  // it must be on top, not behind Settings (a regression test)
  t.ok('the "…" menu opens above Settings, where it can be clicked', await p.ev(`(() => { const m = $('#ctx'), r = m.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!at && m.contains(at); })()`));
  t.ok('…and its Uninstall entry keeps the menu\'s look inside the pop-up: red words on the menu, not a solid red button (the maintainer, step 14)', await p.ev(`(() => { const b = [...document.querySelectorAll('#ctx button')].find((x) => x.textContent.startsWith('Uninstall')), s = getComputedStyle(b); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.color !== getComputedStyle(document.querySelector('#ctx button')).color; })()`));
  await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent.startsWith('Uninstall')).click(); true`);
  await ui.waitDlg('Uninstall'); await ui.press('Uninstall'); await t.sleep(1200);
  t.ok('Uninstall: folder gone (to the Recycle Bin) and the theme with it', !fs.existsSync(path.join(t.ADDONS, 'sunset-theme')) && !(await p.ev(`THEME_ORDER.includes('sunset')`)));
  await ui.closeAll();
};
