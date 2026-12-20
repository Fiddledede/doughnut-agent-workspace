// Resources, background part: the catalogue_report tool agents use to suggest a resource or report their check of one
// waiting in the Catalogue. Whatever they send only waits for the person's approval (Approve / Reject in the Tools tab):
// it never changes projects, boards or pages, and nothing becomes trusted without the person. The list itself is the
// plugin's own data (the "data" doorway), shared with the screen part, which reloads when this saves.
'use strict';
doughnut.register('resources', (d) => {
  const KINDS = ['mcp', 'agent', 'assets', 'program', 'docs'], COSTS = ['free', 'free tier', 'free and paid', 'paid'], DOWNLOADS = ['yes', 'previews only', 'no', 'not tested'];
  // short, fixed answers, so every entry reads the same and fits its tiles (a regression test)
  const AI_USE = ['allowed', 'not stated', 'restricted', 'forbidden'];
  const short = (field, v, max, eg) => { const s = str(v, 2000); if (s.length > max) throw plain(`"${field}" is a short answer (at most ${max} characters${eg ? ', such as ' + eg : ''}); put the detail in how_to_use or cautions.`); return s; };
  const cautionList = (v) => (Array.isArray(v) ? v : String(v || '').split(/;\s+|\n+/)).map((x) => str(x, 400)).filter(Boolean);
  // Would an account help, and which way may an app use one (feature area, F8, the maintainer 2026-11-12): sign-in for apps
  // (the app connects it, Settings > Accounts), a personal key (kept in the app's key store), the website only (the person
  // downloads by hand; agents only suggest), or none needed. Only official routes; never a faked login.
  const ROUTES = ['sign-in for apps', 'personal key', 'website only', 'none needed'];
  const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const plain = (msg) => Object.assign(new Error(msg), { plain: true });   // an expected "no", not a fault
  const sameUrl = (a, b) => String(a).toLowerCase().replace(/\/+$/, '') === String(b).toLowerCase().replace(/\/+$/, '');
  const idFor = (name, taken) => { const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'resource'; let id = base, n = 2; while (taken.has(id)) id = base + '-' + n++; return id; };

  d.tools.add({
    name: 'catalogue_report',
    description: 'For the person\'s Catalogue: suggest a free source (a site, library, MCP server, agent, program or docs; never a single pack), report your check of a waiting one (its id), or save a good find under its source (find_for). Read Guides/Catalogue.md in Agent files first.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The id of an entry waiting to be checked (from Guides/Catalogue.md), when reporting a check of it' },
        name: { type: 'string' }, url: { type: 'string', description: 'Its own web address' },
        kind: { type: 'string', enum: KINDS }, purpose: { type: 'string', description: 'One sentence: what it is for' },
        licence: { type: 'string', description: 'Its licence\'s short name only, such as CC0, CC BY 4.0, MIT, GPL-3.0 or "Own terms" (at most 40 characters)' }, cost: { type: 'string', enum: COSTS },
        windows: { type: 'string', description: 'Not for asset sources or docs (websites). For a program, MCP server or agent: a few words, such as "Yes, installer" or "Yes, with Docker" (at most 60 characters)' },
        how_to_use: { type: 'string', description: 'Up to three short steps: what is free, how to filter for it, how to reach the original files (at most 600 characters)' },
        how_checked: { type: 'string', description: 'Which pages you opened to check it' },
        ai_use: { type: 'string', enum: AI_USE, description: 'What its terms say about AI (agents downloading or using the files, AI training or generation)' },
        ai_note: { type: 'string', description: 'Only when ai_use is restricted or forbidden: the rule, in one short sentence (at most 160 characters)' },
        cautions: { type: 'array', items: { type: 'string' }, description: 'For a usable one: up to three short points to be careful of (credit, ShareAlike, account, AI rules, manual downloads only), at most 100 characters each' },
        agents_download: { type: 'string', enum: DOWNLOADS, description: 'For an asset source: your real test download of one free file (steps in "How to check", Guides/Catalogue.md). "no" only if the site refused you; "not tested" only if your own connection failed, with download_note saying why' },
        download_note: { type: 'string', description: 'How you downloaded it (direct link, its API) or what stopped you' },
        account_gives: { type: 'string', description: 'A few words (at most 80 characters). ' + 'For an asset source: what an account adds (original files, more of the library, higher limits), or "nothing"' },
        account_route: { type: 'string', enum: ROUTES, description: 'How an app may use an account there: its own sign-in for apps (OAuth), a personal API key from the account page, the website only, or none needed' },
        account_cost: { type: 'string', enum: ['free', 'paid'], description: 'Whether that account is free or paid' },
        set_up: { type: 'string', description: 'Only when the person asked you to set up an approved entry: where it is installed and how it starts' },
        could_not_check: { type: 'string', description: 'Instead of a verdict, when the site blocks you (error 402 or 403, needs a browser): what happened' },
        verdict: { type: 'string', enum: ['usable', 'cannot use'], description: 'Your conclusion, when you checked it (rules in Guides/Catalogue.md)' },
        reason: { type: 'string', description: 'Why it cannot be used' },
        may_have_changed: { type: 'string', description: 'For an approved or "cannot use" entry (its id) whose own pages now say something different: what you saw. The person decides whether to have it checked again' },
        find_for: { type: 'string', description: 'To save a find (one pack or item worth reusing) under its source: the source\'s id. Give name, url, licence and a short note' },
        note: { type: 'string', description: 'For a find: one line on what it is good for' }
      }
    },
    async run(a, who) {
      const today = new Date().toLocaleDateString('en-CA');
      for (let attempt = 0; attempt < 2; attempt++) {
        const store = await d.data.load();
        if (!store || !Array.isArray(store.entries)) throw plain('The Catalogue is not set up yet. Ask the person to open the Tools tab in the app once, then try again.');
        const done = await (a.find_for ? saveFind : report)(store, a, who, today);
        try { await d.data.save(store); return done; }
        catch (err) { if (/changed meanwhile/.test(err.message) && attempt === 0) continue; throw err; }   // the person changed it at the same moment: once more, from the new version
      }
      throw plain('The Catalogue kept changing while saving; try again in a moment.');
    }
  });

  // A find, saved under its source: no approval of its own, but its licence is always recorded.
  function saveFind(store, a, who, today) {
    const src = store.entries.find((x) => x.id === str(a.find_for, 60)), name = str(a.name, 120), url = str(a.url, 400), licence = str(a.licence, 1000);
    if (!src) throw plain(`There is no source "${str(a.find_for, 60)}" in the Catalogue. Read Guides/Catalogue.md again for the ids, or suggest the source first.`);
    if (src.status === 'unusable') throw plain(`${src.name} is marked as not usable (${src.reason || 'no reason given'}), so nothing was saved under it.`);
    if (!name || !url || !licence) throw plain('A find needs: name, url and licence (and a short note).');
    if (!/^https?:\/\/[^\s]+$/i.test(url)) throw plain('"url" must be the find\'s own web address, starting with https://');
    if (store.entries.some((x) => (x.finds || []).some((f) => sameUrl(f.url, url)))) throw plain(`${name} is already saved in the Catalogue, so nothing was changed.`);
    src.finds = [...(src.finds || []), { id: idFor(name, new Set((src.finds || []).map((f) => f.id))), name, url, licence, note: str(a.note, 300), by: who.label, at: today }];
    return `${name} was saved under ${src.name} in the Catalogue.`;
  }

  // A new suggestion, or the check of one waiting: either way it waits for the person.
  function report(store, a, who, today) {
    const id = str(a.id, 60), url = str(a.url, 400);
    let e = id ? store.entries.find((x) => x.id === id) : null;
    if (id && !e) throw plain(`There is no entry "${id}" in the Catalogue. Read Guides/Catalogue.md again for the ids.`);
    if (!e && url) e = store.entries.find((x) => sameUrl(x.url, url));
    if (url && !/^https?:\/\/[^\s]+$/i.test(url)) throw plain('"url" must be the resource\'s own web address, starting with https://');
    const setUp = str(a.set_up, 600);
    if (setUp) {   // an approved MCP server or program the person asked to have set up: where it is now, and how it starts
      if (!e) throw plain('Give the id of the Catalogue entry you set up.');
      if (e.status !== 'approved' || !['mcp', 'program'].includes(e.kind)) throw plain(`${e.name} is not an approved MCP server or program, so there is nothing to set up.`);
      e.setUp = { by: who.label, at: today, where: setUp };
      return `Noted: ${e.name} is set up (${setUp}).` + (e.kind === 'mcp' ? ' An MCP server added to Agent files/.mcp.json waits for the person\'s review before any agent gets it.' : '');
    }
    // Can agents download from it? A tested fact, not a matter of trust, so it may be added to an approved source too
    // (the maintainer, 2026-10-27: Codex found sounds on Pixabay it could not download, which made the source useless to it).
    if (a.agents_download && !DOWNLOADS.includes(a.agents_download)) throw plain('"agents_download" must be one of: ' + DOWNLOADS.join(', '));
    const tried = a.agents_download ? { can: a.agents_download, by: who.label, at: today, how: str(a.download_note, 200) } : null;
    if (a.account_route && !ROUTES.includes(a.account_route)) throw plain('"account_route" must be one of: ' + ROUTES.join(', '));
    const acct = a.account_route ? { route: a.account_route, gives: str(a.account_gives, 80), cost: a.account_cost === 'paid' ? 'paid' : a.account_cost === 'free' ? 'free' : '', by: who.label, at: today } : null;
    if (acct && !a.verdict && !tried && e && e.status === 'approved' && !a.set_up) { e.account = acct; return `Noted for ${e.name}: an account there is ${acct.route}${acct.gives ? ' (' + acct.gives + ')' : ''}.`; }
    // On an approved source the download result is always taken, even sent with a whole new check or a "may have changed"
    // note (a regression test).
    if (tried && e && e.status === 'approved' && !a.set_up) {
      if (e.kind !== 'assets') throw plain(`${e.name} is not an asset source, so there is no download to report.`);
      if ((tried.can === 'no' || tried.can === 'not tested') && !tried.how) throw plain(`With agents_download "${tried.can}", say in download_note ${tried.can === 'no' ? 'how the site refused you' : 'what failed on your side, and what you tried'}.`);
      e.download = tried; if (acct) e.account = acct;
      const seen = str(a.may_have_changed, 600); if (seen) e.changed = { by: who.label, at: today, note: seen };
      return `Noted: agents can download from ${e.name}: ${tried.can}.` + (seen ? ' Your note that it may have changed waits in To review for the person.' : '')
        + (a.verdict ? ' It is already approved, so only the download result was taken; if its pages say something different now, send that as may_have_changed.' : '');
    }
    const blocked = str(a.could_not_check, 300);
    if (blocked && !a.verdict) {   // the site turned the agent away: noted, and left out of "check all" requests until the person sends it again
      if (!e) throw plain('Give the id of the waiting entry you could not check.');
      if (e.status !== 'unchecked') throw plain(`${e.name} is not waiting for a check, so nothing was changed.`);
      e.blocked = { by: who.label, at: today, reason: blocked };
      return `Noted: ${e.name} could not be checked (${blocked}). The person can check it themselves; do not try it again unless they ask.`;
    }
    const check = !!a.verdict;
    if (check) {
      const site = ['assets', 'docs'].includes(a.kind || (e && e.kind));   // a website: no "windows"
      const missing = ['licence', 'cost', ...(site ? [] : ['windows']), 'how_to_use', 'ai_use', 'how_checked'].filter((k) => !str(a[k], 10) && !(k === 'ai_use' && a.ai_use));
      if (missing.length) throw plain('A check needs all of: licence, cost, ' + (site ? '' : 'windows, ') + 'how_to_use, ai_use and how_checked (see "How to check" in Guides/Catalogue.md). Missing: ' + missing.join(', ') + '.');
      if (!AI_USE.includes(a.ai_use)) throw plain('"ai_use" must be one of: ' + AI_USE.join(', ') + '. Put the rule itself in ai_note.');
      short('licence', a.licence, 40, 'CC0, CC BY 4.0 or MIT'); if (!site) short('windows', a.windows, 60, '"Yes, installer"'); short('how_to_use', a.how_to_use, 600); short('ai_note', a.ai_note, 160);
      const cl = cautionList(a.cautions); if (cl.length > 3 || cl.some((c) => c.length > 100)) throw plain('"cautions" is up to three short points, at most 100 characters each.');
      if (a.verdict === 'cannot use' && !str(a.reason, 10)) throw plain('Say why it cannot be used ("reason").');
      if (tried && (tried.can === 'no' || tried.can === 'not tested') && !tried.how) throw plain(`With agents_download "${tried.can}", say in download_note ${tried.can === 'no' ? 'how the site refused you (an error page, a login wall, a captcha)' : 'what failed on your side, and what you tried (the item link, the site\'s API)'}.`);
      if (a.verdict === 'usable' && (a.kind || (e && e.kind)) === 'assets' && !tried && !(e && e.download)) throw plain('A check of an asset source needs agents_download: try downloading one free file (see "How to check" in Guides/Catalogue.md).');
    }
    if (a.kind && !KINDS.includes(a.kind)) throw plain('"kind" must be one of: ' + KINDS.join(', '));
    if (a.cost && !COSTS.includes(a.cost)) throw plain('"cost" must be one of: ' + COSTS.join(', '));
    // a change seen on an approved or "cannot use" entry (stage 10e, the maintainer): noted for the person, who decides on a new check
    if (e && (e.status === 'approved' || e.status === 'unusable') && str(a.may_have_changed, 600)) {
      e.changed = { by: who.label, at: today, note: str(a.may_have_changed, 600) };   // saved by run() above
      return `Noted: ${e.name} may have changed. It waits in the Catalogue's To review for the person, who decides whether to have it checked again.`
        + (e.kind === 'assets' && e.status === 'approved' ? ' A download you tested is not recorded by this note: report it with agents_download and download_note.' : '');
    }
    if (e && e.status === 'approved') throw plain(`${e.name} is already approved in the Catalogue, so nothing was changed.`);
    if (e && e.status === 'unusable') throw plain(`${e.name} is already marked as not usable (${e.reason || 'no reason given'}), so nothing was changed. If its pages now say something different, send may_have_changed with what you saw.`);
    if (e && e.status === 'checked') throw plain(`${e.name} has already been checked and waits for the person's approval, so nothing was changed.`);
    if (!e) {   // a new suggestion
      const name = str(a.name, 80), purpose = str(a.purpose, 300);
      if (!name || !url || !a.kind || !purpose) throw plain('A new suggestion needs at least: name, url, kind and purpose.');
      e = { id: idFor(name, new Set(store.entries.map((x) => x.id))), kind: a.kind, name, url, purpose, licence: str(a.licence, 1000) || 'Not checked', cost: a.cost || 'free', windows: str(a.windows, 400) || 'Not checked', howTo: '', status: 'unchecked', noted: { by: who.label, at: today, how: 'Suggested by an agent' } };
      store.entries.push(e);
    }
    if (check) {
      Object.assign(e, { licence: str(a.licence, 40), cost: a.cost, windows: ['assets', 'docs'].includes(e.kind) ? 'Website' : str(a.windows, 60), howTo: str(a.how_to_use, 600), aiUse: a.ai_use, aiNote: str(a.ai_note, 160), cautions: cautionList(a.cautions).slice(0, 3), status: 'checked', verdict: a.verdict, reason: a.verdict === 'cannot use' ? str(a.reason, 800) : '', checked: { by: who.label, at: today, how: str(a.how_checked, 800) } });
      if (str(a.purpose, 10)) e.purpose = str(a.purpose, 300);
      if (tried) e.download = tried;
      if (acct) e.account = acct;
      delete e.rejected; delete e.reset; delete e.blocked;
    }
    return check ? `Thanks: your check of ${e.name} (${a.verdict}) now waits for the person's approval in the Catalogue.`
      : `${e.name} was added to the Catalogue as "not checked yet" (id ${e.id}). Only check it if the person asks you to.`;
  }
});
