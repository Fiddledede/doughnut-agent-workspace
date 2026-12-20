// ---------- the Settings panel: tabs, search, and one registry of every setting ----------
const ZOOMS = [['Small', 0.9], ['Default', 1], ['Large', 1.15], ['Extra large', 1.3]];
// Since stage 10e (the maintainer, 2026-11-16): Agents split into Agents, Permissions and Notifications; Context is "About you";
// Workspace is "Storage"; About is new. The ids stay, so openSettings('context') and the like still work.
const SET_TABS = [['appearance', 'Appearance', 'palette'], ['pages', 'Pages and boards', 'file-text'], ['code', 'Code', 'code-xml'], ['agents', 'Agents', 'bot'], ['permissions', 'Permissions', 'shield-check'],
  ['notifications', 'Notifications', 'bell'], ['context', 'About you', 'user'], ['accounts', 'Accounts', 'key-round'], ['workspace', 'Storage', 'hard-drive'], ['addons', 'Add-ons', 'plug'],
  ['trouble', 'Troubleshooting', 'life-buoy'], ['about', 'About', 'info']];
let setAgent = '';   // Agents: the agent whose own page is open ('' = the list)
const addonFold = new Set();   // Add-ons groups folded away (all open to begin with)
const WARN = '⚠︎';   // a plain (not emoji) warning sign, so it takes the amber colour
let setTab = 'appearance', setQuery = '', tipEl = null, tipTimer = 0, wsRoot = '';
let pronOther = false;   // "Other…" picked for pronouns, so the box shows while it is still empty
// Settings' room (step 18c): each setting's one short line, where its full explanation is longer than a line. The rest
// opens with More. A setting not listed here shows its first sentence (setLines).
const SET_SUMS = {
  'Reading width': 'How wide the column of text is. 560 px is easiest to read.',
  'HTML pages': 'Show the HTML pages agents make, in a sealed box.',
  'Your agents': 'Each agent on this PC. Click one for its own page and updates.',
  'Default permissions': 'What every new agent session starts with.',
  'When the app restarts': 'What happens to tabs that were open when the app closed.',
  'Approved programs': 'The only programs a page link may start.',
  'Create assets without asking': 'Agents make the models, images and files a task needs without asking first.',
  'Edit project files without asking': 'Agents create and change pages and files in the project without asking first.',
  'Check in every': 'How many steps an agent takes before it stops to report and waits for you.',
  'Select text with the mouse in terminals': 'Highlight and copy as usual, even when a program takes over the mouse.',
  'Jump to what an agent just changed': 'Opens a board or page when it changes outside the app. A dot marks it either way.',
  'When an agent shows you something': 'Agents can open their work on your screen. This sets when.',
  'Carry on in a fresh conversation at': () => `How full a conversation gets before the tab carries on in a fresh one. Recommended: ${HO_DEFAULT}%.`,
  'Read agents\' plan limits': 'Show how much of each plan is used, in Usage and under each tab.',
  'Windows notification when an agent is waiting for you': 'When the app is in the background and an agent needs your answer.',
  'Windows notification when an agent finishes': 'When the app is in the background and an agent finishes a reply.',
  'Sound': 'Short sounds made by the app. Switch this off to mute them all.',
  'Your name': 'Optional. Agents send what you write here to their AI company.',
  'Costs': 'Whether agents suggest only free things, free first, or the best for the job.',
  'Copy context pack': 'Your brief and the open board as text, to paste into a web chat.',
  'Session summary': 'Paste a web chat\'s summary here to keep the work in your project.',
  'Folders': 'Every folder the app keeps things in.',
  'Use another workspace': 'Point the app at a workspace folder that already exists. Nothing is copied.',
  'Auto backup': 'Copies your workspace to a backup folder while the app is open.',
  'New code folders go in': 'Where a new folder goes when a project gets code.',
  'Open the app when I press Run': 'Opens the web address Run prints, in your browser.',
  'Agents may open the app to show me': 'An agent can open the running app in your browser to show its work.',
  'Git': 'Lets the app list what agents changed in a code folder. Free, and works offline.',
  'Check for updates': 'Checks once a day at most. Downloads start only when you choose Install update.',
};
const SET_LINE = 110;   // a description up to this long is its own short line
const firstSentence = (s) => { const m = String(s).match(/^(.+?[.!?])(\s|$)/); return m ? m[1] : String(s); };
function setLines(r) {   // { short, long }: the line always shown, and the full text behind More ('' when there is nothing more)
  const sum = typeof SET_SUMS[r.label] === 'function' ? SET_SUMS[r.label]() : SET_SUMS[r.label];
  const short = r.sum || sum || (r.desc.length <= SET_LINE ? r.desc : firstSentence(r.desc));
  return { short, long: r.desc !== short ? r.desc : '' };
}
const setMoreOpen = new Set();   // rows whose More is open, kept while Settings draws itself again
let addonsFolder = '';   // where the Doughnut Add-ons folder is (addons-info, main/plugins.js)
// The "settings-tab" doorway (feature area): a plugin's own tab, placed before Add-ons (Voice's). Its rows(ui) draws its
// rows with ui.row(label, build, options), the same maker as every other tab, and the same controls (ui.toggle, ui.select…).
//   d.settings.addTab({ id, name, icon, intro, rows(ui) })   d.settings.refresh(id) draws it again   d.settings.open(id)
const PLUGIN_TABS = [];   // { pid, id ('p-<plugin>-<its id>'), name, icon, intro, rows }
const setTabs = () => { const i = SET_TABS.findIndex((t) => t[0] === 'addons'); return [...SET_TABS.slice(0, i), ...PLUGIN_TABS.map((t) => [t.id, t.name, t.icon]), ...SET_TABS.slice(i)]; };
DOORWAYS['settings-tab'] = { prop: 'settings', live: true,
  off: (pid) => { for (let i = PLUGIN_TABS.length - 1; i >= 0; i--) if (PLUGIN_TABS[i].pid === pid) PLUGIN_TABS.splice(i, 1); if ($('#setdlg').open) renderSettings(); },
  make: (pid) => Object.freeze({
    addTab(t) {
      if (!t || typeof t.id !== 'string' || !/^[a-z0-9-]{1,30}$/.test(t.id)) throw new Error('a Settings tab needs an id (small letters, numbers and -)');
      if (typeof t.name !== 'string' || !t.name.trim() || typeof t.rows !== 'function') throw new Error('a Settings tab needs a name and a rows function');
      const id = `p-${pid}-${t.id}`; if (PLUGIN_TABS.some((x) => x.id === id)) throw new Error(`it adds the Settings tab "${t.id}" twice`);
      PLUGIN_TABS.push({ pid, id, name: t.name.trim().slice(0, 30), icon: typeof t.icon === 'string' && ICON_PARTS[t.icon] ? t.icon : 'plug', intro: typeof t.intro === 'string' ? t.intro : '', rows: t.rows });
      pluginAdded(pid, 'settings-tab', t.name.trim());
    },
    refresh: (id) => { if ($('#setdlg').open && setTab === `p-${pid}-${id}` && !setQuery) renderSettings(); },
    open: (id) => openSettings(`p-${pid}-${id}`)
  }) };

function applyAppearance() {
  const S = state.settings;
  try { window.api.setZoom(S.zoom || 1); window.api.setSpellcheck(S.spellcheck !== false); } catch (e) { /* not ready */ }
  document.body.classList.toggle('calm', !!S.calm);
}
const setVal = (k, v, after) => { state.settings[k] = v; persistSettings(); if (after) after(); };
const pageRefresh = () => { if (state.pageId) renderPage(); };
const bk = () => state.settings.backup || {};
const setBk = (patch, after) => setVal('backup', { minutes: 30, keepDays: 14, ...bk(), ...patch }, after);
const drive = (p) => (String(p || '').match(/^[a-z]:/i) || [''])[0].toLowerCase();

// ----- small control builders -----
function cToggle(get, set) { const c = el('input'); c.type = 'checkbox'; c.className = 'stoggle'; c.checked = !!get(); c.addEventListener('change', () => set(c.checked)); return c; }
function cRange(min, max, step, get, set, fmt) {
  const w = el('span', 'srange'); const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = get();
  const v = el('span', 'sval', fmt ? fmt(get()) : String(get()));
  r.addEventListener('input', () => { v.textContent = fmt ? fmt(Number(r.value)) : r.value; set(Number(r.value)); });
  w.append(r, v); w.input = r; return w;
}
function cSeg(options, get, set) {
  const w = el('span', 'sseg');
  options.forEach(([label, val]) => { const b = el('button', get() === val ? 'on' : '', label); b.type = 'button'; b.setAttribute('aria-pressed', String(get() === val)); b.addEventListener('click', () => { set(val); w.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); }); w.append(b); });   // a screen reader hears which one is picked
  return w;
}
function cText(get, set, ph) {   // a one-line text box that saves a moment after typing stops
  const i = el('input'); i.type = 'text'; i.value = get() || ''; i.spellcheck = false; if (ph) i.placeholder = ph;
  let t; i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => set(i.value.trim()), 400); });
  return i;
}
function cSelect(options, get, set) {   // options: [[value, label], ...]; the first is the default
  const s = el('select'); const cur = get() || '';
  for (const [v, l] of options) { const o = el('option', '', l); o.value = v; if (v === cur) o.selected = true; s.append(o); }
  s.addEventListener('change', () => set(s.value)); return s;
}
function cBtn(label, fn, cls) { const b = el('button', cls || '', label); b.type = 'button'; b.addEventListener('click', fn); return b; }
function cNum(get, min, max, fallback, set) {
  const num = el('input'); num.type = 'number'; num.min = String(min); num.max = String(max); num.step = '1'; num.value = String(get()); num.className = 'permnum';
  num.addEventListener('change', () => { const raw = Math.round(Number(num.value)); const v = Number.isFinite(raw) ? Math.max(min, Math.min(max, raw)) : fallback; num.value = String(v); set(v); });
  return num;
}

// ----- tooltips for the "i" icons (inside the panel, so they sit above it) -----
function showTip(btn) {
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => {
    if (!tipEl) return; tipEl.textContent = btn.dataset.tip; tipEl.classList.remove('hidden');
    const d = $('#setdlg').getBoundingClientRect(), b = btn.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.left = Math.max(d.left + 8, Math.min(b.left - 8, d.right - w - 8)) + 'px';
    tipEl.style.top = (b.bottom + 8 + h > d.bottom - 6 ? b.top - h - 8 : b.bottom + 8) + 'px';
  }, 120);
}
function hideTip() { clearTimeout(tipTimer); if (tipEl) tipEl.classList.add('hidden'); }

function viewRules() {
  const d = $('#dlg'); d.replaceChildren(); d.style.width = 'min(640px, 92vw)';
  const f = el('form'); f.method = 'dialog'; const ta = el('textarea'); ta.readOnly = true; ta.rows = 18; ta.value = buildAgentRules(); ta.className = 'rulesview'; ta.setAttribute('aria-label', 'The rules file agents read');
  const row = el('div', 'row'); const close = el('button', 'primary', 'Close'); close.type = 'submit'; row.append(close);
  f.append(el('h2', '', 'What agents are told'), el('p', 'msg', 'This is the rules file agents read when they start in a project. It is rebuilt from your settings and your brief.'), ta, row); d.append(f);
  d.addEventListener('close', () => { d.style.width = ''; }, { once: true }); d.showModal(); close.focus();
}

// ----- the approved-programs list: a heading with +, and a − on every entry -----
function programsBlock() {
  const w = el('div', 'progs'); const list = state.settings.programs || [];
  if (!list.length) w.append(el('div', 'sdesc', 'None yet. Click + to add one, for example Blender.'));
  list.forEach((pr, i) => {
    const r = el('div', 'progrow'); const t = el('span', 'progtxt'); t.append(el('span', 'sname', pr.name), el('span', 'ssub', pr.path));
    const rm = cBtn('−', () => { state.settings.programs = (state.settings.programs || []).filter((_, j) => j !== i); persistSettings(); syncAgentRules(); renderSettings(); }, 'sq'); rm.title = 'Remove ' + pr.name; rm.setAttribute('aria-label', 'Remove ' + pr.name);
    r.append(t, rm); w.append(r);
  });
  return w;
}
async function addProgram() {
  const pr = await window.api.pickProgram(); if (!pr) return; const cur = state.settings.programs || [];
  if (cur.some((x) => x.path === pr.path)) return hint(pr.name + ' is already on the list');
  state.settings.programs = [...cur, pr]; persistSettings(); syncAgentRules(); renderSettings(); status(pr.name + ' added');
}


// ----- moving or switching the workspace -----
async function changeWorkspace(mode) {
  const plan = await window.api.planWorkspace(mode);
  if (!plan || plan.cancelled) return;
  if (plan.error) { problemToast('That will not work', plan.error); return; }
  const msg = mode === 'move'
    ? `Your workspace will be copied to:\n${plan.target}\n\nThe copy is checked, then the app switches to it. Your current folder is left where it is, so nothing can be lost, and you can delete it yourself later.\n\nOpen terminals will be closed. Large files can take a while.`
    : `The app will switch to this workspace folder:\n${plan.target}\n\nNothing is copied or changed. Your settings will be the ones stored in that folder. Open terminals will be closed.`;
  if (!await confirmBox(mode === 'move' ? 'Move the workspace?' : 'Switch workspace?', msg, mode === 'move' ? 'Move' : 'Switch')) return;
  const d = $('#dlg'); d.replaceChildren(); d.style.width = '';
  d.append(el('h2', '', mode === 'move' ? 'Copying your workspace…' : 'Switching…'), el('p', 'msg', 'Please wait. The app will restart its view when this is done.'));
  const hold = (e) => e.preventDefault(); d.addEventListener('cancel', hold); d.showModal();
  const r = await window.api.doWorkspace(mode, plan.target);
  d.removeEventListener('cancel', hold);
  if (r && r.error) { d.close(); problemToast('Could not finish', r.error); }
}

// ----- backup -----
function backupSub() {
  const b = bk(); const parts = [];
  if (b.lastError) parts.push('Last attempt failed: ' + b.lastError);
  else if (b.last) parts.push('Last backup ' + whenAt(b.last) + (b.lastMsg ? ' (' + b.lastMsg + ')' : ''));
  else parts.push('No backup yet');
  return parts.join('');
}
async function chooseBackupFolder() {
  const dir = await window.api.pickFolder('Choose a folder for your backups'); if (!dir) return false;
  setBk({ dir }, renderSettings); return true;
}
async function runBackupNow(btn) {
  btn.disabled = true; btn.textContent = 'Backing up…';
  problemFixed('backup');   // you pressed the button, so you hear about a failure even if the automatic one already said so
  const r = await window.api.backupNow();
  if (!r || !r.at) onBackupStatus(r);   // a finished run also arrives as an event from the app, so only handle refusals here
  else if ($('#setdlg').open) renderSettings();
}
function onBackupStatus(r) {
  if (!r) return;
  if (r.ok) { setBk({ last: r.at, lastMsg: r.copied || r.moved ? `${r.copied} copied, ${r.moved} older versions kept` : 'nothing had changed', lastError: '' }); status('Backup finished'); problemFixed('backup'); }
  else { setBk({ lastError: r.error }); problem('Backup problem', r.error + '\n\nYour work is safe, but it is not being backed up. Check the backup folder in Settings > Storage.', 'backup'); }
  if ($('#setdlg').open) renderSettings();
}

// ----- every setting, in one list. critical = description stays visible, in warning colour -----
function settingRows() {
  const R = [];
  const row = (tab, label, build, o = {}) => R.push({ tab, label, build, ...o });
  // Appearance
  row('appearance', 'Theme', () => {
    const grid = el('div', 'themes');
    // stage 10f: Dark, Light, Easiest to read (High contrast), then Your themes with Make a theme and Add from a file
    const builtIn = THEME_ORDER.filter((id) => THEMES[id].from !== 'mine');
    const groups = [['Dark', builtIn.filter((id) => THEMES[id].mode === 'dark' && !THEMES[id].plain)], ['Light', builtIn.filter((id) => THEMES[id].mode === 'light' && !THEMES[id].plain)],
      ['Easiest to read', builtIn.filter((id) => THEMES[id].plain)], ['Your themes', THEME_ORDER.filter((id) => THEMES[id].from === 'mine')]];
    const tile = (id) => {
      const t = THEMES[id], v = t.vars; const b = el('button', 'theme' + (state.settings.theme === id ? ' active' : '')); b.type = 'button'; b.title = t.name + ': ' + t.desc;
      b.setAttribute('aria-pressed', String(state.settings.theme === id));
      const bar = (c, w, h = 4) => `<i style="display:block;height:${h}px;width:${w}%;border-radius:3px;background:${c}"></i>`;
      const pv = el('span', 'tpv'); pv.style.cssText = `background:${v['--bg']};border-color:${v['--line']}`;
      pv.innerHTML = `<span class="tpl" style="background:${v['--panel']}">${bar(v['--text'], 80, 5)}<span style="background:${v['--raised']};border-radius:3px;padding:3px 0;display:block">${bar(v['--accent-ink'], 60)}</span>${bar(v['--muted'], 70)}${bar(v['--muted'], 50)}</span>`
        + `<span class="tpm"><span style="display:flex;gap:4px">${bar(v['--accent'], 34, 8)}${bar(v['--secondary'], 20, 8)}</span>`
        + `<span style="display:flex;gap:4px;flex:1">${[0, 1].map(() => `<span style="flex:1;background:${v['--card']};border:1px solid ${v['--line']};border-radius:4px;padding:4px;display:flex;flex-direction:column;gap:3px">${bar(v['--text'], 70)}${bar(v['--muted'], 50)}</span>`).join('')}</span></span>`;
      b.append(pv, el('span', 'tname', t.name), el('span', 'tmode', t.desc));
      b.addEventListener('click', () => { state.settings.theme = id; applyTheme(id); persistSettings(); grid.querySelectorAll('.theme').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); }); });
      if (t.from !== 'mine') return b;
      // yours: Edit, Share and Delete in its "…"
      const w = el('div', 'mytheme'), more = el('button', 'iconbtn tmore'); more.type = 'button'; more.innerHTML = icon('ellipsis', 16); more.title = 'More for ' + t.name; more.setAttribute('aria-label', more.title);
      const m = (state.settings.myThemes || []).find((x) => x.id === id);
      more.addEventListener('click', (e) => { e.stopPropagation(); const r = more.getBoundingClientRect(); showCtx(Math.round(r.left), Math.round(r.bottom + 4), [['Edit…', () => openThemeMaker(id)], ['Share…', () => shareMyTheme(m)], ['Delete…', () => deleteMyTheme(id), true]]); });
      w.append(b, more); return w;
    };
    groups.forEach(([label, ids]) => {
      if (!ids.length && label !== 'Your themes') return;
      grid.append(el('div', 'tgroup', label)); ids.forEach((id) => grid.append(tile(id)));
      if (label !== 'Your themes') return;
      const make = el('button', 'theme makec'); make.type = 'button'; make.innerHTML = icon('palette', 18); make.append(el('span', 'tname', 'Make a theme'), el('span', 'tmode', 'Three colours; the app does the rest'));
      make.addEventListener('click', () => openThemeMaker());
      const add = el('button', 'theme makec'); add.type = 'button'; add.innerHTML = icon('folder-open', 18); add.append(el('span', 'tname', 'Add from a file…'), el('span', 'tmode', 'A theme someone shared (.doughnut-theme.json)'));
      add.addEventListener('click', () => importMyTheme());
      grid.append(make, add);
    });
    // a shared theme dropped here is added (stage 10f)
    grid.addEventListener('dragover', (e) => { if ([...(e.dataTransfer.items || [])].some((i) => i.kind === 'file')) { e.preventDefault(); grid.classList.add('drop'); } });
    grid.addEventListener('dragleave', () => grid.classList.remove('drop'));
    grid.addEventListener('drop', async (e) => { e.preventDefault(); grid.classList.remove('drop'); const f = [...e.dataTransfer.files][0]; const p = f && window.api.pathOf ? window.api.pathOf(f) : ''; if (p) { const r = await window.api.themeImport(p); if (r && r.error) problemToast('Could not add the theme', r.error); else if (r) { let n = r.name, k = 2; while ((state.settings.myThemes || []).some((x) => x.id === myThemeId(n))) n = r.name + ' ' + k++; saveMyTheme({ id: myThemeId(n), name: n, bg: r.bg, accent: r.accent, second: r.second }); renderSettings(); status(n + ' added and in use'); } } });
    if (pluginsOff().has('themes-more')) {
      const n = el('div', 'tmorenote'); n.innerHTML = icon('plug', 14); const a = el('button', 'linkish', 'switch on More themes in Add-ons'); a.type = 'button'; a.addEventListener('click', () => { setTab = 'addons'; renderSettings(); });
      n.append('Obsidian, Violet, Canopy and Matcha: ', a); grid.append(n);
    }
    return grid;
  }, { keys: 'colour color dark light make my own custom share file ' + THEME_ORDER.map((id) => THEMES[id].name.toLowerCase()).join(' '), wide: true });
  row('appearance', 'Interface size', () => cSeg(ZOOMS, () => state.settings.zoom || 1, (v) => setVal('zoom', v, () => window.api.setZoom(v))),
    { desc: 'Makes everything in the app bigger or smaller. Useful on a new monitor or a small screen.', keys: 'zoom scale text bigger smaller', groupHead: 'Comfort' });
  row('appearance', 'Reduce motion', () => cToggle(() => !!state.settings.calm, (v) => setVal('calm', v, applyAppearance)),
    { desc: 'Turns off fades and sliding animations. Also on when animation effects are off in Windows.', keys: 'animation motion calm accessibility' });
  row('appearance', 'File markers in the left panel', () => {
    const w = el('div', 'stylepick');
    const mk = (val, label, rows) => {
      const b = el('button', 'stl' + ((state.settings.fileIcons || 'abbr') === val ? ' on' : '')); b.type = 'button';
      const pv = el('div', 'sppv');
      rows.forEach(([k, t]) => { const r = el('div', 'sprow'); if (val === 'icons') { r.innerHTML = icon(KIND_ICONS[k] || 'file', 13); } else r.append(el('b', '', ABBR[k])); r.append(el('span', '', t)); pv.append(r); });
      b.append(pv, el('span', 'splabel', label));
      b.addEventListener('click', () => { setVal('fileIcons', val, renderLeft); w.querySelectorAll('.stl').forEach((x) => x.classList.toggle('on', x === b)); });
      return b;
    };
    const demo = [['image', 'Sketch.png'], ['note', 'Idea'], ['link', 'Tutorial'], ['page', 'Plan']];
    w.append(mk('abbr', 'Letters', demo), mk('icons', 'Icons', demo)); return w;
  }, { wide: true, groupHead: 'Files tab', desc: 'How files are marked in the left panel. Click the style you prefer.', descShow: true, keys: 'icons abbreviations letters explorer files left panel navigator' });
  row('appearance', 'Keep only the open project expanded', () => cToggle(() => !!state.settings.accordion, (v) => setVal('accordion', v, () => { if (v) { state.open.clear(); if (state.pid) state.open.add(state.pid); } renderLeft(); })),
    { desc: 'In the left panel, opening a project folds all the others.', keys: 'accordion collapse fold left panel projects' });
  // Pages and boards
  const K = 'aa reading agent override per page';
  row('pages', 'Text size', () => cRange(13, 24, 1, () => ps('pageFs'), (v) => setVal('pageFs', v, pageRefresh), (v) => v + ' px'), { desc: 'The size of text on pages.', keys: K, groupHead: 'Page text' });
  row('pages', 'Reading width', () => { const w = cRange(480, 1600, 10, () => ps('pageW'), (v) => setVal('pageW', v, pageRefresh), (v) => v + ' px'); const full = state.settings.pageFull !== false; w.input.disabled = full; w.classList.toggle('dim', full); w.id = 'rwRange'; return w; },
    { desc: 'How wide a page column is when Fill the window is off. It starts at 1,000 px for wider tables and images.', keys: K });
  row('pages', 'Fill the window', () => cToggle(() => state.settings.pageFull !== false, (v) => setVal('pageFull', v, () => { pageRefresh(); const w = $('#rwRange'); if (w) { w.input.disabled = v; w.classList.toggle('dim', v); } })),
    { desc: 'Pages use the whole width available, instead of a centred column.', keys: K + ' full width wide maximised' });
  row('pages', 'Line spacing', () => cRange(12, 24, 1, () => ps('pageLh'), (v) => setVal('pageLh', v, pageRefresh), (v) => (v / 10).toFixed(1)), { desc: 'The space between lines of text.', keys: K });
  row('pages', 'Font', () => { const s = el('select'); [['Sans', '"Segoe UI", sans-serif'], ['Serif', 'Georgia, "Times New Roman", serif'], ['Mono', 'Consolas, "Cascadia Mono", monospace']].forEach(([n, v]) => { const o = el('option', '', n); o.value = v; s.append(o); }); s.value = ps('pageFf'); s.addEventListener('change', () => setVal('pageFf', s.value, pageRefresh)); return s; },
    { desc: 'The typeface used on pages.', keys: K });
  row('pages', 'HTML pages', () => cToggle(() => state.settings.htmlPages !== false, (v) => setVal('htmlPages', v, () => { syncAgentRules(); if (state.htmlId) { state.htmlText = !v; renderHtmlPage(); } })),
    { desc: 'Show HTML pages that agents make (in a sealed box: they cannot reach the app, the internet or other projects). When off, they show as text and agents are told to write markdown pages only, which also saves them reading and writing bulky HTML.', keys: 'html showcase wiki sealed' });
  row('pages', 'Reset page text options', () => cBtn('Reset', () => { ['pageFs', 'pageW', 'pageLh', 'pageFf', 'pageFull'].forEach((k) => delete state.settings[k]); persistSettings(); pageRefresh(); renderSettings(); }), { keys: 'default aa' });
  row('pages', 'Spell check', () => cToggle(() => state.settings.spellcheck !== false, (v) => setVal('spellcheck', v, () => window.api.setSpellcheck(v))),
    { desc: 'Underlines misspelled words in notes and pages (British English).', keys: 'spelling dictionary', groupHead: 'Writing' });
  // Agents: the permission level every new session starts with (Full bypass is never offered as a default)
  // Connected accounts and the key store (feature area; 15g-accounts.js)
  row('accounts', 'Accounts and keys', () => accountsTab(), { wide: true, keys: 'freesound account sign in connect oauth sounds download original keys secrets passwords tokens key store encrypted' });
  row('agents', 'Your agents', () => agentProgramsBlock(), { wide: true, groupHead: 'Your agents', descShow: true, keys: 'install update version newest npm program claude code codex opencode antigravity agent page',
    desc: 'Each agent on this PC and its version. Click an agent for its own page. Nothing updates by itself: press Update when you are ready; the agent\'s open tabs close first and go to History.' });   // feature area (10k-agent-programs.js)
  row('permissions', 'Default permissions', () => {
    const w = el('div', 'tseg tseg3');
    TRUST.filter((t) => t.id !== 'bypass').forEach((t) => {
      const b = el('button', 'tlev t-' + t.id + (defaultLevel() === t.id ? ' on' : ''), t.name); b.type = 'button'; b.title = t.desc;
      b.addEventListener('click', () => { setVal('trustDefault', t.id); w.querySelectorAll('.tlev').forEach((x) => x.classList.toggle('on', x === b)); });
      w.append(b);
    });
    return w;
  }, { wide: true, groupHead: 'Default level', descShow: true, keys: 'trust level permissions ask accept edits auto bypass default agent session',
    desc: 'What every new agent session starts with. You can change it for a single session in the chooser. Full bypass can only be chosen there, one session at a time, and always asks you to confirm.' });
  row('agents', 'When the app restarts', () => cSeg([['Come back asleep', 'asleep'], ['Go to History', 'history']], () => state.settings.sessionRestart || 'asleep', (v) => setVal('sessionRestart', v)),
    { keys: 'restart resume sleep asleep history sessions tabs reopen', descShow: true, groupHead: 'Sessions',
      desc: 'What happens to session tabs that were open when the app closed. Asleep: the tabs come back with a Resume button and nothing runs until you click it. History: they are listed under History instead.' });
  // Agents: the careful ones first
  PERM_ITEMS.filter((it) => it.group === 'care').forEach((it, i) => row('permissions', it.label, () => cToggle(() => perm(it.k), (v) => setPerm(it.k, v)),
    { desc: it.desc, critical: true, tag: it.lock ? 'Locked + rule' : 'Rule', keys: 'permission agent programs launch', groupHead: i === 0 ? 'Take care with these' : '', warnHead: true }));
  row('permissions', 'Approved programs', () => programsBlock(), { keys: 'programs blender launch steam exe whitelist allowlist', wide: true, groupHead: '', plus: true,
    desc: 'The only programs the app will start from a page link, apart from the option above. Add the program itself (its .exe file).' });
  PERM_ITEMS.filter((it) => it.group === 'daily').forEach((it, i) => row('permissions', it.label, () => cToggle(() => perm(it.k), (v) => setPerm(it.k, v)),
    { desc: it.desc, tag: 'Rule', keys: 'permission agent', groupHead: i === 0 ? 'Everyday' : '' }));
  row('permissions', 'Check in every', () => {
    const w = el('span', 'srange'); const num = cNum(() => perm('checkIn'), 1, 200, 15, (v) => setPerm('checkIn', v)); num.disabled = !perm('checkInOn');
    w.append(num, el('span', 'sval', 'steps'), cToggle(() => perm('checkInOn'), (v) => { num.disabled = !v; setPerm('checkInOn', v); })); return w;
  }, { desc: 'The agent pauses to say what it has done and waits for you. A step is one action, like running a command or editing a file. 15 suits a Pro plan, because long unattended runs use up your allowance fast.', tag: 'Rule', keys: 'pause steps limit tokens permission agent' });
  row('agents', 'Select text with the mouse in terminals', () => cToggle(() => state.settings.termSelect !== false, (v) => setVal('termSelect', v)),
    { desc: 'Some programs, such as Claude Code, take over the mouse inside the terminal, which stops you highlighting text and can copy it the moment you let go. On: the app ignores that, so you can highlight normally and copy with Ctrl+C. Off: programs keep their own mouse handling. Applies to terminals you open after changing it.', keys: 'copy paste select highlight mouse terminal ctrl' });
  row('agents', 'Jump to what an agent just changed', () => cToggle(() => !!state.settings.autoFocusChanged, (v) => setVal('autoFocusChanged', v)),
    { desc: 'When a board or page is created or changed outside the app, the app opens it for you. Off by default, and it waits while you are typing. A small yellow dot always marks changed items either way, and disappears once you open them. The app can see that a file changed, but not which agent did it or whether the agent has finished, so you may land on something half-written.', keys: 'live auto focus follow agent new board page dot yellow changed', descShow: true });
  row('agents', 'When an agent shows you something', () => cSelect([['idle', 'Go there if I am not busy'], ['ask', 'Always ask me first']], () => state.settings.agentShow || 'idle', (v) => setVal('agentShow', v)),
    { desc: 'Agents can open a board, page or card on your screen to show you their work. Not busy means no clicks, typing or scrolling in the app for 8 seconds and nothing being edited; otherwise a green ribbon offers "Take me there". After a jump, the ribbon has a Back button.', keys: 'show open take me there agent ribbon jump focus' });
  // Conversations (feature area, the maintainer 2026-11-13): the same two choices as the first-time set-up in the conversation view
  row('agents', 'Carry on in a fresh conversation at', () => {
    const w = el('span', 'srange'), sl = el('input'), out = el('span', 'sval', hoMark() + '%');
    sl.type = 'range'; sl.min = HO_MIN; sl.max = HO_MAX; sl.step = 5; sl.value = hoMark(); sl.setAttribute('aria-label', 'Carry on in a fresh conversation at');
    sl.addEventListener('input', () => { out.textContent = sl.value + '%'; });
    sl.addEventListener('change', () => setVal('handoverAt', Number(sl.value)));
    w.append(sl, out); return w;
  }, { groupHead: 'Conversations', keys: 'hand over handover full context fresh conversation compact compaction percent mark',
    desc: `When a conversation gets this full, the agent writes a note and the same tab carries on in a fresh conversation that reads it. Recommended: ${HO_DEFAULT}%. For models with a very large window, the mark counts ${HO_BIG / 1000}k tokens as full, so they carry on sooner than their own percentage suggests. Happens only between turns, at every trust level. Not for crew tabs, or agents whose fullness cannot be read.` });
  row('agents', 'New agent tabs open as', () => cSeg([['Conversation', 'conv'], ['Terminal', 'term']], () => (state.settings.tabView === 'term' ? 'term' : 'conv'), (v) => setVal('tabView', v)),
    { keys: 'conversation terminal view default tab', desc: 'How new agent tabs open. Each tab can still be switched with the Conversation and Terminal buttons above it.' });
  row('agents', 'Read agents\' plan limits', () => cToggle(() => state.settings.planLimits !== false, (v) => setVal('planLimits', v, () => { setTimeout(syncAgentRules, 1000); setTimeout(usagePoll, 1500); })),   // feature area (main/usage.js); one switch for every agent (the maintainer, 2026-11-12)
    { keys: 'usage limit plan status line claude codex context five hour weekly daily tokens',
      desc: 'Shows how much of each agent\'s plan limits is used, in the Usage view and under its terminal. Each agent is read in its own way, and each agent\'s own page can switch it off for that agent alone. Off: no agent\'s limits are read or shown. Claude Code: read through its status line, which adds one line under its prompt and also gives the true size of its context; a status line of your own in Agent files is never replaced; takes effect in new Claude Code tabs.' });
  // Notices and sounds (feature area, the maintainer 2026-10-23): Sound is the master switch; its three sounds are greyed while it is off
  row('permissions', 'Rules agents read', () => cBtn('View', viewRules), { desc: 'Shows the exact rules file agents are given, built from these switches and your brief.', keys: 'brief claude.md instructions', groupHead: 'What agents are told' });
  row('notifications', 'Windows notification when an agent is waiting for you', () => cToggle(() => state.settings.notifyWaiting !== false, (v) => setVal('notifyWaiting', v)),
    { groupHead: 'Windows notifications', keys: 'notify notification toast alert waiting ask bell taskbar flash',
      desc: 'Shown when the app is not in front and an agent needs you: an Ask pop-up, options to pick, or its own question. The taskbar button flashes too. Click it to go straight to that tab.' });
  row('notifications', 'Windows notification when an agent finishes', () => cToggle(() => !!state.settings.notifyFinished, (v) => setVal('notifyFinished', v)),
    { keys: 'notify notification toast finished done reply', desc: 'Shown when the app is not in front and an agent finishes a reply. Claude Code, Codex and OpenCode say when they finish; Antigravity does not, so it shows only "working".' });
  const soundOn = state.settings.soundOn !== false, play = (k) => { const b = cBtn('Play', () => playSound(k, true)); b.title = 'Hear it'; return b; };
  row('notifications', 'Sound', () => cToggle(() => soundOn, (v) => setVal('soundOn', v, renderSettings)),
    { keys: 'sound audio sfx chime beep mute', groupHead: 'Sounds', desc: 'Short sounds made by the app itself (no sound files). Switch this off to mute them all, or choose each one below.' });
  [['When an agent finishes', 'soundFinished', 'finished', 'Only when you are not already looking at that tab.'], ['When something goes wrong', 'soundError', 'error', 'With a problem pop-up.'],
    ['When an agent is waiting for you', 'soundWaiting', 'waiting', 'An Ask pop-up, options to pick, or the agent\'s own question.']].forEach(([label, k, kind, desc]) =>
    row('notifications', label, () => { const c = cToggle(() => state.settings[k] !== false, (v) => setVal(k, v)); c.disabled = !soundOn; return c; },
      { child: true, off: !soundOn, extra: play(kind), keys: 'sound audio sfx ' + kind, desc }));
  // Context: the brief agents read, and the tools for using a web chat
  // About you: optional, turned into one line at the top of the rules file (aboutYouLine) and used in the app's MCP messages
  const you = (k) => (v) => setVal(k, v, syncAgentRules);
  const NOT_SAY = ['', 'Prefer not to say'];
  row('context', 'Your name', () => cText(() => state.settings.userName, you('userName'), 'What should agents call you?'), { keys: 'name me user call', descShow: true,
    desc: 'Everything in this section is optional, including the brief. Agents send it to their AI company with every session, so leave out anything you would rather keep private.', groupHead: 'About me (all optional, read by your agents)' });
  // Pronouns: three common ones, or "Other…" with a box of your own (anything not on the list counts as your own)
  const PRON = ['He/Him', 'She/Her', 'They/Them'], pron = state.settings.userPronouns || '';
  const pronSel = (pron && !PRON.includes(pron)) || pronOther ? '__other' : pron;
  row('context', 'Pronouns', () => cSelect([NOT_SAY, ...PRON.map((p) => [p, p]), ['__other', 'Other…']], () => pronSel, (v) => {
    pronOther = v === '__other'; setVal('userPronouns', pronOther ? '' : v, syncAgentRules); renderSettings();
  }), { keys: 'pronouns he she they other' });
  if (pronSel === '__other') row('context', 'Your pronouns', () => cText(() => (PRON.includes(pron) ? '' : pron), you('userPronouns'), 'e.g. she/they'), { keys: 'pronouns other own' });
  row('context', 'Country', () => cSelect([NOT_SAY, ...COUNTRIES], () => state.settings.userCountry, (v) => { state.settings.userSubregion = ''; you('userCountry')(v); renderSettings(); }), { keys: 'country location spelling time zone date',
    desc: 'Agents use its spelling, date style and time zone.' });
  if (COUNTRY_REGIONS[state.settings.userCountry]) row('context', 'Region', () => cSelect([NOT_SAY, ...COUNTRY_REGIONS[state.settings.userCountry]], () => state.settings.userSubregion, you('userSubregion')), { keys: 'region state county province location time zone',
    desc: 'Helps with time zones in countries that have several.' });
  // how agents work with you (stage 10g: these used to be fixed lines that described one person to everyone)
  row('context', 'Experience', () => cSeg([['New to this', 'new'], ['Some', 'some'], ['Experienced', 'expert']], () => state.settings.userExperience || 'new', you('userExperience')), { keys: 'experience skill level beginner expert explain',
    desc: 'How much agents explain: small steps and plain words, a little, or just the essentials.', groupHead: 'How agents work with you' });
  row('context', 'Costs', () => cSeg([['Free only', 'only'], ['Free first', 'free'], ['Best for the job', 'best']], () => (state.settings.userBudget === 'paid' ? 'best' : state.settings.userBudget) || 'free', you('userBudget')), { keys: 'budget money cost free paid',
    desc: 'Free only: never suggests paid things. Free first: free by default, a paid option offered when clearly better. Best for the job: free or paid. Agents always ask before anything that costs money.' });
  row('context', 'My brief', () => { const w = el('div', 'briefbox'); w.append(brief); return w; }, { wide: true, descShow: true, keys: 'brief about me goals skill level learn agents read',
    desc: 'Your goals and anything else agents should know about how you like to work. Every agent reads this when it starts.' });
  row('context', 'Copy context pack', () => cBtn('Copy context pack', copyPack), { keys: 'copy paste pack web chat',
    desc: 'Copies your brief and the items on the open board as plain text. Paste it at the start of a web chat so it knows your background.', groupHead: 'Web chats' });
  if (WEB_CHATS.length) row('context', 'Open a web chat', () => { const w = el('span', 'sseg'); WEB_CHATS.forEach((c) => w.append(cBtn(c.name, () => openWebChat(c.id)))); return w; }, { keys: 'claude chatgpt gemini browser free',
    desc: 'Opens the chat site in your browser. Sign in there. Free allowances change, so check each site.' });
  row('context', 'Session summary', () => {
    const w = el('div', 'sumbox'); const r = el('div', 'sseg');
    // greyed out (with the reason) when there is nowhere to save, rather than an error after clicking
    const bn = cBtn('Save as note on the open board', saveSummaryNote), bp = cBtn('Save as a page in this project', saveSummaryPage);
    if (!state.board) { bn.disabled = true; bn.title = 'Open a board to save this as a note'; }
    if (!state.pid) { bp.disabled = true; bp.title = 'Open a project to save this as a page'; }
    r.append(bn, bp); w.append(sumBox, r);
    if (!state.pid) w.append(el('div', 'ssub', 'Open a project (and a board, for a note) to save a summary.'));
    else if (!state.board) w.append(el('div', 'ssub', 'Open a board to save it as a note. Saving as a page works now.'));
    return w;
  }, { wide: true, descShow: true, keys: 'summary note page session save paste web chat remember',
    desc: 'After a web chat, ask it for a short summary of what you did and learned. Paste that summary here and save it, so the work is remembered in your project. A note goes onto the board you have open, tagged #session. A page is saved in the project as “Session” plus today’s date.',
    sub: state.pid ? 'Saves to: ' + ((project() || {}).title || '') + (state.board ? ' / ' + state.board.title : ' (open a board to save as a note)') : 'Open a project first.' });
  // Workspace
  row('workspace', 'Folders', () => storageBlock(), { wide: true, groupHead: 'Folders', keys: 'files explorer location move drive workspace history page history versions backups cache previews tools ffmpeg add-ons size space',
    desc: 'Every folder the app keeps things in. The workspace holds a “Project files” folder with your projects and an “Agent files” folder with the rules agents read; Move… copies it all to a new place, for example a bigger drive. Page history keeps every version of pages, boards and files for 30 days, then one a day for a year.', descShow: true });
  row('workspace', 'Use another workspace', () => cBtn('Switch…', () => changeWorkspace('use')),
    { desc: 'Points the app at a workspace folder that already exists, for example a restored backup. Nothing is copied or changed.', keys: 'restore open existing switch backup' });
  row('workspace', 'Auto backup', () => cToggle(() => !!bk().on, async (v) => {
    if (v && !bk().dir && !(await chooseBackupFolder())) { renderSettings(); return; }
    setBk({ on: v, last: bk().last || 0 }, renderSettings);
  }), { desc: 'Copies your workspace to a backup folder while the app is open, and keeps older versions of changed or deleted files for a while. It does not cover the app’s code (that is what GitHub is for).', keys: 'backup copy safe', groupHead: 'Backups' });
  if (bk().on || bk().dir) {
    row('workspace', 'Backup folder', () => cBtn('Browse…', chooseBackupFolder), { sub: bk().dir || 'No folder chosen', keys: 'backup location drive' });
    if (bk().dir && drive(bk().dir) && drive(bk().dir) === drive(wsRoot)) row('workspace', 'Same drive', () => el('span'), { critical: true, note: true, desc: 'The backup is on the same drive as your workspace, so it will not survive that drive failing. A different drive or a cloud folder is safer.', keys: 'backup drive' });
    row('workspace', 'Back up every', () => { const w = el('span', 'srange'); w.append(cNum(() => bk().minutes || 30, 5, 1440, 30, (v) => setBk({ minutes: v })), el('span', 'sval', 'minutes')); return w; }, { desc: 'How often the app checks for changes and copies them. It skips the copy when nothing has changed.', keys: 'backup interval frequency' });
    row('workspace', 'Keep older versions for', () => cSeg([7, 14, 30].map((n) => [n + ' days', n]), () => bk().keepDays || 14, (v) => setBk({ keepDays: v })), { desc: 'Files you change or delete are not lost from the backup straight away. They are moved to an “_older” folder and removed after this many days.', keys: 'backup history' });
    row('workspace', 'Back up now', () => { const b = cBtn('Back up now', () => runBackupNow(b)); return b; }, { sub: backupSub(), keys: 'backup' });
  }
  codeSettingRows(row);   // Code (step 17, 12i-code-projects.js)
  // plugins' own tabs (the "settings-tab" doorway, below): each draws its rows with the same row maker
  for (const t of PLUGIN_TABS) {
    const ui = Object.freeze({ row: (label, build, o = {}) => row(t.id, label, build, o), toggle: cToggle, select: cSelect, button: cBtn, el, icon, confirm: confirmBox, ask, choose: choiceBox, hint, problem });   // ask(title, fields, ok): a small form; choose(title, text, labels)
    try { t.rows(ui); } catch (err) { row(t.id, `${t.name} could not show its settings`, () => el('span'), { critical: true, note: true, desc: String((err && err.message) || err) + '. The rest of the app is fine.' }); }
  }
  // Add-ons: the app's own plugins and add-ons from the Doughnut Add-ons folder (02b-plugins.js)
  const goose = AGENTS.find((a) => a.id === 'goose');
  if (goose && agentState.detected && agentState.detected[goose.cmd] && !plugins.has('local-ai') && !addonsWaiting.some((w) => w.id === 'local-ai')) {
    row('addons', 'Local AI with Goose', () => cBtn('See official add-ons', () => { setTab = 'addons'; renderSettings(); setTimeout(() => document.querySelector('#setdlg .getlist')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100); }, 'primary'), {
      wide: true, groupHead: 'Suggested for Goose', keys: 'goose local model ollama private online', descShow: true,
      desc: 'Goose can use a local Ollama model through the Local AI add-on, or you can configure an online provider in its terminal with goose configure. Local AI adds Doughnut Workspace features as well as an in-app local model.'
    });
  }
  row('addons', 'Add-on help', () => {
    const w = el('div', 'addonhelp');
    w.append(el('p', '', 'Get Add-ons lists official releases. You can ask an in-app Agent to help find or prepare an add-on, or add one manually: put its folder (including plugin.json and plugin.js) in Doughnut Add-ons. Doughnut Workspace reviews its files and asks before running new or changed code.'),
      el('p', 'sdesc', 'The app does not install third-party add-ons directly from a URL. Check the source and code before you approve a power add-on.'),
      cBtn('Open Doughnut Add-ons folder', () => window.api.addonsOpen()),
      cBtn('Ask an Agent for help', () => openChooser(null, { prompt: 'Help me find, review, or manually add an add-on for Doughnut Workspace. Read Guides/Add-ons.md first. Explain the source, licence and manual install steps. Do not copy anything into the Doughnut Add-ons folder, approve it, or install it for me.' }), 'primary'));
    return w;
  }, { wide: true, groupHead: 'Find and add add-ons', descShow: true, keys: 'agent help manual install folder third-party official source' });
  row('addons', 'Official add-on updates', () => addonUpdatesBlock(), { wide: true, groupHead: 'Updates', keys: 'update all official add-on addons version' });
  if (!pluginsSafe) row('addons', 'Get add-ons', () => getAddonsBlock(), { wide: true, groupHead: 'Get add-ons', keys: 'download install official add-on addon voice speech microphone local ai',
    desc: 'Official add-ons, checked before they install: the app compares each download\'s fingerprint, then asks you in the usual review.', descShow: true });
  if (pluginsSafe) row('addons', 'Safe start', () => cBtn('Restart now…', restartForPlugins), { wide: true, groupHead: 'Start-up', descShow: true, critical: true, keys: 'plugin safe start restart',
    desc: 'The app started with every add-on off, this once. Your settings are not changed: restart the app to start normally again.' });
  const waiting = pluginsSafe ? [] : [...plugins.values()].filter(pluginWaiting);
  if (waiting.length) row('addons', 'Restart needed', () => cBtn('Restart now…', restartForPlugins), { strip: true, descShow: true, keys: 'plugin restart',
    desc: waiting.map((p) => (p.uninstalled ? `${p.label.name} goes` : p.updated ? `${p.label.name}'s update starts` : `${p.label.name} switches ${p.running ? 'off' : 'on'}`)).join(', ') + ' when the app restarts. No hurry: you can switch more first, or switch it back.' });
  for (const w of addonsWaiting) row('addons', w.name, () => cBtn('Review…', () => reviewAddon(w)), { tag: w.kind === 'new' ? 'Waiting for approval' : 'Changed: waiting', descShow: true, critical: w.tier === 'power',
    keys: 'plugin addon add-on approve review ' + w.id, sub: [w.tier === 'power' ? 'Power add-on' : 'Content add-on', w.version && 'Version ' + w.version, w.author, sizeMB(w.size)].filter(Boolean).join(' · '),
    desc: (w.kind === 'new' ? 'New in your Doughnut Add-ons folder. It does not run until you approve it.' : 'Its files changed since you approved it, so it is switched off until you decide.') + (w.description ? ' ' + w.description : '') });
  const PLURAL = { theme: ['theme', 'themes'], tool: ['agent tool', 'agent tools'], agent: ['agent', 'agents'], 'web-chat': ['web chat', 'web chats'], card: ['card type', 'card types'], 'tools-section': ['Tools tab section', 'Tools tab sections'], 'agent-file': ['file for agents', 'files for agents'],
    'settings-tab': ['Settings tab', 'Settings tabs'], 'message-box': ['message box button', 'message box buttons'], reply: ['reply button', 'reply buttons'], 'file-action': ['file action', 'file actions'], screen: ['background job', 'background jobs'], data: ['saved data', 'saved data'], 'local-model': ['model on this PC', 'models on this PC'], 'meaning-search': ['search by meaning', 'searches by meaning'] }, word = (w, n) => (PLURAL[w] ? PLURAL[w][n === 1 ? 0 : 1] : w);
  const addsText = (p, extra = []) => (p.running || p.label.id === 'app'
    ? Object.entries(p.added).map(([w, ids]) => `${ids.length} ${word(w, ids.length)}: ${ids.map((id) => (w === 'theme' && THEMES[id] ? THEMES[id].name : id)).join(', ')}`)
    : p.label.adds.map((w) => word(w, 2))).concat(extra).join(' · ');
  row('addons', 'Doughnut Workspace core', () => el('span', 'sval', 'Always on'), { tag: 'Core', groupHead: 'This app', keys: 'plugin addon add-on core midnight',
    sub: 'The app itself. Adds ' + addsText({ label: { id: 'app' }, added: { theme: THEME_ORDER.filter((id) => THEMES[id].from === 'app') } }) + ', so there is always a theme.' });
  const kindOf = (l) => (l.adds.includes('agent') ? 'agents' : l.adds.includes('theme') ? 'themes' : 'tools');
  const groups = [['agents', 'Agents'], ['themes', 'Themes'], ['tools', 'Cards and tools']];
  const byKind = groups.map(([k, name]) => [k, name, [...plugins.values()].filter((p) => kindOf(p.label) === k)]).filter((g) => g[2].length);
  for (const [k, name, list] of byKind) for (const [n, p] of list.entries()) {
    const fold = n === 0 ? { groupHead: name, fold: k, foldCount: list.length } : {};
    if (addonFold.has(k) && !setQuery) { if (n === 0) row('addons', name, () => el('span'), { foldOnly: true, ...fold }); continue; }
    const l = p.label, on = !pluginsOff().has(l.id), bg = pluginBg[l.id];   // bg: its helper, if it has a background part
    const shown = { ...p, added: { ...p.added, ...(bg && bg.tools.length ? { tool: bg.tools } : {}) } };
    const helper = !l.background || !p.running ? '' : !bg ? 'Its helper is starting.'
      : bg.state === 'broken' ? `Stopped working: ${bg.reason}. Its agent tools are off until the app restarts.`
        : bg.restarts ? `Its helper was restarted ${bg.restarts} time${bg.restarts === 1 ? '' : 's'} after a problem (see Troubleshooting > Copy report).` : '';
    const state2 = p.error ? `Did not load: ${p.error}.` : p.uninstalled ? 'Uninstalled: it goes when the app restarts.' : p.updated ? 'Its update starts when the app restarts.' : pluginWaiting(p) ? `Switches ${p.running ? 'off' : 'on'} when the app restarts.` : helper;
    row('addons', l.name, () => (pluginsSafe ? el('span', 'sval', 'Off this start') : cToggle(() => on, async (v) => { await setPluginOn(l.id, v); renderSettings(); })), {
      ...fold, tag: l.tier === 'built-in' ? 'Built-in' : l.tier === 'power' ? 'Power add-on' : 'Content add-on', descShow: true, extra: l.addon && !p.uninstalled ? addonMore(p) : null, critical: !!(bg && bg.state === 'broken' && !pluginsSafe), keys: 'plugin addon add-on extension ' + l.id + ' ' + l.adds.join(' '),
      // a short line: version and licence; what it adds and who made it are behind More (step 18c: no builder's lists on show)
      sub: [l.version && 'Version ' + l.version, l.licence, l.addon && 'from your Add-ons folder', !pluginLive(p) && 'needs a restart to switch'].filter(Boolean).join(' · '),
      sum: state2 ? firstSentence(l.description || '') + ' ' + state2 : undefined,
      desc: [l.description, state2, (p.running ? 'Adds ' : 'Would add ') + addsText(shown) + '.', l.author && 'By ' + l.author + '.', l.background && (bg && bg.memoryMB ? `Runs in its own helper (${bg.memoryMB} MB).` : 'Runs in its own helper.'), l.adds.some((w) => BG_DOORWAYS[w]) && 'Agents see the change in new sessions.'].filter(Boolean).join(' ') });
  }
  row('addons', 'Add-ons folder', () => cBtn('Open folder', () => window.api.addonsOpen()), { sub: addonsFolder || 'Doughnut Add-ons, next to your workspace', keys: 'plugin addon add-on folder install download',
    desc: 'Put an add-on\'s folder here to install it. The app asks you before it runs anything new or changed.', descShow: true });
  // About (stage 10e): the version, and the outside projects the app is built with and their licences
  row('about', 'Doughnut Workspace', () => { const v = el('span', 'sval', ''); window.api.appAbout().then((a) => { v.textContent = a && a.version ? 'Version ' + a.version : ''; }).catch(() => {}); return v; },
    { groupHead: 'This app', desc: 'A place where you and your agents share work. Free first: everything it does can be done for free.', descShow: true, keys: 'version about app' });
  // Release checks are quiet; the app fetches an update only after you choose Install update (main/updates.js).
  row('about', 'Updates', () => updateBlock(), { wide: true, keys: 'update updates new version download check' });
  row('about', 'Check for updates', () => cToggle(() => state.settings.updateCheck !== false, (v) => setVal('updateCheck', v)),
    { desc: 'Checks once a day at most when the app starts. Downloads begin only when you choose Install update.', keys: 'update check automatic' });
  row('about', 'Made with', () => creditsBlock(), { wide: true, groupHead: 'Made with', keys: 'credits licences licenses open source mit apache bsd ofl electron xterm lucide inter model-viewer highlight',
    desc: 'Open-source projects the app is built on, with their licences. Click one to open its website.', descShow: true });
  // Troubleshooting
  row('trouble', 'Debug report', () => cBtn('Copy report', copyReport), { desc: 'Copies technical details to the clipboard, to paste when something goes wrong.', keys: 'bug error log' });
  row('trouble', 'Screenshot', () => cBtn('Save screenshot', async () => { try { status('Screenshot saved: ' + await window.api.saveScreenshot()); } catch (e) { problem('Could not save the screenshot', e.message); } }), { desc: 'Saves a picture of the app window.', keys: 'capture' });
  row('trouble', 'Reset all settings', () => cBtn('Reset…', async () => {
    if (!await confirmBox('Reset all settings?', 'This puts every setting back to how it was at the start: theme, sizes, permissions and backup. Your projects, boards, pages, files and approved programs are not touched.', 'Reset', true)) return;
    await window.api.saveSettings({ theme: 'midnight', programs: state.settings.programs || [] }); location.reload();
  }, 'danger'), { desc: 'Puts every setting back to its starting value. Your work is not touched.', critical: true, keys: 'default restore' });
  return R;
}

// ----- Storage (stage 10e): every folder the app keeps things in, its size beside its name, Open, and Move where it can -----
function storageBlock() {
  const box = el('div', 'storelist'); box.append(el('div', 'sdesc', 'Counting…'));
  window.api.storageList().then((list) => {
    box.replaceChildren();
    for (const f of list || []) {
      const r = el('div', 'storerow'), info = el('div', 'storeinfo'), name = el('div', 'storename');
      name.append(el('b', '', f.name)); if (f.exists) name.append(el('span', 'permtag', (f.cut ? 'at least ' : '') + sizeText(f.bytes)));
      info.append(name, el('div', 'ssub', f.path || (f.id === 'backups' ? 'No backup folder chosen yet' : '')));
      const acts = el('div', 'sctl');
      if (f.exists) acts.append(cBtn('Open', () => window.api.storageOpen(f.id).then((e) => { if (e) hint(e); })));
      else if (f.id !== 'backups') acts.append(el('span', 'ssub', 'Not made yet'));
      if (f.id === 'workspace') acts.append(cBtn('Move…', () => changeWorkspace('move')));
      if (f.id === 'backups') acts.append(cBtn(f.path ? 'Change…' : 'Choose…', chooseBackupFolder));
      r.append(info, acts); box.append(r);
    }
  }).catch(() => box.replaceChildren(el('div', 'sdesc', 'The folders could not be read.')));
  return box;
}
// ----- About (stage 10e): what the app is made with. Their licences ask for the credit to travel with the app -----
const CREDITS = [['Electron', 'The app\'s window, files and menus', 'MIT', 'https://www.electronjs.org'], ['node-pty', 'Real terminals for agents', 'MIT', 'https://github.com/microsoft/node-pty'],
  ['xterm.js', 'Shows the terminals', 'MIT', 'https://xtermjs.org'], ['highlight.js', 'Colours code', 'BSD-3-Clause', 'https://highlightjs.org'],
  ['model-viewer', '3D models (with three.js, MIT, and lit, BSD-3-Clause)', 'Apache-2.0', 'https://modelviewer.dev'], ['Inter', 'The interface font', 'SIL Open Font License 1.1', 'https://rsms.me/inter/'], ['Young Serif', 'The launch page greeting', 'SIL Open Font License 1.1', 'https://github.com/noirblancrouge/YoungSerif'],
  ['Lucide', 'The icons', 'ISC and MIT', 'https://lucide.dev'], ['jsdiff', 'Comparing page versions', 'BSD-3-Clause', 'https://github.com/kpdecker/jsdiff'],
  ['Unicode CLDR', 'Country and region names', 'Unicode-3.0', 'https://cldr.unicode.org']];   // keep in step with docs/internals.md, "Outside projects"
function creditsBlock() {
  const box = el('div', 'storelist');
  for (const [name, what, lic, url] of CREDITS) {
    const r = el('button', 'storerow credit'); r.type = 'button'; r.title = 'Open ' + url;
    const info = el('div', 'storeinfo'), n = el('div', 'storename'); n.append(el('b', '', name), el('span', 'permtag', lic));
    info.append(n, el('div', 'ssub', what)); r.append(info, iconEl('external-link', 14)); r.addEventListener('click', () => window.api.openUrl(url)); box.append(r);
  }
  return box;
}
// an add-on's "…" (stage 10e): its folder, and Uninstall, for add-ons from the Add-ons folder (built-in ones have neither)
function addonMore(p) {
  const b = el('button', 'iconbtn'); b.type = 'button'; b.innerHTML = icon('ellipsis', 16); b.title = 'More for ' + p.label.name; b.setAttribute('aria-label', 'More for ' + p.label.name);
  b.addEventListener('click', (e) => { e.stopPropagation(); const r = b.getBoundingClientRect(); showCtx(Math.round(r.right - 200), Math.round(r.bottom + 4), [['Show in folder', () => window.api.addonsOpen()], ['Uninstall…', () => uninstallAddon(p), true]]); });
  return b;
}
// ----- an agent's own page (stage 10e, the maintainer 2026-11-16: a list that grows with the roster, each agent opening its own page,
// as Windows 11 does for installed apps): its program, sign-in, what is only its own, its trust levels -----
function agentPage(main) {
  const a = AGENTS.find((x) => x.id === setAgent); if (!a) { setAgent = ''; return false; }
  const crumb = el('div', 'crumb'), back = cBtn('Agents', () => { setAgent = ''; renderSettings(); }); back.className = 'crumbback';
  crumb.append(back, el('span', 'crumbsep', '›'), el('b', '', a.name)); main.append(crumb);
  const card = (title, ...rows) => { main.append(el('div', 'setgroup', title)); const c = el('div', 'scard'); rows.forEach((r) => c.append(r)); main.append(c); };
  const line = (label, desc, ctl) => { const w = el('div', 'srow'), top = el('div', 'stop'), lab = el('div', 'slabel'); lab.append(el('span', 'sname', label)); top.append(lab); if (ctl) { const c = el('div', 'sctl'); c.append(ctl); top.append(c); c.querySelectorAll('input, select').forEach((x) => { if (!x.getAttribute('aria-label')) x.setAttribute('aria-label', label); }); } w.append(top); if (desc) w.append(el('div', 'sdesc', desc)); return w; };
  const prog = el('div', 'srow wide'); prog.append(agentProgramsBlock(a.id));
  const sign = el('span', 'permtag', a.noSignIn ? 'No sign-in needed' : a.signedIn ? 'Checking…' : 'Not checked');
  if (a.signedIn && !a.noSignIn) window.api.agentSignedIn(a.id).then((v) => { sign.textContent = v === true ? 'Signed in' : v === false ? 'Sign-in needed' : 'Not known'; sign.classList.toggle('yes', v === true); sign.classList.toggle('no', v === false); }).catch(() => { sign.textContent = 'Not known'; });
  card('Program', prog, line('Signed in', a.noSignIn ? '' : a.signedIn ? 'If it says “Sign-in needed”, start it once from New session and sign in in its terminal.' : 'This agent has no way for the app to check; it asks you itself when it needs you to sign in.', sign));
  const off = state.settings.planLimitsOff || {}, all = state.settings.planLimits !== false;
  const sw = cToggle(() => all && !off[a.id], (v) => { setVal('planLimitsOff', { ...off, [a.id]: !v }, () => { setTimeout(syncAgentRules, 1000); setTimeout(usagePoll, 1500); }); });
  if (!all) sw.disabled = true;
  card('Only for ' + a.name, line(a.id === 'claude' ? 'Read its status line' : 'Read its plan limits',
    (a.id === 'claude' ? 'Claude Code tells the app its plan limits and how full its conversation is through its status line, which adds one line under its prompt. Off: the app adds no status line and shows no limits for it.' : `Shows ${a.name}'s plan limits under its terminal and in Usage. Off: they are not read or shown.`) + (all ? '' : ' Switched off for every agent under General.'), sw));
  const levels = TRUST.filter((x) => x.id !== 'bypass' && TRUST_FLAGS[a.id] && x.id in TRUST_FLAGS[a.id]).map((x) => x.name);
  card('Trust levels', line('It can start at', (levels.length ? levels.join(', ') : 'Its own default only') + '. A level it lacks uses the nearest safer one.' + (TRUST_FLAGS[a.id] && 'bypass' in TRUST_FLAGS[a.id] ? ' Full bypass only from New session, one session at a time.' : ''), null));
  if (a.about) main.append(el('p', 'sintro', a.about));
  return true;
}

// ----- drawing the panel -----
function drawRow(r) {
  if (r.strip) { const s = el('div', 'sstrip'); s.innerHTML = icon('triangle-alert', 16); const t = el('span'); t.append(el('b', '', r.label + ': '), r.desc || ''); s.append(t, r.build()); return s; }   // Restart needed, as an amber strip (stage 10e)
  const w = el('div', 'srow' + (r.critical ? ' crit' : '') + (r.wide ? ' wide' : '') + (r.note ? ' note' : '') + (r.child ? ' child' : '') + (r.off ? ' off' : ''));   // child: indented under the row above; off: greyed while its parent is off
  const top = el('div', 'stop'); const lab = el('div', 'slabel');
  if (!(r.wide && r.label === r.groupHead)) lab.append(el('span', 'sname', r.label));   // no name that only repeats its group's heading
  if (r.tag) lab.append(el('span', 'permtag', r.tag));
  if (r.critical) { const c = el('span', 'warnsym', WARN); c.title = 'Take care with this one'; lab.append(c); }
  // Settings' room (step 18c, the maintainer 2026-11-29): every setting shows its name and one short line; a longer explanation opens
  // under it with More (keyboard too), instead of a hover "i" or a paragraph. Ones to take care with keep theirs on show.
  const { short, long } = r.desc && !r.critical ? setLines(r) : { short: '', long: '' };
  const txt = el('div', 'stxt'); txt.append(lab);
  if (r.sub) { const s = el('div', 'ssub', r.sub); if (r.subTip) s.title = r.subTip; txt.append(s); }
  if (short) txt.append(el('div', 'ssum', short));
  let more = null;
  if (long) {
    const key = r.tab + '|' + r.label, open = setMoreOpen.has(key), b = el('button', 'smore', open ? 'Less' : 'More'); b.type = 'button'; b.setAttribute('aria-expanded', String(open));
    more = el('div', 'sdesc smoretext', long); more.hidden = !open; b.setAttribute('aria-label', (open ? 'Less about ' : 'More about ') + r.label);
    b.addEventListener('click', () => { const now = more.hidden; more.hidden = !now; b.textContent = now ? 'Less' : 'More'; b.setAttribute('aria-expanded', String(now)); b.setAttribute('aria-label', (now ? 'Less about ' : 'More about ') + r.label); if (now) setMoreOpen.add(key); else setMoreOpen.delete(key); });
    txt.append(b);
  }
  top.append(txt);
  if (r.plus) top.append(cBtn('+', addProgram, 'sq')), top.lastChild.title = 'Add a program', top.lastChild.setAttribute('aria-label', 'Add a program');
  else if (!r.wide && !r.note) {
    const c = el('div', 'sctl'); if (r.extra) c.append(r.extra); c.append(r.build()); top.append(c);
    // every control is named after its setting, so a screen reader says which one it is (step 18, the accessibility pass)
    c.querySelectorAll('input, select, textarea').forEach((x) => { if (!x.getAttribute('aria-label') && !x.labels?.length) x.setAttribute('aria-label', r.label); });
    c.querySelectorAll('.sseg').forEach((g) => { g.setAttribute('role', 'group'); g.setAttribute('aria-label', r.label); });
  }
  w.append(top);
  if (r.desc && r.critical) w.append(el('div', 'sdesc', r.desc));
  if (more) w.append(more);
  if (r.wide) w.append(r.build());
  return w;
}
function renderSettings() {
  const d = $('#setdlg'); const keepScroll = d.querySelector('.setmain') ? d.querySelector('.setmain').scrollTop : 0;
  d.replaceChildren();
  const head = el('div', 'sethead');   // the open tab's title, the search and × (Settings' room, step 18c)
  const q = el('input'); q.type = 'search'; q.placeholder = 'Search settings'; q.value = setQuery; q.className = 'setsearch'; q.setAttribute('aria-label', 'Search settings');
  q.addEventListener('input', () => { setQuery = q.value; const pos = q.selectionStart; renderSettings(); const n = $('#setdlg .setsearch'); n.focus(); n.setSelectionRange(pos, pos); });
  const x = el('button', 'iconbtn', '✕'); x.type = 'button'; x.title = 'Close'; x.setAttribute('aria-label', 'Close settings'); x.addEventListener('click', () => d.close());
  head.append(q, x);
  const put = (body, nav, main) => { const t = main.querySelector('.settitle'); head.prepend(t || el('h2', 'settitle', tabName[setTab] || 'Settings')); const right = el('div', 'setright'); right.append(head, main); body.append(nav, right); d.append(body); };
  const body = el('div', 'setbody'); const nav = el('nav', 'setnav'); nav.setAttribute('aria-label', 'Settings sections'); nav.append(el('h2', 'setnavtitle', 'Settings'));
  setTabs().forEach(([id, name, ic]) => { const b = el('button', !setQuery && id === setTab ? 'on' : ''); b.type = 'button'; b.innerHTML = ic ? icon(ic, 16) : ''; b.append(name); if (!setQuery && id === setTab) b.setAttribute('aria-current', 'page'); b.addEventListener('click', () => { setTab = id; setQuery = ''; setAgent = ''; renderSettings(); }); nav.append(b); });
  const main = el('div', 'setmain'); const all = settingRows();
  const terms = setQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const tabName = Object.fromEntries(setTabs());
  if (!tabName[setTab]) setTab = 'addons';   // a plugin's tab that went away while it was open
  let list = terms.length ? all.filter((r) => { const hay = (r.label + ' ' + (r.desc || '') + ' ' + (r.keys || '') + ' ' + tabName[r.tab]).toLowerCase(); return terms.every((t) => hay.includes(t)); }) : all.filter((r) => r.tab === setTab);
  if (terms.length) {   // best matches first (step 18: "sound" found Accounts, through "Freesound", before the Sound switches): a whole word in the name, then the name, then the rest; a tab moves up with its best row
    const score = (r) => { const name = r.label.toLowerCase(); return terms.reduce((s, t) => s + (new RegExp('\\b' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(name) ? 3 : name.includes(t) ? 2 : 0), 0); };
    const best = {}; list.forEach((r) => { best[r.tab] = Math.max(best[r.tab] || 0, score(r)); });
    const order = Object.keys(best).sort((a, b) => best[b] - best[a]);
    list = list.map((r, i) => [r, i]).sort((a, b) => order.indexOf(a[0].tab) - order.indexOf(b[0].tab) || score(b[0]) - score(a[0]) || a[1] - b[1]).map((x) => x[0]);
  }
  if (!terms.length) main.append(el('h3', 'settitle', tabName[setTab]));
  else main.append(el('h3', 'settitle', list.length ? list.length + (list.length === 1 ? ' setting found' : ' settings found') : 'Nothing matches “' + setQuery + '”'));
  if (!terms.length && setTab === 'pages') main.append(el('p', 'sintro', 'An agent can also set the look of a single page itself. When it does, that page ignores the text options below.'));
  if (!terms.length && setTab === 'context') main.append(el('p', 'sintro', 'The About me section is read by your agents. The rest of this tab is for web chats: Claude, ChatGPT or Gemini in your browser. They are not agents and cannot see your files, so you carry information to them and back yourself.'));
  if (!terms.length && setTab === 'agents' && setAgent && (main.querySelector('.settitle')?.remove(), agentPage(main))) { put(body, nav, main); tipEl = el('div', 'tip hidden'); tipEl.setAttribute('role', 'tooltip'); d.append(tipEl); return; }
  if (!terms.length && setTab === 'permissions') main.append(el('p', 'sintro', 'These are written into a rules file that every agent reads when it starts in a project. “Locked” ones are also enforced by this app. “Rule” ones are instructions agents follow, but this app cannot force them.'));
  if (!terms.length && setTab === 'addons') main.append(el('p', 'sintro', 'Parts of the app are built as plugins, so they can be switched off when you do not need them. Built-in ones come with the app; add-ons are extras you download.'));
  const ptab = PLUGIN_TABS.find((t) => t.id === setTab); if (!terms.length && ptab && ptab.intro) main.append(el('p', 'sintro', ptab.intro));
  // rows sit in cards, one per group (stage 10e, as Windows 11 Settings draws them); a group of add-ons folds
  let lastTab = '', card = null;
  const newCard = () => { card = el('div', 'scard' + (main.lastChild && main.lastChild.classList && main.lastChild.classList.contains('warn') ? ' care' : '')); main.append(card); };
  list.forEach((r) => {
    if (terms.length && r.tab !== lastTab) { main.append(el('div', 'setgroup', tabName[r.tab])); lastTab = r.tab; card = null; }
    if (!terms.length && r.groupHead) {
      if (r.fold) {
        const open = !addonFold.has(r.fold), b = el('button', 'setgroup sfold'); b.type = 'button'; b.setAttribute('aria-expanded', String(open));
        b.innerHTML = icon('chevron-down', 14); b.append(r.groupHead, el('small', '', String(r.foldCount || '')));
        b.addEventListener('click', () => { if (open) addonFold.add(r.fold); else addonFold.delete(r.fold); renderSettings(); }); main.append(b);
      } else main.append(el('div', 'setgroup' + (r.warnHead ? ' warn' : ''), (r.warnHead ? WARN + ' ' : '') + r.groupHead));
      card = null;
    }
    if (r.foldOnly) return;
    if (r.strip) { main.append(drawRow(r)); card = null; return; }
    if (!card) newCard();
    card.append(drawRow(r));
  });
  main.querySelectorAll('input.stoggle').forEach((c) => c.setAttribute('role', 'switch'));   // drawn as switches: every setting here takes effect at once (Microsoft's guidance)
  put(body, nav, main);
  tipEl = el('div', 'tip hidden'); tipEl.setAttribute('role', 'tooltip'); d.append(tipEl);
  main.scrollTop = keepScroll;
  if (setTab === 'addons' && !setQuery) refreshPluginBg();   // helper states; draws again only if one changed
}
function openSettings(tab) {
  const d = $('#setdlg'); if (tab) { setTab = tab; setQuery = ''; }
  renderSettings(); if (!d.open) d.show();
  // Safe start is read asynchronously by loadPlugins during launch. Reconcile the visible Add-ons page with the main
  // process when Settings opens, in case it was opened before the renderer finished that first read.
  try { window.api.listPlugins().then((r) => {
    if (!r || !d.open) return;
    const safe = !!r.safe, changed = pluginsSafe !== safe; pluginsSafe = safe;
    const hasSafeRow = [...d.querySelectorAll('.srow .sname')].some((x) => x.textContent === 'Safe start');
    if (changed || (setTab === 'addons' && hasSafeRow !== safe)) renderSettings();
  }).catch(() => {}); } catch { /* the preview has no background process */ }
}
$('#settingsBtn').addEventListener('click', () => { const d = $('#setdlg'); if (d.open) d.close(); else openSettings(); });
$('#setdlg').addEventListener('click', (e) => { if (e.target === $('#setdlg')) $('#setdlg').close(); });   // click the dim backdrop to close
$('#setdlg').addEventListener('close', hideTip);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#setdlg').open && !document.querySelector('dialog:modal')) { e.preventDefault(); $('#setdlg').close(); } }, true);
let restartReminded = '';
$('#setdlg').addEventListener('close', () => {   // Add-ons switched that only start or stop after a restart: say so once as Settings closes (the maintainer's note, stage 10e)
  if (pluginsSafe) return; const waiting = [...plugins.values()].filter(pluginWaiting), key = waiting.map((p) => p.label.id).sort().join(',');
  if (!waiting.length || key === restartReminded) return; restartReminded = key;
  hint(waiting.map((p) => p.label.name).join(', ') + ' only change' + (waiting.length === 1 ? 's' : '') + ' after the app restarts: Settings > Add-ons > Restart now, or restart later.');   // a quiet reminder, not a pop-up that stands in the way
});
try { window.api.addonsInfo().then((i) => { addonsFolder = (i && i.dir) || ''; }); window.api.workspaceInfo().then((i) => { wsRoot = (i && i.root) || ''; }); window.api.onBackupStatus(onBackupStatus); } catch (e) { /* preview without the app */ }

// ---------- Get add-ons (feature area, agreed with the maintainer 2026-11-17; main/addon-get.js) ----------
// The official add-ons, from the list that ships with the app: Install… downloads one, checks its fingerprint and puts it in
// the add-ons folder, where the review pop-up asks as for any add-on. While it downloads, a bar and Cancel.
const addonGets = new Map();   // id -> { got, total } while downloading
try { window.api.onAddonGetProgress((id, p) => { addonGets.set(id, { ...addonGets.get(id), ...p }); const bar = document.querySelector(`#setdlg .convprog[data-id="${CSS.escape(id)}"]`); if (bar) paintGetBar(bar, addonGets.get(id)); }); } catch { /* preview without the app */ }
// the app's progress bar (as Convert to MP4's, stage 10c): what it does and ×, a full-width bar, the percentage and size
const paintGetBar = (bar, p) => {
  const pc = p.total ? Math.min(100, Math.round(p.got / p.total * 100)) : 0;
  bar.querySelector('.cpbar i').style.width = pc + '%'; bar.setAttribute('aria-valuenow', String(pc));
  bar.querySelector('.cpnums').textContent = p.total ? `${pc}% · ${sizeMB(p.got)} of ${sizeMB(p.total)}` : sizeMB(p.got);
};
function getAddonsBlock() {
  const box = el('div', 'getlist'); box.append(el('div', 'sdesc', 'Reading the list…'));
  window.api.addonsOfficial().then((r) => {
    box.replaceChildren();
    const available = (r.addons || []).filter((a) => !a.installed);
    if (!available.length) { removeGetAddonsRow(box); refreshReleaseNotices(); return; }
    if (r.standIn) box.append(el('p', 'tnote warnline', 'Test list: this copy of the app uses a stand-in list of add-ons, not the published one.'));
    for (const a of available) {
      const item = el('div', 'getitem'), ic = el('span', 'getic'); ic.innerHTML = icon(a.icon, 20);
      const body = el('div', 'getbody'), head = el('div', 'gethead');
      // its size on the tile, what comes later behind the "i" (a regression test)
      const info = el('button', 'sinfo', 'i'); info.type = 'button'; info.dataset.tip = `${a.sizeNote ? a.sizeNote + ' ' : ''}The app checks the download's fingerprint, then the review shows what it is before anything runs.`; info.setAttribute('aria-label', `About ${a.name}: ${info.dataset.tip}`);
      info.addEventListener('mouseenter', () => showTip(info)); info.addEventListener('focus', () => showTip(info)); info.addEventListener('mouseleave', hideTip); info.addEventListener('blur', hideTip);
      head.append(el('b', '', a.name), el('span', 'permtag', a.tier === 'power' ? 'Power add-on' : 'Content add-on'), ...a.tags.map((t) => el('span', 'permtag yes', t)), el('span', 'sval', a.size < 1048576 ? '<1 MB' : sizeMB(a.size)), info);
      body.append(head, el('div', 'sdesc', a.description));
      const act = el('div', 'getact'), going = addonGets.has(a.id) || a.busy;
      const waiting = addonsWaiting.some((w) => w.id === a.id);
      if (going) {
        const bar = el('div', 'convprog'), top = el('div', 'cprow'), stop = el('button', 'ib'), line = el('div', 'cpbar'); bar.dataset.id = a.id;
        stop.type = 'button'; stop.innerHTML = icon('x', 14); stop.title = 'Stop downloading'; stop.setAttribute('aria-label', 'Stop downloading'); stop.addEventListener('click', () => window.api.addonGetCancel(a.id));
        top.append(el('span', '', `Downloading ${a.name}…`), stop); line.append(el('i'));
        bar.append(top, line, el('div', 'cprow cpnums')); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', `Downloading ${a.name}`);
        body.append(bar); paintGetBar(bar, addonGets.get(a.id) || { got: 0, total: a.size });
      } else if (waiting) act.append(cBtn('Review…', () => { const w = addonsWaiting.find((x) => x.id === a.id); if (w) reviewAddon(w); }, 'primary'));
      else act.append(cBtn('Install…', () => getAddon(a), 'primary'));
      item.append(ic, body, act); box.append(item);
    }
    for (const c of r.coming || []) {
      const item = el('div', 'getitem soon'), ic = el('span', 'getic'); ic.innerHTML = icon(c.icon || 'plug', 20);
      const body = el('div', 'getbody'), head = el('div', 'gethead'); head.append(el('b', '', c.name), el('span', 'permtag', 'Coming later'));
      body.append(head, el('div', 'sdesc', c.note || '')); item.append(ic, body); box.append(item);
    }
    refreshReleaseNotices();
  }).catch((err) => { box.replaceChildren(el('div', 'sdesc', 'The list could not be read: ' + err.message)); });
  return box;
}
function removeGetAddonsRow(box) {
  const row = box.closest('.srow'), card = row && row.parentElement;
  if (!row || !card) return;
  row.remove();
  if (!card.children.length) {
    const heading = card.previousElementSibling;
    card.remove();
    if (heading && heading.classList.contains('setgroup') && heading.textContent.trim() === 'Get add-ons') heading.remove();
  }
}
function addonUpdatesBlock() {
  const box = el('div', 'addonupdates'); box.append(el('div', 'sdesc', 'Checking official add-ons…'));
  window.api.addonsOfficial().then((r) => {
    const updates = (r.addons || []).filter((a) => a.installed && a.version && a.installed !== a.version);
    box.replaceChildren();
    if (!updates.length) {
      const row = box.closest('.srow'), card = row && row.parentElement;
      if (row) row.remove();
      if (card && !card.children.length) { const heading = card.previousElementSibling; card.remove(); if (heading && heading.classList.contains('setgroup') && heading.textContent.trim() === 'Updates') heading.remove(); }
      return box;
    }
    const top = el('div', 'addonup-top'); top.append(el('span', 'sdesc', `${updates.length} official add-on${updates.length === 1 ? '' : 's'} can be updated. Each change is reviewed before it runs.`), cBtn(`Update ${updates.length}`, () => updateOfficialAddons(updates), 'primary')); box.append(top);
    updates.forEach((a) => { const item = el('div', 'addonup-row'); item.append(el('span', '', a.name), el('span', 'sdesc', `${a.installed} → ${a.version}`), cBtn('Update…', () => getAddon(a))); box.append(item); });
    refreshReleaseNotices();
  }).catch((err) => box.replaceChildren(el('div', 'sdesc', 'Could not check official add-ons: ' + err.message)));
  return box;
}
async function updateOfficialAddons(list) {
  for (const a of list || []) await getAddon(a);
  refreshReleaseNotices();
}
async function getAddon(a) {
  addonGets.set(a.id, { got: 0, total: a.size || 0 }); if ($('#setdlg').open) renderSettings();
  let r = {}; try { r = (await window.api.addonGet(a.id)) || {}; } catch (err) { r = { error: err.message }; }
  addonGets.delete(a.id);
  if (r.cancelled) status(`${a.name}: download cancelled`);
  else if (r.error) problem(`${a.name} could not be downloaded`, r.error + '.\n\nNothing was installed.');
  else { status(`${a.name} downloaded and checked: review it to install`); await checkAddons(); }
  if ($('#setdlg').open && setTab === 'addons') renderSettings();
}

// ---------- updates (feature area) ----------
// Discovery is automatic only when enabled. A person starts an in-app download; a verified signed update installs on normal quit.
let updateView = null;
let updateStateSubscribed = false;
function updateBlock() {
  const w = el('div', 'updblock'), line = el('div', 'updline'), acts = el('div', 'updacts');
  let latest = null, current = { status: 'idle' };
  const startInstall = async () => {
    current = { status: 'checking', message: 'Checking the signed release…' }; paint();
    try { current = await window.api.updateInstall(); }
    catch (err) { current = { status: 'error', message: String(err && err.message || 'The update could not be started.') }; }
    try { latest = await window.api.updateCheck(false); } catch { /* keep the last release details */ }
    paint();
  };
  const releaseActions = () => {
    acts.append(cBtn("What's new", () => window.api.openUrl(latest.latest.url)));
    if (latest.installReady) acts.append(cBtn(current.status === 'error' ? 'Try again' : 'Install update', startInstall, 'primary'));
    else acts.append(cBtn('Download installer…', () => window.api.openUrl(latest.latest.url), 'primary'));
  };
  const paint = (s = latest, checking = false) => {
    latest = s || latest;
    line.replaceChildren(); acts.replaceChildren();
    const when = latest && latest.at ? whenAt(latest.at) : '';
    if (checking) line.append(el('span', '', 'Checking…'));
    else if (current.status === 'checking' || current.status === 'downloading') {
      line.append(el('span', '', current.message || 'Downloading update…'));
      if (current.status === 'downloading') line.append(el('span', 'updsub', `${Number(current.percent) || 0}% downloaded`));
    } else if (current.status === 'downloaded') line.append(el('b', '', current.message || 'The update is ready. It will install when you close Doughnut.'));
    else if (current.status === 'error' && latest && latest.newer) {
      line.append(el('span', '', current.message || 'The update could not be downloaded.'));
      releaseActions();
    } else if (current.status === 'error') line.append(el('span', '', current.message || 'The update could not be downloaded.'));
    else if (latest && latest.newer) {
      const b = el('b', '', `Version ${latest.latest.version} is available`); line.append(b, el('span', 'updsub', `You have ${latest.mine}.` + (latest.latest.date ? ' Released ' + dateText(latest.latest.date) + '.' : '')));
      releaseActions();
      if (!latest.installReady) line.append(el('span', 'updsub', latest.installMessage || 'In-app installation is unavailable for this build.'));
    } else if (latest && latest.error) line.append(el('span', '', 'Could not check: ' + latest.error + '.'), el('span', 'updsub', when ? 'Last tried ' + when + '.' : ''));
    else if (latest && latest.at) line.append(el('span', '', `You have the newest version (${latest.mine}).`), el('span', 'updsub', 'Last checked ' + when + '.'));
    else line.append(el('span', '', 'Not checked yet.'));
    const now = cBtn('Check now', async () => { if (!['downloaded', 'downloading', 'checking'].includes(current.status)) current = { status: 'idle' }; paint(null, true); try { paint(await window.api.updateCheck(true)); } catch { paint({ error: 'no answer' }); } });
    acts.append(now);
  };
  updateView = { root: w, paint, setState: (s) => { current = s || { status: 'idle' }; paint(); } };
  if (!updateStateSubscribed) {
    window.api.onUpdateState((s) => { if (updateView && updateView.root.isConnected) updateView.setState(s); });
    updateStateSubscribed = true;
  }
  window.api.updateState().then((s) => { if (updateView && updateView.root === w) updateView.setState(s); }).catch(() => {});
  window.api.updateCheck(false).then((s) => { if (updateView && updateView.root === w) paint(s); }).catch(() => paint(null));
  paint(null, true); w.append(line, acts); return w;
}
