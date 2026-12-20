// The resource list (to-do 7, stages 1 and 2): the Resources plugin's Catalogue in the Tools tab, through the "tools-section",
// "data" and "agent-file" doorways and its catalogue_report tool: seeded from the roster; details, filter, remove with undo;
// agents suggest and check entries, the person approves or rejects; Catalogue.md for agents; switching off.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Catalogue (resource list)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const file = path.join(t.ROOT, 'Plugin data', 'resources.json'), saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const waitFor = async (fn, ms = 6000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  // since stage 10e the Catalogue is its own view: the Tools tab has a Browse button pinned at its foot, and the entries are
  // the section's rows; left() is the Tools tab's text plus every entry's name, so the checks below read as before
  const left = () => p.ev(`document.querySelector('.left').innerText + ' | ' + ((TOOL_SECTIONS.find((s) => s.id === 'catalogue') || { rows: () => [] }).rows(SECTION_UI).map((r) => r.label).join(' | '))`);
  const view = () => p.ev(`$('#toolView').classList.contains('hidden') ? '' : $('#toolView').textContent`);   // textContent: tile labels are drawn in capitals
  const clickRow = (label) => p.ev(`(() => { const r = TOOL_SECTIONS.find((s) => s.id === 'catalogue').rows(SECTION_UI).find((x) => x.label === ${J(label)}); if (!r) return false; openTool('sec:catalogue:' + r.key); return true; })()`);
  const browseTab = async (name) => { await p.ev(`openTool('sec:catalogue:').then(() => { const b = [...document.querySelectorAll('#toolView .cattabs button')].find((x) => x.textContent.startsWith(${J(name)})); if (b) b.click(); return true; })`); await t.sleep(300); };
  const search = async (q) => { await p.ev(`(() => { const f = document.querySelector('#toolView .catfind'); f.value = ${J(q)}; f.dispatchEvent(new Event('input')); return 1; })()`); await t.sleep(200); return view(); };

  // A clean install starts with no review queue. The remaining checks use a small test-only Catalogue fixture.
  t.ok('first start: the Catalogue is empty, with nothing waiting to be checked', await waitFor(() => fs.existsSync(file)) && saved().entries.length === 0, fs.existsSync(file) ? saved().entries.length : 'no file');
  const noted = { by: 'Test kit', at: '2026-12-16', how: 'Added as a focused test fixture' }, approvedBy = { by: 'the maintainer', at: '2026-12-16', how: 'Approved for the test fixture' };
  const okEntry = (id, kind, name, url, purpose, licence, howTo, extra = {}) => ({ id, kind, name, url, purpose, licence, cost: 'free', windows: 'Website', howTo, status: 'approved', noted, checked: { ...noted, how: 'Opened its own page' }, approved: approvedBy, ...extra });
  const pending = (id, name, url, purpose) => ({ id, kind: 'assets', name, url, purpose, licence: 'Not checked', cost: 'free', windows: 'Not checked', howTo: '', status: 'unchecked', noted });
  const fixture = [
    okEntry('poly-haven', 'assets', 'Poly Haven', 'https://polyhaven.com/', 'HDRIs, textures and models.', 'CC0', 'Do not scrape the site.', { download: { can: 'yes', by: 'Test kit', how: 'Its open API' } }),
    okEntry('kenney', 'assets', 'Kenney', 'https://kenney.nl/', 'Game assets.', 'CC0', 'Do not use Kenney\'s logo.'),
    okEntry('pixabay', 'assets', 'Pixabay', 'https://pixabay.com/', 'Images, video and audio.', 'Pixabay Content License', 'Use free items and check each item.', { download: { can: 'no', by: 'Test kit', how: 'Blocks automated requests (403)' } }),
    okEntry('freesound', 'assets', 'Freesound', 'https://freesound.org/', 'Sounds.', 'CC0, CC-BY or CC-BY-NC', 'Check each sound\'s licence.', { download: { can: 'previews only', by: 'Test kit', how: 'Original files need an account' } }),
    okEntry('blender-mcp', 'mcp', 'Blender MCP', 'https://example.invalid/blender-mcp', 'Drive Blender.', 'MIT', 'Use the app\'s MCP settings.'),
    okEntry('goose', 'agent', 'Goose', 'https://example.invalid/goose', 'Another agent.', 'Apache-2.0', 'Use its own setup guide.'),
    pending('quaternius', 'Quaternius', 'https://quaternius.com/', 'Low-poly models.'),
    pending('openverse', 'Openverse', 'https://openverse.org/', 'A search across openly licensed images and audio.')
  ];
  fs.writeFileSync(file, J({ version: 1, entries: fixture, seed: 5, rev: saved().rev }));
  await p.ev(`openSettings('addons')`); await t.sleep(500); await ui.toggle('Resources'); await ui.toggle('Resources');
  const all = saved().entries, approved = all.filter((e) => e.status === 'approved'), waiting = all.filter((e) => e.status === 'unchecked');
  t.ok('the test Catalogue uses a short approved list and keeps user-added checks separate', all.length === 8 && approved.length === 6 && waiting.length === 2 && approved.every((e) => e.checked && e.approved) && waiting.every((e) => !e.checked && !e.approved && e.noted), `${approved.length} approved, ${waiting.length} waiting`);
  t.ok('every entry has a web address, kind, licence and cost', all.every((e) => /^https:\/\//.test(e.url) && ['mcp', 'agent', 'assets', 'program', 'docs'].includes(e.kind) && e.licence && ['free', 'free tier', 'free and paid', 'paid'].includes(e.cost)), J(all.find((e) => !/^https:\/\//.test(e.url) || !e.licence)));

  // in the Tools tab
  await p.ev(`goHome().then(() => { state.leftTab = 'tools'; renderLeft(); }); true`); await t.sleep(500);
  t.ok('the Tools tab has Browse the Catalogue pinned at its foot, saying how many it holds, and no long list (stage 10e)', await waitFor(async () => /Browse the Catalogue\s*\d+ tools and sources/.test(await p.ev(`(document.querySelector('.left .lfoot') || {}).innerText || ''`))) && (await p.ev(`!document.querySelector('.left').innerText.includes('Poly Haven')`)));
  await browseTab('Sources');
  t.ok('the Catalogue view: Sources holds the asset sources, grouped by type, and no tools', /Asset sources[\s\S]*Poly Haven/i.test(await view()) && !(await view()).includes('Goose'), (await view()).slice(0, 300));
  const filtered = await search('cc0');
  t.ok('its search narrows it (by licence too)', filtered.includes('Poly Haven') && filtered.includes('Kenney') && !filtered.includes('Unsplash'), filtered.slice(0, 300));
  await search('');
  await browseTab('Tools');
  t.ok('Tools holds the things you install: MCP servers, programs, other agents', /MCP servers[\s\S]*Other agents/i.test(await view()) && (await view()).includes('Goose') && !(await view()).includes('Poly Haven'), (await view()).slice(0, 300));

  // details
  await clickRow('Poly Haven'); await t.sleep(400);
  const v = await view();
  t.ok('clicking an entry shows its details', /Poly Haven/.test(v) && /Approved/.test(v) && /CC0/.test(v) && /do not scrape/i.test(v) && /Opened its own page/.test(v), v.slice(0, 500));
  await t.main.ev('__kit.opened.splice(0); 1');
  await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Open its page').click(); true`); await t.sleep(300);
  t.ok('"Open its page" opens the link in the browser', JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'openExternal' && o[1] === 'https://polyhaven.com/'));
  await clickRow(waiting[0].name); await t.sleep(400);
  t.ok('an entry that is not checked says so', /Not checked yet/.test(await view()), (await view()).slice(0, 300));

  // remove, then undo
  await clickRow('Kenney'); await t.sleep(300);
  const at = saved().entries.findIndex((e) => e.id === 'kenney');
  await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Remove').click(); true`);
  await ui.waitDlg('Remove Kenney?'); await ui.press('Remove');
  t.ok('Remove takes it out of the list and the file', await waitFor(() => !saved().entries.some((e) => e.id === 'kenney')) && !(await left()).includes('Kenney') && !(await view()).includes('Kenney'));
  await p.ev(`[...$('#toast').querySelectorAll('button')].find((b) => b.textContent === 'Undo').click(); true`);
  t.ok('Undo puts it back in the same place', await waitFor(() => saved().entries.findIndex((e) => e.id === 'kenney') === at) && (await left()).includes('Kenney'));

  // switching the plugin off and on
  await clickRow('Poly Haven'); await t.sleep(300);
  await p.ev(`openSettings('addons')`); await t.sleep(600);
  await ui.toggle('Resources');
  t.ok('Resources off: the Catalogue and its open view go at once', !(await p.ev(`document.querySelector('.left').innerText.includes('Catalogue')`)) && !(await p.ev('String(state.toolId)')).startsWith('sec:'));
  await ui.toggle('Resources');
  t.ok('on again: back, with nothing lost', await waitFor(async () => (await left()).includes('Browse the Catalogue')) && saved().entries.length === all.length);

  // a damaged file is never taken for "nothing saved"
  const good = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, '{ damaged');
  await ui.toggle('Resources'); await ui.toggle('Resources'); await t.sleep(800);
  t.ok('a damaged data file is left alone, not replaced by the starting list', fs.readFileSync(file, 'utf8') === '{ damaged' && !(await left()).includes('Poly Haven'));
  fs.writeFileSync(file, good);
  await ui.toggle('Resources'); await ui.toggle('Resources');
  t.ok('and once it is mended, the list is back', await waitFor(async () => (await left()).includes('Poly Haven')));
  await p.ev(`$('#setdlg').close(); true`); await ui.closeAll();

  // ----- stage 2: agents read it, suggest and check entries; the person approves or rejects -----
  const AF = path.join(t.ROOT, 'Agent files'), G = (n) => path.join(AF, 'Guides', n), TYPES = ['MCP servers', 'Agents', 'Asset sources', 'Programs', 'Docs'].map((x) => `Catalogue - ${x}.md`);
  const front = () => fs.readFileSync(G('Catalogue.md'), 'utf8'), forAgents = () => [front(), ...TYPES.map((n) => { try { return fs.readFileSync(G(n), 'utf8'); } catch { return ''; } })].join('\n'), rules = () => fs.readFileSync(path.join(AF, 'CLAUDE.md'), 'utf8');
  t.ok('agents get Catalogue.md: approved entries with how to use them, and the ones waiting with their ids', await waitFor(() => fs.existsSync(path.join(AF, 'Guides', 'Catalogue.md')) && /## Approved[\s\S]*Poly Haven[\s\S]*do not scrape/i.test(forAgents()) && /## Waiting to be checked[\s\S]*id `quaternius`/.test(forAgents())));
  t.ok('and the rules point them to it in one short line', /## Guides[\s\S]*`Guides\/Catalogue.md`: free resources/.test(rules()));
  // split by type (the maintainer, 2026-11-06): a short front page, and one file per type, so an agent reads only the type it needs
  t.ok('Catalogue.md is a short front page naming one file per type, with how many each holds', front().length < 9000 && TYPES.every((n) => front().includes('`Guides/' + n + '`')) && /Asset sources\.md`: pictures, textures[^\n]*\(\d+ approved\)/.test(front()) && !/\*\*Poly Haven\*\*/.test(front()), front().length + ' characters');
  t.ok('each type has its own file: the asset sources hold Poly Haven, the MCP servers do not', TYPES.every((n) => fs.existsSync(G(n))) && /\*\*Poly Haven\*\*/.test(fs.readFileSync(G('Catalogue - Asset sources.md'), 'utf8')) && !/Poly Haven/.test(fs.readFileSync(G('Catalogue - MCP servers.md'), 'utf8')));
  t.ok('the rules still have one line for the Catalogue, none for its parts', !/Catalogue - /.test(rules()));
  const a = t.agent();
  try {
    t.ok('agents have the catalogue_report tool', (await a.tools()).includes('catalogue_report'));
    let r = await a.call('catalogue_report', { name: 'Kit Images', kind: 'assets' });
    t.ok('a suggestion missing its address or purpose is refused plainly', r.error && /needs at least/.test(r.text), r.text);
    r = await a.call('catalogue_report', { name: 'Kit Images', url: 'https://kit.invalid/images', kind: 'assets', purpose: 'Pictures for testing.' });
    t.ok('a suggestion is added as not checked, noted by the agent', !r.error && /not checked yet/.test(r.text) && saved().entries.some((e) => e.id === 'kit-images' && e.status === 'unchecked' && /agent/i.test(e.noted.by)), r.text);
    t.ok('the screen reloads it at once, and Catalogue.md lists it as waiting', await waitFor(async () => (await left()).includes('Kit Images')) && await waitFor(() => forAgents().includes('id `kit-images`')));
    r = await a.call('catalogue_report', { name: 'Poly Haven again', url: 'https://polyhaven.com', kind: 'assets', purpose: 'x' });
    t.ok('an approved entry is never changed by an agent (matched by its address)', r.error && /already approved/.test(r.text), r.text);
    r = await a.call('catalogue_report', { id: 'quaternius', verdict: 'usable', licence: 'CC0' });
    t.ok('a check missing its details is refused, naming what is missing', r.error && /how_to_use/.test(r.text) && /ai_use/.test(r.text) && saved().entries.find((e) => e.id === 'quaternius').status === 'unchecked', r.text);
    t.ok('Catalogue.md says how to check: own pages, AI rules, when it cannot be used and what needs a caution', /## How to check a source[\s\S]*what its terms say about AI[\s\S]*\*\*Cannot use\*\* if: personal use only[\s\S]*test a real download[\s\S]*direct file link[\s\S]*not tested[\s\S]*\*\*Usable, with cautions\*\*/.test(forAgents()));
    const full = { id: 'quaternius', verdict: 'usable', licence: 'CC0', cost: 'free', windows: 'Website', how_to_use: 'Download each pack from its page; check the pack says CC0.', ai_use: 'restricted', ai_note: 'Not for AI training', cautions: ['Some older packs are CC-BY-SA'], how_checked: 'Opened its site and licence page' };
    const q = () => saved().entries.find((e) => e.id === 'quaternius');
    r = await a.call('catalogue_report', full);
    t.ok('a usable asset source needs a test download (the maintainer, 2026-10-27)', r.error && /agents_download/.test(r.text) && q().status === 'unchecked', r.text);
    r = await a.call('catalogue_report', { ...full, agents_download: 'yes', download_note: 'Zip from a pack page' });
    t.ok('a full check waits for the person, with who checked it and how', !r.error && q().status === 'checked' && q().checked.how === 'Opened its site and licence page' && q().howTo.startsWith('Download'), r.text);
    t.ok("the Catalogue's button counts it (not the Tools tab's dot since stage 10e: a regression test)", await waitFor(() => p.ev(`!!document.querySelector('.left .lfoot .browsen')`)));
    await clickRow('Quaternius'); await t.sleep(300);
    t.ok('its details show the check and Approve / Reject', /Checked by [^:]*: says usable. Waiting for your yes/.test(await view()) && /Approve/.test(await view()) && /Reject the check/.test(await view()), (await view()).slice(0, 400));
    t.ok('and whether agents can download from it (a short tile), with who tested it and how in the small print', /Agents can download\s*Yes/.test(await view()) && /Download tested: [^\n]*Zip from a pack page/.test(await view()), (await view()).slice(0, 800));
    t.ok('and what its terms say about AI (one word, the rule under Details), and what to be careful of (the maintainer, 2026-10-22)', /AI use\s*Restricted/.test(await view()) && /Details[\s\S]*Not for AI training/.test(await view()) && /Careful\s*Some older packs are CC-BY-SA/.test(await view()), (await view()).slice(0, 600));
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Approve').click(); true`);
    t.ok('Approve makes it trusted, recorded as approved by you, and Catalogue.md lists it as approved', await waitFor(() => q().status === 'approved' && q().approved.by === 'You') && await waitFor(() => /## Approved[\s\S]*\*\*Quaternius\*\*/.test(fs.readFileSync(G('Catalogue - Asset sources.md'), 'utf8')) && !/id `quaternius`/.test(front())));
    // download tests: Catalogue.md says who can download from where, and a source not tested yet can be reported later
    t.ok('Catalogue.md: a first stop, not a fence; and what agents can download (tested ones, and "not tested yet")', await waitFor(() => /## Your first stop, not a fence[\s\S]*tell me it is not approved yet/.test(forAgents()) && /\*\*Pixabay\*\*[^\n]*\n[^\n]*Agents can download: no, I download by hand/.test(forAgents()) && /\*\*Poly Haven\*\*[^\n]*\n[^\n]*Agents can download: yes/.test(forAgents()) && /\*\*Kenney\*\*[^\n]*\n[^\n]*Agents can download: not tested yet/.test(forAgents()) && /\*\*Quaternius\*\*[^\n]*\n[^\n]*Agents can download: yes/.test(forAgents())));
    r = await a.call('catalogue_report', { id: 'kenney', agents_download: 'yes', download_note: 'Zip from its asset page' });
    const ken = () => saved().entries.find((e) => e.id === 'kenney');
    t.ok('an approved source not tested yet takes a download test, and stays approved', !r.error && ken().status === 'approved' && ken().download.can === 'yes' && /agent/i.test(ken().download.by) && await waitFor(() => /\*\*Kenney\*\*[^\n]*\n[^\n]*Agents can download: yes \(Zip/.test(forAgents())), r.text);
    r = await a.call('catalogue_report', { id: 'blender-mcp', agents_download: 'yes' });
    t.ok('but only an asset source', r.error && /not an asset source/.test(r.text), r.text);
    await a.call('catalogue_report', { id: 'kit-images', verdict: 'cannot use', licence: 'Paid only', cost: 'paid', windows: 'Website', how_to_use: 'None.', ai_use: 'not stated', how_checked: 'Opened its pricing page', reason: 'Every picture needs a paid plan.' });
    await t.sleep(600); await clickRow('Kit Images'); await t.sleep(300);
    t.ok('a "cannot use" check says why, and asks you to agree', /says cannot use/.test(await view()) && /Every picture needs a paid plan/.test(await view()) && /Agree: cannot use/.test(await view()), (await view()).slice(0, 400));
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Agree: cannot use').click(); true`);
    t.ok('agreeing keeps it as "cannot use", listed so agents do not suggest it again', await waitFor(() => saved().entries.find((e) => e.id === 'kit-images').status === 'unusable') && await waitFor(() => /## Cannot be used[\s\S]*Kit Images[\s\S]*paid plan/.test(forAgents())));
    r = await a.call('catalogue_report', { name: 'Kit Images', url: 'https://kit.invalid/images/', kind: 'assets', purpose: 'Again' });
    t.ok('suggesting it again is refused with the reason', r.error && /not usable \(Every picture/.test(r.text), r.text);
    await a.call('catalogue_report', { id: 'openverse', verdict: 'usable', licence: 'Openverse item licences', cost: 'free', windows: 'Website', how_to_use: 'Check the licence on each item.', ai_use: 'not stated', how_checked: 'Opened its FAQ', agents_download: 'no', download_note: 'Its download needs a login' });
    await waitFor(async () => (await left()).includes('Openverse')); await clickRow('Openverse'); await t.sleep(300);
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Reject the check').click(); true`);
    const rejectedOpenverse = () => saved().entries.find((e) => e.id === 'openverse');
    t.ok('Reject sends the check back: not checked again, and it says you sent it back', await waitFor(() => rejectedOpenverse().status === 'unchecked' && !rejectedOpenverse().checked && rejectedOpenverse().rejected && rejectedOpenverse().rejected.by === 'You') && /Check sent back/.test(await view()));
  } finally { a.end(); }
  const rev = saved().rev, stale = await p.ev(`window.api.pluginDataSave('resources', { version: 1, entries: [], rev: ${rev - 1} }).then(() => 'saved', (e) => e.message)`);
  t.ok('a save made from an older version is refused, so nothing is lost', /changed meanwhile/.test(stale) && saved().entries.length > 0, stale);
  const badName = await p.ev(`Promise.all(['CLAUDE.md', '../evil.md', 'brief.txt', 'x.exe'].map((n) => window.api.agentFileWrite(n, 'x').then(() => 'written ' + n, () => 'refused')))`);
  t.ok('a plugin can only write a plain .md file in Agent files, never the rules or the brief', badName.every((x) => x === 'refused') && !/^x$/.test(rules()), J(badName));
  await p.ev(`openSettings('addons')`); await t.sleep(600);
  await ui.toggle('Resources');
  t.ok('Resources off: Catalogue.md, its type files and its rules line go', await waitFor(() => !fs.existsSync(path.join(AF, 'Guides', 'Catalogue.md')) && TYPES.every((n) => !fs.existsSync(G(n)))) && await waitFor(() => !rules().includes('Catalogue.md')));
  await ui.toggle('Resources');
  t.ok('on again: both back', await waitFor(() => fs.existsSync(path.join(AF, 'Guides', 'Catalogue.md'))) && await waitFor(() => rules().includes('Catalogue.md')));
  await p.ev(`$('#setdlg').close(); true`);

  // ----- stage 3: your quick add, saved finds inside their source, longer texts -----
  const quick = async (name, url, kind) => {
    await p.ev(`(() => { const b = [...document.querySelectorAll('.left .label button')].find((x) => x.textContent === '+ Add'); b.click(); })(); true`); await t.sleep(200);
    await p.ev(`[...document.querySelectorAll('#ctx button, .ctx button')].find((b) => b.textContent === 'Catalogue entry…').click(); true`);
    await ui.waitDlg('Add a resource');
    await p.ev(`(() => { const i = $('#dlg').querySelectorAll('input'); i[0].value = ${J(name)}; i[1].value = ${J(url)}; $('#dlg select').value = ${J(kind)}; })(); true`);
    await ui.press('Add'); await t.sleep(500);
  };
  await p.ev(`(() => { const b = [...document.querySelectorAll('.left .label button')].find((x) => x.textContent === '+ Add'); b.click(); })(); true`); await t.sleep(200);
  await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent === 'Catalogue entry…').click(); true`); await ui.waitDlg('Add a resource');
  const types = await p.ev(`[...$('#dlg select').options].map((o) => o.value).join(',')`);
  t.ok('the type is picked from the fixed list, not typed', types === 'MCP server,Agent,Asset source,Program,Docs' && (await p.ev(`$('#dlg select').value`)) === 'Asset source', types);
  await ui.closeAll();
  await quick('Kit Photos', 'kit-photos.invalid', 'Asset source');
  const un = () => saved().entries.find((e) => e.name === 'Kit Photos');
  t.ok('+ Add > Resource…: your quick add lands as not checked, noted by you, with https:// added', !!un() && un().status === 'unchecked' && un().url === 'https://kit-photos.invalid' && un().noted.by === 'You' && un().kind === 'assets', J(un()));
  t.ok('and its details open, offering "Copy a check request"', /Kit Photos/.test(await view()) && /Copy a check request/.test(await view()), (await view()).slice(0, 300));
  await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Copy a check request').click(); true`); await t.sleep(300);
  const clip = await t.main.ev('__kit.clip');
  t.ok('the copied request names the entry, its id and the catalogue_report tool', clip.includes('"Kit Photos"') && clip.includes('id ' + un().id) && clip.includes('catalogue_report'), clip);
  // every unchecked entry in one request (the maintainer: one at a time was a lot of prompts)
  const nUn = saved().entries.filter((e) => e.status === 'unchecked').length;
  await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Copy a request for all ${nUn} not checked').click(); true`); await t.sleep(300);
  const all2 = await t.main.ev('__kit.clip');
  t.ok('"Copy a request for all" puts every unchecked entry in one request, one report each, skipping what cannot be opened', nUn > 1 && saved().entries.filter((e) => e.status === 'unchecked').every((e) => all2.includes(`(id ${e.id}, `)) && /one at a time[\s\S]*catalogue_report[\s\S]*do not guess: skip it/.test(all2) && !all2.includes('(id ' + approved[0].id + ','), all2.slice(0, 400));
  // a site that turns agents away (a regression test: the Blender manual answered Codex with 402): noted, left out of "check all"
  const other = saved().entries.find((e) => e.status === 'unchecked' && e.id !== un().id);
  {
    const bl = t.agent();
    let rb = await bl.call('catalogue_report', { id: other.id, could_not_check: 'Error 402 (the site turns automated readers away)' });
    t.ok('an agent the site blocks says so instead of guessing; the entry shows why and leaves "check all"', !rb.error && /could not be checked/.test(rb.text) && saved().entries.find((e) => e.id === other.id).blocked?.reason.startsWith('Error 402')
      && await waitFor(() => forAgents().includes('an agent could not check it: Error 402')), rb.text);
    await browseTab('To review');
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => /^Copy a request for all/.test(b.textContent)).click(); true`); await t.sleep(300);
    t.ok('and the next "check all" request leaves it out', !(await t.main.ev('__kit.clip')).includes(`(id ${other.id}, `));
    bl.end();
  }
  // Bypass check: you approve it yourself after a warning (the maintainer, 2026-10-22)
  await clickRow(other.name); await t.sleep(300);
  t.ok('an unchecked entry offers a red Bypass check', await p.ev(`(() => { const b = [...$('#toolView').querySelectorAll('button')].find((x) => x.textContent === 'Bypass check'); return !!b && b.classList.contains('danger') && getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)'; })()`));
  await p.ev(`[...$('#toolView').querySelectorAll('button')].find((x) => x.textContent === 'Bypass check').click(); true`);
  t.ok('it warns first, saying it skips the agent\'s safety and usability checks', await ui.waitDlg('Bypass the check') && /skip the agent's safety and usability checks\. Only use this if a check fails and you trust the source/.test(await ui.dlg()), await ui.dlg());
  await ui.press('Bypass check'); await ui.waitDlg('Bypass check: ' + other.name);
  await p.ev(`(() => { const i = $('#dlg input'); i.value = 'CC0 (from its licence page)'; return true; })()`); await ui.press('Approve');
  t.ok('then you fill in what its page says, and it is approved as bypassed by you', await waitFor(() => (saved().entries.find((e) => e.id === other.id) || {}).status === 'approved') && /Bypassed/.test(saved().entries.find((e) => e.id === other.id).checked.how) && saved().entries.find((e) => e.id === other.id).licence.startsWith('CC0') && !saved().entries.find((e) => e.id === other.id).blocked, J(saved().entries.find((e) => e.id === other.id)));
  await clickRow('Kit Photos'); await t.sleep(300);
  await quick('Kit Photos again', 'https://kit-photos.invalid/', 'Asset source');
  t.ok('adding an address already in the Catalogue opens that entry instead of making a second', saved().entries.filter((e) => /kit-photos\.invalid/.test(e.url)).length === 1 && /already in the Catalogue/.test(await p.ev(`$('#toasts').innerText`)));
  const b = t.agent();
  try {
    const desc = fs.readFileSync(path.join(t.ROOT, 'mcp-connection.json'), 'utf8');   // it carries the tool list agents get
    t.ok('the tool tells agents to suggest sources, never single packs', /never a single pack/.test(desc), desc.slice(0, 200));
    let r = await b.call('catalogue_report', { find_for: 'kenney', name: 'Kit Terrain Pack', url: 'https://kit.invalid/terrain', licence: 'CC0', note: 'Hand-painted terrain, good for stylised grass' });
    const ken = () => saved().entries.find((e) => e.id === 'kenney');
    t.ok('an agent saves a find under its source, with its licence and who saved it', !r.error && (ken().finds || []).some((f) => f.name === 'Kit Terrain Pack' && f.licence === 'CC0' && /agent/i.test(f.by)), r.text);
    r = await b.call('catalogue_report', { find_for: 'kenney', name: 'Same pack', url: 'https://kit.invalid/terrain/', licence: 'CC0' });
    t.ok('the same find twice is refused', r.error && /already saved/.test(r.text), r.text);
    r = await b.call('catalogue_report', { find_for: 'kit-images', name: 'X', url: 'https://kit.invalid/x', licence: 'CC0' });
    t.ok('a find under a source marked "cannot use" is refused', r.error && /not usable/.test(r.text), r.text);
    r = await b.call('catalogue_report', { find_for: 'kenney', name: 'No licence', url: 'https://kit.invalid/y' });
    t.ok('a find without its licence is refused', r.error && /licence/.test(r.text), r.text);
    await t.sleep(600); await clickRow('Kenney'); await t.sleep(300);
    t.ok('the source\'s details list its saved finds', /Saved finds[\s\S]*Kit Terrain Pack[\s\S]*Hand-painted terrain/.test(await view()), (await view()).slice(0, 600));
    t.ok('Catalogue.md lists the find under its source, and tells agents to save packs as finds', /\*\*Kenney\*\*[\s\S]*Saved find: Kit Terrain Pack/.test(forAgents()) && /Suggest sources, never single packs/.test(forAgents()));
    await browseTab('Sources'); const fv = await search('stylised grass');
    t.ok('the Catalogue\'s search finds a source by its saved finds', fv.includes('Kenney') && !fv.includes('Poly Haven'), fv.slice(0, 200));
    await search(''); await clickRow('Kenney'); await t.sleep(300);
    await p.ev(`[...$('#toolView').querySelectorAll('.tfind button')].find((x) => x.textContent === 'Remove').click(); true`);
    t.ok('a find can be removed', await waitFor(() => !(ken().finds || []).length));
    await p.ev(`[...$('#toast').querySelectorAll('button')].find((x) => x.textContent === 'Undo').click(); true`);
    t.ok('and put back with Undo', await waitFor(() => (ken().finds || []).length === 1));
    const long = 'Free for personal and commercial use in games; '.repeat(14).trim();
    const kp = { id: un().id, verdict: 'usable', licence: long, cost: 'free and paid', windows: 'Website', how_to_use: 'Only images under the Unsplash License; Unsplash+ images are paid, so filter them out.', agents_download: 'yes', ai_use: 'not stated', how_checked: 'Opened its licence page' };
    r = await b.call('catalogue_report', kp);
    t.ok('a long licence is refused, asking for its short name (stage 10e: short answers fit the tiles)', r.error && /short answer/.test(r.text) && /CC0/.test(r.text), r.text);
    r = await b.call('catalogue_report', { ...kp, licence: 'Unsplash License' });
    t.ok('with its short name it is kept, and "free and paid" is a cost', !r.error && un().licence === 'Unsplash License' && un().cost === 'free and paid', r.text);
    await t.sleep(500); await clickRow('Kit Photos'); await t.sleep(300);
    t.ok('which shows as "Free and paid"', /Free and paid/.test(await view()));
    // Check again (was Reset approval until stage 10e): an approved entry goes back to "not checked", for a fresh check
    const q = () => saved().entries.find((e) => e.id === 'quaternius');
    await clickRow('Quaternius'); await t.sleep(300);
    t.ok('an approved entry offers Check again, not Copy a check request', /Check again/.test(await view()) && !/Copy a check request/.test(await view()));
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((x) => x.textContent === 'Check again').click(); true`);
    await ui.waitDlg('again?'); await ui.press('Check again');
    t.ok('Check again: back to not checked, saying you reset it, with Copy a check request back', await waitFor(() => q().status === 'unchecked' && !q().approved && q().reset && q().reset.by === 'You') && /Approval reset/.test(await view()) && /Copy a check request/.test(await view()), (await view()).slice(0, 300));
    t.ok('and Catalogue.md moves it to "waiting to be checked"', await waitFor(() => /## Waiting to be checked[\s\S]*id `quaternius`/.test(forAgents()) && !/\*\*Quaternius\*\*/.test(forAgents())));
    r = await b.call('catalogue_report', { id: 'quaternius', verdict: 'usable', licence: 'Quaternius Asset License v1.0', cost: 'free', windows: 'Website', how_to_use: 'Read the new licence.', ai_use: 'not stated', how_checked: 'Opened its licence page again' });
    t.ok('an agent can now check it again', !r.error && q().status === 'checked' && !q().reset, r.text);
  } finally { b.end(); }

  // An older Catalogue keeps approvals and user entries, while the builder's old review queue is removed once.
  await p.ev(`openSettings('addons')`); await t.sleep(600);
  const keep = fs.readFileSync(file, 'utf8'), kenney = saved().entries.find((e) => e.id === 'kenney');
  const oldBuilder = { ...saved().entries.find((e) => e.id === 'quaternius'), noted: { by: 'Claude Code (the app\'s builder), for the plugin roster', how: 'Not checked in the starter list' } };
  const userPending = { ...saved().entries.find((e) => e.id === 'openverse'), id: 'user-pending', name: 'User pending', noted: { by: 'the maintainer', how: 'Added by the person' } };
  fs.writeFileSync(file, J({ version: 1, entries: [kenney, oldBuilder, userPending], seed: 4, rev: saved().rev }));
  await ui.toggle('Resources'); await ui.toggle('Resources');
  t.ok('an older Catalogue removes unchecked builder suggestions but keeps approvals and user-added entries', await waitFor(() => saved().seed === 5 && saved().entries.some((e) => e.id === 'kenney') && saved().entries.some((e) => e.id === 'user-pending') && !saved().entries.some((e) => e.id === 'quaternius')), J(saved().entries.map((e) => e.id)));
  const s2 = saved(); s2.entries = s2.entries.filter((e) => e.id !== 'user-pending'); fs.writeFileSync(file, J(s2));
  await ui.toggle('Resources'); await ui.toggle('Resources'); await t.sleep(800);
  t.ok('a user entry removed after migration stays removed', !saved().entries.some((e) => e.id === 'user-pending'));
  fs.writeFileSync(file, keep); await ui.toggle('Resources'); await ui.toggle('Resources');
  await p.ev(`$('#setdlg').close(); true`);

  // the data doorway's own limits
  const big = await p.ev(`window.api.pluginDataSave('kit-big', 'x'.repeat(6 * 1024 * 1024)).then(() => 'saved', (e) => e.message)`);
  t.ok('plugin data over 5 MB is refused', big !== 'saved' && !fs.existsSync(path.join(t.ROOT, 'Plugin data', 'kit-big.json')), big);
  await p.ev(`window.api.pluginDataSave('..\\\\..\\\\kit-escape', { a: 1 })`);
  t.ok('a plugin id cannot point outside the Plugin data folder', !fs.existsSync(path.join(t.ROOT, 'kit-escape.json')) && fs.existsSync(path.join(t.ROOT, 'Plugin data', 'kit-escape.json')));
  fs.rmSync(path.join(t.ROOT, 'Plugin data', 'kit-escape.json'), { force: true });
  await p.ev(`state.leftTab = 'files'; closeTool(); renderLeft(); true`);
};
