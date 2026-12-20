// A project's memory (feature area, the maintainer 2026-11-14): the brief is the person's (Project settings), agents may suggest one
// once (a waiting suggestion or "Not now" stops more), the brief and the "Project notes" page reach an agent at the top of
// its first tool answer about a project in each session, and finished notes sections move to "Project notes history N".
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Project brief and notes';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'mem'), D = (...a) => path.join(dir, ...a), pj = () => JSON.parse(fs.readFileSync(D('project.json'), 'utf8'));
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Mem', created: Date.now() }));
  fs.writeFileSync(D('pages', 'plan.md'), '# Plan\n\nBuild a small garden scene.\n');
  await p.ev(`refreshProjects().then(() => true)`);
  let n = 0; const sess = () => path.join(t.RUN, `session-mem-${++n}.txt`);   // outside a tab: no Ask pop-ups
  const fresh = () => t.agent(sess());

  // ----- agents: the brief at the top of the first answer -----
  let a = fresh(), r = await a.call('read_page', { project: 'Mem', page: 'Plan' });
  t.ok('with no brief, the first answer about a project says to work from its pages, never to ask for one, and that a brief may be suggested once', /^Mem has no brief yet\. Work from its pages; do not ask the person to write one\./.test(r.text) && /suggest a brief once \(project_memory, suggest_brief\)/.test(r.text) && /It has no "Project notes" page yet/.test(r.text) && /Build a small garden scene/.test(r.text), r.text.slice(0, 400));
  r = await a.call('read_page', { project: 'Mem', page: 'Plan' });
  t.ok('…only once in a session', !/no brief/.test(r.text), r.text.slice(0, 200));
  r = await a.call('project_memory', { project: 'Mem', action: 'suggest_brief', text: 'x'.repeat(2001) });
  t.ok('a suggested brief over 2,000 characters is refused', r.error && /at most 2000 characters/.test(r.text), r.text);
  r = await a.call('project_memory', { project: 'Mem', action: 'suggest_brief', text: 'A small garden scene for practice.\nKeep it low-poly.' });
  t.ok('an agent suggests a brief: kept beside the project, not used yet', !r.error && /Suggested a brief for Mem/.test(r.text) && pj().briefSuggest && /low-poly/.test(pj().briefSuggest.text) && !pj().brief, r.text);
  await t.sleep(300);
  t.ok('a ribbon offers to review it', /suggested a brief for Mem/.test(await p.ev(`$('#doneRibbon').textContent`)) && !(await p.ev(`$('#doneRibbon').classList.contains('hidden')`)));
  r = await a.call('project_memory', { project: 'Mem', action: 'suggest_brief', text: 'Another.' });
  t.ok('while one waits, another suggestion is refused', r.error && /already waiting/.test(r.text), r.text);
  a.end();
  a = fresh(); r = await a.call('read_page', { project: 'Mem', page: 'Plan' });
  t.ok('a new session is told a suggestion is waiting, and not to suggest another', /^Mem has no brief yet; a suggested one is waiting for the person\. Do not suggest another\./.test(r.text), r.text.slice(0, 200));
  a.end();

  // ----- the screen: Project settings (a regression test 2026-11-14: the brief in it, renamed from Project details) -----
  await p.ev(`refreshProjects().then(() => { state.leftTab = 'files'; state.open.add('mem'); renderLeft(); return true; })`);
  const icons = () => p.ev(`(() => { const w = [...document.querySelectorAll('#left .tw.proj')].find((x) => /Mem/.test(x.textContent)); return w ? [...w.querySelectorAll('.tpicon')].map((b) => ({ cls: b.className, tip: b.title, dot: !!b.querySelector('.tbdot') })) : null; })()`);
  let ic = await icons();
  t.ok('beside the project\'s name: a notes icon, then a cog for Project settings with a dot while a suggestion waits', ic && ic.length === 2 && /tpnotes/.test(ic[0].cls) && ic[0].tip === 'Mem notes' && /tpcog/.test(ic[1].cls) && ic[1].dot && /suggested a brief/.test(ic[1].tip), J(ic));
  await p.ev(`$('#doneRibbon button').click(); true`); await t.sleep(400);
  let dlg = await p.ev(`$('#dlg').open ? $('#dlg').innerText : ''`);
  t.ok('Review opens Project settings with the suggestion: Use it, Edit first, Not now', /Project settings/.test(dlg) && /Project name/.test(dlg) && /Brief for agents/.test(dlg) && /suggests a brief/.test(dlg) && /Keep it low-poly/.test(dlg) && /Use it/.test(dlg) && /Edit first/.test(dlg) && /Not now/.test(dlg) && /0 \/ 2,000 characters/.test(dlg), dlg);
  t.ok('…which also holds the cover and the style', /Cover[\s\S]*The newest picture, chosen for you\s*Change…/i.test(dlg) && /Style[\s\S]*Standard/i.test(dlg), dlg);
  await p.ev(`[...$('#dlg').querySelectorAll('button')].find((b) => b.textContent === 'Use it').click(); true`); await t.sleep(400);
  t.ok('Use it saves it as the brief and clears the suggestion', /low-poly/.test(pj().brief || '') && !pj().briefSuggest && (await p.ev(`$('#dlg textarea[maxlength]').value`)).includes('low-poly'), J(pj()));
  await p.ev(`(() => { const ta = $('#dlg textarea[maxlength]'); ta.value = 'A small garden scene for practice. Keep it low-poly and under 5,000 triangles.'; ta.dispatchEvent(new Event('input')); $('#dlg form').requestSubmit(); return true; })()`); await t.sleep(600);
  t.ok('Save keeps your edited brief and the project\'s name', /5,000 triangles/.test(pj().brief) && pj().title === 'Mem' && !(await p.ev(`$('#dlg').open`)), J(pj()));
  await t.sleep(300); ic = await icons();
  t.ok('…and the cog\'s dot goes', ic && !ic[1].dot && ic[1].tip === 'Project settings', J(ic));
  await p.ev(`editProject('mem').then(() => true)`); await t.sleep(300);
  await p.ev(`(() => { $('#dlg input').value = 'Mem renamed'; [...$('#dlg').querySelectorAll('button')].find((b) => b.textContent === 'Change…').click(); return true; })()`); await t.sleep(600);
  t.ok('Change… for the cover keeps a name typed first, then opens the cover chooser', pj().title === 'Mem renamed' && /5,000 triangles/.test(pj().brief) && /Project cover/.test(await p.ev(`$('#dlg').open ? $('#dlg').innerText : ''`)), pj().title);
  await p.ev(`$('#dlg').close(); window.api.updateProject('mem', { title: 'Mem' }).then(() => refreshProjects()).then(() => true)`);
  const menu = await p.ev(`projectMenu(state.projects.find((x) => x.id === 'mem')).map((m) => m[0])`);
  t.ok('the project menu is slimmer: Project settings…, with no Rename, cover, style, brief or notes entries', menu.includes('Project settings…') && !menu.some((m) => /Rename|cover|style|brief|notes|details/i.test(m)) && menu.length <= 7, J(menu));
  a = fresh(); r = await a.call('read_page', { project: 'Mem', page: 'Plan' });
  t.ok('a new session gets the brief, saying it is the person\'s', /^About Mem \(its brief, written by [^)]+\):\n  A small garden scene for practice\. Keep it low-poly and under 5,000 triangles\./.test(r.text), r.text.slice(0, 300));
  a.end();
  await p.ev(`window.api.briefSave('mem', { brief: '', noSuggest: true }).then(() => true)`);
  a = fresh(); r = await a.call('read_page', { project: 'Mem', page: 'Plan' });
  t.ok('after Not now, agents are told not to suggest one', /^Mem has no brief, and the person does not want one suggested\./.test(r.text), r.text.slice(0, 200));
  r = await a.call('project_memory', { project: 'Mem', action: 'suggest_brief', text: 'Try anyway.' });
  t.ok('…and a suggestion is refused', r.error && /does not want a brief suggested/.test(r.text), r.text);
  a.end();
  await p.ev(`editProject('mem').then(() => true)`); await t.sleep(300);
  t.ok('Project settings says suggestions are off, with a way back', /Agents will not suggest a brief\. Allow suggestions again/.test(await p.ev(`$('#dlg').innerText`)));
  await p.ev(`[...$('#dlg').querySelectorAll('button')].find((b) => b.textContent === 'Allow suggestions again').click(); true`); await t.sleep(300);
  t.ok('Allow suggestions again turns them back on', !pj().briefNoSuggest);
  await p.ev(`[...$('#dlg').querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click(); true`);

  // ----- the Project notes page: reached by the icon beside the project's name (the maintainer, 2026-11-14) -----
  await p.ev(`refreshProjects().then(() => { renderLeft(); return true; })`);
  const rows = () => p.ev(`(() => { const all = [...document.querySelectorAll('#left .tw')]; const i = all.findIndex((x) => x.classList.contains('proj') && /Mem/.test(x.textContent)); const out = []; for (let k = i + 1; k < all.length && !all[k].classList.contains('proj'); k++) out.push(all[k].querySelector('.tl') ? all[k].querySelector('.tl').textContent : ''); return out; })()`);
  let tree = await rows();
  t.ok('the Files tab lists no Project notes row: the icon beside the name is the way in', tree[0] === 'boards' && !tree.includes('Project notes'), J(tree));
  await p.ev(`[...document.querySelectorAll('#left .tw.proj')].find((x) => /Mem/.test(x.textContent)).querySelector('.tpnotes').click(); true`); await t.sleep(900);
  const notesFile = D('pages', 'project-notes.md');
  t.ok('its icon makes the page the first time, with its sections, and opens it', fs.existsSync(notesFile) && /## Where things stand\n\n## Decisions\n\n## Next/.test(fs.readFileSync(notesFile, 'utf8')) && (await p.ev(`state.pageId`)) === 'project-notes');
  tree = await rows();
  t.ok('…and it stays out of the pages list', !tree.includes('Project notes'), J(tree));
  t.ok('while it is open, its icon is lit and the page bar names the project ("Mem notes")', (await p.ev(`[...document.querySelectorAll('#left .tw.proj')].find((x) => /Mem/.test(x.textContent)).querySelector('.tpnotes').classList.contains('on')`)) && (await p.ev(`$('#pTitle').textContent`)) === 'Mem notes', await p.ev(`$('#pTitle').textContent`));
  t.ok('…and so do its heading and its line in the contents, while the file keeps "# Project notes"', (await p.ev(`$('#pDoc h1').textContent`)) === 'Mem notes' && (await p.ev(`$('#pTocList a').textContent`)) === 'Mem notes' && /^# Project notes\n/.test(fs.readFileSync(notesFile, 'utf8')), await p.ev(`$('#pDoc h1').textContent`));
  t.ok('its bar shows the size meter and Archive finished work…', !(await p.ev(`$('#pNotes').classList.contains('hidden')`)) && /characters$/.test(await p.ev(`$('#pNotesText').textContent`)) && /Archive finished work/.test(await p.ev(`$('#pNotesArch').textContent`)));
  await p.ev(`openPage('mem', 'plan').then(() => true)`); await t.sleep(400);
  t.ok('other pages have no meter', await p.ev(`$('#pNotes').classList.contains('hidden')`));
  const big = (k, len) => `## ${k}\n\n` + ('Tried the hedges and the pond. '.repeat(Math.ceil(len / 31))).slice(0, len) + '\n\n';
  fs.writeFileSync(notesFile, '# Project notes\n\n## Where things stand\n\nThe pond is in.\n\n## Decisions\n\nLow-poly only.\n\n' + big('Hedge test (done)', 9000) + big('Pond test (done)', 5000) + '## Next\n\nTrees.\n');
  // agents outside a tab are asked about every change: Allow, as the person would
  await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
  const hist1 = D('pages', 'project-notes-history.md'), notesNow = () => fs.readFileSync(notesFile, 'utf8');
  a = fresh();
  try {
  r = await a.call('read_page', { project: 'Mem', page: 'Project notes' });
  t.ok('over its aim, the first answer says so and how to archive', /Its notes are the page "Project notes": read it before you start/.test(r.text) && /over its 12,000 aim: move finished sections out \(project_memory, archive\)/.test(r.text), r.text.slice(0, 500));
  r = await a.call('edit_page', { project: 'Mem', page: 'Project notes', old_text: 'Trees.', new_text: 'Trees, then a path.' });
  t.ok('an agent\'s change to the notes over the aim reminds it too', !r.error && /over its 12,000 aim/.test(r.text), r.text);
  r = await a.call('project_memory', { project: 'Mem', action: 'archive', sections: ['Hedge test'] });
  t.ok('archiving a section that is not there is refused, listing the real ones', r.error && /no section called "hedge test"/.test(r.text) && /"Hedge test \(done\)"/.test(r.text), r.text);
  r = await a.call('project_memory', { project: 'Mem', action: 'archive', sections: ['Where things stand', 'Decisions', 'Hedge test (done)', 'Pond test (done)', 'Next'] });
  t.ok('archiving every section is refused', r.error && /Keep at least one section/.test(r.text), r.text);
  r = await a.call('project_memory', { project: 'Mem', action: 'archive', sections: ['Hedge test (done)'] });
  t.ok('an agent archives a finished section to "Project notes history 1"', !r.error && /Moved 1 section \("Hedge test \(done\)"\) to "Project notes history 1"/.test(r.text) && fs.existsSync(hist1) && /^# Project notes history 1\n/.test(fs.readFileSync(hist1, 'utf8')) && /## Hedge test \(done\)/.test(fs.readFileSync(hist1, 'utf8')), r.text);
  t.ok('…leaving a link under the title and the rest in place', /^# Project notes\n\nOlder notes: \[\[Project notes history 1\]\]\n\n## Where things stand/.test(notesNow()) && !/Hedge test/.test(notesNow()) && /## Pond test \(done\)/.test(notesNow()) && /Trees, then a path\./.test(notesNow()), notesNow().slice(0, 200));
  } finally { a.end(); await p.ev(`askAgentChange = window.__realAsk; true`); }
  const acts = await p.ev('window.api.activityList()');
  t.ok('suggesting a brief and archiving are in the activity log as changes', acts.some((x) => x.tool === 'project_memory' && x.change && /archived 1 finished section of/.test(x.what)) && acts.some((x) => x.tool === 'project_memory' && /suggested a brief/.test(x.what)));

  // the person archives from the page
  await p.ev(`refreshProjects().then(() => openPage('mem', 'project-notes')).then(() => true)`); await t.sleep(600);
  await p.ev(`$('#pNotesArch').click(); true`); await t.sleep(400);
  dlg = await p.ev(`$('#dlg').innerText`);
  const ticked = await p.ev(`[...$('#dlg').querySelectorAll('.archrow')].filter((l) => l.querySelector('input').checked).map((l) => l.children[1].textContent)`);
  t.ok('Archive finished work… lists the sections with their sizes, finished ones ticked', /Archive finished work/.test(dlg) && /Where things stand/.test(dlg) && J(ticked) === J(['Pond test (done)']) && /Move 1 section/.test(dlg), dlg + J(ticked));
  await p.ev(`$('#dlg form').requestSubmit(); true`); await t.sleep(900);
  t.ok('…and moves them into the same history page while it has room', !/Pond test/.test(notesNow()) && /## Hedge test \(done\)[\s\S]*## Pond test \(done\)/.test(fs.readFileSync(hist1, 'utf8')) && (notesNow().match(/Older notes:/g) || []).length === 1 && !fs.existsSync(D('pages', 'project-notes-history-2.md')));
  t.ok('the meter is back under the aim', !/over/.test(await p.ev(`$('#pNotesText').textContent`)), await p.ev(`$('#pNotesText').textContent`));
  tree = await rows();
  t.ok('history pages stay out of the pages list too (the notes page links them)', !tree.includes('Project notes history 1') && /\[\[Project notes history 1\]\]/.test(notesNow()), J(tree));

  // New project asks for the brief too (optional)
  await p.ev(`newProject(); true`); await t.sleep(400);
  const np = await p.ev(`$('#dlg').innerText`);
  t.ok('New project asks for an optional brief for agents', /Brief for agents\s*\(optional\)/.test(np), np);
  await p.ev(`(() => { const f = $('#dlg form'); f.querySelector('input').value = 'Kit brief project'; const ta = [...f.querySelectorAll('textarea')].find((x) => x.maxLength === 2000); ta.value = 'Testing the brief at creation.'; f.requestSubmit(); return true; })()`); await t.sleep(1200);
  const made = fs.readdirSync(path.join(t.ROOT, 'Project files')).map((d) => { try { return JSON.parse(fs.readFileSync(path.join(t.ROOT, 'Project files', d, 'project.json'), 'utf8')); } catch { return null; } }).find((j) => j && j.title === 'Kit brief project');
  t.ok('…and keeps it with the new project', made && made.brief === 'Testing the brief at creation.', J(made));
  const freshOverview = await p.ev(`(() => ({ id: state.pid, title: project()?.title, board: state.board, text: $('#boardView').innerText, actions: [...document.querySelectorAll('.project-home-action b')].map((x) => x.textContent) }))()`);
  t.ok('a new project opens a permanent overview with choices to create either a board or a page', freshOverview.title === 'Kit brief project' && !freshOverview.board && J(freshOverview.actions) === J(['Create a board', 'Create a page']), J(freshOverview));
  await p.ev(`(async () => { const pid = state.pid; await window.api.createBoard(pid, 'Overview board'); await window.api.createPage(pid, 'Overview page'); await refreshProjects(); await openProject(pid); return true; })()`); await t.sleep(400);
  const afterFirst = await p.ev(`({ text: $('#boardView').innerText, actions: [...document.querySelectorAll('.project-home-action b')].map((x) => x.textContent) })`);
  t.ok('the overview stays available after the first board and page exist, and lists them', J(afterFirst.actions) === J(['Create a board', 'Create a page']) && /Overview board/.test(afterFirst.text) && /Overview page/.test(afterFirst.text), J(afterFirst));

  // the rules file tells agents where memory lives
  t.ok('the rules file says each project has a brief and a shared "Project notes" page', /Memory: each project has my brief for it and a "Project notes" page shared by every agent/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'CLAUDE.md'), 'utf8')));
};
