// ---------- page comments on screen (feature area, agreed with the maintainer 2026-11-13; mock-up [design reference removed]) ----------
// Comments sit beside a page (main/comments.js keeps them), on words found again by 12f-comment-anchor.js. Right-click
// selected words, then Comment… (the maintainer: no button popping up on selecting). The Comments button opens the side panel, which
// takes the place of the contents and links while open. Marks on a markdown page are drawn here; on a sealed HTML page
// the background process draws them inside its frame. Agents add, reply and complete through the comments tool, quietly:
// the count and the page's "changed" dot, no sound (the maintainer).
const cmt = { key: '', where: null, data: { threads: [] }, found: null, active: '', draft: null, panel: null };
const cmtOpen = () => state.settings.commentsOpen === true;
const cmtWhere = () => (state.htmlId ? { pid: state.pid, kind: 'html', id: state.htmlId } : state.pageId ? { pid: state.pid, kind: 'page', id: state.pageId } : null);
const cmtKey = (w) => (w ? w.pid + '|' + w.kind + '|' + w.id : '');
const cmtOpenList = () => cmt.data.threads.filter((t) => t.open);

async function cmtLoad() {
  const w = cmtWhere(), key = cmtKey(w); if (!w) return;
  if (key !== cmt.key) Object.assign(cmt, { key, where: w, data: { threads: [] }, found: null, active: '', draft: null });
  let d; try { d = await window.api.commentsLoad(w.pid, w.kind, w.id); } catch { return; }
  if (cmt.key !== key || !d) return;
  cmt.data = d; await cmtPaint(); cmtRender();
}
// After a page (or HTML page) is drawn: the panel in place, the marks again, or a fresh load for another page
function cmtAfterRender() {
  cmtSide();
  if (cmtKey(cmtWhere()) !== cmt.key) { cmtLoad(); return; }
  cmtPaint().then(cmtRender);
}

// ----- the marks -----
async function cmtPaint() {
  // marks only while the panel is open (a regression test 2026-11-13: they stayed on the page with the comments hidden)
  const list = cmtOpen() ? cmt.data.threads.map((t) => ({ id: t.id, on: t.on, file: t.file, nth: t.nth, quote: t.quote, prefix: t.prefix, suffix: t.suffix, open: t.open })) : [];
  if (cmt.draft) list.push({ id: '-draft', ...cmt.draft, open: true });   // the words of a comment being written stay marked
  const active = cmt.draft ? '-draft' : cmt.active;
  if (state.pageId && !state.htmlId) {
    if (state.editing) { cmt.found = null; return; }   // the live editor shows no marks; they come back after Done
    cmt.found = CommentAnchor.paint($('#pDoc'), list, active);
  } else if (state.htmlId) {
    const f = $('#hFrame');
    if (f.classList.contains('hidden') || !f.dataset.src) { cmt.found = null; return; }
    cmt.found = await window.api.commentsHtmlPaint(f.src, list, active).catch(() => null);
  }
}
$('#hFrame').addEventListener('load', () => { if (state.htmlId && $('#hFrame').dataset.src) cmtPaint().then(cmtRender); });   // also puts the kit in, for right-click on its words

// ----- the panel -----
function cmtPanel() {
  if (cmt.panel) return cmt.panel;
  const p = el('section', 'cmtpanel hidden'); p.id = 'cmtPanel';
  cmt.panel = p; return p;
}
function cmtSide() {
  const html = !!state.htmlId, side = html ? $('#hSide') : $('#pSide'), on = cmtOpen() && (html || !blockSheetOn) && state.drawer !== 'history', p = cmtPanel();
  if (p.parentNode !== side) side.append(p);
  p.classList.toggle('hidden', !on);
  const hist = state.drawer === 'history', hs = $('#histSide'); if (hs) hs.classList.toggle('hidden', !hist);   // History shares the side panel (stage 10d)
  if (html) side.classList.toggle('hidden', !on && !hist);
  else if (on && state.drawer !== 'history') { ['#pTocBox', '#pBackBox', '#pOutBox'].forEach((s) => $(s).classList.add('hidden')); side.classList.remove('hidden'); }
  side.classList.toggle('wide', on || hist);
  const lit = cmtOpen() && !(state.drawer === 'history') && (html || !blockSheetOn);
  ['#pCmt', '#hCmt'].forEach((s) => $(s).setAttribute('aria-pressed', String(lit)));
}
function cmtCount() {
  const n = cmtOpenList().length;
  document.querySelectorAll('.cmtbtn .cmtcount').forEach((c) => { c.textContent = String(n); c.classList.toggle('hidden', !n); });
  ['#pCmt', '#hCmt'].forEach((s) => { $(s).title = n ? `${n} open comment${n === 1 ? '' : 's'} on this page. Right-click selected words to add one.` : 'Comments on this page: right-click selected words to add one'; });
}
function cmtToggle(open) {
  if (!state.htmlId) { setPageSide('comments'); return; }   // a markdown page: one side view at a time (12-pages.js)
  if (state.drawer === 'history') { state.drawer = null; renderDrawer(); }
  state.settings.commentsOpen = open; persistSettings();
  if (state.htmlId) cmtSide(); else renderPageSide();
  cmtPaint().then(cmtRender);
}
$('#pCmt').addEventListener('click', (e) => { e.stopPropagation(); cmtToggle(!cmtOpen()); });
$('#hCmt').addEventListener('click', (e) => { e.stopPropagation(); cmtToggle(!cmtOpen()); });

const cmtWhen = (t) => whenAt(t);   // step 18c: the one date rule (01b-dates.js)
// Who wrote it: you, or the agent with its tab's name while that tab is open
function cmtWho(b) {
  const w = el('div', 'cmtwho');
  if (b.kind !== 'agent') { w.append(el('span', 'aicon cmtyou', 'Y'), el('b', '', 'You')); return w; }
  const s = b.pty && agentState.sessions.find((x) => x.id === b.pty && x.agentId === b.agent);
  w.append(b.agent ? agentIcon(b.agent) : el('span', 'aicon cmtyou', '?'), el('b', '', b.name || 'An agent'));
  if (s) w.append(el('span', '', '· ' + s.title));
  return w;
}
// What a comment is on, as its card shows it: the words, "Picture: cake.png", or "Table: “Light Colour Power…”"
function cmtOnText(t) {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (t.on === 'page') return 'The whole page';
  if (t.on === 'file') return `${cap(t.label || 'file')}: ${t.file}`;
  if (t.on === 'part') return `${cap(t.label || 'part')}: “${t.quote.length > 90 ? t.quote.slice(0, 88) + '…' : t.quote}”`;
  return '“' + t.quote + '”';
}
function cmtCard(t, lost) {
  const c = el('div', 'cmt' + (t.id === cmt.active ? ' on' : '') + (lost ? ' lost' : '') + (t.open ? '' : ' done')); c.dataset.id = t.id;
  c.append(el('div', 'cmtquote' + (t.on ? ' thing' : ''), cmtOnText(t)));
  t.msgs.forEach((m) => { const r = el('div', 'cmtmsg'), who = cmtWho(m.by); who.append(el('span', 'cmtat', '· ' + cmtWhen(m.at))); r.append(who, el('p', '', m.text)); c.append(r); });
  const acts = el('div', 'cmtacts');
  const link = (label, fn, tip) => { const b = el('button', 'linkish', label); b.type = 'button'; if (tip) b.title = tip; b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); acts.append(b); };
  if (t.open) {
    link('Reply', () => cmtReplyBox(c, t));
    link('Mark completed', () => cmtDo({ action: 'resolve', thread: t.id }), 'It stays, folded away under Completed, and can be reopened.');
  } else {
    const r = t.resolved && t.resolved.by; acts.append(el('span', 'cmtat', (t.resolved.nochange ? 'Closed without changes by ' : 'Completed by ') + (r && r.kind === 'agent' ? r.name : 'you')));
    link('Reopen', () => cmtDo({ action: 'reopen', thread: t.id }));
  }
  link('Delete', async () => { if (await confirmBox('Delete comment?', 'Delete this comment and its replies? This cannot be undone.', 'Delete', true)) cmtDo({ action: 'delete', thread: t.id }); });
  c.append(acts);
  c.addEventListener('click', (e) => { if (e.target.closest('button, textarea')) return; cmtFocus(t.id, true); });
  return c;
}
function cmtBox(placeholder, okLabel, onOk, onCancel) {
  const box = el('div', 'cmtbox'), ta = el('textarea'); ta.placeholder = placeholder; ta.setAttribute('aria-label', placeholder); ta.rows = 3;
  const row = el('div', 'cmtrow'), no = el('button', '', 'Cancel'), ok = el('button', 'primary', okLabel); no.type = ok.type = 'button';
  ok.addEventListener('click', (e) => { e.stopPropagation(); const v = ta.value.trim(); if (v) onOk(v); else ta.focus(); });
  no.addEventListener('click', (e) => { e.stopPropagation(); onCancel(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok.click(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } });
  row.append(ok, no); box.append(ta, row);
  return box;
}
function cmtReplyBox(card, t) {
  card.querySelector('.cmtacts').replaceWith(cmtBox('Your reply', 'Reply', (v) => cmtDo({ action: 'reply', thread: t.id, text: v }), cmtRender));
  card.querySelector('textarea').focus();
}
function cmtRender() {
  cmtCount();
  const p = cmtPanel(); if (!cmtOpen()) return;
  const head = el('div', 'cmthead'), x = xBtn('iconbtn'); x.type = 'button'; x.title = 'Hide comments'; x.setAttribute('aria-label', 'Hide comments');
  x.addEventListener('click', () => cmtToggle(false));
  const add = el('button', 'iconbtn cmtadd', '+'); add.type = 'button'; add.title = 'A general comment on the whole page'; add.setAttribute('aria-label', 'Add a general comment on the page');
  add.addEventListener('click', (e) => { e.stopPropagation(); cmtStart(CMT_PAGE); });
  head.append(el('h4', '', 'Comments'), add, x);
  const list = el('div', 'cmtlist');
  if (cmt.draft) {
    const d = el('div', 'cmt on'); d.append(el('div', 'cmtquote' + (cmt.draft.on ? ' thing' : ''), cmtOnText(cmt.draft)), cmtBox('Your comment', 'Comment', (v) => cmtDo({ action: 'add', ...cmt.draft, text: v }), () => { cmt.draft = null; cmtPaint().then(cmtRender); }));
    list.append(d);
  }
  const open = cmtOpenList(), found = cmt.found, at = (t) => (found && found[t.id] !== undefined ? found[t.id] : Infinity);
  const here = found ? open.filter((t) => found[t.id] !== undefined).sort((a, b) => at(a) - at(b)) : open;
  const lost = found ? open.filter((t) => found[t.id] === undefined) : [];
  const done = cmt.data.threads.filter((t) => !t.open);
  here.forEach((t) => list.append(cmtCard(t)));
  if (lost.length) {
    const g = el('div', 'cmtgroup', 'ON TEXT THAT HAS CHANGED'); g.title = 'The words these comments were on are no longer in the page. Page history shows what it said.'; list.append(g);
    lost.forEach((t) => list.append(cmtCard(t, true)));
  }
  if (!open.length && !cmt.draft) list.append(el('div', 'cmtnone', 'No open comments. Right-click words, a picture or any part of the page; + adds a general one.'));
  if (done.length) {
    const det = el('details', 'cmtdone'); det.append(el('summary', '', `Completed (${done.length})`)); done.forEach((t) => det.append(cmtCard(t)));
    det.open = !!cmt.active && done.some((t) => t.id === cmt.active); list.append(det);
  }
  const foot = el('div', 'cmtfoot'), send = el('button', 'primary', 'Send open comments to an agent'); send.type = 'button';
  send.disabled = !open.length; send.title = open.length ? 'Types a short note into an agent\'s tab (you press Enter)' : 'No open comments to send';
  send.addEventListener('click', (e) => { e.stopPropagation(); cmtSendMenu(send); });
  foot.append(send);
  p.replaceChildren(head, list, foot);
  const ta = cmt.draft && p.querySelector('.cmt.on textarea'); if (ta) ta.focus();
}
async function cmtDo(op) {
  const w = cmt.where; if (!w) return;
  const before = new Set(cmt.data.threads.map((t) => t.id));
  let d; try { d = await window.api.commentsChange(w.pid, w.kind, w.id, op); } catch (err) { problem('Could not change the comment', String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); return; }
  if (cmtKey(w) !== cmt.key) return;
  cmt.data = d;
  if (op.action === 'add') { cmt.draft = null; const n = d.threads.find((t) => !before.has(t.id)); if (n) cmt.active = n.id; }
  if (op.action === 'delete' && cmt.active === op.thread) cmt.active = '';
  await cmtPaint(); cmtRender();
  status({ add: 'Comment added', reply: 'Reply added', resolve: 'Comment marked completed', reopen: 'Comment reopened', delete: 'Comment deleted' }[op.action] || 'Done');
}
// A comment chosen (its card, or its words clicked): marked more strongly, and both brought into view
async function cmtFocus(id, scrollPage) {
  cmt.active = id; if (!cmtOpen()) { state.settings.commentsOpen = true; persistSettings(); if (state.htmlId) cmtSide(); else renderPageSide(); }
  await cmtPaint(); cmtRender();
  const card = cmt.panel.querySelector(`.cmt[data-id="${CSS.escape(id)}"]`); if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (scrollPage) { if (state.htmlId) window.api.commentsHtmlScroll($('#hFrame').src, id); else CommentAnchor.scrollTo(id); }
}
// New comment on the selected words, a thing or a part: the panel opens with a box for it
function cmtStart(sel) {
  if (!sel || !sel.quote) return;
  cmt.draft = { quote: sel.quote.slice(0, 1000), prefix: sel.prefix || '', suffix: sel.suffix || '' };
  if (sel.on === 'page') Object.assign(cmt.draft, { on: 'page', label: 'page' });
  else if (sel.on === 'file' || sel.on === 'part') Object.assign(cmt.draft, { on: sel.on, label: String(sel.label || '').slice(0, 30), ...(sel.on === 'file' ? { file: String(sel.file || '').slice(0, 300), nth: Number(sel.nth) || 0 } : {}) });
  if (!cmtOpen()) { state.settings.commentsOpen = true; persistSettings(); }
  if (state.htmlId) cmtSide(); else renderPageSide();
  getSelection().removeAllRanges(); cmtPaint().then(cmtRender);
}
function cmtSendMenu(btn) {
  const live = agentState.sessions.filter((s) => !s.exited && !s.asleep && s.term);
  if (!live.length) { hint('No agent tab is running. Start one in the agent drawer first.'); return; }
  const w = cmt.where, title = w.kind === 'html' ? ((htmlPageOf(w.pid, w.id) || {}).title || w.id) : pageTitleOf(w.pid, w.id), proj = (state.projects.find((x) => x.id === w.pid) || {}).title || w.pid;
  // sent straight away (a regression test 2026-11-13: typed but not sent, the conversation view showed nothing to explain it);
  // an agent waiting on a question of its own gets it typed only, with a hint
  const go = (s) => {
    const text = `Please look at the open comments on the page "${title}" in ${proj}: read them with the comments tool, then make the changes they ask for and mark each completed, saying what you changed. Reply instead to any you cannot do, and leave those open.`;
    state.drawer = 'agent'; showSession(s.id);
    if (convSend(s, text)) status(`Sent to ${s.title}`);
    else { s.term.paste(text + ' '); hint(`${s.title} is waiting on something of its own, so the message is typed but not sent. Press Enter in its terminal when it is ready.`); }
  };
  const r = btn.getBoundingClientRect();
  showCtx(r.left, r.top - 8 - live.length * 30, live.map((s) => [`${s.title}${s.project ? ' · ' + s.project : ''}`, () => go(s)]));
}

// ----- adding: right-click selected words (Copy, Comment…), or with nothing selected a thing ("Comment on this picture…")
// or the part around the pointer ("Comment on this part…": a paragraph, heading, table…; a regression test 2026-11-13) -----
// With nothing selected: each thing under the pointer, including one behind the text (a regression test 2026-11-13: the Meadow
// video), the part around it, and always the whole page
const CMT_PAGE = { on: 'page', label: 'page', quote: '(the whole page)', prefix: '', suffix: '' };
// Each item says plainly what it is on ("this picture (cake.png)", "this heading", "the video behind (…)"), and hovering it
// outlines that thing on the page first, the way point-and-click feedback tools show what you are pinning to (the maintainer's
// round 3: two items for one thing in different words were confusing)
const cmtItemText = (o) => (o.on === 'file' ? (o.behind ? `Comment on the ${o.label} behind (${o.file})…` : `Comment on this ${o.label} (${o.file})…`) : `Comment on this ${o.label || 'part'}…`);
function cmtPreview(o) {
  if (state.htmlId) { const f = $('#hFrame'); if (f.dataset.src) window.api.commentsHtmlPreview(f.src, o || null).catch(() => {}); }
  else CommentAnchor.preview($('#pDoc'), o || null);
}
function cmtMenu(x, y, sel, opts, text) {
  if (sel) { showCtx(x, y, [['Copy', () => navigator.clipboard.writeText(text || sel.quote).catch(() => problemToast('Could not copy', ''))], ['Comment…', () => cmtStart(sel)]]); return; }
  const list = opts || [];
  showCtx(x, y, [...list.map((o) => [cmtItemText(o), () => { cmtPreview(null); cmtStart(o); }]), ['Comment on the whole page…', () => { cmtPreview(null); cmtStart(CMT_PAGE); }]]);
  const m = document.getElementById('ctx'); if (!m) return;
  [...m.querySelectorAll('button')].forEach((b, i) => { b.addEventListener('mouseenter', () => cmtPreview(list[i] || null)); b.addEventListener('focus', () => cmtPreview(list[i] || null)); });
  if (list.length) cmtPreview(list[0]);   // the first (most likely) one shows at once
  new MutationObserver((ch, ob) => { if (!document.getElementById('ctx')) { ob.disconnect(); cmtPreview(null); } }).observe(document.body, { childList: true, subtree: true });
}
// The "+" in the panel: a general comment on the page as a whole (the maintainer, round 3: a list of every file the page uses grows
// into hundreds of names on a big page; a general note says "the music does not loop" just as well)
let cmtRightAt = null;   // where the right button went down: a drag (turning a 3D model) is not a menu
$('#pDoc').addEventListener('mousedown', (e) => { if (e.button === 2) cmtRightAt = [e.clientX, e.clientY]; }, true);
$('#pDoc').addEventListener('contextmenu', (e) => {
  if (state.editing) return;
  const moved = cmtRightAt && Math.hypot(e.clientX - cmtRightAt[0], e.clientY - cmtRightAt[1]) > 6; cmtRightAt = null;
  if (moved) return;
  const sel = CommentAnchor.selection($('#pDoc')), opts = sel ? [] : CommentAnchor.options($('#pDoc'), e.target, e.clientX, e.clientY);
  e.preventDefault(); e.stopPropagation();
  cmtMenu(e.clientX, e.clientY, sel, opts, sel ? getSelection().toString() : '');
});
// inside a sealed HTML page the comment kit (put there by main/comments.js) sends the selected words, or what is under
// the pointer, on a right-click, at the frame's own coordinates; the menu itself is the app's, outside the page
function cmtFrameMenu(x) {
  const f = $('#hFrame'); if (!state.htmlId || !x) return;
  const ok = (s) => s && typeof s.quote === 'string' && s.quote.trim();
  const clip = (s) => ({ quote: String(s.quote).slice(0, 1000), prefix: String(s.prefix || '').slice(-64), suffix: String(s.suffix || '').slice(0, 64) });
  const sel = ok(x.sel) ? clip(x.sel) : null;
  const opts = sel || !Array.isArray(x.opts) ? [] : x.opts.filter((o) => ok(o) && ['file', 'part'].includes(o.on)).slice(0, 6)
    .map((o) => ({ ...clip(o), on: o.on, label: String(o.label || '').slice(0, 30), file: String(o.file || '').slice(0, 300), nth: Number(o.nth) || 0, behind: !!o.behind }));
  const r = f.getBoundingClientRect();
  cmtMenu(r.left + (Number(x.x) || 0), r.top + (Number(x.y) || 0), sel, opts);
}
// a click on a mark: its comment
$('#pDoc').addEventListener('click', (e) => {
  if (state.editing || e.target.closest('a, button, input, summary') || !getSelection().isCollapsed) return;
  const id = CommentAnchor.hit(e.clientX, e.clientY, cmt.data.threads); if (id) cmtFocus(id, false);
});
window.addEventListener('message', (e) => {
  const f = $('#hFrame'); if (!f || e.source !== f.contentWindow || !e.data || typeof e.data !== 'object') return;
  if (e.data.doughnutContext) { cmtFrameMenu(e.data.doughnutContext); return; }
  if (typeof e.data.doughnutComment === 'string' && cmt.data.threads.some((t) => t.id === e.data.doughnutComment)) cmtFocus(e.data.doughnutComment, false);
});

// ----- changed by an agent (or here) -----
window.api.onCommentsChanged((x) => {
  if (!x) return;
  const kind = x.kind === 'html' ? 'html' : 'page', key = x.pid + '|' + kind + '|' + x.id;
  if (key === cmt.key && cmtKey(cmtWhere()) === key) { cmtLoad(); return; }
  if (x.who) { const k = touchKey(x.pid, kind, x.id); state.touched.add(k); state.touchedBy.set(k, x.who + ' (a comment)'); renderLeft(); }   // quiet: the page's "changed" dot (the maintainer)
});
