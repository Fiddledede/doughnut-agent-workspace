// ----- the chooser: a pop-up modelled on the "New chat" window in Mr. Mak's videos -----
// Pick an agent tile, give the session a name, choose its project, Start. Tiles for agents that are not installed are greyed;
// picking one shows its install command instead of Start. No working-folder box: every agent starts in Agent files.
// first (optional): { pid, name, prompt } a session the app suggests, such as designing a project style, with its first message
function openChooser(pick, first) {
  const S = agentState; ensureDetected();
  if (state.drawer !== 'agent') { state.drawer = 'agent'; renderDrawer(); }
  const d = $('#dlg'); d.replaceChildren(); d.style.width = 'min(560px, 94vw)'; d.classList.add('chooser');
  const all = [...AGENTS, CUSTOM_AGENT];
  let sel = pick || state.settings.lastAgent || all[0].id; if (!all.some((a) => a.id === sel)) sel = all[0].id;
  // the project you are in, else the one you chose for your last session (a regression test); a plain terminal needs no project
  const recentP = state.projects.some((p) => p.id === state.settings.lastProject && !p.archived) ? state.settings.lastProject : '';
  const defaultProj = (id) => (id === 'shell' ? '' : state.pid || recentP || '');
  const head = el('div', 'chead'); head.append(el('h2', '', 'New session'));
  const x = xBtn('cclose'); x.type = 'button'; x.title = 'Close (Esc)'; x.addEventListener('click', () => d.close()); head.append(x);
  const grid = el('div', 'agrid'), info = el('div', 'ainfo'), gridWrap = el('div', 'agridwrap'), builtins = el('div', 'abuiltin');
  gridWrap.append(grid); gridWrap.addEventListener('scroll', () => gridWrap.classList.toggle('more', gridWrap.scrollTop + gridWrap.clientHeight < gridWrap.scrollHeight - 2));
  // "Signed in", "Sign-in needed", "Ready, no sign-in needed", or "Sign-in not checked" for an agent with no check (Antigravity, Goose)
  const signed = S.signed || (S.signed = {});
  const signLine = (a) => {
    const s = el('small', 'asign');
    if (a.builtin || a.id === 'custom') { s.textContent = a.id === 'custom' ? 'Any program you type' : 'Built in'; return s; }
    if (!S.detectDone) { s.textContent = 'Checking…'; return s; }
    if (a.noSignIn) { s.textContent = 'Ready, no sign-in needed'; return s; }
    const v = (signed[a.id] || {}).v;
    if (v === true) { s.classList.add('yes'); s.innerHTML = icon('check', 14); s.append('Signed in'); }
    else if (v === false) { s.classList.add('no'); s.innerHTML = icon('triangle-alert', 14); s.append('Sign-in needed'); s.title = 'Start it here once and sign in in its terminal'; }
    else s.textContent = 'Sign-in not checked';   // step 18c: says what is not known, instead of "Installed"
    return s;
  };
  const checkSigned = () => AGENTS.filter((a) => a.signedIn && found(a) && !(signed[a.id] && Date.now() - signed[a.id].at < 300000)).forEach((a) => {
    signed[a.id] = { at: Date.now(), v: (signed[a.id] || {}).v };
    window.api.agentSignedIn(a.id).then((v) => { signed[a.id] = { at: Date.now(), v }; if (d.open && d.classList.contains('chooser')) paint(); }).catch(() => {});
  });
  let notOpen = false;
  const notWrap = el('div', 'notwrap'), notHead = el('div', 'nothead'), notTog = el('button', 'notbtn'), again = el('button', 'notbtn'), notList = el('div', 'notlist');
  notTog.type = 'button'; again.type = 'button'; again.innerHTML = icon('refresh-cw', 13); again.append('Check again');
  again.title = 'Just installed something? If it is still not found, close the app and start it again from a fresh terminal window.';
  notTog.addEventListener('click', () => { notOpen = !notOpen; paint(); });
  again.addEventListener('click', () => { S.detectPromise = null; S.detectDone = false; for (const k of Object.keys(signed)) delete signed[k]; paint(); ensureDetected().then(() => { checkSigned(); if (d.open && d.classList.contains('chooser')) paint(); }); });
  notHead.append(notTog, again); notWrap.append(notHead, notList);
  const nameIn = el('input'); nameIn.placeholder = 'e.g. Doughnut UVs (optional)';
  const projSel = el('select');
  [['', 'No project'], ...state.projects.filter((p) => !p.archived).map((p) => [p.id, p.title + (p.id === recentP && p.id !== state.pid ? ' (recent)' : '')])].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; projSel.append(o); });
  projSel.value = defaultProj(sel); let projTouched = false; projSel.addEventListener('change', () => { projTouched = true; });
  const start = el('button', 'primary cstart', 'Start session'); start.type = 'button';
  const cur = () => all.find((a) => a.id === sel);
  const found = (a) => a.builtin || !!S.detected[a.cmd];
  const ready = (a) => (a.id === 'custom' ? !!S.custom.trim() : found(a));
  const customIn = el('input'); customIn.placeholder = 'e.g. ollama run llama3'; customIn.value = S.custom;
  customIn.addEventListener('input', () => { S.custom = customIn.value; start.disabled = !ready(cur()); });
  // permissions: one compact line showing the level (your default from Settings). "Change…" opens the four colour-coded
  // levels for this session only. Full bypass needs a second, explicit yes and is never saved as the default.
  let wanted = defaultLevel(), trust = wanted, open = false;   // wanted = what you picked; trust = what this agent gets (nearest safer level it supports)
  const trustBox = el('div', 'ctrust'), trustLine = el('div', 'tline'), trustMore = el('div', 'tmore'), trustRow = el('div', 'tseg'), trustDesc = el('div', 'sdesc');
  const toSettings = el('button', 'tlink', 'Set the default in Settings…'); toSettings.type = 'button';
  toSettings.addEventListener('click', () => openSettings('agents'));
  // when Settings closes, follow a new default unless you already chose something else for this session
  const followDefault = () => { if (!d.open || !d.classList.contains('chooser')) return; if (wanted === shownDefault) wanted = defaultLevel(); shownDefault = defaultLevel(); paintTrust(); };
  let shownDefault = defaultLevel(); $('#setdlg').addEventListener('close', followDefault);
  const dropFollow = () => { if (d.open) return; d.removeEventListener('close', dropFollow); $('#setdlg').removeEventListener('close', followDefault); };
  d.addEventListener('close', dropFollow);
  trustMore.append(trustRow, trustDesc, toSettings);
  trustBox.append(trustLine, trustMore);
  // the brain (feature area): an agent whose profile can run on a model on this PC gets a choice, when the Local AI
  // add-on offers one. Your last choice for each agent is kept (agentBrain); "On this PC" is greyed, with why, until a model is ready.
  let brain = '', localStatus = null;
  const brainBox = el('div', 'ctrust cbrain');
  const savedBrain = (a) => ((state.settings.agentBrain || {})[a.id] === 'local' ? 'local' : 'cloud');
  const useLocal = () => { const a = cur(); return !!(a.local && LOCAL.provider && localStatus && localStatus.ready && (brain || savedBrain(a)) === 'local'); };
  const checkLocal = async () => {
    if (!LOCAL.provider) return;
    try { localStatus = (await LOCAL.provider.status()) || { ready: false, why: '' }; } catch (err) { localStatus = { ready: false, why: 'Local AI could not be checked: ' + err.message }; }
    if (d.open && d.classList.contains('chooser')) paintBrain();
  };
  function paintBrain() {
    const a = cur(); brainBox.replaceChildren();
    brainBox.style.display = a.local && LOCAL.provider ? '' : 'none'; if (brainBox.style.display) return;
    // short labels on one line (the picture check: long ones stacked); which model, and what it costs, said beside them
    const want = brain || savedBrain(a), ok = !!(localStatus && localStatus.ready), isLocal = ok && want === 'local', seg = el('span', 'sseg cbrainseg');
    for (const [v, t] of [['local', 'On this PC'], ['cloud', 'Online']]) {
      const b = el('button', (v === 'local') === isLocal ? 'on' : '', t); b.type = 'button'; b.disabled = v === 'local' && !ok; b.setAttribute('aria-pressed', String((v === 'local') === isLocal));
      b.addEventListener('click', () => { brain = v; paintBrain(); }); seg.append(b);
    }
    const line = el('div', 'tline'); line.append(el('span', 'clab', 'Brain:'), seg, el('span', 'tnote', isLocal ? `${localStatus.title || localStatus.model} · free and private` : a.local.cloud || 'its usual models'));
    brainBox.append(line);
    const why = !ok ? (localStatus ? localStatus.why : 'Checking Local AI…') : isLocal ? 'Runs on your graphics card, with no account and no limits. Its first reply in a conversation can take up to a minute while it reads its instructions; after that, a few seconds each. Less capable than online models at long jobs.' : '';   // measured on the test machine, 2026-11-18: 23 s then 4 s (Codex, Gemma 4 12B)
    if (why) brainBox.append(el('div', 'sdesc', why));
  }
  function paintTrust() {
    const a = cur(), f = TRUST_FLAGS[a.id];
    trustBox.style.display = f ? '' : 'none';
    start.classList.remove('danger'); start.classList.add('primary'); start.textContent = 'Start session';
    if (!f) return;
    trust = pickLevel(a.id, wanted);
    const isDefault = trust === defaultLevel();
    const chg = el('button', 'tlink', open ? 'Done' : 'Change…'); chg.type = 'button'; chg.title = open ? 'Hide the levels' : 'Choose a different level for this session only';
    chg.addEventListener('click', () => { open = !open; paintTrust(); });
    trustLine.replaceChildren(el('span', 'clab', 'Permissions:'), el('span', 'tdot t-' + trust), el('strong', 'tname t-' + trust, trustName(trust)),
      el('span', 'tnote', isDefault ? '(your default)' : '(this session only)'), el('span', 'sp'), chg);
    trustMore.style.display = open ? '' : 'none';
    trustRow.replaceChildren();
    TRUST.forEach((t) => {
      const can = t.id in f, b = el('button', 'tlev t-' + t.id + (t.id === trust ? ' on' : ''), t.name); b.type = 'button'; b.disabled = !can;
      b.title = can ? t.desc : `${a.name} has no ${t.name} setting${t.id === 'bypass' ? ' that has been tested yet' : ''}.`;
      b.addEventListener('click', async () => {
        if (t.id === 'bypass' && trust !== 'bypass') {
          if (!(await confirmBypass())) return;
        }
        wanted = t.id; paintTrust();
      });
      trustRow.append(b);
    });
    trustDesc.textContent = TRUST.find((t) => t.id === trust).desc + (trust !== wanted ? ` (${a.name} has no ${trustName(wanted)} setting, so it gets ${trustName(trust)}.)` : '');
    if (trust === 'bypass') { start.classList.remove('primary'); start.classList.add('danger'); }
    start.textContent = (resumePick ? 'Resume' : 'Start') + (trust === 'bypass' ? ' with Full bypass' : ' session');
  }
  function paint() {
    grid.replaceChildren(); builtins.replaceChildren(); notList.replaceChildren();
    const used = state.settings.agentUsed || {}, isBuiltin = (a) => a.builtin || a.id === 'custom';
    const missing = (a) => !isBuiltin(a) && S.detectDone && !found(a);
    const tile = (a, small) => {
      const t = el('button', 'atile' + (a.id === sel ? ' on' : '') + (small ? ' small' : '')); t.type = 'button';
      const txt = el('span', 'atxt'); txt.append(el('strong', '', a.name), signLine(a));
      t.append(agentIcon(a.id), txt);
      t.addEventListener('click', () => { sel = a.id; brain = ''; if (!projTouched) projSel.value = defaultProj(a.id); paint(); if (a.id === 'custom') customIn.focus(); });
      t.addEventListener('dblclick', () => { if (ready(a)) go(); });
      return t;
    };
    all.filter((a) => !isBuiltin(a) && !missing(a)).sort((x, y) => (used[y.id] || 0) - (used[x.id] || 0)).forEach((a) => grid.append(tile(a)));
    all.filter(isBuiltin).forEach((a) => builtins.append(tile(a, true)));
    const gone = all.filter(missing);
    notWrap.style.display = gone.length ? '' : 'none'; notTog.replaceChildren(); notTog.insertAdjacentHTML('beforeend', icon(notOpen ? 'chevron-down' : 'chevron-right', 13)); notTog.append(`Not installed (${gone.length})`);
    notList.style.display = notOpen ? '' : 'none';
    gone.forEach((a) => { const b = el('button', 'notrow' + (a.id === sel ? ' on' : '')); b.type = 'button'; b.append(agentIcon(a.id), el('span', '', a.name), el('small', '', 'How to install')); b.addEventListener('click', () => { sel = a.id; paint(); }); notList.append(b); });
    requestAnimationFrame(() => gridWrap.classList.toggle('more', gridWrap.scrollTop + gridWrap.clientHeight < gridWrap.scrollHeight - 2));
    const a = cur(); info.replaceChildren(el('p', '', found(a) || a.builtin || a.id === 'custom' ? a.about.replace(/(^|\.\s+)After installing,[^.]*\./i, '$1').trim() : a.about));   // an installed agent: not its install steps (a regression test)
    if (a.id === 'custom') info.append(customIn);
    else if (S.detectDone && !found(a)) {
      const row = el('div', 'ainst'), code = el('code', '', a.install), cp = el('button', '', 'Copy'); cp.type = 'button';
      cp.addEventListener('click', async () => { try { await navigator.clipboard.writeText(a.install); status('Install command copied. Paste it into a PowerShell session.'); } catch (e) { problemToast('Could not copy', e.message); } });
      row.append(code, cp); info.append(el('small', '', 'Not found on this computer. To install, paste this into a PowerShell session, then press Re-check below:'), row);
    }
    start.disabled = !ready(a);
    paintResume(); paintTrust(); paintBrain();
  }
  const go = async () => {
    const a = cur(); if (!ready(a)) return;
    if (projSel.value) state.settings.lastProject = projSel.value;
    const local = useLocal();
    if (a.local && LOCAL.provider && localStatus && localStatus.ready) (state.settings.agentBrain || (state.settings.agentBrain = {}))[a.id] = local ? 'local' : 'cloud';
    state.settings.lastAgent = a.id; (state.settings.agentUsed || (state.settings.agentUsed = {}))[a.id] = Date.now(); persistSettings();
    const name = nameIn.value.trim(), pid = projSel.value; d.close();
    if (a.id === 'custom') { const c = S.custom.trim(); startSession(name || c.split(/\s+/)[0], c, 'custom', pid); return; }
    const lv = pickLevel(a.id, trust);   // a choice made here is for this session only; the default lives in Settings
    const r = resumePick && resumePick.agentId === a.id ? resumePick : null;
    if (r && r.conv) sessStore.history = sessStore.history.filter((h) => h.conv !== r.conv);   // it becomes a tab again
    const conv = r ? r.conv || null : givesId(a) ? newId() : null;
    const prompt = first && !(r && (r.conv || r.continueLast)) ? firstIn.value.trim() : '';   // not when going back to an earlier conversation
    let onPC = null;   // { model, host, context } when it runs on this PC
    if (local) { try { status('Starting Local AI…'); onPC = await localPrepare(); } catch (err) { problem(`${a.name} could not start on this PC`, err.message + '.'); return; } }
    startSession(name || (r && !r.continueLast && r.title) || a.name, agentCommand(a, lv, { conv, resume: !!(r && r.conv), continueLast: !!(r && r.continueLast), title: name, local: onPC }), a.id, pid, lv, { conv, prompt, local: onPC });
  };
  start.addEventListener('click', go);
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  customIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  const lName = el('label', '', 'Session name'), lProj = el('label', '', 'Project');
  lName.append(nameIn); lProj.append(projSel, el('div', 'sdesc', 'The agent is told this project. Sessions are grouped by project in the tabs.'));
  const fields = el('div', 'cfields'); fields.append(lName, lProj);
  const firstIn = el('textarea'); firstIn.rows = 4;
  if (first) {
    if (first.pid) { projSel.value = first.pid; projTouched = true; }
    if (first.name) nameIn.value = first.name;
    firstIn.value = first.prompt || '';
    const lFirst = el('label', 'cfirst', 'First message (change or add to it)'); lFirst.append(firstIn); fields.append(lFirst);
  }
  let nameTouched = false; nameIn.addEventListener('input', () => { nameTouched = true; });
  // "Resume an earlier conversation": closed sessions from History for this agent, plus (Claude Code) its other saved
  // conversations from Agent files (Claude Code, Codex), plus "the most recent one" (Antigravity, Codex). Picking one fills the name and project.
  let resumePick = null, resumeOpen = false;
  const convLists = {}, convLoading = {};
  const resBox = el('div', 'cresume'), resLine = el('div', 'tline'), resList = el('div', 'rlist');
  resBox.append(resLine, resList);
  function paintResume() {
    const a = cur();
    resBox.style.display = RESUMABLE[a.id] ? '' : 'none';
    if (resumePick && resumePick.agentId !== a.id) resumePick = null;
    if (!RESUMABLE[a.id]) return;
    const tog = el('button', 'tlink', resumeOpen ? 'Hide' : 'Choose…'); tog.type = 'button';
    tog.addEventListener('click', () => {
      resumeOpen = !resumeOpen;
      if (resumeOpen && !convLists[a.id] && !convLoading[a.id] && a.resume && a.resume.list) {
        convLoading[a.id] = true;
        window.api.agentConvs(a.id).then((l) => { convLists[a.id] = l || []; }).catch(() => { convLists[a.id] = []; }).then(() => { convLoading[a.id] = false; if (d.open && d.chooserToken === token) paintResume(); });
      }
      paintResume();
    });
    const lab = el('span', 'tnote', resumePick ? resumePick.title : 'none, start a new conversation');
    resLine.replaceChildren(el('span', 'clab', 'Resume:'), lab, el('span', 'sp'));
    if (resumePick) { const clr = el('button', 'tlink', 'Clear'); clr.type = 'button'; clr.addEventListener('click', () => { resumePick = null; if (!nameTouched) nameIn.value = ''; paint(); }); resLine.append(clr); }
    resLine.append(tog);
    resList.style.display = resumeOpen ? '' : 'none';
    if (!resumeOpen) return;
    const openConvs = new Set(S.sessions.map((x) => x.conv).filter(Boolean));
    const items = sessStore.history.filter((h) => h.agentId === a.id && !openConvs.has(h.conv)).map((h) => ({ ...h, note: [h.project || 'No project', h.ended ? 'closed ' + whenAt(h.ended) : ''].filter(Boolean).join(' · ') }));
    (convLists[a.id] || []).filter((c) => !openConvs.has(c.id) && !items.some((h) => h.conv === c.id))
      .forEach((c) => items.push({ agentId: a.id, conv: c.id, title: c.title, note: 'last used ' + whenAt(c.when) }));
    if (a.resume && a.resume.last) items.push({ agentId: a.id, continueLast: true, title: 'The most recent conversation', note: a.name + ' picks it' });
    resList.replaceChildren();
    if (!items.length) resList.append(el('small', 'sdesc', convLoading[a.id] ? 'Looking…' : 'No saved conversations yet.'));
    items.forEach((it) => {
      const on = resumePick && (it.conv ? resumePick.conv === it.conv : resumePick.continueLast && it.continueLast);
      const b = el('button', 'ritem' + (on ? ' on' : '')); b.type = 'button';
      b.append(el('strong', '', it.title), el('small', '', it.note || ''));
      if (it.trust) b.prepend(el('span', 'tdot t-' + it.trust));
      b.addEventListener('click', () => {
        resumePick = on ? null : it;
        if (!resumePick && !nameTouched) nameIn.value = '';
        if (resumePick) {
          if (!nameTouched) nameIn.value = it.continueLast ? '' : it.title;
          if (!projTouched && it.pid !== undefined) projSel.value = state.projects.some((p) => p.id === it.pid && !p.archived) ? it.pid : '';
        }
        paint();
      });
      b.addEventListener('dblclick', () => { resumePick = it; go(); });
      resList.append(b);
    });
  }
  // web chats are not agents, so they get a small row of links rather than tiles
  const web = el('div', 'cweb'), wrow = el('div', 'cwebrow'); web.append(el('span', '', 'Web chats open in your browser. They are not agents and cannot see your files.'), wrow);
  WEB_CHATS.forEach((w) => { const b = el('button', 'withicon'); b.type = 'button'; b.append(brandIcon(w.id), document.createTextNode(w.name)); b.addEventListener('click', () => openWebChat(w.id)); wrow.append(b); });
  const ctx = el('button', 'cctx', 'Context settings…'); ctx.type = 'button'; ctx.addEventListener('click', () => { d.close(); openSettings('context'); }); wrow.append(ctx);
  const cancel = el('button', 'quiet', 'Cancel'); cancel.type = 'button'; cancel.addEventListener('click', () => d.close());
  const foot = el('div', 'cfoot'); foot.append(el('span', 'sp'), start, cancel);
  d.append(head, gridWrap, builtins, notWrap, info, fields, resBox, brainBox, trustBox, foot); if (WEB_CHATS.length) d.append(web);   // none when the Web chats plugin is off
  checkSigned(); checkLocal(); ensureDetected().then(() => { checkSigned(); if (d.open && d.classList.contains('chooser')) paint(); });
  // the close event arrives a moment after closing, so a chooser reopened straight away must not be tidied up by the old one
  const token = {}; d.chooserToken = token;
  const onClose = () => {
    if (d.open) return;   // a late close event from an earlier pop-up: this one is still open, keep listening
    d.removeEventListener('close', onClose);
    if (d.chooserToken === token) { d.classList.remove('chooser'); d.style.width = ''; }
  };
  d.addEventListener('close', onClose);
  paint(); d.showModal(); (sel === 'custom' ? customIn : nameIn).focus();
  ensureDetected().then(() => { if (d.open && d.classList.contains('chooser')) paint(); });
}
