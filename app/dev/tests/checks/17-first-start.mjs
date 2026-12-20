// The installed program's first start (only with --packed: "npm start" always uses the workspace next to the code).
// A fresh data folder has no workspace yet, so the setup window opens: Program Files is refused, a folder with other
// things in it is refused, an empty folder becomes the workspace, and the main window then opens on it.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'First start of the installed program';
export const needsApp = true;
export default async (t) => {
  if (!t.PACKED) return t.ok('skipped: only the installed program has a first-start window (run with --packed)', true);
  const J = JSON.stringify, user = path.join(t.RUN, 'userdata-first-start'), fresh = path.join(t.RUN, 'First start'), busy = path.join(t.RUN, 'Busy folder');
  fs.mkdirSync(fresh, { recursive: true }); fs.mkdirSync(busy, { recursive: true }); fs.writeFileSync(path.join(busy, 'something.txt'), 'x');
  await t.screenErrors('(before the first-start test)');
  await t.stopApp();
  const setup = await t.startSetup(user); t.main = t.mainNow();
  const info = await setup.ev('setup.info()');
  t.ok('the setup window opens and suggests a folder', /Doughnut Workspace$/.test(info.folder) && info.missing === false, J(info));
  await t.main.ev(`__kit.picks.push(${J(process.env.ProgramFiles || 'C:\\Program Files')}); 1`);
  const pf = await setup.ev('setup.browse()');
  t.ok('choosing Program Files is refused straight away (and counted for the caution joke)', /Program Files/.test(pf.error || '') && pf.programFiles === true, J(pf));
  t.ok('a folder with other things in it is refused at Start', /other things in it/.test((await setup.ev(`setup.start(${J(busy)})`)).error || ''));
  await t.main.ev(`__kit.picks.push(${J(fresh)}); 1`);
  const ok = await setup.ev('setup.browse()');
  t.ok('an empty folder is accepted as it is', ok.folder === fresh, J(ok));
  // feature area: Next checks the folder without finishing; the agents step lists what is on this PC; the answers are kept
  t.ok('Next checks the folder without leaving the window', (await setup.ev(`setup.check(${J(fresh)})`)).ok === true && /other things in it/.test((await setup.ev(`setup.check(${J(busy)})`)).error || ''));
  const ags = await setup.ev('setup.agents()');
  t.ok('the agents step gets each known agent with whether it is on this PC, and whether npm is', Array.isArray(ags.agents) && ags.agents.some((a) => a.id === 'opencode' && a.first) && typeof ags.npm === 'boolean', J(ags));
  t.ok('the window shows four steps and the optional note', await setup.ev(`document.querySelectorAll('#steps button').length === 4`));
  // a regression test)
  t.ok('the main area is not a window-drag area, so it scrolls; the side panel still drags the window', await setup.ev(`getComputedStyle(document.getElementById('main')).webkitAppRegion === 'no-drag' && getComputedStyle(document.querySelector('.side')).webkitAppRegion === 'drag'`));
  await setup.ev(`setup.start({ folder: ${J(fresh)}, prefs: { userName: 'Kit', userExperience: 'some', userBudget: 'only', theme: 'stone', installAfter: ['bad id!'], evil: 'x' } })`).catch(() => null);   // the window closes as it answers
  t.page = await t.waitMain(user); t.ui = t.uiOf(t.page); t.main = t.mainNow();
  await t.page.send('Runtime.enable');
  t.ok('the main window opens on the new workspace', (await t.page.ev('window.api.workspaceInfo()')).root === fresh && fs.existsSync(path.join(fresh, 'Project files')) && fs.existsSync(path.join(fresh, 'Agent files')));
  const st = JSON.parse(fs.readFileSync(path.join(fresh, 'settings.json'), 'utf8'));
  t.ok('the first-start answers are in the new workspace settings, only the known ones; an agent id that is not a plain id is dropped', st.userName === 'Kit' && st.userExperience === 'some' && st.userBudget === 'only' && st.theme === 'stone' && !('evil' in st) && !st.firstInstall, J(st));
  t.ok('the choice is remembered in this data folder', JSON.parse(fs.readFileSync(path.join(user, 'location.json'), 'utf8')).root === fresh);
  t.ok('its problems log goes in the workspace, not the program folder', (await t.page.ev(`window.api.logProblem('Kit', 'first start').then(() => true)`)) && fs.existsSync(path.join(fresh, 'debug', 'problems.log')));
};
