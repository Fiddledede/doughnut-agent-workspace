// The workspace as a whole (run last: it moves the workspace and back): a backup, moving the workspace to a new place,
// switching to another one and back, and the app restarting itself. The agent tools must follow the workspace each time.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Backup, moving and switching the workspace, restart';
export const needsApp = true;
export default async (t) => {
  let p = t.page; const api = (x) => p.ev('window.api.' + x), J = JSON.stringify;
  const waitScreen = async () => { for (let i = 0; i < 60; i++) { try { if (await p.ev(`typeof state === 'object' && Array.isArray(state.projects) && state.projects.length > 0`)) return true; } catch { /* reloading */ } await t.sleep(250); } return false; };
  const listProjects = async (root) => { const a = t.agent(null, root); try { return (await a.call('list_projects')).text; } finally { a.end(); } };

  // backup
  const bdir = path.join(t.RUN, 'Backups'); fs.mkdirSync(bdir, { recursive: true });
  const keep = await p.ev('JSON.stringify(state.settings)');
  await api(`saveSettings(${J({ ...JSON.parse(keep), backup: { on: true, dir: bdir, minutes: 30, keepDays: 14 } })})`);
  const b = await api(`backupNow()`);
  const cur = path.join(bdir, 'Doughnut Backup', 'current');
  t.ok('backup-now copies the workspace into the backup folder', b && b.ok && b.copied > 5 && fs.existsSync(path.join(cur, 'Project files', 'sample-project', 'pages', 'welcome.md')), J(b) + ' | ' + (fs.existsSync(path.join(bdir)) ? fs.readdirSync(bdir).join(',') : ''));
  const b2 = await api(`backupNow()`);
  t.ok('a second backup straight after copies only what changed', b2.ok && b2.copied <= 2, J(b2));
  await api(`saveSettings(${J({ ...JSON.parse(keep), backup: { on: true, dir: path.join(t.ROOT, 'inside') } })})`); fs.mkdirSync(path.join(t.ROOT, 'inside'), { recursive: true });
  t.ok('a backup folder inside the workspace is refused', /inside the workspace/.test((await api(`backupNow()`)).error || ''));
  fs.rmSync(path.join(t.ROOT, 'inside'), { recursive: true, force: true });
  await api(`saveSettings(${keep})`);

  // moving the workspace
  const parent = path.join(t.RUN, 'Moved here'); fs.mkdirSync(parent, { recursive: true });
  t.ok('plan-workspace: a cancelled picker changes nothing', (await api(`planWorkspace('move')`)).cancelled === true);
  await t.main.ev(`__kit.picks.push(${J(path.join(t.ROOT, 'Project files'))}); 1`);
  t.ok('plan-workspace refuses a place inside the current workspace', /inside the current workspace/.test((await api(`planWorkspace('move')`)).error || ''));
  await t.main.ev(`__kit.picks.push(${J(parent)}); 1`);
  const plan = await api(`planWorkspace('move')`), target = path.join(parent, 'Doughnut Workspace');
  t.ok('plan-workspace: a "Doughnut Workspace" folder in the chosen place', plan.ok && plan.target === target && plan.from === t.ROOT, J(plan));
  t.ok('do-workspace refuses a place that was not checked first', /not checked first/.test((await api(`doWorkspace('move', ${J(path.join(t.RUN, 'Somewhere else'))})`)).error || '') && !fs.existsSync(path.join(t.RUN, 'Somewhere else')));
  const done = await p.ev(`window.api.doWorkspace('move', ${J(target)})`).catch((e) => ({ reloaded: e.message }));
  await t.sleep(1500); await waitScreen();
  t.ok('do-workspace (move): a checked copy, then the app switches to it', fs.existsSync(path.join(target, 'Project files', 'sample-project', 'project.json')) && (await api(`workspaceInfo()`)).root === target, J(done));
  t.ok('the old folder is left alone', fs.existsSync(path.join(t.ROOT, 'Project files', 'sample-project', 'project.json')));
  t.ok('the choice is remembered for the next start', JSON.parse(fs.readFileSync(path.join(t.USER, 'location.json'), 'utf8')).root === target);
  await t.sleep(1500);
  t.ok('agents in the moved workspace reach the app', (await listProjects(target)).includes('Sample Project'));
  t.ok('agents still set up for the old place are told the app is not there', /isn.t open|not open|start it/i.test(await listProjects(t.ROOT)), await listProjects(t.ROOT));

  // switching back to an existing workspace
  await t.main.ev(`__kit.picks.push(${J(path.join(t.RUN, 'Backups'))}); 1`);
  t.ok('plan-workspace (use): a folder that is not a workspace is refused', /does not look like a workspace/.test((await api(`planWorkspace('use')`)).error || ''));
  await t.main.ev(`__kit.picks.push(${J(t.ROOT)}); 1`);
  const back = await api(`planWorkspace('use')`);
  t.ok('plan-workspace (use) accepts the old workspace', back.ok && back.target === t.ROOT, J(back));
  await p.ev(`window.api.doWorkspace('use', ${J(t.ROOT)})`).catch(() => null);
  await t.sleep(1500); await waitScreen(); await t.sleep(1500);
  t.ok('do-workspace (use): back in the first workspace', (await api(`workspaceInfo()`)).root === t.ROOT && JSON.parse(fs.readFileSync(path.join(t.USER, 'location.json'), 'utf8')).root === t.ROOT);
  t.ok('agents there reach the app again', (await listProjects(t.ROOT)).includes('Sample Project'));
  const st = await p.ev('window.api.pluginStatus()');
  t.ok('plugin helpers were restarted for the workspace', st.search && st.search.state === 'running', J(st.search));

  // the app restarting itself
  await p.ev(`window.api.restartApp(); true`).catch(() => null);
  p = await t.reattach();
  t.ok('restart-app: the app comes back by itself, on the same workspace', (await p.ev(`window.api.workspaceInfo()`)).root === t.ROOT && (await listProjects(t.ROOT)).includes('Sample Project'));
};
