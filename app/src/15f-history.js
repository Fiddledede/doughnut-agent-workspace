// ---------- changes and page history (feature area, agreed with the maintainer 2026-11-06; main/history.js keeps every version) ----------
// The History drawer follows the page, HTML page or board that is open. A page's version shows in the page itself, its
// changes marked as in Google Docs (added highlighted, removed struck through, in the colour of who made it); a board's
// version lists its card changes, each with Undo. Each agent tab's "Changes" button lists what that agent changed in this
// run of the app, with Undo. Restoring and undoing always add a new version, so they can be undone too.
// Mock-up agreed with the maintainer: [design reference removed]
const hv = { key: '', list: null, sel: 0, mode: 'changes', shown: null };
const HIST_HUES = { 'Claude Code': 28, Codex: 212, Antigravity: 150, OpenCode: 280 };
const histHue = (name) => HIST_HUES[name] ?? [...String(name)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 360, 7);
const histColour = (v) => (v.by === 'you' ? 'var(--accent-ink)' : v.by === 'agent' ? `hsl(${histHue(v.name)} 65% 52%)` : 'var(--muted)');
const histWho = (v) => { const n = v.by === 'outside' ? 'Outside the app' : v.by === 'first' ? 'Already there' : v.name || 'You'; return n.charAt(0).toUpperCase() + n.slice(1); };
// Names in a sentence: "you and Codex", "someone outside the app"
const histNames = (list) => { const n = list.map((x) => (x === 'You' ? 'you' : x === 'Outside the app' ? 'someone outside the app' : x)); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0] || ''; };
const histTime = (t) => clock(t);
const HIST_KIND = { page: 'Page', html: 'HTML page', board: 'Board', asset: 'File' };
function histSum(kind, v) {
  const s = v.sum || {};
  if (v.gone) return 'Deleted';
  if (v.big) return 'Changed (over 50 MB, not kept)';
  if (kind === 'board') { const b = []; if (s.added) b.push(`${s.added} added`); if (s.removed) b.push(`${s.removed} removed`); if (s.edited) b.push(`${s.edited} edited`); if (s.order) b.push('order changed'); return b.length ? 'Cards: ' + b.join(', ') : 'Board settings'; }
  if (kind === 'asset') return v.size >= 104858 ? (v.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((v.size || 0) / 1024)) + ' KB';
  return `+${s.add || 0} −${s.rem || 0} lines`;
}
// What the drawer is about: the page, HTML page or board on screen
function histTarget() {
  if (!state.pid) return null;
  if (state.htmlId) return { pid: state.pid, kind: 'html', id: state.htmlId, title: $('#hTitle').textContent || state.htmlId };
  if (state.pageId) return { pid: state.pid, kind: 'page', id: state.pageId, title: pageTitleOf(state.pid, state.pageId) };
  if (state.bid && state.board) return { pid: state.pid, kind: 'board', id: state.bid, title: state.board.title || state.bid };
  return null;
}
const histKey = (t) => (t ? [t.pid, t.kind, t.id].join('|') : '');
function openHistoryDrawer() { if (typeof blockSheetOn !== 'undefined' && blockSheetOn) showBlockSheet(false); state.drawer = 'history'; renderDrawer(); if (state.pageId) renderPage(); if (state.htmlId) cmtSide(); histPressed(); }
// the History icon is lit while its column is open (a page's side panel steps aside meanwhile: 12-pages.js)
function histPressed() { ['#pHist', '#hHist', '#boardHist'].forEach((s) => $(s).setAttribute('aria-pressed', String(state.drawer === 'history'))); }
// A page's or HTML page's History opens in its side panel, in place of Contents or Comments (stage 10d, a regression test: as a
// right-hand column it narrowed the whole page); a board's keeps the right-hand column, as a board has no side panel.
const histInSide = () => state.drawer === 'history' && !!(state.pageId || state.htmlId);
function histHost() {
  if (!histInSide()) return $('#drawer');
  let h = $('#histSide'); if (!h) { h = el('section', 'histside'); h.id = 'histSide'; }
  const side = state.htmlId ? $('#hSide') : $('#pSide'); if (h.parentNode !== side) side.prepend(h);
  return h;
}
function histFollow() { if (state.drawer === 'history' && histKey(histTarget()) !== hv.key) renderDrawer(); }   // the column or the side panel, whichever suits

async function renderHistory(d, keep) {
  const tg = histTarget(), key = histKey(tg);
  if (key !== hv.key) { hv.key = key; hv.list = null; hv.sel = 0; hv.shown = null; histPageBar(null); }
  if (tg && !hv.list) {
    d.replaceChildren(el('div', 'empty', 'Loading…'));
    const l = await window.api.historyList(tg.pid, tg.kind, tg.id).catch(() => []);
    if (state.drawer !== 'history' || histKey(histTarget()) !== key) return;
    hv.list = Array.isArray(l) ? l : [];
  }
  const top = keep && d.querySelector('.actlist') ? d.querySelector('.actlist').scrollTop : 0;
  d.replaceChildren(); d.classList.add('actdrawer');
  const head = el('div', 'acthead'), close = xBtn('iconbtn');
  close.setAttribute('aria-label', 'Close the history'); close.title = 'Close'; close.addEventListener('click', () => { state.drawer = null; renderDrawer(); });
  head.append(el('h2', '', 'History'), el('span', 'actsub', tg ? tg.title : ''), el('span', 'sp'), close);
  d.append(head);
  if (!tg) { d.append(el('div', 'empty', 'Open a page or board to see its versions.')); return; }
  const list = el('div', 'actlist hvlist'); let day = '';
  hv.list.forEach((v, i) => { const dd = actDay(v.t); if (dd !== day) { day = dd; list.append(el('div', 'actday', dd)); } list.append(histRow(tg, v, i === 0)); });
  if (!hv.list.length) list.append(el('div', 'empty', 'No versions yet. The first is kept when it changes.'));
  d.append(list, el('div', 'actfoot', 'Every version is kept for 30 days, then one a day for a year.'));
  list.scrollTop = top;
  const picked = hv.sel && tg.kind !== 'page' && !hv.shown && hv.list.find((v) => v.n === hv.sel);
  if (picked) histShowHere(tg, picked);   // a board's card changes load once its version is picked
}
function histRow(tg, v, latest) {
  const on = hv.sel === v.n, row = el('div', 'hver' + (on ? ' on' : ''));
  const main = el('button', 'hvmain'); main.type = 'button';
  const dot = el('span', 'hvdot'); dot.style.background = histColour(v);
  // a chevron shows the row opens (step 18c's walkthrough: Restore and Undo were found only by clicking); "now" once, not twice
  const when = el('span', 'acttime', latest ? 'now' : histTime(v.t)); when.insertAdjacentHTML('beforeend', icon(on ? 'chevron-up' : 'chevron-down', 14, 'hvchev'));
  main.setAttribute('aria-expanded', String(on)); main.append(dot, el('b', '', histWho(v)), when);
  const sub = el('div', 'hvsub', histSum(tg.kind, v) + (v.note ? ' · ' + v.note : ''));
  if (v.by === 'outside' && (v.open || []).length === 1) sub.append(el('span', 'hvtag', `only ${v.open[0].agent}'s tab was open`));
  if (v.by === 'outside' && !v.note) sub.title = 'A program or agent wrote the file directly, so the app cannot tell who.';
  main.append(sub);
  main.addEventListener('click', () => { hv.sel = on ? 0 : v.n; hv.shown = null; hv.mode = 'changes'; renderHistory(histHost(), true); if (tg.kind === 'page') histShowPage(); else if (hv.sel) histShowHere(tg, v); });
  row.append(main);
  if (on) {
    const acts = el('div', 'hvacts');
    if (!latest && !v.gone && !v.big) acts.append(histBtn('Restore', 'Bring this version back as the newest one', () => histRestore(tg, v)));
    if (v.by !== 'first' && !(v.gone && !hv.list.some((x) => x.n < v.n))) acts.append(histBtn('Undo this change', 'Take back what this version changed', () => histUndo(tg.pid, tg.kind, tg.id, [v.n], histWho(v))));
    if ((tg.kind === 'page' || tg.kind === 'html') && !v.gone) acts.append(histBtn('Copy text', 'Copy this version\'s text', async () => { const r = await window.api.historyShow(tg.pid, tg.kind, tg.id, v.n); if (r && r.text != null) { await window.api.clipboardWrite(r.text); status('Copied the text of the ' + histTime(v.t) + ' version'); } }));
    row.append(acts);
    if (tg.kind !== 'page') { const box = el('div', 'hvdetail'); row.append(box); if (hv.shown && hv.shown.v && hv.shown.v.n === v.n) histDetail(tg, box, hv.shown); }
  }
  return row;
}
const histBtn = (t, tip, fn) => { const b = el('button', '', t); b.type = 'button'; b.title = tip; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
async function histShowHere(tg, v) {
  const r = await window.api.historyShow(tg.pid, tg.kind, tg.id, v.n);
  if (!r || r.error || hv.sel !== v.n) return;
  hv.shown = r; renderHistory(histHost(), true);
}
// A board version: its card changes, each with Undo. An HTML page's: its changed lines.
function histDetail(tg, box, r) {
  if (tg.kind === 'board') {
    if (!r.cards || !r.cards.length) { box.append(el('div', 'hvsub', 'No card changes.')); return; }
    const sign = { added: '+', removed: '−', edited: '~', order: '↕', title: '~' };
    r.cards.forEach((c) => {
      const line = el('div', 'hvcard'); line.append(el('span', 'hvsign ' + c.kind, sign[c.kind] || '~'), el('span', 'hvcname', (c.kind === 'edited' && c.was && c.was !== c.name ? `${c.was} → ` : '') + c.name));
      if (c.id) line.append(histBtn('Undo', 'Undo this card only; other changes stay', () => histUndo(tg.pid, tg.kind, tg.id, [r.v.n], histWho(r.v), c.id)));
      box.append(line);
    });
    return;
  }
  if (r.parts) {
    const pre = el('div', 'hvtext');
    r.parts.forEach((p) => { if (!p.a && !p.r) { const lines = p.t.split('\n'); pre.append(lines.length > 4 ? lines.slice(0, 2).join('\n') + '\n…\n' + lines.slice(-2).join('\n') : p.t); } else { const m = el(p.a ? 'ins' : 'del', '', p.t); m.style.setProperty('--hc', histColour(r.v)); pre.append(m); } });
    box.append(pre);
  }
}

// ----- a page's version, shown in the page itself -----
const HM = { ia: '', iz: '', da: '', dz: '' }, HM_ANY = /[-]/g;
// The page's markdown with marks around what was added and removed. Marks go after a line's block markers (#, -, 1., >)
// so headings and lists stay headings and lists; fence and block lines are left as they are.
function histMark(parts) {
  let out = '', fence = false;
  for (const p of parts) {
    const lines = p.t.split('\n');
    lines.forEach((ln, i) => {
      if (i) out += '\n';
      const startOfLine = out === '' || out.endsWith('\n');
      if (startOfLine && /^\s*(```|~~~)/.test(ln)) { fence = !fence; out += ln; return; }
      if ((!p.a && !p.r) || !ln || fence || (startOfLine && /^\s*(:::|\|\|\||---\s*$|\|)/.test(ln))) { out += ln; return; }
      const pre = startOfLine ? (/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)?/.exec(ln) || [''])[0] : '';
      const body = ln.slice(pre.length);
      out += pre + (body ? (p.a ? HM.ia : HM.da) + body + (p.a ? HM.iz : HM.dz) : '');
    });
  }
  return out;
}
// Turns the marks in the drawn page into <ins> and <del>, even where a change runs across bold, links and so on
function histApplyMarks(root, colour) {
  root.querySelectorAll('*').forEach((e) => [...e.attributes].forEach((a) => { if (HM_ANY.test(a.value)) a.value = a.value.replace(HM_ANY, ''); HM_ANY.lastIndex = 0; }));
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  let mode = null;
  for (const n of nodes) {
    const t = n.nodeValue; HM_ANY.lastIndex = 0;
    if (!mode && !HM_ANY.test(t)) continue;
    const frag = document.createDocumentFragment(); let buf = '';
    const flush = () => { if (!buf) return; if (mode) { const w = el(mode, 'hvmark'); w.textContent = buf; w.style.setProperty('--hc', colour); frag.append(w); } else frag.append(buf); buf = ''; };
    for (const ch of t) { if (ch === HM.ia || ch === HM.da) { flush(); mode = ch === HM.ia ? 'ins' : 'del'; } else if (ch === HM.iz || ch === HM.dz) { flush(); mode = null; } else buf += ch; }
    flush(); n.replaceWith(frag);
  }
}
async function histShowPage() {
  const tg = histTarget();
  if (!tg || tg.kind !== 'page' || !hv.sel || state.editing || state.drawer !== 'history') { histPageBar(null); if (hv.wasShown && tg && tg.kind === 'page' && !state.editing) { hv.wasShown = false; renderPage(); } return; }
  const n = hv.sel, r = await window.api.historyShow(tg.pid, 'page', tg.id, n);
  if (!r || r.error || hv.sel !== n || state.pageId !== tg.id) return;
  const doc = $('#pDoc'), v = r.v;
  if (r.text === null) doc.replaceChildren(el('p', 'none', 'The page was deleted at this point.'));
  else {
    doc.innerHTML = mdBlocks(hv.mode === 'changes' && r.parts ? histMark(r.parts) : r.text, pctx());
    histApplyMarks(doc, histColour(v)); hydrateModels(doc); hydrateMedia(doc); hydratePageBlocks(doc);
  }
  hv.wasShown = true;
  const latest = hv.list && hv.list[0] && hv.list[0].n === n;
  histPageBar({ v, latest, tg });
}
function histPageBar(o) {
  const b = $('#pHistBar'); if (!b) return;
  if (!o) { b.classList.add('hidden'); return; }
  const dot = el('span', 'hvdot'); dot.style.background = histColour(o.v);
  b.replaceChildren(dot, el('span', '', `${o.latest ? 'Now' : actDay(o.v.t) + ' at ' + histTime(o.v.t)} · ${histWho(o.v)}`), el('span', 'sp'));
  // the maintainer 2026-11-06: changes are always marked; a clean read of a long rewrite is one click here, not a drawer-wide switch
  if (!o.v.gone) b.append(histBtn(hv.mode === 'changes' ? 'Hide marks' : 'Show marks', hv.mode === 'changes' ? 'Read this version without the highlights and crossed-out text' : 'Mark what this version changed', () => { hv.mode = hv.mode === 'changes' ? 'plain' : 'changes'; histShowPage(); }));
  if (!o.latest && !o.v.gone) b.append(histBtn('Restore', 'Bring this version back as the newest one', () => histRestore(o.tg, o.v)));
  b.append(histBtn('Back to now', 'Show the page as it is now', () => { hv.sel = 0; renderHistory(histHost(), true); histShowPage(); }));
  b.classList.remove('hidden');
}
// Called at the end of renderPage (12-pages.js): a version being looked at stays on screen
// Called by renderDrawer (09-themes.js) when another drawer (or none) takes over: the page shows as it is now again
function histLeft() { if (state.drawer === 'history') return; hv.sel = 0; if (hv.wasShown) { hv.wasShown = false; histPageBar(null); if (state.pageId && !state.editing) renderPage(); } }
function histAfterRender() { if (hv.sel && state.drawer === 'history' && histKey(histTarget()) === hv.key && !state.editing) histShowPage(); else { histPageBar(null); hv.wasShown = false; } }

// ----- restoring and undoing -----
async function histReload(pid, kind, id) {
  hv.list = null; hv.shown = null;
  await refreshProjects().catch(() => {});
  if (pid === state.pid) {
    if (kind === 'page' && state.pageId === id) { hv.sel = 0; await loadPageTexts(); if (!state.editing) renderPage(); }
    else if (kind === 'board' && state.bid === id && !state.pageId) await reloadOpenBoard();
    else if (kind === 'html' && state.htmlId === id && !state.htmlTextDirty) { reloadHtmlFrame(); renderHtmlPage(); }
    else if (kind === 'asset') loadNotes(pid);
    renderLeft(); renderTop();
  }
  if (state.drawer === 'history') renderHistory(histHost(), true);
  if (changesOpen.on) paintChanges();
}
async function histRestore(tg, v) {
  const r = await window.api.historyRestore(tg.pid, tg.kind, tg.id, v.n);
  if (!r || r.error) return hint(r ? r.error : 'That version could not be restored.');
  if (r.same) return status('It is already the same as that version');
  await histReload(tg.pid, tg.kind, tg.id);
  undoToast(`Restored the ${histTime(v.t)} version.`, () => histRedo(tg.pid, tg.kind, tg.id, r.v.n, 'Restore undone'));
}
// ns: the versions to take back; who: whose they are, for the question. only: one card's id on a board.
async function histUndo(pid, kind, id, ns, who, only, quiet) {
  const plan = await window.api.historyPlan(pid, kind, id, ns);
  if (!plan || plan.error || plan.missing) { hint('Those versions are no longer kept.'); return null; }
  let how = 'whole';
  if (only) how = 'part';
  else if (plan.later.length) {
    const whose = who === 'You' ? 'your' : who + '’s', back = 'Go back to before (loses their later changes)';
    const names = histNames(plan.later), c = await choiceBox(`Changed since by ${names}`, plan.part ? `Undo only ${whose} part and keep theirs, or go back to before it. Later changes stay in the history either way.` : 'Their changes touch the same part, so only going back is possible. Later changes stay in the history.', plan.part ? [back, `Undo only ${whose} part`] : [back]);
    if (c === null) return null;
    how = plan.part && c === 1 ? 'part' : 'whole';
  }
  const r = await window.api.historyUndo(pid, kind, id, ns, how, only || null);
  if (!r || r.error) { hint(r ? r.error : 'It could not be undone.'); return null; }
  await histReload(pid, kind, id);
  if (r.v && !quiet) undoToast(only ? 'Card change undone.' : 'Change undone.', () => histRedo(pid, kind, id, r.v.n, 'Redone'), 'Redo');
  return r.v;
}
async function histRedo(pid, kind, id, n, msg) {
  const r = await window.api.historyUndo(pid, kind, id, [n], 'whole', null);
  if (!r || r.error) return hint(r ? r.error : 'It could not be redone.');
  await histReload(pid, kind, id); status(msg);
}
window.api.onHistory((h) => {
  if (h && [h.pid, h.kind, h.id].join('|') === hv.key) { hv.list = null; if (state.drawer === 'history') renderHistory(histHost(), true); }
  if (changesOpen.on) { clearTimeout(changesOpen.timer); changesOpen.timer = setTimeout(paintChanges, 400); }
});

// ----- what one agent's tab changed (its "Changes" button) -----
const changesOpen = { on: false, pty: 0, timer: 0, confirmAll: false };   // pty 0: an agent outside the app
function openChanges(s) {
  const d = $('#dlg'); d.replaceChildren(); d.style.width = 'min(640px, 94vw)'; d.classList.add('histdlg');
  const a = AGENTS.find((x) => x.id === s.agentId);
  changesOpen.on = true; changesOpen.session = s; changesOpen.pty = s.id; changesOpen.agent = a ? a.name : 'the agent'; changesOpen.title = s.title; changesOpen.confirmAll = false;
  const onClose = () => { if (d.open) return; d.removeEventListener('close', onClose); d.classList.remove('histdlg'); d.style.width = ''; changesOpen.on = false; };
  d.addEventListener('close', onClose);
  paintChanges(); d.showModal();
}
async function paintChanges() {
  const d = $('#dlg'), pty = changesOpen.pty; if (!changesOpen.on) return;
  const items = await window.api.historySession(pty).catch(() => []);
  if (!changesOpen.on || changesOpen.pty !== pty) return;
  const list = Array.isArray(items) ? items : [], mine = list.filter((x) => !x.outsideOnly), maybe = list.filter((x) => x.outsideOnly);
  d.replaceChildren();
  const head = el('div', 'chead'); head.append(el('h2', '', `What ${changesOpen.agent} changed`));
  const x = xBtn('cclose'); x.type = 'button'; x.title = 'Close (Esc)'; x.addEventListener('click', () => d.close()); head.append(x);
  const left = mine.filter((i) => !i.undone).length;
  d.append(head, el('p', 'hvsub', `Session “${changesOpen.title}” · since the app started · ${left} of ${mine.length} still in place`));
  const box = el('div', 'chlist');
  mine.forEach((it) => box.append(changeItem(it)));
  if (!mine.length) box.append(el('div', changesOpen.session.code ? 'hvsub' : 'empty', 'No changes through the app yet.'));   // a tab in a code folder: its files follow, so no big empty space
  if (maybe.length) { box.append(el('div', 'actday', 'Changed outside the app while this tab was open (who is unknown)')); maybe.forEach((it) => box.append(changeItem(it))); }
  d.append(box);
  codeChangesInto(box, changesOpen.session);   // a tab in a code folder: its files too (12i-code-projects.js)
  const foot = el('div', 'row');
  if (changesOpen.confirmAll) {
    const yes = el('button', 'primary', `Undo all ${left}`), no = el('button', '', 'Cancel'); yes.type = no.type = 'button';
    yes.addEventListener('click', undoAllChanges.bind(null, mine.filter((i) => !i.undone))); no.addEventListener('click', () => { changesOpen.confirmAll = false; paintChanges(); });
    foot.append(el('span', 'hvwarn', 'Undo everything from this session? Things changed since by others ask first.'), el('span', 'sp'), yes, no);
  } else {
    const all = el('button', 'danger', 'Undo all from this session…'); all.type = 'button'; all.disabled = !left;
    all.addEventListener('click', () => { changesOpen.confirmAll = true; paintChanges(); });
    foot.append(el('span', 'hvsub', 'Not listed: files outside the projects, and anything beyond files.'), el('span', 'sp'), all);
  }
  d.append(foot);
}
function changeItem(it) {
  const row = el('div', 'chitem' + (it.undone ? ' done' : '')), top = el('div', 'chtop');
  top.append(el('span', 'chkind', HIST_KIND[it.kind] || it.kind), el('b', 'chname', it.title || it.id));
  if (!it.undone && it.plan && it.plan.later.length) top.append(el('span', 'hvtag', 'changed since by ' + histNames(it.plan.later)));
  top.append(el('span', 'sp'));
  const go = histBtn('Show', 'Open it with its history', () => { $('#dlg').close(); histOpenThing(it); });
  if (it.undone) top.append(el('span', 'hvsub', 'Undone'), histBtn('Redo', 'Put the change back', async () => { await histRedo(it.pid, it.kind, it.id, it.undoneBy, 'Redone'); paintChanges(); }));
  else top.append(go, histBtn(it.gone ? 'Restore' : 'Undo', it.gone ? 'Bring it back' : 'Take back these changes', async () => { const keep = { ...changesOpen }; await histUndo(it.pid, it.kind, it.id, it.ns.length ? it.ns : it.maybe, keep.agent, null, true); if (!$('#dlg').open) openChanges(keep.session); else paintChanges(); }));
  const s = it.sum || {}, what = it.gone ? 'Deleted' : it.made ? 'Made' : it.kind === 'board' ? histSum('board', { sum: s }) : it.kind === 'asset' ? 'Replaced' : `+${s.add || 0} −${s.rem || 0} lines`;
  row.append(top, el('div', 'hvsub', what + ((it.ns.length || it.maybe.length) > 1 ? ` · ${(it.ns.length || it.maybe.length)} changes` : '')));
  return row;
}
async function undoAllChanges(items) {
  changesOpen.confirmAll = false; let done = 0; const skipped = [];
  for (const it of items) {
    const ns = it.ns.length ? it.ns : it.maybe, how = !it.plan.later.length ? 'whole' : it.plan.part ? 'part' : null;
    if (!how) { skipped.push(it.title || it.id); continue; }
    const r = await window.api.historyUndo(it.pid, it.kind, it.id, ns, how, null);
    if (r && !r.error) done++; else skipped.push(it.title || it.id);
  }
  await refreshProjects().catch(() => {}); if (state.pageId) { await loadPageTexts(); if (!state.editing) renderPage(); } else if (state.bid) await reloadOpenBoard();
  status(`Undid ${done} change${done === 1 ? '' : 's'}`);
  if (skipped.length) hint(`Not undone, because later changes touch the same part: ${skipped.join(', ')}. Open each with Show to choose.`);
  paintChanges();
}
function histOpenThing(it) {
  const p = state.projects.find((x) => x.id === it.pid); if (!p) return hint('That project is gone.');
  const open = it.kind === 'page' ? () => openPage(it.pid, it.id) : it.kind === 'html' ? () => openHtmlPage(it.pid, it.id) : it.kind === 'board' ? () => openProject(it.pid, it.id) : () => openFilesViewer(it.pid, it.id);
  Promise.resolve(open()).then(() => {   // the history drawer opens with the session's last change picked
    if (it.kind === 'asset') return;
    hv.key = histKey(histTarget()); hv.list = null; hv.shown = null; hv.sel = (it.ns.length ? it.ns : it.maybe).slice(-1)[0] || 0;
    openHistoryDrawer(); if (it.kind === 'page') histShowPage();
  });
}

// ----- buttons -----
$('#pHist').addEventListener('click', () => { if (state.drawer === 'history') { state.drawer = null; renderDrawer(); renderPage(); } else openHistoryDrawer(); });
$('#hHist').addEventListener('click', () => { if (state.drawer === 'history') { state.drawer = null; renderDrawer(); cmtSide(); histPressed(); } else openHistoryDrawer(); });
$('#boardHist').addEventListener('click', () => { if (state.drawer === 'history') { state.drawer = null; renderDrawer(); } else openHistoryDrawer(); });   // on the board's bar since stage 10d
