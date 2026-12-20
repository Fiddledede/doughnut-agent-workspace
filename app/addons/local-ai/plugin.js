// Local AI, the screen part (feature area; mock-up [design reference removed]):
// Settings > Local AI: the engine (the Ollama already on this PC, or one downloaded on request), this PC's graphics card, the
// model shelf marked by what fits, Other model… (by name, or a model file), how much of the graphics card it uses, and when it
// lets go. The background part (background.js) does the work. Also: the model for local agents (stage 2), the first start's
// set-up (stage 3) and Describe for pictures (stage 4); meaning search is stage 5.
doughnut.register('local-ai', (d) => {
  const DEF = { engine: '', model: '', keepAlive: '5m', rev: 0 };
  let prefs = { ...DEF }, st = null, job = null, problemLine = '';   // job: { what, got, total, stage, at } while downloading
  const bg = (name, args, onProgress) => d.background.call(name, args, onProgress);
  const save = async (patch) => { prefs = { ...prefs, ...patch }; try { prefs.rev = await d.data.save(prefs); } catch { try { prefs = { ...DEF, ...((await d.data.load()) || {}) }; } catch { /* keep */ } } };
  const refresh = () => d.settings.refresh('local-ai');
  const gb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB');   // downloads, as Ollama shows them
  const mem = (n) => +(n / 2 ** 30).toFixed(1) + ' GB';   // graphics memory, as cards are sold (a "12 GB" card is 12 × 1024³ bytes)
  const engineArgs = () => ({ engine: prefs.engine || (st && !st.engine.own.ready && st.engine.theirs ? 'theirs' : 'own'), keepAlive: prefs.keepAlive });
  const load = async () => { try { st = await bg('status', { checks: d.checksAllowed(), engine: engineArgs().engine }); } catch (err) { st = null; problemLine = 'Local AI could not check this PC: ' + err.message; } };
  (async () => { try { prefs = { ...DEF, ...((await d.data.load()) || {}) }; } catch { /* first time */ } })();
  d.data.onChange(async () => { try { prefs = { ...DEF, ...((await d.data.load()) || {}) }; } catch { /* keep */ } });

  // ----- the model on this PC, offered to the app's agents (stage 2: New session's "Brain") -----
  // The model in use: the one you picked, or else the biggest downloaded main model that fits the card (a regression test), then the basic one, then any
  const inUseOf = (models) => {
    const mine = models.filter((m) => m.have && m.use === 'helper');
    return mine.find((x) => x.name === prefs.model) || mine.filter((x) => x.fit === 'fits').sort((a, b) => b.bytes - a.bytes)[0] || mine.find((x) => x.basic) || mine[0] || null;
  };
  const mainModel = () => {
    if (!st) return { ready: false, why: 'Local AI could not check this PC.' };
    const pct = job && job.total ? ` (${Math.min(100, Math.round(job.got / job.total * 100))}%)` : '';
    if (job) return { ready: false, why: `Local AI is getting ${job.what}${pct}: ready once it finishes. Settings > Local AI shows how far it is.` };
    if (!(st.engine.running || st.engine.own.ready || st.engine.theirs)) return { ready: false, why: 'Local AI has no engine yet: get it in Settings > Local AI.' };
    const m = inUseOf(st.models);
    if (!m) return { ready: false, why: 'Local AI has no main model yet: download one in Settings > Local AI.' };
    return { ready: true, model: m.name, title: m.title };
  };
  d.localModel.provide({ name: 'Local AI',
    status: async () => { await load(); return mainModel(); },
    prepare: async () => { await load(); const m = mainModel(); if (!m.ready) throw new Error(m.why.replace(/\.$/, '')); const e = (await bg('start', engineArgs())) || {}; return { model: m.model, host: e.host, context: e.context }; },
    setUp });
  // The first start's local agent (stage 3): the engine if there is none (the Ollama on this PC counts), then the model the first
  // start picked for this card (or the biggest main model that fits, if it named none or one this shelf does not know), which
  // becomes the one in use. A model already downloaded is not fetched again. Progress shows in Settings > Local AI.
  async function setUp(args) {
    await load(); if (!st) throw new Error(problemLine || 'Local AI could not check this PC');
    if (job) throw new Error(`Local AI is busy with ${job.what}; wait for it, then carry on`);
    const want = String((args && args.model) || '');
    const m = st.models.find((x) => x.name === want && x.use === 'helper' && x.fit === 'fits')
      || st.models.filter((x) => x.use === 'helper' && x.fit === 'fits' && !x.other).sort((a, b) => b.bytes - a.bytes)[0];
    if (!m) throw new Error('No model on the list fits this PC\'s graphics card. Settings > Local AI shows what would run, more slowly');
    if (!ready()) { await save({ engine: 'own' }); await go('the engine (Ollama)', 'get-engine', {}); }
    if (!m.have) await go(m.title, 'pull', { name: m.name });
    await save({ model: m.name });
    return { model: m.name, title: m.title };
  }

  // ----- Describe (stage 4): a picture's description in its notes, so agents can read what it shows without paid tokens -----
  // Only when asked, as Voice's Transcribe; one at a time; a second Describe replaces the first and keeps the rest of the notes.
  let describing = false;
  d.files.addAction({ id: 'describe', label: 'Describe', icon: 'eye', kinds: ['image'], async run(file) {
    if (describing) { file.show('Local AI is already describing a picture; wait for it to finish'); return; }
    await load(); const m = mainModel();
    if (!m.ready) { file.show('Describing needs Local AI\'s engine and a main model: Settings > Local AI'); d.settings.open('local-ai'); return; }
    const old = await file.notes.read();
    if (old && /^## Description\s*$/m.test(old) && !await file.ask('Replace its description?', `${file.title} already has a description in its notes. A new one takes its place; the rest of the notes stay as they are.`, 'Replace')) return;
    // measured on the test machine (2026-11-23, Gemma 4 12B, a 44 KB picture): 103 s the very first time (the model read from disk),
    // 7 s once Windows has it to hand, 1 s while it is still loaded
    describing = true; file.show(`Describing ${file.title} with ${m.title}… The first picture can take a minute or two while the model loads; after that, seconds.`);
    // a moving bar while it waits (a regression test); an older app without it just shows the line above
    const done = typeof file.working === 'function' ? file.working(`Describing ${file.title}`) : () => {};
    try {
      const r = await bg('describe', { ...engineArgs(), path: file.path, model: m.model });
      const when = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      const head = `## Description\n\nMade by Local AI (${m.title}) on ${when} · took ${Math.max(1, Math.round(r.took))} seconds · on this PC, nothing sent anywhere\n\n`;
      const kept = old ? old.replace(/^## Description\s*$[\s\S]*?(?=^## |(?![\s\S]))/m, '').trimEnd() : `# ${file.title}`;
      await file.notes.write(`${kept}\n\n${head}${r.text}\n`);
      file.show(`Description written into the notes of ${file.title}`);
    } catch (err) {
      file.show(`${file.title} could not be described: ${err.message}`);
    } finally { describing = false; done(); }
  } });

  // ----- search by meaning (stage 5b): the index, kept up to date, and the search offered to Jump to -----
  // The search model is the downloaded one marked for search on the shelf. The index is brought up to date a minute after the
  // app starts, then every 10 minutes and when asked; only changed pieces are fingerprinted, so a quiet workspace costs
  // nothing (nothing changed: the engine is not even started). Jump to offers Meaning once the index has something in it.
  let idx = { pieces: 0, at: 0, busy: false, done: 0, todo: 0 };
  const searchModel = () => { const m = st && st.models.find((x) => x.use === 'search' && x.have); return m ? m.name : ''; };
  const idxArgs = () => ({ ...engineArgs(), searchModel: searchModel() });
  const idxStatus = async () => { if (!searchModel()) return idx; try { idx = (await bg('index-status', idxArgs())) || idx; } catch { /* keep */ } return idx; };
  async function updateIndex(quiet) {
    if (!searchModel() || idx.busy) return;
    if (prefs.searchModel !== searchModel()) await save({ searchModel: searchModel() });   // the agents' find_by_meaning reads it
    idx.busy = true; idx.done = 0; refresh();
    try { await bg('index', idxArgs(), (p) => { if (p && p.stage === 'index') { idx.done = p.done; idx.todo = p.total; const r = document.querySelector('.pk-idx'); if (r) r.textContent = `Updating: ${p.done} of ${p.total}`; } }); }
    catch (err) { if (!quiet) problemLine = 'The search index could not be updated: ' + err.message; }
    idx.busy = false; await idxStatus(); refresh();
  }
  setTimeout(async () => { await load(); await idxStatus(); updateIndex(true); setInterval(() => updateIndex(true), 10 * 60000); }, 60000);
  (async () => { await load(); await idxStatus(); })();   // so Jump to knows at once whether Meaning is there
  d.meaning.provide({ name: 'Local AI',
    ready: () => !!searchModel() && idx.pieces > 0,
    search: async (text, o) => { const r = await bg('search', { ...idxArgs(), text: String(text || ''), skip: (o && o.skip) || [] }); return Array.isArray(r) ? r : []; } });

  // ----- one job at a time (a download or an import), with the app's progress bar -----
  // a failure is said in the app's own problem message, not a quiet line (a regression test)
  async function go(what, call, args) {   // one job, shown with the progress bar; throws what went wrong
    job = { what, call, got: 0, total: 0, stage: 'download', at: Date.now() }; refresh();
    try { await bg(call, { ...engineArgs(), ...args }, (p) => { if (!job) return; Object.assign(job, p); paint(); }); }
    finally { job = null; await load(); refresh(); }
  }
  async function run(ui, what, call, args, after) {
    if (job) return;
    let failed = '';
    try { await go(what, call, args); if (after) await after(); }
    catch (err) { if (err.message !== 'cancelled') failed = err.message; }
    if (failed) ui.problem(/^Model not found/.test(failed) ? 'Model not found' : `${what} did not finish`, failed.replace(/^Model not found: /, '') + (/[.!?]$/.test(failed) ? '' : '.'));
  }
  const paint = () => {
    const p = document.querySelector('.pk-prog'); if (!p || !job) return;
    const pct = job.total ? Math.min(100, Math.round(job.got / job.total * 100)) : 0, ran = Date.now() - job.at;
    const left = pct > 0 && pct < 100 && ran > 10000 ? Math.round(ran / pct * (100 - pct) / 1000) : null;
    p.querySelector('.cplabel').textContent = job.stage === 'unpack' ? `Unpacking ${job.what}…` : job.stage === 'check' ? `Checking ${job.what}…` : `${job.verb || 'Downloading'} ${job.what}…`;
    p.querySelector('.cpbar i').style.width = pct + '%'; p.setAttribute('aria-valuenow', String(pct));
    p.querySelector('.cpnums').replaceChildren(document.createTextNode(job.total ? `${pct}% · ${gb(job.got)} of ${gb(job.total)}` : ''), Object.assign(document.createElement('span'), { textContent: left == null ? '' : left < 60 ? `about ${left} s left` : `about ${Math.round(left / 60)} min left` }));
  };
  const progressBar = (ui) => {
    const p = ui.el('div', 'convprog pk-prog'), top = ui.el('div', 'cprow'), stop = ui.el('button', 'ib'), bar = ui.el('div', 'cpbar');
    stop.type = 'button'; stop.innerHTML = ui.icon('x', 14); stop.title = 'Stop'; stop.setAttribute('aria-label', 'Stop'); stop.addEventListener('click', () => bg('cancel'));
    top.append(ui.el('span', 'cplabel', `Downloading ${job.what}…`), stop); bar.append(ui.el('i'));
    p.append(top, bar, ui.el('div', 'cprow cpnums')); p.setAttribute('role', 'progressbar'); p.setAttribute('aria-label', job.what);
    setTimeout(paint, 0); return p;
  };

  // ----- the engine -----
  // no "Download?" question (a regression test): the button says the size, the line under it says what and where, and × stops it
  const getEngine = async (ui) => { await save({ engine: 'own' }); run(ui, 'the engine (Ollama)', 'get-engine', {}); };
  function engineBlock(ui) {
    const w = ui.el('div', 'pk-engine'), e = st.engine, line = (name, pills, ctl, desc) => {
      const r = ui.el('div', 'pk-line'), t = ui.el('div', 'pk-top'), n = ui.el('span', 'pk-name'); n.innerHTML = ui.icon('cpu', 16); n.append(name, ...pills);
      t.append(n); if (ctl) t.append(ctl); r.append(t); if (desc) r.append(ui.el('div', 'sdesc', desc)); w.append(r);
    };
    const pill = (t, k) => ui.el('span', 'permtag' + (k ? ' ' + k : ''), t);
    const useTheirs = prefs.engine === 'theirs' || (!prefs.engine && !e.own.ready && e.theirs);
    if (e.running && !e.startedByApp) line(`Ollama ${e.running}`, [pill('Running on this PC', 'yes')], null, 'Started by you or by Ollama\'s own app, so Local AI uses it as it is, with your own settings for it. Agents need it started with more working memory than Ollama gives by default: set OLLAMA_CONTEXT_LENGTH to 32768 or more.');
    else if (e.theirs && (useTheirs || !e.own.ready)) {
      const seg = ui.el('span', 'sseg');
      for (const [v, t] of [['theirs', 'Use it'], ['own', 'Use our own copy']]) { const b = ui.el('button', (v === 'theirs') === !!useTheirs ? 'on' : '', t); b.type = 'button'; b.addEventListener('click', async () => { if (v === 'own' && !e.own.ready) return getEngine(ui); await save({ engine: v }); refresh(); }); seg.append(b); }
      line('Ollama', [pill('Found on this PC', 'yes')], seg, 'The one you installed yourself. The app starts it when Local AI is used, with its cloud features off; your models and settings stay yours.');
    } else if (e.own.ready) line(`Ollama ${e.own.version}`, [pill('In Doughnut Tools', 'yes'), e.running ? pill('Running', 'yes') : pill('Starts when needed')],
      e.running && e.startedByApp ? ui.button('Stop', async () => { await bg('stop'); await load(); refresh(); }) : ui.button('Start', async () => { try { await bg('start', engineArgs()); } catch (err) { ui.problem('The engine did not start', err.message); } await load(); refresh(); }),
      'The app starts it only while Local AI is used, with its cloud features off, and stops it when the app closes.');
    else if (!job) line('Engine', [pill('Not on this PC')], ui.button(`Download Ollama (${gb(e.own.size)})`, () => getEngine(ui), 'primary'),
      'Ollama (MIT), the engine that runs models on your graphics card. Installs into the Doughnut Tools folder next to your workspace; nothing else on Windows changes.');
    return w;
  }

  // ----- the shelf -----
  const FIT = { fits: ['Fits your graphics card', 'yes'], slow: ['Slower on this PC', 'no'], big: ['Too big for this PC', ''] };
  const ready = () => !!(st && (st.engine.running || st.engine.own.ready || st.engine.theirs));
  // Main models (agents and helpers) and the Search model, apart (a regression test);
  // on each card what fits comes first, so the tags line up, then Basic or Your own
  function shelf(ui) {
    const w = ui.el('div', 'pk-shelf'), head = ui.el('div', 'pk-top');
    head.append(ui.el('span', 'sdesc pk-grow', 'Pick the ones you want; each downloads only when you press Download. Marked by what fits this PC.'), ui.el('span', 'sval', 'List updated ' + new Date(st.listUpdated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })),
      ui.button('Other model…', () => otherModel(ui)));
    w.append(head);
    const inUse = (inUseOf(st.models) || {}).name;
    for (const [use, title, about] of [['helper', 'Main models', 'What agents and the app\'s helpers think with.'], ['search', 'Search model', 'Lets search find things by what they mean, not only by their exact words, pictures included.']]) {
      const group = st.models.filter((m) => m.use === use); if (!group.length) continue;
      const cards = ui.el('div', 'choicecards'); w.append(ui.el('div', 'pk-sub', title), ui.el('div', 'sdesc', about), cards);
      for (const m of group) cards.append(card(ui, m, inUse));
    }
    if (job && job.call !== 'get-engine') w.append(progressBar(ui));
    return w;
  }
  function card(ui, m, inUse) {
    {
      const c = ui.el('div', 'choicecard pk-card' + (m.fit === 'big' ? ' pk-big' : '')); c.setAttribute('aria-pressed', String(m.have && m.use === 'helper' && m.name === inUse));
      const tags = ui.el('span', 'pk-tags');
      tags.append(ui.el('span', 'permtag ' + FIT[m.fit][1], FIT[m.fit][0]));
      if (m.basic) tags.append(ui.el('span', 'permtag', 'Basic')); if (m.other) tags.append(ui.el('span', 'permtag', 'Your own'));
      c.append(tags, ui.el('b', '', m.title), ui.el('span', '', `${gb(m.bytes)}${m.what ? ' · ' + m.what : ''}`), ui.el('span', 'ssub', [m.licence, m.have && 'Downloaded', m.have && m.use === 'helper' && m.name === inUse && 'In use'].filter(Boolean).join(' · ') || ' '));
      const acts = ui.el('span', 'pk-acts');
      if (m.have) {
        if (m.use === 'helper' && m.name !== inUse) acts.append(ui.button('Use this one', async () => { await save({ model: m.name }); refresh(); }));
        acts.append(ui.button('Remove', async () => {
          if (!await ui.confirm(`Remove ${m.title}?`, `Its files (${gb(m.bytes)}) are deleted. You can download it again at any time.`, 'Remove', true)) return;
          try { await bg('remove', { ...engineArgs(), name: m.name }); } catch (err) { ui.problem('It could not be removed', err.message); }
          if (prefs.model === m.name) await save({ model: '' }); await load(); refresh();
        }));
      } else if (m.fit !== 'big' && !job) acts.append(ui.button('Download', async () => {
        if (!ready()) { ui.hint('Get the engine first (above).'); return; }
        run(ui, m.title, 'pull', { name: m.name }, async () => { if (m.use === 'helper' && !prefs.model) await save({ model: m.name }); if (m.use === 'search') setTimeout(() => updateIndex(false), 0); });   // the search model: its index starts at once
      }));
      if (acts.childElementCount) c.append(acts);
      return c;
    }
  }
  async function otherModel(ui) {
    if (!ready()) { ui.hint('Get the engine first (above).'); return; }
    const how = await ui.choose('Other model', 'Any model Ollama can run: by its name in Ollama\'s library (ollama.com/library), or a model file you already have (.gguf). The app marks it by what fits once it is on this PC.', ['From file…', 'By name…']);   // short, so both fit on one row (a regression test)
    if (how === 1) {
      const r = await ui.ask('A model from Ollama\'s library', [{ key: 'name', label: 'Its name, as Ollama lists it (for example qwen3.5:9b)', max: 100 }], 'Download');
      if (r && r.name) run(ui, r.name, 'pull', { name: r.name });
    } else if (how === 0) {
      const file = await d.pickFile('Choose a model file', ['gguf']); if (!file) return;
      const guess = file.split(/[\\/]/).pop().replace(/\.gguf$/i, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 50) || 'my-model';
      const r = await ui.ask('Bring in a model file', [{ key: 'name', label: 'A short name for it (small letters, numbers, dots and dashes)', value: guess, max: 60 }], 'Bring it in');
      if (r && r.name && !job) { run(ui, r.name, 'import', { file, name: r.name }); if (job) job.verb = 'Bringing in'; }   // run sets the job before its first wait
    }
  }

  // ----- Settings > Local AI -----
  d.settings.addTab({ id: 'local-ai', name: 'Local AI', icon: 'cpu', intro: 'AI that runs on this PC: free, private, no account. Agents can use it, and the app uses it to describe pictures and search by meaning.',
    rows(ui) {
      if (!st) { load().then(refresh); ui.row('Local AI', () => ui.el('span', 'sval', 'Checking this PC…'), { groupHead: 'Engine' }); return; }
      ui.row('Engine', () => {
        const w = engineBlock(ui);
        if (job && job.call === 'get-engine') w.append(progressBar(ui));
        if (problemLine) { w.append(ui.el('p', 'tnote warnline', problemLine)); problemLine = ''; }
        return w;
      }, { wide: true, groupHead: 'Engine', keys: 'ollama engine local ai download' });
      const g = st.hardware.gpus.slice().sort((a, b) => b.vram - a.vram)[0];
      ui.row('This PC', () => ui.el('span', 'sval', g ? `${g.name} · ${mem(g.vram)} graphics memory` : 'No graphics card found: models run on the processor, more slowly'), { keys: 'graphics card gpu memory vram' });
      ui.row('Models', () => shelf(ui), { wide: true, groupHead: 'Models', keys: 'model qwen gemma download other gguf' });
      // the search index (stage 5b): how much is in it and when it was brought up to date; Update now and Rebuild
      if (searchModel()) ui.row('Search index', () => {
        const w = ui.el('span', 'pk-idxrow'), when = idx.at ? new Date(idx.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        w.append(ui.el('span', 'sval pk-idx', idx.busy ? (idx.todo ? `Updating: ${idx.done} of ${idx.todo}` : 'Updating…') : idx.pieces ? `${idx.pieces} pieces · updated ${when}` : 'Not built yet'));
        if (!idx.busy) w.append(ui.button('Update now', () => updateIndex(false)), ui.button('Rebuild', async () => {
          if (!await ui.confirm('Rebuild the search index?', 'Every page, card, note and picture is fingerprinted again. It can take a few minutes, and the graphics card is busy meanwhile.', 'Rebuild')) return;
          try { await bg('index-reset', {}); } catch (err) { ui.problem('It could not be rebuilt', err.message); return; }
          idx.pieces = 0; updateIndex(false);
        }));
        return w;
      }, { descShow: true, keys: 'search meaning index rebuild', desc: 'What search by meaning looks through: every page, card, note and picture, as a fingerprint of what it means. Kept in Doughnut Cache, brought up to date every 10 minutes; only what changed is redone.' });
      const used = st.loaded.reduce((a, m) => a + (m.vram || 0), 0);
      ui.row('Graphics memory', () => (st.loaded.length ? ui.button('Let go now', async () => { await bg('unload', { names: st.loaded.map((m) => m.name) }); await load(); refresh(); }) : ui.el('span', 'sval', 'Nothing loaded')),
        { groupHead: 'While it runs', descShow: true, desc: st.loaded.length ? `${st.loaded.map((m) => m.name).join(', ')} loaded, using ${gb(used)}${g ? ' of ' + mem(g.vram) : ''}.` : 'A model is loaded only while an agent or helper is using it.', keys: 'memory vram unload' });
      ui.row('Let go of the graphics card after', () => ui.select([['5m', '5 idle minutes'], ['1m', '1 idle minute'], ['15m', '15 idle minutes'], ['30m', '30 idle minutes']], () => prefs.keepAlive, (v) => save({ keepAlive: v })),
        { desc: 'So Blender, games and video get the card back when nothing is using Local AI. Takes effect the next time the engine starts.', keys: 'idle unload keep alive' });
      // "Checked": the engine's network connections were watched on the test machine while it sat idle and while it answered (2026-11-18,
      // Ollama 0.40.16 started by the app): none outside the PC. An Ollama started outside the app keeps its own settings.
      const outside = st.engine.running && !st.engine.startedByApp;
      ui.row('Privacy', () => ui.el('span', 'permtag' + (outside ? '' : ' yes'), outside ? 'Your own settings' : 'Nothing leaves this PC'), { groupHead: 'Privacy', descShow: true, keys: 'privacy cloud offline checked',
        desc: (outside ? 'This Ollama was started outside the app, so its own settings decide its cloud features. ' : 'Checked on 18 Nov 2026: no outside connections while the engine ran and answered. ')
          + 'The app starts the engine with Ollama\'s cloud features (cloud models, web search, model suggestions) switched off. It goes online only to download the engine or a model you pick, and once a day for the model list while Settings > About allows checks.' });
    } });
});
