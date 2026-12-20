// ---------- themes: the "theme" doorway ----------
// Themes come from plugins (plugins/themes-standard, plugins/themes-more) through d.themes.add(...), in one of two forms:
// - { id, name, desc, seed: { bg, text, accent, muted?, second?, ok?, warn?, bad?, dot? }, mode? } (since stage 10a): a few
//   colours; COLOUR.build (src/08a-colour.js) works out the rest and checks text contrast. mode follows the background if left out.
// - { id, name, mode, desc, vars } (the older form, still taken): every colour in THEME_NEEDS given by hand; the 12-step
//   scales are still added from them, and the given colours win.
// Midnight is added here by the app itself, so there is always a theme even if every theme plugin is off or broken.
// A theme may only set the colours below, and their values are checked, because they also go into the Settings preview's HTML.
const THEMES = {}, THEME_ORDER = [];   // id -> theme; ids in the order they were added (Settings groups them into Dark and Light)
const THEME_NEEDS = ['--field', '--bg', '--panel', '--card', '--raised', '--line', '--text', '--muted', '--scroll', '--accent', '--accent-ink', '--accent-dark', '--secondary',
  '--ok', '--warn', '--bad', '--dot', '--dotring', '--termbg', '--termfg', '--termsel'];
const THEME_EXTRA = ['--k-note', '--k-md', '--sel'];   // optional: the app's own value is used when a theme leaves them out
const THEME_SEED = ['bg', 'text', 'muted', 'accent', 'second', 'ok', 'warn', 'bad', 'dot'];
function addTheme(t, from) {
  const seeded = !!(t && t.seed), seed = seeded && typeof t.seed === 'object' ? t.seed : {}, vars = (t && !seeded && t.vars) || {};
  const given = seeded ? Object.values(seed) : Object.values(vars);
  const unsafe = given.filter((v) => typeof v !== 'string' || /["'<>;{}\\]|url\s*\(/i.test(v));
  const missing = seeded ? ['bg', 'text', 'accent'].filter((k) => typeof seed[k] !== 'string') : THEME_NEEDS.filter((k) => typeof vars[k] !== 'string');
  const unknown = seeded ? Object.keys(seed).filter((k) => !THEME_SEED.includes(k)) : Object.keys(vars).filter((k) => !THEME_NEEDS.includes(k) && !THEME_EXTRA.includes(k));
  let built = null, why = '';
  if (!missing.length && !unknown.length && !unsafe.length) { try { built = COLOUR.build(seeded ? seed : COLOUR.seedFromVars(vars), t.mode, t.plain === true); } catch (err) { why = err.message; } }
  const bad = !t || typeof t.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(t.id) ? 'it has no valid id (small letters, numbers and dashes)'
    : THEMES[t.id] ? `a theme with the id "${t.id}" already exists` : typeof t.name !== 'string' || !t.name.trim() ? 'it has no name'
      : (t.mode || !seeded) && !['dark', 'light'].includes(t.mode) ? 'its mode must be "dark" or "light"' : missing.length ? 'it is missing colours: ' + missing.join(', ')
        : unknown.length ? 'it sets colours the app does not know: ' + unknown.join(', ') : unsafe.length ? 'these colours are not plain colour values: ' + unsafe.join(', ') : why;
  if (bad) throw new Error(`theme "${(t && (t.name || t.id)) || '?'}" not added: ${bad}`);
  THEMES[t.id] = Object.freeze({ name: t.name.trim(), mode: built.mode, desc: String(t.desc || ''), vars: Object.freeze({ ...built.vars, ...vars }), seeded, plain: t.plain === true, from });
  THEME_ORDER.push(t.id); pluginAdded(from, 'theme', t.id);
}
// live: a theme plugin switches on and off at once. Switching off the theme in use puts you back on Midnight.
function removeThemes(pid, ids) {
  ids.forEach((id) => { if (THEMES[id] && THEMES[id].from === pid) { delete THEMES[id]; THEME_ORDER.splice(THEME_ORDER.indexOf(id), 1); } });
  if (!THEMES[state.settings.theme]) {
    state.settings.theme = 'midnight'; applyTheme('midnight');
    if (!SHOT && plugins.get(pid) && plugins.get(pid).running) { persistSettings(); status(`Your theme was part of ${plugins.get(pid).label.name}, so you are back on Midnight`); }
  }
}
DOORWAYS.theme = { prop: 'themes', make: (pid) => Object.freeze({ add: (t) => addTheme(t, pid) }), live: true, off: removeThemes };
addTheme({ id: 'midnight', name: 'Midnight', desc: 'Near-black, soft pink and lavender', seed: { bg: '#101216', text: '#e8e6ea', muted: '#8b8a93',
  accent: 'hsl(345 42% 85%)', second: 'hsl(265 35% 76%)', ok: '#7fc8a0', warn: '#e6b866', bad: '#e58a8a', dot: '#f2c94c' } }, 'app');
function termTheme() {
  const v = (THEMES[state.settings.theme] || THEMES.midnight).vars;
  return { background: v['--termbg'], foreground: v['--termfg'], cursor: v['--accent'], selectionBackground: v['--termsel'] };
}
let themeVarsSet = [];   // the colours the current theme set, so none linger when the next theme leaves one out
function applyTheme(id) {
  const t = THEMES[id] || THEMES.midnight, r = document.documentElement.style;
  themeVarsSet.forEach((k) => { if (!(k in t.vars)) r.removeProperty(k); });
  Object.entries(t.vars).forEach(([k, v]) => r.setProperty(k, v)); themeVarsSet = Object.keys(t.vars);
  r.setProperty('color-scheme', t.mode);
  document.documentElement.dataset.mode = t.mode;
  document.documentElement.toggleAttribute('data-plain', !!t.plain);   // High contrast: no gradients or patterns (stage 10a)   // for the few colours a light theme needs mixed differently (the crew's moving stripe, a regression test in Stone 2026-11-07)
  if (THEMES[id]) state.settings.themeBg = t.vars['--bg'];   // main/window.js (startBg) colours the window with it before the page has loaded (saved with the next settings save)
  try { agentState.sessions.forEach((s) => { if (s.term) s.term.setTheme(termTheme()); }); } catch { /* terminals not created yet */ }   // asleep tabs have no terminal
  // HTML pages' style kit is built from these colours (main/style-kit.js), so an open one is drawn again
  if (!SHOT) window.api.setKitTheme({ mode: t.mode, vars: t.vars }).then(() => { if (state.htmlId) reloadHtmlFrame(); }).catch(() => {});
}


async function copyReport() {
  try {
    const info = await window.api.getSystemInfo();
    const all = state.projects.map((p) => `${p.title} (${p.boards.length} boards, ${p.items} items)`).join('; ');
    const text = ['Doughnut Workspace debug report', JSON.stringify(info, null, 2), `Window: ${innerWidth}x${innerHeight}`,
      `Screen: ${state.pid ? 'project ' + state.pid + ' / board ' + state.bid : 'home'}, view: ${state.view}, tags: ${state.tags.join(', ') || 'none'}, search: "${state.query}"`,
      `Projects: ${all || 'none'}`, `Agent sessions: ${agentState.sessions.length}, detected: ${JSON.stringify(agentState.detected)}, terminal library: ${termLibState}`, `Errors (${errors.length}):`, ...errors,
      'Latest problems (debug/problems.log, UK time):', ...((await window.api.readProblems(30)) || [])].join('\n');
    const file = await window.api.saveReport(text); await navigator.clipboard.writeText(text);
    status('Report copied and saved to ' + file);
  } catch (err) { problem('Could not create the debug report', err.message); }
}

const brief = el('textarea'); brief.id = 'brief'; brief.rows = 6; brief.placeholder = 'e.g. Learning Blender and Godot, to make a small game. I like to see a picture of the result.';
let briefTimer;
brief.addEventListener('input', () => { clearTimeout(briefTimer); briefTimer = setTimeout(() => window.api.saveBrief(brief.value), 500); });

// ----- web chats: free chat sites in your browser. They are not agents and cannot see your files. -----
// They come from plugins through the "web-chat" doorway (the built-in plugins/web-chats adds Claude, ChatGPT and Gemini):
// d.webChats.add({ id, name, url }). The agent chooser, Settings > About you and the menu list whatever is added.
const WEB_CHATS = [];
function addWebChat(c, from) {
  if (!c || !/^[a-z0-9-]{1,30}$/.test(c.id || '')) throw new Error('a web chat needs an "id" (small letters, numbers and dashes)');
  if (WEB_CHATS.some((x) => x.id === c.id)) throw new Error(`a web chat called "${c.id}" is already in the list`);
  if (typeof c.name !== 'string' || !c.name.trim()) throw new Error(`the web chat "${c.id}" needs a "name"`);
  let u = null; try { u = new URL(c.url); } catch { /* checked below */ }
  if (!u || u.protocol !== 'https:') throw new Error(`the web chat "${c.id}" needs a web address starting with https://`);
  WEB_CHATS.push({ id: c.id, name: c.name.trim(), url: u.href, from }); pluginAdded(from, 'web-chat', c.id); webChatsChanged();
}
function removeWebChats(pid, ids) { ids.forEach((id) => { const i = WEB_CHATS.findIndex((x) => x.id === id && x.from === pid); if (i >= 0) WEB_CHATS.splice(i, 1); }); webChatsChanged(); }
DOORWAYS['web-chat'] = { prop: 'webChats', make: (pid) => Object.freeze({ add: (c) => addWebChat(c, pid) }), live: true, off: removeWebChats };
function webChatsChanged() { try { pushMenuState(); } catch { /* before startup */ } if ($('#setdlg').open) renderSettings(); }
const openWebChat = (id) => { const w = WEB_CHATS.find((x) => x.id === id); if (w) window.api.openUrl(w.url); };
async function copyPack() { try { await navigator.clipboard.writeText(buildPack()); status('Context pack copied. Paste it into your chat.'); } catch (e) { problemToast('Could not copy', e.message); } }
const sumBox = el('textarea'); sumBox.id = 'summary'; sumBox.rows = 5; sumBox.placeholder = 'Paste the summary from your chat here';
function saveSummaryNote() {
  const t = sumBox.value.trim(); if (!t) return hint('Paste a summary first', 'The box is still empty. I\'ve looked twice.'); if (!state.board) return;   // the button is greyed out then
  addItem({ type: 'note', text: t, tags: ['session'] }); sumBox.value = ''; status('Saved as a note tagged #session'); if ($('#setdlg').open) renderSettings();
}
async function saveSummaryPage() {
  const t = sumBox.value.trim(); if (!t) return hint('Paste a summary first', 'The box is still empty. I\'ve looked twice.'); if (!state.pid) return;   // the button is greyed out then
  const day = isoDay(), title = 'Session ' + day;
  const id = await window.api.createPage(state.pid, title, `# ${title}\n\n${t}\n`); sumBox.value = '';
  if ($('#setdlg').open) $('#setdlg').close();
  await refreshProjects(); await openPage(state.pid, id); status('Saved as a page');
}

function renderDrawer() {
  const d = $('#drawer'); d.replaceChildren();
  if (state.drawer) state.last = state.drawer;
  if (state.settings.drawer !== state.drawer) { state.settings.drawer = state.drawer; persistSettings(); }
  // a page's History opens in the page's own side panel, not as a right-hand column (a regression test); a board's History keeps the column
  const side = typeof histInSide === 'function' && histInSide();
  document.body.classList.toggle('drawer-open', !!state.drawer && !side);
  applyLayout();
  document.querySelectorAll('.topicons [data-drawer]').forEach((b) => b.classList.toggle('active', b.dataset.drawer === state.drawer));
  d.classList.remove('actdrawer');
  if (state.drawer === 'agent') renderAgent(d);
  else if (state.drawer === 'activity') renderActivity(d);
  else if (state.drawer === 'history') renderHistory(histHost());   // page history (15f-history.js)
  histLeft();   // leaving the history drawer: the page shows as it is now again
  if (typeof histPressed === 'function') histPressed();
  if (state.pageId && typeof pageSideShow === 'function') pageSideShow(); else if (state.htmlId && typeof cmtSide === 'function') cmtSide();
}
document.querySelectorAll('.topicons [data-drawer]').forEach((b) => b.addEventListener('click', () => { state.drawer = state.drawer === b.dataset.drawer ? null : b.dataset.drawer; renderDrawer(); }));

// ---------- your own themes (stage 10f, the maintainer 2026-11-16) ----------
// Three colours (background, accent, second colour); light or dark follows the background, and the colour builder makes the
// rest (text, borders, cards, the good / caution / alert colours, the terminal, the file colours). Kept in settings
// (myThemes), shared as a .doughnut-theme.json file (never ".theme", which Windows takes for a desktop theme).
const myThemeSeed = (m) => ({ bg: m.bg, text: COLOUR.modeOf(m.bg) === 'dark' ? '#ecebef' : '#202228', accent: m.accent, second: m.second });
const myThemeId = (name) => 'my-' + (String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'theme');
function loadMyThemes() {
  (state.settings.myThemes || []).forEach((m) => { if (THEMES[m.id]) return; try { addTheme({ id: m.id, name: m.name, desc: 'Made by you', seed: myThemeSeed(m) }, 'mine'); } catch (err) { errors.push('Your theme ' + m.name + ': ' + err.message); } });
}
function dropMyTheme(id) { if (!THEMES[id] || THEMES[id].from !== 'mine') return; delete THEMES[id]; THEME_ORDER.splice(THEME_ORDER.indexOf(id), 1); }
function saveMyTheme(m, oldId) {   // adds or replaces one, and puts it on
  const list = (state.settings.myThemes || []).filter((x) => x.id !== oldId && x.id !== m.id);
  if (oldId) dropMyTheme(oldId); dropMyTheme(m.id);
  addTheme({ id: m.id, name: m.name, desc: 'Made by you', seed: myThemeSeed(m) }, 'mine');
  state.settings.myThemes = [...list, m]; state.settings.theme = m.id; applyTheme(m.id); persistSettings();
}
async function deleteMyTheme(id) {
  const m = (state.settings.myThemes || []).find((x) => x.id === id); if (!m) return;
  if (!(await confirmOnTop('Delete ' + m.name + '?', 'Your theme is removed from this app. A copy you shared as a file is not affected.', 'Delete', true))) return;
  state.settings.myThemes = state.settings.myThemes.filter((x) => x.id !== id); dropMyTheme(id);
  if (state.settings.theme === id) { state.settings.theme = 'midnight'; applyTheme('midnight'); }
  persistSettings(); if (typeof renderSettings === 'function') renderSettings(); status(m.name + ' deleted');
}
const shareMyTheme = async (m) => { const r = await window.api.themeExport({ app: 'Doughnut Workspace', kind: 'theme', name: m.name, bg: m.bg, accent: m.accent, second: m.second }); if (r) status('Saved ' + r); };
async function importMyTheme() {
  const r = await window.api.themeImport(); if (!r) return;
  if (r.error) { problemToast('Could not add the theme', r.error); return; }
  let name = r.name, n = 2; while ((state.settings.myThemes || []).some((x) => x.id === myThemeId(name)) || (THEMES[myThemeId(name)] && THEMES[myThemeId(name)].from !== 'mine')) name = r.name + ' ' + n++;
  try { saveMyTheme({ id: myThemeId(name), name, bg: r.bg, accent: r.accent, second: r.second }); } catch (err) { problemToast('Could not add the theme', err.message); return; }
  if (typeof renderSettings === 'function') renderSettings(); status(name + ' added and in use');
}
// How far apart two colours look (OKLCH distance): the accent and second colour should be easy to tell apart
const colourGap = (a, b) => { const x = COLOUR.toOk(COLOUR.parse(a)), y = COLOUR.toOk(COLOUR.parse(b)); return Math.sqrt((x.L - y.L) ** 2 + x.C ** 2 + y.C ** 2 - 2 * x.C * y.C * Math.cos((x.H - y.H) * Math.PI / 180)); };
const icon2 = (n) => { const s = el('span', 'tmarrow'); s.innerHTML = icon(n, 13); return s; };
function openThemeMaker(editId) {
  const had = editId && (state.settings.myThemes || []).find((x) => x.id === editId);
  const m = had ? { ...had } : { name: '', bg: '#1c1416', accent: '#ff9e6d', second: '#c9a0ff' };
  const d = $('#dlg'); if (d.open) d.close(); d.replaceChildren(); d.style.width = 'min(860px, 96vw)'; d.classList.add('maker');
  const off = () => { if (d.open) return; d.classList.remove('maker'); d.style.width = ''; d.removeEventListener('close', off); }; d.addEventListener('close', off);
  const f = el('form', 'tmaker'); f.method = 'dialog';
  const side = el('div', 'tmside'), head = el('div', 'helphead'), x = el('button', 'iconbtn tclose'); x.type = 'submit'; x.innerHTML = icon('x', 18); x.title = 'Close'; x.setAttribute('aria-label', 'Close');
  head.append(el('h2', '', had ? 'Edit ' + had.name : 'Make a theme'), x);
  const nameL = el('label', 'tmname', 'Name'), name = el('input'); name.value = m.name; name.placeholder = 'e.g. Sunset Glaze'; name.maxLength = 40; nameL.append(name);
  const pick = (key, label, line) => { const l = el('label', 'tmpick'), i = el('input'); i.type = 'color'; i.value = m[key]; const t = el('span'); t.append(el('b', '', label), el('span', 'tmline', line)); l.append(i, t); i.addEventListener('input', () => { m[key] = i.value; paint(); }); return [l, t]; };
  const [bgL, bgT] = pick('bg', 'Background', ''), [acL] = pick('accent', 'Accent', 'Buttons, links, what is selected'), [seL] = pick('second', 'Second colour', 'Tags, callouts, a second highlight');
  const checks = el('div', 'tmchecks'), adjusted = el('div', 'tmadj'), acts = el('div', 'tmacts');
  const save = el('button', 'primary', 'Save and use it'); save.type = 'button';
  const share = el('button', '', 'Share…'); share.type = 'button'; share.title = 'Save it as a file to give someone (they add it in Settings > Appearance)';
  const cancel = el('button', '', 'Cancel'); cancel.type = 'button'; cancel.addEventListener('click', () => d.close());
  const row2 = el('div', 'tmrow'); row2.append(share, cancel); acts.append(save, row2);
  side.append(head, nameL, bgL, acL, seL, checks, adjusted, acts);
  // the preview: a small copy of the app in the theme being made
  const pv = el('div', 'tmprev');
  pv.innerHTML = `<div class="tmp-top"><img src="build/icon.png" alt=""><b>Workspace</b><span class="tmp-dim">/ Doughnut Room</span><span class="sp"></span><span class="tmp-btn">+ Add</span></div>
    <div class="tmp-body"><div class="tmp-left"><div class="on">Shot list</div><div>Lighting notes</div><div>Glaze tests</div><div class="tmp-dim">assets</div></div>
    <div class="tmp-main"><div class="tmp-cards"><div class="tmp-card"><span class="tmp-pic"></span><span class="tmp-tag">#glaze</span><span class="tmp-dim">2 hours ago</span></div><div class="tmp-card"><b>blender.org</b><span class="tmp-dim">www.blender.org</span></div><div class="tmp-card"><span>Glaze should drip, not pour</span><span class="tmp-tag">#drip</span></div></div>
    <div class="tmp-call">Second colour: a callout on a page.</div><div class="tmp-pills"><span class="ok">Approved</span><span class="warn">Waiting</span><span class="bad">Can't use</span></div>
    <div class="tmp-term">PS&gt; claude<br><span class="tmp-a">●</span> Reading the brief…</div></div></div><div class="tmp-status">Saved · 2 agents working</div>`;
  const pvWrap = el('div', 'tmpwrap'); pvWrap.append(el('div', 'tmcap', 'Preview'), pv);
  f.append(side, pvWrap); d.append(f);
  const chk = (ok, title, text) => { const r = el('div', 'tmchk ' + (ok ? 'ok' : 'warn')); r.innerHTML = icon(ok ? 'circle-check' : 'triangle-alert', 15); const s = el('span'); s.append(el('b', '', title), ' ' + text); r.append(s); return r; };
  function paint() {
    let v = {}; try { v = COLOUR.build(myThemeSeed(m)).vars; } catch { /* a colour mid-change */ }
    Object.entries(v).forEach(([k, val]) => pv.style.setProperty(k, val));
    const dark = COLOUR.modeOf(m.bg) === 'dark', ratio = COLOUR.wcag(COLOUR.parse(m.accent), COLOUR.parse(m.bg)), gap = colourGap(m.accent, m.second);
    bgT.querySelector('.tmline').textContent = (dark ? 'Dark' : 'Light') + ': the app follows it';
    // say what the app changed, and why (a regression test)
    const sw = (c) => { const s = el('span', 'tmsw'); s.style.background = c; s.title = c; return s; };
    const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
    const adj = [];
    if (v['--accent-ink'] && !same(v['--accent-ink'], m.accent)) adj.push(['Accent as text', m.accent, v['--accent-ink'], `made ${dark ? 'lighter' : 'darker'} so links and labels can be read`]);
    if (v['--secondary'] && !same(v['--secondary'], m.second)) adj.push(['Second colour as text', m.second, v['--secondary'], `made ${dark ? 'lighter' : 'darker'} so tags can be read`]);
    adjusted.replaceChildren();
    if (adj.length) {
      adjusted.append(el('div', 'tmadjhead', 'Adjusted for you'));
      adj.forEach(([what, from, to, why]) => { const r = el('div', 'tmadjrow'); const t = el('span'); t.append(el('b', '', what + ': '), why + '.'); r.append(sw(from), icon2('arrow-right'), sw(to), t); adjusted.append(r); });
      adjusted.append(el('div', 'tmadjnote', 'The background and the accent on buttons stay exactly as you picked them.'));
    }
    checks.replaceChildren(chk(true, 'Text:', `always readable: the app picks a ${dark ? 'light' : 'dark'} shade to suit the background.`),
      chk(ratio >= 3, `Accent ${ratio.toFixed(1)} to 1`, ratio >= 3 ? 'on the background: buttons and outlines stand out.' : `is faint on this background (3 to 1 is the bar for buttons and outlines). Try a ${dark ? 'lighter' : 'darker'} accent.`),
      chk(gap >= 0.12, 'Accent and second colour', gap >= 0.12 ? 'are easy to tell apart.' : 'look alike: pick a second colour further away.'));
  }
  const ready = () => { const n = name.value.trim(); if (!n) { name.focus(); hint('Give your theme a name first'); return null; } const id = had && had.name === n ? had.id : myThemeId(n); if (THEMES[id] && THEMES[id].from !== 'mine') { name.focus(); hint('A built-in theme has that name: pick another'); return null; } if (!had && (state.settings.myThemes || []).some((x) => x.id === id)) { name.focus(); hint('You already have a theme with that name'); return null; } return { id, name: n, bg: m.bg, accent: m.accent, second: m.second }; };
  save.addEventListener('click', () => { const t = ready(); if (!t) return; try { saveMyTheme(t, had && had.id); } catch (err) { problemToast('Could not save the theme', err.message); return; } d.close(); if (typeof renderSettings === 'function' && $('#setdlg') && $('#setdlg').open) renderSettings(); status(t.name + ' saved and in use'); });
  share.addEventListener('click', () => { const t = ready(); if (t) shareMyTheme(t); });
  paint(); d.showModal(); name.focus();
}
