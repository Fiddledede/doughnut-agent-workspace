// The app starts on the sample workspace with every built-in part working.
export const title = 'Start-up';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t;
  if (t.PACKED) t.ok('this run tests the trial-packed program', /win-unpacked/.test(await t.main.ev('process.execPath')), await t.main.ev('process.execPath'));
  t.ok('screen code loaded (render, openSettings, openPage, applyTheme)', await p.ev(`[typeof render, typeof openSettings, typeof openPage, typeof applyTheme].every((x) => x === 'function')`));
  const projects = await p.ev(`state.projects.map((x) => x.title).sort().join(', ')`);
  t.ok('both sample projects are listed', projects === 'Sample Project, Second Project', projects);
  t.ok('no start-up errors', !(await p.ev('errors.length')), await p.ev('errors.join(" / ")'));
  const broken = await p.ev(`[...plugins.values()].filter((x) => x.error).map((x) => x.label.id + ': ' + x.error).join(' / ')`);
  t.ok('every built-in plugin loaded', !broken, broken);
  // a pop-up at start would be a surprise on a fresh workspace (except the "tools set up outside the app" notice, which
  // depends on this PC's own agent settings, not on the app)
  const pop = await ui.dlg();
  t.ok('no unexpected pop-up at start', !pop || /outside the app/i.test(pop), pop.slice(0, 300));
  await ui.closeAll();
  let st = {};
  for (let i = 0; i < 25; i++) { st = await p.ev('window.api.pluginStatus()'); if (st.search && st.search.state === 'running') break; await t.sleep(200); }
  t.ok('the Search plugin\'s helper is running with its find tool', st.search && st.search.state === 'running' && st.search.tools.includes('find'), JSON.stringify(st.search));
  t.ok('the theme is the one in settings (Midnight)', (await p.ev('state.settings.theme')) === 'midnight');
};
