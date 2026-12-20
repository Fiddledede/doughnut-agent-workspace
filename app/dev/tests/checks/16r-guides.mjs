// The context ladder (feature area, the maintainer 2026-10-28): the rules file holds only what nearly every job needs; guides for one
// kind of job live in Agent files/Guides, each listed in the rules with when to read it; a tool's answer teaches the next step.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Guides for agents';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, AF = path.join(t.ROOT, 'Agent files'), G = path.join(AF, 'Guides');
  const waitFor = async (fn, ms = 6000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return !!(await fn()); };
  const rules = () => fs.readFileSync(path.join(AF, 'CLAUDE.md'), 'utf8');
  const files = () => { try { return fs.readdirSync(G).filter((n) => n.endsWith('.md')).sort(); } catch { return []; } };
  const listed = () => [...rules().matchAll(/`Guides\/([^`]+)`:/g)].map((m) => m[1]).sort();
  const want = ['Add-ons.md', 'Files and downloads.md', 'Page blocks.md', 'Page kit.md', 'Pages.md', 'Programs.md', 'Tools and skills.md'];
  t.ok('the app\'s guides are in Agent files/Guides', await waitFor(() => want.every((n) => files().includes(n))), J(files()));
  // parts of another guide (the Catalogue's type files, 2026-11-06) are named by that guide instead of the rules
  const parts = () => files().filter((n) => n.startsWith('Catalogue - ')), front = () => { try { return fs.readFileSync(path.join(G, 'Catalogue.md'), 'utf8'); } catch { return ''; } };
  t.ok('every guide there is listed in the rules (or, for a part, by its guide), and every listed guide is there', await waitFor(() => J(files().filter((n) => !parts().includes(n))) === J(listed()) && parts().every((n) => front().includes('`Guides/' + n + '`'))), J({ files: files(), listed: listed() }));
  t.ok('each line says when to read it', /`Guides\/Pages\.md`: read it before writing or changing a page\./.test(rules()));
  t.ok('copies from before Guides existed are gone from Agent files itself', !['Page blocks.md', 'Page kit.md', 'Catalogue.md'].some((n) => fs.existsSync(path.join(AF, n))));
  const sizes = await p.ev(`JSON.stringify(APP_GUIDES.filter((g) => g.on()).map((g) => [g.name, g.text().length]).concat([['budget', GUIDE_BUDGET]]))`);
  const S = JSON.parse(sizes), budget = S.pop()[1];
  t.ok('each of the app\'s own guides stays within its budget', S.every(([, n]) => n <= budget), sizes);
  t.ok('the rules no longer carry what moved (media embedding, skills paths, Blender advice)', !/turnable viewer|\.claude\/skills|search_manual_docs/.test(rules()) && /turnable viewer/.test(fs.readFileSync(path.join(G, 'Pages.md'), 'utf8')) && /\.claude\/skills/.test(fs.readFileSync(path.join(G, 'Tools and skills.md'), 'utf8')));
  t.ok('the rules still say the things nearly every job needs (show_in_app, ask_for_tool, never from memory)', /show_in_app/.test(rules()) && /ask_for_tool/.test(rules()) && /Guides\/Programs\.md/.test(rules()));
  t.ok('the Add-ons guide explains official installs, manual review, and how an agent can help without installing for the person', /official Doughnut releases/.test(fs.readFileSync(path.join(G, 'Add-ons.md'), 'utf8')) && /Open Doughnut Add-ons folder/.test(fs.readFileSync(path.join(G, 'Add-ons.md'), 'utf8')) && /Never copy files/.test(fs.readFileSync(path.join(G, 'Add-ons.md'), 'utf8')));

  // settings change what a guide says: HTML pages off
  const was = await p.ev('state.settings.htmlPages');
  try {
    await p.ev(`(state.settings.htmlPages = false, syncAgentRules(), 1)`);
    t.ok('a setting changes the guide that needs it (HTML pages off: Pages.md says markdown only)', await waitFor(() => /HTML pages are switched off here/.test(fs.readFileSync(path.join(G, 'Pages.md'), 'utf8'))));
  } finally { await p.ev(`(state.settings.htmlPages = ${J(was)}, syncAgentRules(), 1)`); }
  await waitFor(() => !/HTML pages are switched off here/.test(fs.readFileSync(path.join(G, 'Pages.md'), 'utf8')) === (was !== false));

  // a regression test 2026-10-28: with Blender closed, Claude Code could not find its version. The app knows where approved programs are:
  // the Programs guide lists them, and Blender MCP gets BLENDER_PATH for its windowless tools.
  const exe = path.join(t.RUN, 'fakebin', 'Blender Kit', 'blender.exe'); fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, '');
  const mcp = path.join(t.RUN, 'fakebin', 'blender-mcp.cmd'); fs.writeFileSync(mcp, '@echo off\r\n');
  const progsWas = await p.ev('JSON.stringify(state.settings.programs || null)');
  try {
    await p.ev(`(state.settings.programs = [{ name: 'Blender', path: ${J(exe)} }], persistSettings(), syncAgentRules(), 1)`);
    t.ok('the Programs guide lists where approved programs are, for a version check with the program closed', await waitFor(() => fs.readFileSync(path.join(G, 'Programs.md'), 'utf8').includes(exe)));
    await p.ev(`window.api.toolSave(${J({ name: 'blender', label: 'Blender MCP', command: mcp, args: ['-c', 'from blmcp import main; main()'] })})`);
    await t.sleep(400);
    const b = (await p.ev('window.api.syncTools()')).tools.find((x) => x.label === 'Blender MCP');
    t.ok('Blender MCP is told where Blender is (BLENDER_PATH), so its windowless tools work', b && b.env && b.env.BLENDER_PATH === exe, J(b && b.env));
    await p.ev(`window.api.toolRemove('blender')`);
  } finally { await p.ev(`(state.settings.programs = ${progsWas} || undefined, persistSettings(), syncAgentRules(), 1)`); }

  // a guide nobody keeps any more is tidied away
  fs.writeFileSync(path.join(G, 'Old stray.md'), 'left over');
  await p.ev(`(syncAgentRules(), 1)`);
  t.ok('a stray file in Guides that nobody keeps is removed with the next sync', await waitFor(() => !fs.existsSync(path.join(G, 'Old stray.md'))));

  // the cheapest rung: a tool's answer teaches the next step
  const a = t.agent();
  try {
    const pend = a.call('write_page', { project: 'Sample Project', page: 'Kit ladder page', content: '# Kit ladder page\n\nHello.' });
    if (await t.ui.waitDlg('trust level is unknown', 8000)) await t.ui.press('Write page');   // an agent outside the app's tabs is asked about
    const r = await pend;
    t.ok('write_page\'s answer reminds the agent to check the page with page_picture', !r.error && /page_picture \(normal and narrow\)/.test(r.text), r.text);
  } finally { a.end(); }
  try { fs.rmSync(path.join(t.ROOT, 'Project files', 'sample-project', 'pages', 'kit-ladder-page.md'), { force: true }); } catch { /* not written */ }
};
