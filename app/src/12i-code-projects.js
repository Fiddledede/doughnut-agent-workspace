// ---------- code projects (feature area, agreed with the maintainer 2026-11-24; design notes) ----------
// Part of the app since a regression test (2026-11-24; first built as an add-on, which hid it). A project "has code" when one of its
// linked folders is its code folder: switched on in New project or Project settings (a new folder in Doughnut Code Projects,
// or one you already have), or by an agent with code_project setup, which asks you first. Agents started on the project
// start there (main/terminals.js). The Run button beside the project's name opens a Run tab that types the Run command in
// the code folder (an agent can work it out and set it); the app it starts opens in the browser (Settings > Code). An agent
// tab's "Changes" lists the files changed in the code folder since the tab started, each side by side with how it was.
const codeLink = (p) => (p && (p.links || []).find((l) => l.code && !l.missing)) || null;
const GIT_GET = 'https://git-scm.com/downloads/win';
let codeInfoNow = null;   // { home, git, programs } from the background, asked for once
const codeInfo = async () => (codeInfoNow = codeInfoNow || await window.api.codeInfo().catch(() => ({ home: '', git: '', programs: [] })));
const codeName = (t) => String(t || '').replace(/[<>:"/\\|?*]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60) || 'Code';
const runUrls = new Map();   // pid -> the web address its Run tab printed

// Where the code lives, for a project that does not have a code folder yet: a new folder (named after the project, in
// Doughnut Code Projects or where Settings > Code says) or one you already have. Gives { node, folder() ('' = new) }.
function codeWhere(home, nameOf) {
  let picked = '';
  const opts = el('div', 'npstyle'); opts.setAttribute('role', 'radiogroup'); opts.setAttribute('aria-label', 'Where the code lives');
  const pathLine = el('span', 'cdpath'), pickLine = el('span', 'cdpath', 'Pick it from your folders');
  const opt = (val, name, line) => {
    const b = el('button', 'npopt'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.where = val;
    const t = el('span'); t.append(el('b', '', name), line); b.append(el('span', 'npdot'), t);
    b.setAttribute('aria-checked', String(val === 'new')); return b;
  };
  const mark = (val) => opts.querySelectorAll('.npopt').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.where === val)));
  const nw = opt('new', 'New folder', pathLine), old = opt('old', 'A folder I already have', pickLine);
  nw.addEventListener('click', () => { picked = ''; mark('new'); });
  old.addEventListener('click', async () => {
    const f = await window.api.codePick(); if (!f) { if (!picked) mark('new'); return; }
    picked = f; pickLine.textContent = f; pickLine.title = f; mark('old');
  });
  opts.append(nw, old);
  // the last folder of where it goes and the new folder's name on the line (the whole path is long); all of it on hover
  const show = () => { const p = home + '\\' + codeName(nameOf()); pathLine.textContent = p.split('\\').slice(-2).join('\\'); pathLine.title = p; };
  show();
  return { node: opts, folder: () => picked, refresh: show };
}

// New project: "This project has code", and where it lives. Gives { node, apply(id) } (apply after the project is made).
async function codeNewProject() {
  const info = await codeInfo();
  const w = el('div', 'npfield'), sw = el('label', 'cdswitch'), tog = el('input'); tog.type = 'checkbox'; tog.className = 'stoggle';
  sw.append(tog, el('span', '', 'This project has code'));
  const hint = el('div', 'nphint', 'Agents start in its code folder, and a Run button runs it.');
  let titleIn = null;
  const where = codeWhere(info.home, () => (titleIn ? titleIn.value : ''));
  const more = el('div', 'cdmore hidden'); more.append(where.node);
  tog.addEventListener('change', () => {
    more.classList.toggle('hidden', !tog.checked);
    if (!titleIn) { titleIn = w.closest('form') && w.closest('form').querySelector('input'); if (titleIn) titleIn.addEventListener('input', where.refresh); }
    where.refresh();
  });
  w.append(el('div', 'nplabel', 'Code'), sw, hint, more);
  return {
    node: w,
    async apply(id) {
      if (!tog.checked) return;
      const r = await window.api.codeMake(id, where.folder() || null);
      if (!r || !r.ok) problem('The code folder was not set up', (r && r.msg) || 'Something went wrong.');
    }
  };
}

// Project settings: the Code section. Gives a function that saves it.
async function codeSettings(f, p) {
  const info = await codeInfo(), cur = codeLink(p);
  f.append(el('div', 'pdhead', 'Code'));
  const sw = el('label', 'cdswitch'), tog = el('input'); tog.type = 'checkbox'; tog.className = 'stoggle'; tog.checked = !!cur;
  sw.append(tog, el('span', '', 'This project has code')); f.append(sw);
  const box = el('div', 'cdmore'); f.append(box);
  const off = el('p', 'cdwarn hidden'); off.innerHTML = icon('triangle-alert', 14);
  off.append('Agents will start in Agent files again, and the Run button goes. The code stays in its folder, still linked in the Files tab.');
  f.append(off);
  let moveTo = '';   // a different folder chosen with Change…
  const run = el('input'); run.value = cur ? cur.run || '' : ''; run.placeholder = 'Not set yet: an agent can fill this in'; run.maxLength = 300; run.spellcheck = false;
  const where = cur ? null : codeWhere(info.home, () => p.title);
  const draw = async () => {
    box.replaceChildren(); box.classList.toggle('hidden', !tog.checked); off.classList.toggle('hidden', tog.checked || !cur);
    if (!tog.checked) return;
    if (!cur) box.append(where.node);
    else {
      const row = el('div', 'pdcode'), shown = moveTo || cur.path, t = el('span', 'cdpath', shown); t.title = shown;
      const ch = el('button', '', 'Change…'); ch.type = 'button';
      ch.addEventListener('click', async () => { const x = await window.api.codePick(); if (x) { moveTo = x; draw(); } });
      row.append(el('span', 'cdk', 'Folder'), t, ch); box.append(row);
    }
    const rl = el('label', 'brieflbl', 'Run command'); rl.append(el('small', '', 'What the Run button types in the code folder, for example npm start.'), run); box.append(rl);
    const line = el('p', 'ssub pdgit'); box.append(line);
    if (!info.git) {
      const a = el('button', 'linkish', 'Get Git for Windows'); a.type = 'button'; a.addEventListener('click', () => window.api.openUrl(GIT_GET));
      line.append('Git is not installed, so changes cannot be listed. ', a); return;
    }
    if (!cur || moveTo) { line.textContent = 'Git details show once this is saved.'; return; }
    const c = await window.api.codeOf(p.id).catch(() => null);
    if (!c || !tog.checked) return;
    if (c.git.error) line.textContent = c.git.error;
    else if (!c.git.own) line.textContent = 'Not a Git folder: the app keeps its own record of changes, outside the folder.';
    else line.textContent = `Git: branch ${c.git.branch}` + (c.git.commits ? ` · ${c.git.changed} file${c.git.changed === 1 ? '' : 's'} changed since the last commit` : ' · no commits yet');
  };
  tog.addEventListener('change', draw); await draw();
  return async () => {
    let r = null;
    if (!tog.checked) { if (cur) r = await window.api.codeSet(p.id, null); }
    else if (!cur) r = await window.api.codeMake(p.id, where.folder() || null, run.value.trim() || undefined);
    else if (moveTo) r = await window.api.codeMake(p.id, moveTo, run.value.trim());
    else if (run.value.trim() !== (cur.run || '')) r = await window.api.codeSet(p.id, cur.path, run.value);
    if (r && !r.ok) problem('The code settings were not saved', r.msg || 'Something went wrong.');
  };
}

// The Run button beside a project's name (Files tab), only when it has a code folder.
function codeIcons(p) {
  const lk = codeLink(p); if (!lk) return [];
  const tab = runTabOf(p.id), tip = lk.run ? (tab ? `Running: ${lk.run}` : `Run: ${lk.run}`) : 'Run: no Run command yet';
  const b = el('button', 'tpicon tprun' + (tab ? ' on' : '')); b.type = 'button'; b.innerHTML = icon('play', 14); b.title = tip; b.setAttribute('aria-label', 'Run ' + p.title);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = b.getBoundingClientRect();
    if (!lk.run) return showCtx(r.left, r.bottom + 4, [['Ask an agent to set it up', () => codeAskAgent(p)], ['Set the Run command', () => editProject(p.id)]]);
    const now = runTabOf(p.id); if (!now) return codeRun(p.id);   // looked up again: the tab may have closed since the list was drawn
    const url = runUrls.get(p.id);
    showCtx(r.left, r.bottom + 4, [...(url ? [['Open in browser', () => window.api.codeOpenUrl(url)]] : []), ['Show the Run tab', () => { state.drawer = 'agent'; showSession(now.id); }], ['Run again', () => codeRun(p.id)], ['Stop', () => codeStop(now)]]);
  });
  return [b];
}
// No Run command yet: the chooser opens with the job written, so the person only picks an agent (a regression test: many people
// will not know the command or what to install).
function codeAskAgent(p) {
  openChooser(null, { pid: p.id, name: 'Set up: ' + p.title,
    prompt: `Work out how to run the project ${p.title} from its code folder: what it needs installed (ask me before installing anything) and the command that starts it. Set that as its Run command with code_project (setup), then run it once with code_project to check it works.` });
}
const runTabOf = (pid) => agentState.sessions.find((s) => s.run && s.pid === pid && !s.exited) || null;
// Run (or run again in the same tab: what it started is stopped first). byAgent: opened for an agent's code_project tool,
// which never opens the browser by itself.
async function codeRun(pid, byAgent) {
  const p = state.projects.find((x) => x.id === pid), lk = codeLink(p);
  if (!lk || !lk.run) return hint('This project has no Run command yet. Set one in Project settings, or ask an agent to.');
  const open = !byAgent && state.settings.codeOpenRun !== false, tab = runTabOf(pid);
  runUrls.delete(pid);
  if (tab) { await window.api.codeRerun(tab.id, lk.run, open).catch(() => 0); state.drawer = 'agent'; showSession(tab.id); status(`Running ${lk.run} again`); renderLeft(); return; }
  state.drawer = 'agent'; renderDrawer();
  await startSession(`Run: ${p.title}`, lk.run, 'custom', pid, null, { custom: lk.run, run: true, runOpen: open });
  renderLeft();
}
async function codeStop(tab) { const n = await window.api.codeStop(tab.id).catch(() => 0); status(n ? 'Stopped' : 'It was not running'); }
try {
  window.api.onCodeRunOpen((pid) => { if (!runTabOf(pid)) codeRun(pid, true); });
  window.api.onCodeRunUrl((pid, url) => runUrls.set(pid, url));
  window.api.onCodeChanged(async () => { await refreshProjects(); render(); });
  window.api.onCodeOpened((pid, url, pty) => {
    const s = agentState.sessions.find((x) => x.id === pty), a = s && AGENTS.find((x) => x.id === s.agentId);
    status(`${a ? a.name : 'An agent'} opened ${url} in your browser`);
  });
  window.api.onMcpCodeAsk((n, c) => {
    const s = c.pty ? agentState.sessions.find((x) => x.id === c.pty) : null;
    if (s) noticeWaiting(s.id, 'ask' + n, 'it asks to set up a code folder');
    showWhenFree(() => askCodeSetup(n, c, s));
  });
} catch { /* preview without the app */ }

// An agent asks to make a project a code project, or to move its code folder (code_project setup). Always asked, whatever
// the tab's trust level: it decides which folder on the PC agents start in. Shaped like ask_for_tool's pop-up (15c).
function askCodeSetup(n, c, s) {
  return new Promise((resolve) => {
    if (mcpGaveUp.has(n)) return resolve();
    const d = $('#dlg'); if (d.open) { showWhenFree(() => askCodeSetup(n, c, s)); return resolve(); }
    d.replaceChildren(); d.style.width = '560px'; mcpOpenAsk.n = n;
    const f = el('form'); f.method = 'dialog';
    const who = (s && (AGENTS.find((a) => a.id === s.agentId) || {}).name) || c.agent || 'An agent';
    const from = el('div', 'askfrom'); if (s) from.append(agentIcon(s.agentId)); from.append(s ? `${who} · ${s.title}` : who); f.append(from);
    f.append(el('h2', 'askq', c.off ? `Switch off code for ${c.project}?` : c.moving ? `Move ${c.project}'s code folder?` : `Make ${c.project} a code project?`));
    if (c.why) f.append(el('blockquote', 'askquote', c.why));
    const facts = el('div', 'askfacts'), fact = (k, v) => { if (v) { const b = el('b', '', v); facts.append(el('span', '', k), b); return b; } return null; };
    // the folder it would use, or one you choose instead (a regression test 2026-11-24: the pop-up had no way to pick your own)
    let picked = '';
    const shown = c.off ? null : fact('Folder', c.folder === 'new' ? `A new folder: ${c.home}\\${codeName(c.project)}` : c.folder);
    if (c.off || c.moving) fact(c.off ? 'Folder' : 'Now', c.from);
    if (!c.off) fact('Run command', c.run);
    f.append(facts);
    if (!c.off) {
      const other = el('button', 'linkish', 'Choose another folder…'); other.type = 'button';
      other.addEventListener('click', async () => { const x = await window.api.codePick(); if (x) { picked = x; shown.textContent = x; } });
      const r = el('p', 'tnote'); r.append('Agents started on the project will start in this folder. ', other); f.append(r);
    } else f.append(el('p', 'tnote', 'Agents will start in Agent files again, and the Run button goes. The code stays in its folder, still linked in the Files tab.'));
    const why = el('textarea'); why.rows = 2; why.placeholder = 'Tell the agent why (optional, only sent if you say no)'; why.className = 'askwhy'; f.append(why);
    const row = el('div', 'row'), no = el('button', '', 'Not now'); no.type = 'button';
    const yes = el('button', 'primary', c.off ? 'Switch it off' : c.moving ? 'Move it' : 'Set it up'); yes.type = 'submit';
    row.append(yes, no); f.append(row); d.append(f);   // the main action first, "no" at the right end, as every pop-up (step 18c)
    const onClose = () => { if (!d.open) finish({ ok: false }); };
    let done = false; const finish = (r) => {
      if (done) return; done = true; d.removeEventListener('close', onClose); mcpOpenAsk.n = 0; noticeAnswered('ask' + n); if (d.open) d.close(); d.style.width = '';
      window.api.mcpAnswer(n, r); resolve();
      status(!r.ok ? 'Nothing was changed' : c.off ? `${c.project} no longer has code` : `${c.project} has a code folder`);
    };
    no.addEventListener('click', () => finish({ ok: false, reason: why.value.trim().slice(0, 500) }));
    f.addEventListener('submit', (e) => { e.preventDefault(); finish({ ok: true, ...(picked ? { folder: picked } : {}) }); });
    d.addEventListener('close', onClose);
    d.showModal(); no.focus();
  });
}

// Settings > Code (the maintainer, 2026-11-24): where new code folders go, opening the app, and Git. Rows drawn by settingRows (15-settings.js).
function codeSettingRows(row) {
  const info = codeInfoNow || { home: '', git: '' };
  if (!codeInfoNow) codeInfo().then(() => { if ($('#setdlg').open && setTab === 'code') renderSettings(); });
  row('code', 'New code folders go in', () => {
    const w = el('span', 'sseg');
    w.append(cBtn('Change…', async () => { const x = await window.api.codePick(); if (x) { setVal('codeHome', x); codeInfoNow = null; await codeInfo(); renderSettings(); } }));
    if (state.settings.codeHome) w.append(cBtn('Use the usual place', async () => { setVal('codeHome', ''); codeInfoNow = null; await codeInfo(); renderSettings(); }));
    return w;
  }, { groupHead: 'Code folders', sub: info.home || '…', keys: 'code folder location new project doughnut code projects',
    desc: 'Where a new folder goes when a project gets code. Usually "Doughnut Code Projects", next to your workspace. Folders you already have stay where they are.' });
  row('code', 'Open the app when I press Run', () => cToggle(() => state.settings.codeOpenRun !== false, (v) => setVal('codeOpenRun', v)),
    { groupHead: 'Running', keys: 'run browser open localhost web address start',
      desc: 'When what you run prints a web address on this PC (http://localhost…), it opens in your browser. Apps with a window of their own open by themselves either way.' });
  row('code', 'Agents may open the app to show me', () => cToggle(() => state.settings.codeAgentOpen !== false, (v) => setVal('codeAgentOpen', v)),
    { keys: 'agent run browser open show localhost',
      desc: 'An agent can open the running app in your browser when it wants to show you its work. Its own test runs never open it.' });
  row('code', 'Git', () => (info.git ? el('span', 'sval', info.git.replace(/^git version /, '')) : cBtn('Get Git for Windows', () => window.api.openUrl(GIT_GET))),
    { groupHead: 'Programs', keys: 'git version changes install',
      desc: 'Git lets the app list what agents changed in a code folder. It is free and works offline. Without it, everything else still works.',
      sub: info.git ? 'Installed' : 'Not installed' });
}
// An agent tab's Changes: what changed in the code folder since the tab started (added under the app's own changes).
async function codeChangesInto(box, s) {
  if (!s || !s.code) return;
  const sec = el('div', 'chcode'); sec.append(el('div', 'actday', 'In the code folder, since this tab started'), el('div', 'empty', 'Looking…')); box.append(sec);
  const r = await window.api.codeChanges(s.id).catch((e) => ({ error: e.message }));
  sec.lastChild.remove();
  if (r.nogit) { const a = el('button', 'linkish', 'Get Git for Windows'); a.type = 'button'; a.addEventListener('click', () => window.api.openUrl(GIT_GET)); const m = el('div', 'empty'); m.append('Git is not installed, so changes cannot be listed. ', a); sec.append(m); return; }
  if (r.error) { sec.append(el('div', 'empty', r.error)); return; }
  if (!r.files.length) { sec.append(el('div', 'empty', 'Nothing changed in the code folder yet.')); return; }
  const WORD = { added: 'New', deleted: 'Deleted', changed: 'Changed' };
  r.files.forEach((f) => {
    const row = el('div', 'chitem'), top = el('div', 'chtop');
    top.append(el('span', 'chkind', WORD[f.status] || f.status), el('b', 'chname', f.path), el('span', 'sp'));
    if (!f.binary) top.append(histBtn('Compare', 'Side by side with how it was when the tab started', () => codeDiff(s, f.path)));
    row.append(top, el('div', 'hvsub', f.binary ? 'Not text' : `+${f.add} −${f.rem} lines`)); sec.append(row);
  });
}
// One file side by side: how it was when the tab started (left) and now (right). Back returns to the tab's Changes.
async function codeDiff(s, rel) {
  const d = $('#dlg'), r = await window.api.codeFile(s.id, rel).catch((e) => ({ error: e.message }));
  if (!changesOpen.on) return;
  d.replaceChildren(); d.style.width = 'min(1200px, 96vw)';
  const head = el('div', 'chead'), back = el('button', '', '‹ Back'); back.type = 'button'; back.addEventListener('click', () => { d.style.width = 'min(640px, 94vw)'; paintChanges(); });
  const x = xBtn('cclose'); x.type = 'button'; x.title = 'Close (Esc)'; x.addEventListener('click', () => d.close());
  head.append(back, el('h2', '', rel), x); d.append(head);
  if (r.error) { d.append(el('div', 'empty', r.error)); return; }
  d.append(el('p', 'hvsub', r.added ? 'A new file: nothing on the left.' : r.deleted ? 'Deleted since: nothing on the right.' : 'Left: when the tab started. Right: now.'));
  const t = el('div', 'codediff'); t.setAttribute('role', 'table');
  const cell = (n, txt, k) => { const c = el('div', 'cdline ' + k); c.append(el('span', 'cdn', n ? String(n) : ''), el('span', 'cdt', txt ?? '')); return c; };
  for (const row of r.rows) {
    if (row.skip) { t.append(el('div', 'cdskip', `${row.skip} unchanged line${row.skip === 1 ? '' : 's'}`)); continue; }
    t.append(cell(row.an, row.a, row.a === null ? 'none' : row.k === 'same' ? '' : 'old'), cell(row.bn, row.b, row.b === null ? 'none' : row.k === 'same' ? '' : 'new'));
  }
  if (!r.rows.length) t.append(el('div', 'cdskip', 'Both are empty.'));
  d.append(t);
}
