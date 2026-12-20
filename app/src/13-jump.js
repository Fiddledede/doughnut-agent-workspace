// ---------- Jump to (Ctrl+K) ----------
// Stage 10f: recent places first, then results grouped (projects, boards and pages, actions, Settings), each with its icon and,
// for actions, its shortcut; ">" looks at actions only (as VS Code's command box). Recent places are kept in settings.
const JUMP_ACTIONS = () => [
  ['New project…', 'plus', 'Ctrl+N', () => newProject()],
  ...(state.pid ? [['New board…', 'layout-dashboard', 'Ctrl+Shift+N', () => newBoard()], ['New page…', 'file-text', '', () => newPage()]] : []),
  ['New agent session…', 'bot', '', () => openChooser()],
  ['Home', 'house', 'Ctrl+Shift+H', () => goHome()],
  ['Browse the Catalogue', 'library', '', () => openTool('sec:catalogue:')],
  ['Files and Tools', 'panel-left', 'Ctrl+Shift+B', () => menuAction('toggle-left')],
  ['Agents', 'bot', 'Ctrl+1', () => menuAction('drawer:agent')],
  ['Activity log', 'activity', 'Ctrl+4', () => menuAction('drawer:activity')],
  ['Settings', 'settings', 'Ctrl+,', () => openSettings()],
  ['What you can ask for', 'lightbulb', '', () => helpAsk()],
  ['Keyboard shortcuts', 'keyboard', '', () => helpKeys()]
];
function placeKey() { return [state.pid || '', state.bid || '', state.pageId || '', state.htmlId || ''].join('/'); }
function rememberPlace() {   // called when the view changes: the last eight places, newest first
  if (!state.pid) return;
  const k = placeKey(), r = (state.settings.recentPlaces || []).filter((x) => x !== k);
  r.unshift(k); state.settings.recentPlaces = r.slice(0, 8); persistSettings();
}
function placeEntry(k) {
  const [pid, bid, pageId, htmlId] = k.split('/'), p = state.projects.find((x) => x.id === pid);
  if (!p || p.archived) return null;
  if (htmlId) { const h = (p.htmlPages || []).find((x) => x.id === htmlId); return h && { label: p.title + '  /  ' + h.title, sub: 'HTML page', icon: 'code-xml', go: () => openHtmlPage(pid, htmlId) }; }
  if (pageId) { const g = (p.pages || []).find((x) => x.id === pageId); return g && { label: p.title + '  /  ' + g.title, sub: 'Page', icon: 'file-text', go: () => openPage(pid, pageId) }; }
  if (bid) { const b = p.boards.find((x) => x.id === bid); return b && { label: p.title + '  /  ' + b.title, sub: 'Board', icon: 'layout-dashboard', go: () => openProject(pid, bid) }; }
  return { label: p.title, sub: 'Project', icon: 'briefcase', go: () => openProject(pid) };
}
// ----- the "meaning-search" doorway (feature area): an add-on (Local AI) finds things by what they mean -----
//   d.meaning.provide({ name, ready: () => bool, search: async (text, { skip }) => [hit] })
// A hit is as searchWords gives (pid, ptitle, kind, id, title, card, line, text), kind also 'picture', with a score. skip:
// "kind|pid|id|card" keys already found by their words, so Jump to never lists a thing twice. One provider at a time.
const MEANING = { provider: null };
DOORWAYS['meaning-search'] = { prop: 'meaning', live: true,
  off: (pid) => { if (MEANING.provider && MEANING.provider.pid === pid) MEANING.provider = null; },
  make: (pid) => Object.freeze({ provide(p) {
    if (!p || typeof p.search !== 'function' || typeof p.ready !== 'function') throw new Error('a meaning search needs ready and search functions');
    MEANING.provider = { pid, name: String(p.name || 'Search by meaning'), ready: p.ready, search: p.search }; pluginAdded(pid, 'meaning-search', String(p.name || 'Search by meaning'));
  } }) };
function openJump() {
  const d = $('#dlg'); if (d.open) return;
  d.replaceChildren(); d.style.width = ''; d.classList.add('jump');
  // a pop-up closed just before still sends its close a moment later; only a close of this one takes the look away
  const off = () => { if (d.open) return; d.classList.remove('jump'); d.removeEventListener('close', off); }; d.addEventListener('close', off);
  const bar = el('div', 'jq'), q = el('input'); bar.innerHTML = icon('search', 16);
  q.placeholder = 'Jump to a project, board, page or action, or find words inside them…'; q.setAttribute('aria-label', 'Jump to'); q.autocomplete = 'off'; bar.append(q);
  const list = el('div', 'jlist'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Results');
  // "All · Words · Meaning" (stage 5b): only when search by meaning is there and something is typed
  const fbar = el('div', 'jfilter'), seg = el('span', 'sseg'); fbar.hidden = true; fbar.append(el('span', 'jfl', 'Show'), seg);
  for (const [v, t] of [['all', 'All'], ['words', 'Words'], ['meaning', 'Meaning']]) {
    const b = el('button', '', t); b.type = 'button'; b.dataset.show = v; b.setAttribute('aria-pressed', String(v === 'all'));
    b.addEventListener('click', () => { show = v; sel = 0; draw(); q.focus(); }); seg.append(b);
  }
  const foot = el('div', 'jfoot'); foot.innerHTML = '<span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span><span class="sp"></span><span>Type &gt; for actions only</span>';
  d.append(bar, fbar, list, foot);
  const places = [], actions = JUMP_ACTIONS().map(([label, ic, keys, go]) => ({ label, sub: keys, keys, icon: ic, go, group: 'Actions' }));
  [...state.projects].filter((p) => !p.archived).sort((a, b) => b.edited - a.edited).forEach((p) => {
    places.push({ label: p.title, sub: p.category || 'General', icon: 'briefcase', go: () => openProject(p.id), group: 'Projects' });
    p.boards.forEach((b) => places.push({ label: p.title + '  /  ' + b.title, sub: 'Board', icon: 'layout-dashboard', go: () => openProject(p.id, b.id), group: 'Boards and pages' }));
    (p.pages || []).forEach((pg) => places.push({ label: p.title + '  /  ' + pg.title, sub: 'Page', icon: 'file-text', go: () => openPage(p.id, pg.id), group: 'Boards and pages' }));
    (p.htmlPages || []).forEach((pg) => places.push({ label: p.title + '  /  ' + pg.title, sub: 'HTML page', icon: 'code-xml', go: () => openHtmlPage(p.id, pg.id), group: 'Boards and pages' }));
  });
  const tabs = typeof setTabs === 'function' ? setTabs() : [];
  const settings = tabs.map(([id, name, ic]) => ({ label: 'Settings: ' + name, sub: '', icon: ic, go: () => openSettings(id), group: 'Settings' }));
  // every setting by name, its words and its explanation (step 18c's walkthrough: "theme" found nothing); opens its tab at its row
  const seen = new Set(), tabOf = Object.fromEntries(tabs.map(([id, name, ic]) => [id, { name, ic }]));
  if (typeof settingRows === 'function') for (const r of settingRows()) {
    if (r.foldOnly || r.strip || !tabOf[r.tab] || seen.has(r.tab + r.label)) continue; seen.add(r.tab + r.label);
    settings.push({ label: r.label, sub: 'Settings > ' + tabOf[r.tab].name, icon: tabOf[r.tab].ic, find: (r.keys || '') + ' ' + (r.desc || ''), group: 'Settings',
      go: () => { setQuery = ''; openSettings(r.tab); const n = [...document.querySelectorAll('#setdlg .sname')].find((x) => x.textContent === r.label); if (n) n.closest('.srow').scrollIntoView({ block: 'center' }); } });
  }
  const recent = (state.settings.recentPlaces || []).filter((k) => k !== placeKey()).map(placeEntry).filter(Boolean).slice(0, 5).map((e) => ({ ...e, group: 'Recent' }));
  let sel = 0, shown = [];
  // Words inside pages, cards and notes (feature area; the same search as the agents' find, workspace-read.js):
  // asked for as you type, shown under the names, each with the line it was found in
  let inside = [], insideFor = '', insideTimer = null;
  const INSIDE_ICON = { card: 'sticky-note', page: 'file-text', html: 'code-xml', notes: 'notebook-pen', file: 'file' };
  const INSIDE_KIND = { card: 'Card', page: 'Page', html: 'HTML page', notes: 'Notes', file: 'File' };
  const plain = (s) => String(s || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#+|[-*+]|\d+[.)]|>)\s*/, '').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();
  const around = (s, words) => { const low = s.toLowerCase(), at = words.map((w) => low.indexOf(w)).filter((x) => x >= 0), i = at.length ? Math.min(...at) : 0; return (i > 40 ? '…' + s.slice(i - 30) : s).slice(0, 140); };   // from the first word found, or the start
  const insideEntry = (h) => ({ label: h.ptitle + '  /  ' + h.title, sub: INSIDE_KIND[h.kind], icon: INSIDE_ICON[h.kind] || 'file', snip: plain(h.text), group: 'Inside pages, cards and notes',
    go: () => (h.kind === 'card' ? goToTarget({ kind: 'board', pid: h.pid, id: h.id, card: h.card }) : h.kind === 'notes' || h.kind === 'file' ? goToTarget({ kind: 'file', pid: h.pid, file: h.id })
      : goToTarget({ kind: h.kind, pid: h.pid, id: h.id }).then(() => { if (h.line && h.kind === 'page') setTimeout(() => flashText(plain(h.text)), 300); })) });
  // Meaning (stage 5b, the maintainer's design 2026-11-18): when Local AI offers it, things about the same idea in other words, after a
  // divider, never repeating what was found by its words; "All · Words · Meaning" filters the results
  let found = [], meant = [], meantFor = '', meaning = false, show = 'all';
  const MEANT_GROUP = 'Meaning · about the same idea, in other words';
  const wordKey = (h) => `${h.kind === 'notes' || h.kind === 'file' || h.kind === 'picture' ? 'file' : h.kind}|${h.pid}|${h.id}|${h.card || ''}`;
  const meantEntry = (h) => ({ ...insideEntry(h.kind === 'picture' ? { ...h, kind: 'file' } : h), icon: h.kind === 'picture' ? 'image' : INSIDE_ICON[h.kind] || 'file', sub: h.kind === 'picture' ? 'Picture' : INSIDE_KIND[h.kind], snip: h.kind === 'picture' ? 'Found by what it shows' : plain(h.text), group: MEANT_GROUP });
  const canMean = () => { try { return !!(MEANING.provider && MEANING.provider.ready()); } catch { return false; } };
  const askMeaning = async (raw) => {
    if (!canMean() || raw.length < 3 || raw.startsWith('>')) { meant = []; meantFor = raw; meaning = false; return; }
    meaning = true; draw();
    let r = []; try { r = await MEANING.provider.search(raw, { skip: found.map(wordKey) }); } catch { r = []; }
    if (q.value.trim() !== raw) return;
    const words = new Set(found.map(wordKey)); meant = (r || []).filter((h) => !words.has(wordKey(h))).slice(0, 8).map(meantEntry); meantFor = raw; meaning = false; draw();
  };
  const askInside = (raw) => {
    clearTimeout(insideTimer);
    if (raw.length < 2 || raw.startsWith('>')) { inside = []; found = []; insideFor = raw; meant = []; meantFor = raw; meaning = false; return; }
    insideTimer = setTimeout(async () => { let r = []; try { r = await window.api.searchWords(raw); } catch { r = []; } if (q.value.trim() !== raw) return; found = r || []; inside = found.slice(0, 40).map(insideEntry); insideFor = raw; draw(); askMeaning(raw); }, 150);
  };
  const choose = (e) => { d.close(); e.go(); };
  const hl = (s, words) => { const f = el('span'); let i = 0; const low = s.toLowerCase(), w = words.find((x) => low.includes(x)); if (!w) { f.textContent = s; return f; } i = low.indexOf(w); f.append(s.slice(0, i), el('mark', '', s.slice(i, i + w.length)), s.slice(i + w.length)); return f; };
  const draw = () => {
    const raw = q.value.trim(), onlyActions = raw.startsWith('>'), words = raw.replace(/^>\s*/, '').toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (e) => words.every((w) => (e.label + ' ' + e.sub + ' ' + e.group + ' ' + (e.find || '')).toLowerCase().includes(w));
    shown = onlyActions ? actions.filter(hit) : !words.length ? [...recent, ...actions] : [...places, ...actions, ...settings].filter(hit);
    shown = shown.slice(0, 60); if (!onlyActions && words.length && insideFor === raw) shown = shown.concat(inside);
    const asking = !onlyActions && words.length > 0, meanOn = asking && canMean() && raw.length >= 3;
    fbar.hidden = !meanOn; fbar.querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.show === show)); b.classList.toggle('on', b.dataset.show === show); });
    const mine = meanOn && meantFor === raw ? meant : [], shownShow = meanOn ? show : 'all';
    shown = shownShow === 'meaning' ? mine : shownShow === 'words' ? shown : shown.concat(mine);
    sel = Math.max(0, Math.min(sel, shown.length - 1)); list.replaceChildren();
    const waiting = meanOn && meaning && shownShow !== 'words';
    if (!shown.length) {
      list.append(el('div', 'jempty', waiting ? 'Searching by meaning…' : shownShow === 'meaning' ? `Nothing close enough to "${raw}" by meaning. Try other words, or All.`
        : insideFor === raw || raw.length < 2 ? `Nothing matches "${raw}" in names or inside pages, cards and notes. Try fewer words, or a project's name.` : 'Looking inside pages, cards and notes…'));
      return;
    }
    let last = '';
    shown.forEach((e, i) => {
      if (e.group !== last) { list.append(el('div', 'jgroup' + (e.group === MEANT_GROUP && i > 0 ? ' jmean' : ''), e.group)); last = e.group; }   // a divider before Meaning
      const r = el('button', 'jrow' + (i === sel ? ' active' : '')); r.type = 'button'; r.setAttribute('role', 'option'); r.setAttribute('aria-selected', String(i === sel));
      const ic = el('span', 'jic'); ic.innerHTML = icon(e.icon || 'arrow-right', 15);
      const side = el('span', 'jsub'); if (e.keys) side.append(el('kbd', '', e.keys)); else side.textContent = e.sub;
      if (e.snip != null) { const two = el('span', 'jtwo'); two.append(hl(e.label, words), hl(around(e.snip, words), words)); r.append(ic, two, side); }   // a hit inside: where, then the line it is in
      else r.append(ic, hl(e.label, words), side);
      r.addEventListener('click', () => choose(e)); r.addEventListener('mousemove', () => { if (sel !== i) { sel = i; draw(); } });
      list.append(r);
    });
    if (waiting) list.append(el('div', 'jgroup jmean', 'Searching by meaning…'));
    const a = list.querySelector('.jrow.active'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
  };
  q.addEventListener('input', () => { sel = 0; askInside(q.value.trim()); draw(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[sel]) choose(shown[sel]); }
  });
  d.showModal(); closeOnOutside(d); q.focus(); draw();
}
// A page opened from Jump to's "inside" results: scroll to the line it was found in and light it up for a moment
function flashText(text) {
  const key = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40); if (key.length < 3) return;
  const found = [...$('#pageView').querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, figcaption')]
    .filter((e) => e.offsetParent && e.textContent.replace(/\s+/g, ' ').toLowerCase().includes(key)).sort((a, b) => a.textContent.length - b.textContent.length)[0];   // the smallest block that holds it
  if (!found) return;
  found.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  found.classList.add('flashtext'); setTimeout(() => found.classList.remove('flashtext'), 2600);
}
$('#jumpBtn').addEventListener('click', openJump);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
  if (e.target && e.target.closest && e.target.closest('.termbox')) return;   // Ctrl+K belongs to the terminal while you are typing in it
  e.preventDefault(); openJump();
});

// ---------- Help: what you can ask for, keyboard shortcuts (stage 10f) ----------
// Features nobody would think to ask for, found without being nagged (the design pass note): the launch page's tips and more.
const ASK_FOR = [
  ['blocks', 'Pages with blocks', 'Steps, stats, cards, callouts and progress bars: "make a plan page with steps". The cheat sheet is on a page\'s Edit bar.'],
  ['palette', 'A project\'s own style', 'Project settings > Style > Custom: an agent offers a few looks to choose from.'],
  ['mouse-pointer-click', 'Agents that show you things', '"Show me where that is": an agent can open a board, page or Catalogue entry for you.'],
  ['list-checks', 'Choices to pick from', 'Ask an agent for options: it can show them as a pop-up with pictures, and you pick or add notes.'],
  ['image', 'A picture of a page', 'An agent can look at how a page or HTML page really looks, not just its text.'],
  ['code-xml', 'HTML pages', 'A page an agent builds as a little web page: a mock-up, a game menu, a chart.'],
  ['library', 'Free tools and sources', 'The Catalogue: agents suggest and check MCP servers and asset sites, and you approve them.'],
  ['arrow-right-left', 'Carry on fresh', 'When a conversation gets long, the agent writes a note and carries on fresh in the same tab.']
];
function helpBox(title, build) {
  const d = $('#dlg'); if (d.open) d.close(); d.replaceChildren(); d.style.width = 'min(560px, 94vw)';
  const f = el('form', 'helpbox'); f.method = 'dialog'; const h = el('h2', '', title), x = el('button', 'iconbtn tclose'); x.type = 'submit'; x.innerHTML = icon('x', 18); x.title = 'Close'; x.setAttribute('aria-label', 'Close');
  const head = el('div', 'helphead'); head.append(h, x); f.append(head); build(f); d.append(f);
  const off = () => { if (d.open) return; d.style.width = ''; d.removeEventListener('close', off); }; d.addEventListener('close', off); d.showModal(); closeOnOutside(d); x.focus();
}
function helpAsk() {
  helpBox('What you can ask for', (f) => {
    const ul = el('div', 'helplist');
    ASK_FOR.forEach(([ic, b, s]) => { const r = el('div', 'helprow'); r.innerHTML = icon(ic, 16); const t = el('div'); t.append(el('b', '', b), el('span', '', s)); r.append(t); ul.append(r); });
    f.append(ul);
    if (state.settings.tipsHidden) { const b = el('button', 'linkish', 'Show the tips on the launch page again'); b.type = 'button'; b.addEventListener('click', () => { state.settings.tipsHidden = false; persistSettings(); $('#dlg').close(); if (!state.pid) renderHome(); }); f.append(b); }
  });
}
const SHORTCUTS = [
  ['Jump to a project, board, page or action', 'Ctrl+K'], ['New project', 'Ctrl+N'], ['New board', 'Ctrl+Shift+N'], ['Home', 'Ctrl+Shift+H'],
  ['Files and Tools', 'Ctrl+Shift+B'], ['Side panel', 'Ctrl+Shift+D'], ['Agents', 'Ctrl+1'], ['About you and web chats', 'Ctrl+2'], ['Settings', 'Ctrl+,'], ['Activity log', 'Ctrl+4'],
  ['Copy the context pack', 'Ctrl+Shift+K'], ['A new line in a message to an agent', 'Shift+Enter'], ['Bigger, smaller, normal size', 'Ctrl+= / Ctrl+- / Ctrl+0']
];
function helpKeys() {
  helpBox('Keyboard shortcuts', (f) => {
    const t = el('div', 'helpkeys'); SHORTCUTS.forEach(([what, k]) => { const r = el('div', 'helpkey'); const ks = el('span'); k.split(' / ').forEach((x, i) => { if (i) ks.append(' '); ks.append(el('kbd', '', x)); }); r.append(el('span', '', what), ks); t.append(r); });
    f.append(t, el('p', 'nphint', 'Inside a terminal, Ctrl+K and other keys go to the agent instead.'));
  });
}

let lastView = '';
function render() {
  document.body.classList.toggle('project', !!state.pid);
  const tv = !!state.toolId;   // a tool from the Tools tab is open in the main area
  $('#home').classList.toggle('hidden', tv || !!state.pid);
  $('#boardView').classList.toggle('hidden', tv || !state.pid || !!state.pageId || !!state.htmlId);
  $('#pageView').classList.toggle('hidden', tv || !state.pageId);
  $('#htmlView').classList.toggle('hidden', tv || !state.htmlId);
  $('#toolView').classList.toggle('hidden', !tv);
  if (tv || !state.htmlId) unloadHtmlFrame();
  document.querySelectorAll('main section.hidden audio, main section.hidden video').forEach((m) => m.pause());   // nothing plays out of sight
  const vk = (state.pid || '') + '/' + (state.bid || '') + '/' + (state.pageId || '') + '/' + (state.htmlId || '') + '/' + (state.toolId || '');
  if (vk !== lastView) { lastView = vk; rememberPlace(); const t = tv ? $('#toolView') : state.htmlId ? $('#htmlView') : state.pageId ? $('#pageView') : state.pid ? $('#boardView') : $('#home'); t.classList.remove('enter'); void t.offsetWidth; t.classList.add('enter'); }
  renderTop(); renderLeft();
  if (tv) renderTool();
  else if (state.htmlId) renderHtmlPage();
  else if (state.pageId) renderPage();
  else if (state.pid) {
    if (state.board) { $('#boardView').classList.remove('project-overview'); $('#boardView .bbar').classList.remove('hidden'); $('#boardView .droptip').classList.remove('hidden'); renderBoard(); }
    else { $('#tags').replaceChildren(); renderProjectOverview(); }
  } else renderHome();
  renderDrawer(); pushMenuState();
}
