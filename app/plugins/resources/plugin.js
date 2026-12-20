// Resources: the Catalogue in the Tools tab. The Tools tab holds what agents can use now (MCP servers, skills); the
// Catalogue is the shelf of what they could use. An entry's life: noted (by you or an agent) -> checked (always by an
// agent) -> approved (always by you). Only approved entries are trusted. Saved through the "data" doorway
// (workspace/Plugin data/resources.json, written only by the app); a plain file, not a database (see design notes.md).
doughnut.register('resources', (d) => {
  const KINDS = [['mcp', 'MCP servers to try', 'tool', 'tool', 'MCP server'], ['agent', 'Other agents', 'proj', 'proj', 'Agent'], ['assets', 'Asset sources', 'image', 'image', 'Asset source'], ['program', 'Free programs to try', 'model', 'model', 'Program'], ['docs', 'Docs', 'page', 'page', 'Docs']];
  const COST = { free: 'Free', 'free tier': 'Free tier (may change)', 'free and paid': 'Free and paid', paid: 'Paid' };
  const SEED_VERSION = 5;

  // An entry's status: unchecked (noted, waiting for an agent to check it) -> checked (an agent checked it; waiting for you,
  // with its verdict: usable or cannot use) -> approved, or unusable (you agreed it cannot be used; kept so it is not
  // suggested again). Reject sends a check back to unchecked.
  const STATUS = {
    approved: ['approved', true, 'Approved: agents can rely on it'],
    unchecked: ['not checked', false, 'Not checked yet: an agent has to check it before you can approve it'],
    checked: ['to approve', false, ''],
    unusable: ['can\'t use', false, 'Cannot be used']
  };
  const today = () => new Date().toLocaleDateString('en-CA');
  let store = { version: 1, entries: [] }, ready = false, broken = false, ui = null, section = null;   // ui: the Tools tab's kit, once a view has been opened
  const byKind = () => KINDS.flatMap(([k]) => store.entries.filter((e) => e.kind === k));
  const who = (r) => (r ? [r.by, r.at, r.how].filter(Boolean).join(' · ') : '');
  // Re-checks (the maintainer, 2026-11-16): an entry checked over six months ago is due for another look, both ways (free tiers vanish;
  // "cannot use" can change), and an agent may report that one has changed. Both wait in To review with the checked ones.
  const RECHECK_DAYS = 182;
  const lastCheck = (e) => (e.checked && e.checked.at) || (e.approved && e.approved.at) || '';
  const isDue = (e) => (e.status === 'approved' || e.status === 'unusable') && !!lastCheck(e) && Date.now() - Date.parse(lastCheck(e)) > RECHECK_DAYS * 86400000;
  const needsYou = (e) => e.status === 'checked' || !!e.changed || isDue(e);
  const waiting = () => store.entries.filter(needsYou).length;
  const TOOL_KINDS = ['mcp', 'program', 'agent'];   // things you install; the rest (asset sources, docs) are sources agents use once approved

  // How agents check an entry, so two agents' checks agree (the maintainer, 2026-10-22: each agent used to decide "cannot use" for itself,
  // and nothing asked about AI rules, which more sites now have: Texturelabs bans helping AI image generators).
  const HOW_TO_CHECK = ['## How to check a source',
    'Open the resource\'s own pages (its licence or terms page, not a review or a search summary): its licence, what is free and what is paid, how to reach the original files, whether credit, an account or a key is needed, whether it works on Windows, and what its terms say about AI (agents downloading or using the files, AI training or generation). Then report it with catalogue_report, giving the id. If you cannot open its own pages, do not guess: leave it and say so.',
    '- **Cannot use** if: personal use only; no free part; its terms forbid how we would use it (an agent downloading or using the files, use in our projects); or, for code or a program shipped with the app, a licence that would bind the whole app (GPL-style).',
    '- **A site where each item has its own licence** (Sketchfab, Openverse, Wikimedia): check how the site shows each item\'s licence and how to filter for free ones; that is the check, and usable with cautions is the usual verdict.',
    '- **An asset source: test a real download.** This is the most useful part of a check: whether agents can get files from it. (1) Pick one free item and find its direct file link: on its page, or through the site\'s own API if it has one (its docs say). (2) Download it with your own tools into your temporary folder, sending a normal browser User-Agent and following redirects. (3) Make sure you got the real file (its size, that it opens), not an error page or a preview. (4) Delete it. Report `agents_download` and say how in `download_note` (the link or API you used):',
    '  - **yes**: you got the original file; **previews only**: only small previews without an account or a browser; **no**: the site itself refused you (an error page, a login wall, a captcha), saying which.',
    '  - **not tested**: only when your own connection or tools failed, not the site (say what failed); never guess "no". Try a second way first (the API, the item\'s own source site).',
    '  - A source agents cannot download from can still be usable, for me to use by hand.',
    '- **Would an account help?** Report `account_route` (its own sign-in for apps, a personal key from the account page, the website only, or none needed), `account_gives` (original files, more of the library, higher limits) and `account_cost`, from the site\'s own pages. Never create an account or sign in yourself.',
    '- **Blocked** (the site refuses you, such as error 402 or 403, or needs a full browser): report it with `could_not_check` and the reason instead of guessing; I can check it myself.',
    '- **Short answers** (the person reads them as tiles): licence as its short name (CC0, CC BY 4.0, MIT), ai_use as one word (allowed, not stated, restricted, forbidden; the rule in ai_note), up to three cautions of a line each, how_to_use in up to three short steps. If you did not download a file, say agents_download: not tested, never "no".',
    '- **Usable, with cautions** (say each one in `cautions`): credit required; ShareAlike (changed versions keep the licence); an account or key needed; an AI rule that does not block our use; manual downloads only; paid extras next to the free part.'];

  // The files agents read, written again after every change: Guides/Catalogue.md, a short front page (when to use it,
  // which file holds which type, what waits to be checked, how to check), and one file per type with the approved
  // entries, so an agent looking for sounds reads only the asset sources (the maintainer, 2026-11-06: the one file had grown to
  // about 42,000 characters, read in full every time).
  const ABOUT = 'free resources I have approved, and how to use each. Start there for outside resources; it says when to look further.';
  const TYPE_FILES = { mcp: ['MCP servers', 'MCP servers agents could connect to'], agent: ['Agents', 'other agent programs'], assets: ['Asset sources', 'pictures, textures, 3D models, sounds, music and fonts'],
    program: ['Programs', 'free programs to try'], docs: ['Docs', 'documentation sites'] };
  const typeFile = (kind) => `Catalogue - ${TYPE_FILES[kind][0]}.md`;
  const HEAD = 'Written by Doughnut Workspace from the Catalogue in its Tools tab. Do not edit this file: use the catalogue_report tool to suggest a resource or report a check, and the person approves it.';
  const finds = (e) => (e.finds || []).map((f) => `  - Saved find: ${f.name} (${f.url}). Licence: ${f.licence}.${f.note ? ' ' + f.note : ''}`);
  // One type's approved entries
  function typeText(kind) {
    // an account there: what it gives and how (stage 8g, F8); the website-only route tells agents to suggest, never to sign in
    const acc = (e) => !e.account ? '' : e.account.route === 'sign-in for apps' ? ` Account: ${e.account.gives || 'gives more'}; the app can connect one (Settings > Accounts)${e.id === 'freesound' ? ', then use the freesound tool' : ''}.` : e.account.route === 'personal key' ? ` Account: ${e.account.gives || 'gives more'}, through a personal key.` : e.account.route === 'website only' ? ` Account: ${e.account.gives || 'gives more'}, on the website only: never sign in or download there yourself; suggest the exact items and I fetch them.` : '';
    const dl = (e) => acc(e) + (e.kind !== 'assets' ? '' : !e.download ? ' Agents can download: not tested yet (try one file first, then report it with catalogue_report, agents_download).' : ` Agents can download: ${e.download.can === 'no' ? 'no, I download by hand' : e.download.can}${e.download.how ? ' (' + e.download.how + ')' : ''}.`);
    const ok = store.entries.filter((e) => e.kind === kind && e.status === 'approved');
    const L = [`# Catalogue: ${TYPE_FILES[kind][0].toLowerCase()} the person has approved`, '', HEAD + ' The rest (when to look further, what waits to be checked, how to check) is in `Guides/Catalogue.md`.', '', '## Approved (rely on these, following "How to use it")', ''];
    if (!ok.length) L.push('None approved yet.');
    ok.forEach((e) => L.push(`- **${e.name}**: ${e.purpose} ${e.url}`, `  Licence: ${e.licence}. Cost: ${COST[e.cost] || e.cost}. Windows: ${e.windows}.${e.aiUse ? ' AI: ' + e.aiUse + '.' : ''}${e.cautions ? ' Careful: ' + e.cautions + '.' : ''}${dl(e)}${e.howTo ? ' How to use it: ' + e.howTo : ''}`, ...finds(e)));
    return L.join('\n') + '\n';
  }
  function agentText() {
    const L = ['# Catalogue: free resources the person has approved', '', HEAD, ''];
    L.push('## Your first stop, not a fence', '', 'Start with the approved sources, preferring ones agents can download from. Look further when none fits the job well, when you know or suspect a better or newer source, or when I ask for something new: check a new source the way "How to check" below says, tell me it is not approved yet before its files go into my work, and suggest it with catalogue_report so it waits for my approval. When a source needs me to download by hand, say so up front and offer one you can download from too.', '');
    L.push('## Approved sources, one file per type (read only the one you need)', '');
    KINDS.forEach(([kind]) => { const n = store.entries.filter((e) => e.kind === kind && e.status === 'approved').length; L.push(`- \`Guides/${typeFile(kind)}\`: ${TYPE_FILES[kind][1]} (${n} approved)`); });
    L.push('', 'Saved finds are single packs or items worth reusing, saved under their source. Suggest sources, never single packs; save a pack you found as a find under its source (catalogue_report with find_for). A find\'s licence still applies, so read it before using the find.');
    const no = store.entries.filter((e) => e.status === 'unusable');
    if (no.length) L.push('', '## Cannot be used (do not suggest these again)', '', 'If you come across one of these and its own pages now say something different (a new licence, a free part, Windows support), report it with catalogue_report: its id and may_have_changed (what you saw). The person decides whether to have it checked again.', '', ...no.map((e) => `- id \`${e.id}\`: ${e.name} (${e.url}): ${e.reason || 'no reason given'}`));
    const todo = store.entries.filter((e) => e.status === 'unchecked');
    if (todo.length) L.push('', '## Waiting to be checked (only when the person asks you to check them)', '', ...todo.flatMap((e) => [`- id \`${e.id}\`: ${e.name}, ${e.url}${e.blocked ? ' (an agent could not check it: ' + e.blocked.reason + '; leave it unless I ask)' : e.noted && e.noted.how ? ' (' + e.noted.how + ')' : ''}`, ...finds(e)]));
    const wait = store.entries.filter((e) => e.status === 'checked');
    if (wait.length) L.push('', '## Checked, waiting for the person\'s approval', '', ...wait.map((e) => `- ${e.name} (${e.verdict === 'usable' ? 'found usable' : 'found not usable'})`));
    L.push('', ...HOW_TO_CHECK);   // always: new sources are checked the same way
    return L.join('\n') + '\n';
  }
  const writeForAgents = () => {
    if (!ready || broken) return;
    const failed = (err) => { if (ui) ui.status('The agent guide may be out of date. ' + err.message); };
    d.agentFiles.write('Catalogue.md', agentText(), ABOUT).catch(failed);
    KINDS.forEach(([kind]) => d.agentFiles.write(typeFile(kind), typeText(kind), null).catch(failed));   // parts of Catalogue.md: no line of their own in the rules
  };

  async function load() {
    try {
      const s = await d.data.load(); broken = false;
      if (s && Array.isArray(s.entries)) store = s; else store = { version: 1, entries: [], seed: SEED_VERSION };
      // The first-use Catalogue stays empty. Existing user approvals and entries remain; remove the builder's old
      // unchecked/checked starter list so people do not open a long queue of things they never asked to review.
      const before = store.entries.length;
      if ((store.seed || 1) < SEED_VERSION) store.entries = store.entries.filter((e) => !(e.noted && /^Claude Code \(the app's builder\)/.test(e.noted.by || '') && e.status !== 'approved'));
      if (!s || before !== store.entries.length || (store.seed || 1) < SEED_VERSION) {
        store.seed = SEED_VERSION; await save();
      }
    }
    catch { broken = true; store = { version: 1, entries: [] }; }   // a damaged file: shown empty, and never saved over
    ready = true; section.refresh(); if (ui) ui.refresh(); writeForAgents();
  }
  async function save() {
    if (broken) { if (ui) ui.status('The Catalogue\'s file could not be read, so nothing was saved.'); return false; }
    try { store.rev = await d.data.save(store); writeForAgents(); return true; }
    catch (err) { if (ui) ui.status('Could not save the Catalogue: ' + err.message); await load(); return false; }
  }
  d.data.onChange(load);   // an agent's report arrived through the background part

  const remove = (e, kit) => {
    const i = store.entries.indexOf(e); if (i < 0) return;
    store.entries.splice(i, 1); save(); kit.open('catalogue', ''); kit.refresh();   // back to the list, not out of the Catalogue (a regression test)
    kit.undo(e.name + ' removed from the Catalogue.', () => { store.entries.splice(Math.min(i, store.entries.length), 0, e); save(); kit.refresh(); kit.status(e.name + ' put back'); });
  };
  const removeFind = (e, f, kit) => {
    const i = (e.finds || []).indexOf(f); if (i < 0) return;
    e.finds.splice(i, 1); save(); kit.refresh();
    kit.undo(f.name + ' removed from ' + e.name + '.', () => { e.finds.splice(Math.min(i, e.finds.length), 0, f); save(); kit.refresh(); });
  };
  // Your quick add: a name, a web address and a kind; it starts as "not checked", and an agent checks it when you ask.
  async function quickAdd(kit) {
    const v = await kit.ask('Add a resource to the Catalogue', [{ key: 'name', label: 'Name (the site or library, such as Unsplash)' }, { key: 'url', label: 'Web address' },
      { key: 'kind', label: 'Type', value: 'Asset source', choices: KINDS.map((x) => x[4]) }], 'Add');
    if (!v) return;
    const name = String(v.name || '').trim().slice(0, 80); let url = String(v.url || '').trim();
    if (url && !/^https?:\/\//i.test(url) && /^[^\s/]+\.[^\s]{2,}$/.test(url)) url = 'https://' + url;
    if (!name || !/^https?:\/\/\S+$/i.test(url)) { kit.hint('A resource needs a name and a web address (such as https://unsplash.com).'); return; }
    const same = store.entries.find((x) => x.url.toLowerCase().replace(/\/+$/, '') === url.toLowerCase().replace(/\/+$/, ''));
    if (same) { kit.hint(same.name + ' is already in the Catalogue.'); kit.open('catalogue', same.id); return; }
    const kind = (KINDS.find((x) => x[4].toLowerCase() === String(v.kind || '').trim().toLowerCase()) || KINDS[2])[0];
    let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'resource', n = 2; const base = id;
    while (store.entries.some((x) => x.id === id)) id = base + '-' + n++;
    store.entries.push({ id, kind, name, url, purpose: 'Added by you; an agent fills this in when it checks it.', licence: 'Not checked', cost: 'free', windows: 'Not checked', howTo: '', status: 'unchecked', noted: { by: 'You', at: today(), how: 'Added by you' } });
    if (await save()) { kit.status(name + ' added to the Catalogue: not checked yet'); kit.refresh(); kit.open('catalogue', id); }
  }
  const checkRequest = (e) => `Please check the Catalogue entry "${e.name}" (id ${e.id}, ${e.url}). Read Guides/Catalogue.md in Agent files first, open the resource's own pages, then report your check with the catalogue_report tool.`;
  // All the unchecked entries in one request, so one paste into one agent tab checks them all (the maintainer asked: one at a time was
  // a lot of prompts). Each still gets its own check and report; one that cannot be opened is left for later, not guessed.
  // Entries an agent could not check (blocked by the site: "couldn't check") are left out until you send one again by hand.
  const unchecked = () => store.entries.filter((e) => e.status === 'unchecked' && !e.blocked);
  const checkAllRequest = (list) => `Please check these ${list.length} Catalogue entries. Read Guides/Catalogue.md in Agent files first, especially "How to check". Then, one at a time, open each resource's own pages (its licence or terms page, not a review or a search summary) and report that entry with the catalogue_report tool before moving on to the next. Do not stop to wait for my approval between entries: I approve them all at the end. If you cannot open an entry's own pages, do not guess: skip it and list it for me at the end. Keep it brief; when you finish, tell me how many you checked and which you skipped.\n` +
    list.map((e) => `- "${e.name}" (id ${e.id}, ${e.url})`).join('\n');
  // A request to test downloads from approved sources (a regression test): the steps are in "How to check"
  const downloadRequest = (list) => `Please test whether agents can download from these ${list.length} approved sources in my Catalogue. Read "How to check" in Guides/Catalogue.md first (the download steps). For each: find one free item's direct file link (its page, or the site's own API), download it with your own tools, make sure it is the real file, delete it, and report with catalogue_report: its id, agents_download and download_note (the link or API you used).\n` + list.map((e) => `- "${e.name}" (id ${e.id}, ${e.url})`).join('\n');
  const copyAll = async (kit) => { const list = unchecked(); if (!list.length) { kit.status('Nothing is waiting for a check'); return; } await kit.copy(checkAllRequest(list)); kit.status(`Copied a request for all ${list.length}: paste it into one agent tab`); };
  // Bypass check (the maintainer, 2026-10-22): some sites turn agents away (error 402 and the like), so their entries could never be
  // checked. You may read the pages yourself and approve it directly, after a warning; it is recorded as bypassed.
  async function bypass(e, kit) {
    if (!(await kit.confirm('Bypass the check of ' + e.name + '?', 'This will skip the agent\'s safety and usability checks. Only use this if a check fails and you trust the source.', 'Bypass check', true))) return;
    const keep = (v) => (v && v !== 'Not checked' ? v : '');
    const v = await kit.ask('Bypass check: ' + e.name, [{ key: 'licence', label: 'Licence (from its own page)', value: keep(e.licence) },
      { key: 'cost', label: 'Cost', value: COST[e.cost] || COST.free, choices: Object.values(COST) }, { key: 'windows', label: 'Windows', value: keep(e.windows) || 'Website' },
      { key: 'aiUse', label: 'What its terms say about AI', value: e.aiUse || 'Nothing stated' }, { key: 'cautions', label: 'Careful (credit, ShareAlike, account…)', value: e.cautions || '', multiline: true },
      { key: 'howTo', label: 'How to use it', value: e.howTo || '', multiline: true }], 'Approve');
    if (!v) return;
    const s = (x, n) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, n);
    if (!s(v.licence, 1000)) { kit.hint('Say its licence, as its own page gives it.'); return; }
    const by = { by: 'You', at: today() };
    Object.assign(e, { licence: s(v.licence, 1000), cost: Object.keys(COST).find((k) => COST[k] === v.cost) || 'free', windows: s(v.windows, 400) || 'Website', aiUse: s(v.aiUse, 600), cautions: s(v.cautions, 800), howTo: s(v.howTo, 3000),
      status: 'approved', verdict: 'usable', reason: '', checked: { ...by, how: 'Bypassed the agent check' }, approved: { ...by, how: 'Bypassed the agent check' } });
    delete e.blocked; delete e.rejected; delete e.reset;
    if (await save()) kit.status(e.name + ' approved (check bypassed)');
    kit.refresh();
  }
  // An approved (or "cannot use") entry that may be out of date goes back to "not checked", so an agent can check it again.
  // Its details stay for reference until the new check replaces them; agents stop relying on it meanwhile.
  async function resetApproval(e, kit) {
    const was = e.status === 'approved' ? 'Agents stop relying on it until an agent has checked it again and you approve.' : 'Agents may suggest it again once it has been checked.';
    if (!(await kit.confirm('Check ' + e.name + ' again?', 'It goes back to "not checked", so an agent can check it again. ' + was, 'Check again'))) return;
    e.status = 'unchecked'; e.reset = { by: 'You', at: today(), how: e.changed ? 'Asked for a new check after an agent said it may have changed' : 'Asked for a new check' }; delete e.changed;
    delete e.approved; delete e.checked; delete e.verdict; delete e.rejected; e.reason = '';
    if (await save()) kit.status(e.name + ': ready for a new check');
    kit.refresh();
  }
  // From approved to set up (the maintainer, 2026-10-22): approving says it is safe; agents only get an MCP server or a program once it
  // is set up. "Set it up" starts an agent session with the request written; an MCP server it adds waits for your review.
  const SETS_UP = ['mcp', 'program'];
  const TOOL_NAME = { 'blender-mcp': 'blender' };   // a Catalogue entry whose MCP server has another name in the Tools tab
  const toolName = (e) => e.toolName || TOOL_NAME[e.id] || e.id;
  function setUpState(e, kit) {   // '' (not set up), 'setting up', 'waiting for you' or 'set up'
    if (e.status !== 'approved' || !SETS_UP.includes(e.kind)) return '';
    if (e.kind === 'mcp' && kit) { const t = kit.tools().find((x) => x.name === toolName(e)); if (t) return t.waiting ? 'waiting for you' : 'set up'; }
    if (e.kind === 'program' && e.setUp) return 'set up';
    return e.setUpAsked ? 'setting up' : '';
  }
  const setUpRequest = (e) => (e.kind === 'mcp'
    ? `Please set up the MCP server "${e.name}" from my Catalogue (id ${e.id}, ${e.url}). Read Guides/Catalogue.md in Agent files first (its entry says how to use it and what to be careful of), then its own install instructions. `
      + `Install it inside the Doughnut Tools folder (..\\..\\Doughnut Tools from Agent files), in its own folder named ${e.id}, not elsewhere on my PC; ask me before installing anything else it needs, such as Python or Node.js. `
      + `Then add it to Agent files\\.mcp.json under "mcpServers" with the name "${toolName(e)}" (command, args and env, with full paths). The app holds it for my review and gives it to every agent once I approve; do not set it up anywhere else. `
    : `Please set up the program "${e.name}" from my Catalogue (id ${e.id}, ${e.url}). Read Guides/Catalogue.md in Agent files first (its entry says how to use it), then its own install instructions. `
      + `Put it inside the Doughnut Tools folder (..\\..\\Doughnut Tools from Agent files), in its own folder named ${e.id}, not elsewhere on my PC; ask me before running an installer or installing anything else it needs. `)
    + `When it is done, report it with the catalogue_report tool (id ${e.id}, set_up: where it is and how it starts). Tell me in the chat what you did, and anything you could not do.`;
  async function setUp(e, kit) {
    e.setUpAsked = { by: 'You', at: today() }; await save(); kit.refresh();
    kit.startAgent(setUpRequest(e), 'Set up: ' + e.name);
  }
  const decide = async (e, yes, kit) => {
    if (yes) { e.status = e.verdict === 'usable' ? 'approved' : 'unusable'; e.approved = { by: 'You', at: today(), how: e.verdict === 'usable' ? 'Approved the check' : 'Agreed it cannot be used' }; }
    else { e.status = 'unchecked'; e.rejected = { by: 'You', at: today(), how: 'Sent the check back' }; delete e.checked; delete e.verdict; }
    if (await save()) kit.status(e.name + (yes ? (e.status === 'approved' ? ' approved' : ' marked as cannot be used') : ': the check was sent back'));
    kit.refresh();
    if (yes && e.status === 'approved' && SETS_UP.includes(e.kind) && !setUpState(e, kit)
      && await kit.confirm(e.name + ' is approved. Set it up now?', 'Approved means it is safe and free to use; agents only get it once it is set up. Set it up opens a new agent session with the request written for you: install it into Doughnut Tools by its own instructions' + (e.kind === 'mcp' ? ', then add it. It arrives in your MCP servers waiting for your review, and nothing goes live until you say so.' : '.') + ' Later keeps a "Set it up…" button on its entry.', 'Set it up')) setUp(e, kit);
  };

  section = d.toolsTab.addSection({
    id: 'catalogue', title: 'Catalogue', empty: 'Nothing in the Catalogue yet.', waiting, add: ['Catalogue entry…', quickAdd],
    sub: '(what agents could have)',
    browse: { label: 'Browse the Catalogue', icon: 'library', sub: () => `${store.entries.length} tools and sources` },
    owns: (name) => { const e = store.entries.find((x) => x.kind === 'mcp' && x.status === 'approved' && toolName(x) === name); return e ? `Catalogue: ${e.name}, approved by you` : null; },
    // an MCP server that is set up lives in Installed MCP servers, so it leaves the Catalogue's list (the maintainer, 2026-10-22: it looked
    // as if it could be set up again); it comes back by itself if it is ever removed there
    rows: (kit) => (ready ? byKind() : []).filter((e) => !(e.kind === 'mcp' && setUpState(e, kit) === 'set up')).map((e) => {
      const k = KINDS.find((x) => x[0] === e.kind) || KINDS[0], s = STATUS[e.status] || STATUS.unchecked, su = setUpState(e, kit);
      return { key: e.id, label: e.name, icon: k[2], colour: k[3], group: k[1], tag: e.status === 'unchecked' && e.blocked ? 'couldn\'t check' : su || s[0], tagOn: su ? su === 'set up' : s[1], dot: e.status === 'checked',
        tip: e.purpose + (e.status === 'checked' ? '\nChecked by an agent: waiting for you to approve or reject it.' : e.status === 'unchecked' ? '\nNot checked yet: an agent has to check it before you can approve it.' : '')
          + ((e.finds || []).length ? `\n${e.finds.length} saved find${e.finds.length === 1 ? '' : 's'}` : ''),
        search: [e.purpose, e.licence, COST[e.cost], s[0], ...(e.finds || []).flatMap((f) => [f.name, f.note, f.licence])].join(' ') };
    }),
    menu: (key) => {
      const e = store.entries.find((x) => x.id === key); if (!e || !ui) return [];
      const n = unchecked().length;
      return [['Open its page', () => ui.openUrl(e.url)], ...(n ? [[`Copy a check request for all ${n} not checked`, () => copyAll(ui)]] : []), ['Remove from the Catalogue', () => remove(e, ui)]];
    },
    open: (key, v, kit) => {
      ui = kit;
      if (!key) { browseView(v, kit); return; }   // the Catalogue itself (stage 10e)
      const e = store.entries.find((x) => x.id === key);
      if (!e) { v.append(kit.el('div', 'empty', 'This is no longer in the Catalogue.')); return; }
      const back = kit.button('Catalogue', () => kit.open('catalogue', ''), 'catback'); back.innerHTML = kit.icon('chevron-left', 16) + 'Catalogue';
      const head = kit.el('div', 'thead'); head.append(kit.el('h2', '', e.name), kit.el('span', 'sp'), kit.button('Open its page', () => kit.openUrl(e.url)), kit.closeX(() => kit.open('catalogue', '')));
      v.append(back, head, kit.el('p', 'tabout', e.purpose));
      // the status as one line with its mark and word, and when it was last checked (stage 10e)
      const sl = kit.el('div', 'catstatus'); sl.append(markEl(e, kit), kit.el('b', '', statusWord(e, kit)), kit.el('span', 'sp'));
      if (lastCheck(e)) sl.append(kit.el('span', 'cattag' + (isDue(e) ? ' due' : ''), 'last checked ' + lastCheck(e) + (isDue(e) ? ' · due for a re-check' : '')));
      v.append(sl);
      if (e.changed) {   // an agent says it may have changed
        const n = kit.el('div', 'catnote'), acts = kit.el('div', 'tact');
        acts.append(kit.button('Have it checked again', () => resetApproval(e, kit), 'primary'), kit.button('Not now', async () => { delete e.changed; await save(); kit.refresh(); }));
        n.append(kit.el('b', '', `${e.changed.by} says this may have changed (${e.changed.at})`), kit.el('div', '', e.changed.note), acts); v.append(n);
      }
      const g = kit.grid(), line = (k, val) => { if (val) kit.row(g, k, val); };
      const su = setUpState(e, kit), SU = { '': 'Not set up yet, so agents do not have it.', 'setting up': 'Being set up: an agent was asked to set it up.', 'waiting for you': 'Set up by an agent: waiting for your review in Installed MCP servers above.', 'set up': 'Set up: agents have it.' };
      // the status's longer sentence sits in the status line, not in a tile of its own (it would say the same thing twice)
      const detail = (SETS_UP.includes(e.kind) && e.status === 'approved' ? 'Approved: agents can rely on it. ' + SU[su] : e.status === 'checked' ? `Checked by an agent, waiting for you: it says ${e.verdict === 'usable' ? 'it can be used' : 'it cannot be used'}` : (STATUS[e.status] || STATUS.unchecked)[2]);
      if (e.status !== 'checked') sl.insertBefore(kit.el('span', 'catdetail', detail), sl.querySelector('.sp'));   // for a check waiting for you, the line above already says it
      if (e.reason && e.verdict !== 'usable') line('Why not', e.reason);
      if (e.status === 'unchecked' && e.blocked) line('Couldn\'t check', `${e.blocked.reason} (${who(e.blocked)}). Left out of "check all" requests; Copy a check request to try again, or Bypass check if you trust it.`);
      // Tiles (a regression test): a fixed set per type, in the same order,
      // each a word or two; a tile with nothing to say is left out; anything longer (older entries) goes under Details.
      const details = [], tile = (k, v) => { if (!v) return; if (String(v).length > 40) { details.push([k, v]); line(k, 'See Details below'); } else line(k, v); };
      const AI = { allowed: 'Allowed', 'not stated': 'Not stated', restricted: 'Restricted', forbidden: 'Forbidden' };
      tile('Type', (KINDS.find((x) => x[0] === e.kind) || [])[4]);
      tile('Licence', e.licence);
      tile('Cost', COST[e.cost] || e.cost);
      if (e.kind !== 'assets' && e.kind !== 'docs') tile('Windows', e.windows);   // every asset site and docs site is a website
      tile('AI use', AI[e.aiUse] || e.aiUse || (e.status === 'approved' ? 'Not asked' : ''));
      if (e.aiNote) details.push(['AI use', e.aiNote]);
      if (e.kind === 'assets') tile('Agents can download', e.download ? ({ yes: 'Yes', 'previews only': 'Previews only', no: 'No: by hand', 'not tested': 'Not tested' }[e.download.can] || e.download.can) : 'Not tested');
      if (e.account && e.account.route !== 'none needed') tile('Account', { 'sign-in for apps': 'Can be connected', 'personal key': 'Personal key', 'website only': 'Website only' }[e.account.route] || e.account.route);
      v.append(g);
      // the longer text, below the tiles: how to use it, what to be careful of, and anything too long for a tile
      const sec = (title, node) => { const s = kit.el('div', 'catsec'); s.append(kit.el('div', 'catsechead', title), node); v.append(s); };
      const how = e.howTo || (e.status === 'approved' ? 'Nothing special noted.' : 'Written by the agent that checks it.');
      if (how.length > 220) {   // long notes fold after two lines, with Show more (the maintainer's note on long lines)
        const w = kit.el('div'), tx = kit.el('div', 'clamp2', how), more = kit.button('Show more', () => { const open = tx.classList.toggle('clamp2'); more.textContent = open ? 'Show more' : 'Show less'; }, 'linkish');
        w.append(tx, more); sec('How to use it', w);
      } else sec('How to use it', kit.el('div', '', how));
      const cautions = (Array.isArray(e.cautions) ? e.cautions : String(e.cautions || '').split(/;\s+|\n+/)).map((x) => String(x).trim()).filter(Boolean);
      if (cautions.length) { const ul = kit.el('ul', 'catcare'); cautions.slice(0, 6).forEach((c) => ul.append(kit.el('li', '', c))); sec('Careful', ul); }
      if (e.account && e.account.gives && e.account.route !== 'none needed') details.push(['Account', `${e.account.gives}${e.account.cost ? ' (' + e.account.cost + ')' : ''}`]);
      if (details.length) { const dl = kit.el('div', 'catdetails'); details.forEach(([k, x]) => { const r = kit.el('div'); r.append(kit.el('b', '', k + ': '), String(x)); dl.append(r); }); sec('Details', dl); }
      const g2 = kit.grid(); const line2 = (k, val) => { if (val) kit.row(g2, k, val); };
      const link = kit.button(e.url, () => kit.openUrl(e.url), 'linkish'); line2('Link', link);
      if ((e.finds || []).length) {   // single packs or items worth reusing, saved under their source
        const list = kit.el('div', 'tfinds');
        e.finds.forEach((f) => {
          const r = kit.el('div', 'tfind'), top = kit.el('div');
          top.append(kit.button(f.name, () => kit.openUrl(f.url)), kit.button('Remove', () => removeFind(e, f, kit)));
          r.append(top, kit.el('div', 'sdesc', [f.licence, f.note].filter(Boolean).join(' · ')), kit.el('div', 'sdesc', 'Saved by ' + [f.by, f.at].filter(Boolean).join(' · ')));
          list.append(r);
        });
        line2('Saved finds', list);
      }
      // who noted, checked and approved it: small print at the end, not tiles (stage 10e)
      const hist = kit.el('div', 'cathist');
      [['Noted', who(e.noted)], ['Checked', who(e.checked)], ['Approved', who(e.approved)], ['Check sent back', e.status === 'unchecked' ? who(e.rejected) : ''], ['Approval reset', e.status === 'unchecked' ? who(e.reset) : '']].forEach(([k, x]) => { if (x) hist.append(kit.el('div', '', k + ': ' + x)); });
      if (e.download && (e.download.how || e.download.by)) hist.append(kit.el('div', '', 'Download tested: ' + [e.download.by, e.download.at, e.download.how].filter(Boolean).join(' · ')));
      v.append(g2);
      const act = kit.el('div', 'tact');
      if (e.status === 'checked') {
        act.append(kit.button(e.verdict === 'usable' ? 'Approve' : 'Agree: cannot use', () => decide(e, true, kit), 'primary'));
        act.append(kit.button('Reject the check', () => decide(e, false, kit)));
      }
      if (e.status === 'unchecked') act.append(kit.button('Copy a check request', async () => { await kit.copy(checkRequest(e)); kit.status('Copied: paste it into an agent tab'); }, 'primary'));
      if (e.status === 'unchecked' && unchecked().length > 1) act.append(kit.button(`Copy a request for all ${unchecked().length} not checked`, () => copyAll(kit)));
      if (e.status === 'unchecked') act.append(kit.button('Bypass check', () => bypass(e, kit), 'danger'));
      if (e.kind === 'program' && e.setUp) line2('Set up', `${e.setUp.where} (${who(e.setUp)})`);
      if (su === 'set up' && e.kind === 'mcp') act.append(kit.button('Open in MCP servers', () => kit.openTool(toolName(e)), 'primary'));
      else if (SETS_UP.includes(e.kind) && e.status === 'approved' && su !== 'waiting for you') act.append(kit.button(su === 'setting up' ? 'Set it up again…' : 'Set it up…', () => setUp(e, kit), 'primary'));
      if ((e.status === 'approved' || e.status === 'unusable') && !e.changed) act.append(kit.button('Check again', () => resetApproval(e, kit)));
      act.append(kit.button('Remove', async () => { if (await kit.confirm('Remove ' + e.name + '?', 'It leaves the Catalogue, so agents will no longer be pointed to it. Undo brings it back for a few seconds.', 'Remove', true)) remove(e, kit); }, 'danger'));
      v.append(act, hist);
      if (e.status === 'unchecked') v.append(kit.el('p', 'tnote', 'To check it, paste the copied request into an agent tab. The agent reports back with the catalogue_report tool, and then you approve or reject its check here.'));
    }
  });
  // ----- the Catalogue as its own view (stage 10e) -----
  const MARKS = { approved: ['ok', 'check', 'Approved'], unchecked: ['q', '', 'Not checked'], checked: ['wait', '', 'Checked: waiting for you'], unusable: ['bad', '', 'Can\'t use'] };
  function markEl(e, kit) {
    const m = MARKS[e.status] || MARKS.unchecked, s = kit.el('span', 'catmark ' + m[0]); s.title = m[2]; s.setAttribute('aria-label', m[2]);
    if (m[1]) s.innerHTML = kit.icon(m[1], 15); else s.textContent = m[0] === 'q' ? '?' : m[0] === 'bad' ? '!' : '';
    return s;
  }
  function statusWord(e, kit) {
    const su = setUpState(e, kit);
    if (e.status === 'approved') return TOOL_KINDS.includes(e.kind) ? 'Approved · ' + (su === 'set up' ? 'set up' : su === 'waiting for you' ? 'set up, waiting for your review' : su === 'setting up' ? 'being set up' : e.kind === 'agent' ? 'installed: not tracked' : 'not set up') : 'Approved: agents may use it';
    if (e.status === 'checked') return `Checked${e.checked && e.checked.by ? ' by ' + e.checked.by : ''}: says ${e.verdict === 'usable' ? 'usable' : 'cannot use'}. Waiting for your yes`;
    if (e.status === 'unusable') return 'Can\'t use' + (e.reason ? ': ' + e.reason : '');
    return e.blocked ? 'Not checked: an agent could not open it' : 'Not checked yet';
  }
  const browse = { tab: 'review', q: '' };
  function browseView(v, kit) {
    const head = kit.el('div', 'thead'); head.append(kit.el('h2', '', 'Catalogue'), kit.el('span', 'sp'));
    const q = kit.el('input', 'catfind'); q.type = 'search'; q.placeholder = 'Search tools and sources'; q.value = browse.q; q.setAttribute('aria-label', 'Search the Catalogue');
    q.addEventListener('input', () => { browse.q = q.value; paint(); }); head.append(q, kit.closeX()); v.append(head);
    const tabs = kit.el('div', 'cattabs'); tabs.setAttribute('role', 'tablist'); v.append(tabs);
    const body = kit.el('div', 'catbody'); v.append(body);
    const match = (e) => { const t = browse.q.trim().toLowerCase(); return !t || [e.name, e.purpose, e.licence, (KINDS.find((k) => k[0] === e.kind) || [])[4], ...(e.finds || []).flatMap((f) => [f.name, f.note, f.licence])].join(' ').toLowerCase().includes(t); };
    // an approved asset source whose download is untested (a regression test)
    const noDownload = (e) => e.kind === 'assets' && e.status === 'approved' && (!e.download || e.download.can === 'not tested');
    const row = (e, untestedMark) => {
      const b = kit.el('button', 'catrow'); b.type = 'button'; b.addEventListener('click', () => kit.open('catalogue', e.id));
      const txt = kit.el('span', 'catrowtxt'); txt.append(kit.el('b', '', e.name), kit.el('small', '', `${(KINDS.find((k) => k[0] === e.kind) || [])[4]} · ${e.purpose}`));
      const tags = kit.el('span', 'cattags');
      if (e.changed) tags.append(kit.el('span', 'cattag chg', 'may have changed'));
      if (isDue(e)) tags.append(kit.el('span', 'cattag due', 'due for a re-check'));
      const su = setUpState(e, kit); if (su) tags.append(kit.el('span', 'cattag', su));
      if (noDownload(e) && !untestedMark) tags.append(kit.el('span', 'cattag', 'download not tested'));
      if (e.status === 'checked' && e.checked && e.checked.by) tags.append(kit.el('span', 'catby', 'checked by ' + e.checked.by));
      if (e.status === 'unchecked' && e.blocked) tags.append(kit.el('span', 'cattag', 'couldn\'t check'));
      let mk = markEl(e, kit);
      if (untestedMark) { mk = kit.el('span', 'catmark q', '?'); mk.title = 'Approved, but whether agents can download from it is not tested yet'; mk.setAttribute('aria-label', mk.title); }
      b.append(mk, txt, tags); return b;
    };
    const group = (title, list, extra, untestedMark) => { if (!list.length) return; const h = kit.el('div', 'catgrp'); h.append(kit.el('span', '', title), kit.el('span', 'catn', String(list.length)), kit.el('span', 'sp')); if (extra) h.append(extra); const box = kit.el('div', 'catlist'); list.forEach((e) => box.append(row(e, untestedMark))); body.append(h, box); };
    const reqAll = (list, label) => kit.button(`Copy a request for all ${list.length}`, async () => { await kit.copy(checkAllRequest(list)); kit.status(`Copied a request for all ${list.length} ${label}: paste it into one agent tab`); }, 'small');
    const TABS = [['installed', 'Installed'], ['tools', 'Tools'], ['sources', 'Sources'], ['review', 'To review']];
    function paint() {
      tabs.replaceChildren(); body.replaceChildren();
      TABS.forEach(([id, name]) => { const b = kit.el('button', '', name); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(browse.tab === id)); if (id === 'review' && waiting()) b.append(kit.el('span', 'browsen', String(waiting()))); b.addEventListener('click', () => { browse.tab = id; paint(); }); tabs.append(b); });
      const all = store.entries.filter(match), byType = (kinds) => kinds.forEach((k) => group((KINDS.find((x) => x[0] === k) || [])[1].replace(/ to try$/, ''), all.filter((e) => e.kind === k)));
      if (browse.tab === 'installed') {
        body.append(kit.el('p', 'tnote', 'Tools set up on this PC. MCP servers are switched on and off in the Tools tab. Other agents are not tracked here yet.'));
        group('Set up', all.filter((e) => setUpState(e, kit) === 'set up' || setUpState(e, kit) === 'waiting for you'));
      }
      if (browse.tab === 'tools') { body.append(kit.el('p', 'tnote', 'Things you install. Once approved, an agent can set one up when you ask.')); byType(['mcp', 'program', 'agent']); }
      if (browse.tab === 'sources') { body.append(kit.el('p', 'tnote', 'Things agents may use once approved: nothing to install.')); byType(['assets', 'docs']); }
      if (browse.tab === 'review') {
        body.append(kit.el('p', 'tnote', 'Everything waiting for you. Agents do the checking; you say yes or no.'));
        group('Checked: waiting for your yes', all.filter((e) => e.status === 'checked'));
        const chg = all.filter((e) => e.changed); group('An agent says these may have changed', chg);
        const due = all.filter((e) => isDue(e) && !e.changed); group('Due for a re-check (checked over six months ago)', due);
        const todo = all.filter((e) => e.status === 'unchecked' && !e.blocked); group('Not checked yet', todo, todo.length ? reqAll(todo, 'not checked') : null);
        group('Could not be checked (the site turned the agent away)', all.filter((e) => e.status === 'unchecked' && e.blocked));
        // approved asset sources whose download is not tested: for an agent to try, one request for all (a regression test)
        const untested = all.filter((e) => e.kind === 'assets' && e.status === 'approved' && (!e.download || e.download.can === 'not tested'));
        group('Download not tested yet', untested, untested.length ? kit.button(`Copy a request for all ${untested.length}`, async () => { await kit.copy(downloadRequest(untested)); kit.status(`Copied a request to test downloads from ${untested.length}: paste it into one agent tab`); }, 'small') : null, true);
      }
      if (!body.querySelector('.catrow')) body.append(kit.el('div', 'tnote', browse.q ? 'Nothing matches “' + browse.q + '”.' : browse.tab === 'review' ? 'Nothing waiting for you.' : 'Nothing here yet.'));
    }
    paint();
  }
  load();
});
