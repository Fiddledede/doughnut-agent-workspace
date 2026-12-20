const $ = (s) => document.querySelector(s);
const state = { projects: [], settings: { theme: 'midnight' }, pid: null, bid: null, board: null, assetsUrl: '', view: 'board', tags: [], query: '', drawer: null, open: new Set(), expanded: new Set(), openNotes: new Set(), collapsed: new Set(), collapsedSecs: new Set(), cache: {}, fcache: {}, homeQ: '', homeFilter: 'all' };
const errors = [];
window.addEventListener('error', (e) => errors.push(`${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener('unhandledrejection', (e) => errors.push(`Unhandled promise: ${e.reason}`));

// ----- messages, three levels (agreed with the maintainer 2026-10-17) -----
// status(): the line at the bottom, for confirmations ("Saved").
// hint(): an amber toast for "nothing happened, because…". Up to 3 stack; the same one again counts up in a red box instead of repeating.
//   joke: shown instead once the count reaches 5. Only for harmless "you keep trying something that cannot work", never for a real problem.
// problem(): a red toast for a real failure that stays until closed, with Details (a pop-up until stage 10f), also written with UK date and time to debug/problems.log in the workspace. problemToast(): the same toast without the log, for an action that failed.
//   once: a key for background problems, which pop up once and then stay quiet until problemFixed(key).
const msgLog = [];   // recent messages of every kind, newest last: click the status bar to see them
const logMsg = (kind, text) => {
  const last = msgLog[msgLog.length - 1], now = Date.now();
  if (last && last.kind === kind && last.text === text && now - last.at < HINT_MS) { last.n = (last.n || 1) + 1; last.at = now; return; }   // repeats share one row (×5)
  msgLog.push({ at: now, kind, text }); if (msgLog.length > 30) msgLog.shift();
};
// The status bar keeps the last message with its time (stage 10f: "Ready" said nothing), and looks clickable: it opens Recent messages.
const status = (m) => {
  const s = $('#status'), t = clock(Date.now());
  s.innerHTML = icon('clock', 13); s.append(el('span', 'stext', m), el('span', 'stime', ' · ' + t));
  logMsg('status', m);
};
// "2 agents working" beside it, while any are (10e-notices.js calls this as a tab starts or stops working)
function statusWork() {
  const n = [...NOTICE.values()].filter((x) => x.state === 'working').length, w = $('#working');
  w.hidden = !n; w.replaceChildren(el('span', 'wdot'), `${n} agent${n === 1 ? '' : 's'} working`);
}
// A job that takes a while with no way to say how far it has got (a regression test): a moving bar, what it is doing and the seconds so far, in the status bar.
// statusBusy(text) returns done(); with several at once the newest shows.
const BUSY = new Map(); let busyTick = null, busyN = 0;
function statusBusy(text) { const id = ++busyN; BUSY.set(id, { text: String(text || 'Working'), at: Date.now() }); paintBusy(); return () => { BUSY.delete(id); paintBusy(); }; }
function paintBusy() {
  const w = $('#busy'); if (!w) return;
  if (!BUSY.size) { w.hidden = true; w.replaceChildren(); clearInterval(busyTick); busyTick = null; return; }
  if (!w.firstChild) { const bar = el('span', 'bbar'); bar.append(el('i')); w.append(bar, el('span', 'btext'), el('span', 'btime')); }   // built once, so the bar keeps moving
  const b = [...BUSY.values()].pop();
  w.hidden = false; w.querySelector('.btext').textContent = b.text; w.querySelector('.btime').textContent = ` · ${Math.round((Date.now() - b.at) / 1000)} s`;
  if (!busyTick) busyTick = setInterval(paintBusy, 1000);
}
// Click the dim area around a pop-up to close it, for pop-ups with nothing to lose (Jump to, Help; Settings has its own):
// A drag that starts inside the dialog must not dismiss it.
function closeOnOutside(d) {
  let downOut = false;
  const out = (e) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  const down = (e) => { downOut = e.target === d && out(e); }, up = (e) => { if (downOut && e.target === d && out(e)) d.close(); downOut = false; };
  // the close of a pop-up shut just before this one opened arrives a moment later: only a close of this one ends it
  const end = () => { if (d.open) return; d.removeEventListener('pointerdown', down); d.removeEventListener('click', up); d.removeEventListener('close', end); };
  d.addEventListener('pointerdown', down); d.addEventListener('click', up); d.addEventListener('close', end);
}
const HINT_MS = 8000, hints = new Map();   // text -> { box, msg, cnt, count, joke, timer }; a Map keeps the oldest first
let hintsPaused = false;
// An open pop-up dims everything outside it and makes it untouchable, so the toasts move inside the topmost one
// (like the test ribbon) and come back out when it closes. Settings stays open under other pop-ups, so it is picked last.
// They are kept by reference (the green agent ribbon joins them from 15c), because a pop-up that redraws its contents
// (Settings does on every switch) takes them out of the page with it; watching the pop-up puts them straight back.
const onTop = [$('#toasts')], onTopHosts = new WeakSet();
const onTopKids = new MutationObserver(() => { if (onTop.some((x) => !x.isConnected)) placeToasts(); });
function placeToasts() {
  const open = [...document.querySelectorAll('dialog')].filter((d) => d.open && d.matches(':modal'));
  // Settings is deliberately modeless so the top bar stays usable. Keep notices in it when no real modal is open,
  // while letting a chooser or confirmation above Settings own the toast corner when one is open.
  const settings = $('#setdlg');
  const host = open.filter((d) => d.id !== 'setdlg').pop() || open.pop() || (settings.open ? settings : document.body);
  for (const x of onTop) if (x.parentElement !== host) host.append(x);
  if (host !== document.body && !onTopHosts.has(host)) { onTopHosts.add(host); onTopKids.observe(host, { childList: true }); }
}
document.addEventListener('close', () => setTimeout(placeToasts, 0), true);   // "close" does not bubble, but capture still sees it
// and when a pop-up opens while a notice is already showing (showModal sets the "open" attribute)
new MutationObserver(() => placeToasts()).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
// Nothing plays out of sight (the maintainer, 2026-11-06): a sound or video stops when its pop-up closes or it is taken off the screen
// (a player taken out of the page keeps playing, with nothing left to stop it). Hidden views: render() in 13-jump.js.
const pauseMedia = (root) => { if (root && root.querySelectorAll) root.querySelectorAll('audio, video').forEach((m) => m.pause()); };
document.addEventListener('close', (e) => pauseMedia(e.target), true);
new MutationObserver((list) => {
  for (const m of list) for (const n of m.removedNodes) if (n.nodeType === 1 && !n.isConnected) { if (n.matches('audio, video')) n.pause(); else pauseMedia(n); }
}).observe(document.body, { childList: true, subtree: true });
function hint(text, joke) {
  text = plainCodes(text);
  logMsg('hint', text); placeToasts();
  let h = hints.get(text);
  if (h) {
    h.count++; h.cnt.textContent = String(h.count); h.cnt.hidden = false;
    if (h.joke && h.count >= 5) h.msg.textContent = h.joke;
    h.cnt.classList.remove('pulse'); void h.cnt.offsetWidth; h.cnt.classList.add('pulse');
    armHint(text); return;
  }
  if (hints.size >= 3) dropHint(hints.keys().next().value);   // a fourth pushes out the oldest
  const box = el('div', 'htoast'), msg = el('span', 'hmsg', text), cnt = el('span', 'hcount'), x = xBtn('hx');
  cnt.hidden = true; cnt.title = 'How many times this happened just now';
  x.type = 'button'; x.title = 'Dismiss'; x.setAttribute('aria-label', 'Dismiss'); x.addEventListener('click', () => dropHint(text));
  x.textContent = ''; x.innerHTML = icon('x', 14);
  const sign = el('span', 'hsign'); sign.innerHTML = icon('triangle-alert', 16);
  box.append(sign, msg, cnt, x); onTop[0].append(box);
  hints.set(text, { box, msg, cnt, count: 1, joke: joke || '', timer: 0 }); armHint(text);
}
function armHint(key) { const h = hints.get(key); if (!h) return; clearTimeout(h.timer); if (!hintsPaused) h.timer = setTimeout(() => dropHint(key), HINT_MS); }
function dropHint(key) { const h = hints.get(key); if (!h) return; clearTimeout(h.timer); h.box.remove(); hints.delete(key); }
onTop[0].addEventListener('mouseenter', () => { hintsPaused = true; hints.forEach((h) => clearTimeout(h.timer)); });   // nothing vanishes while you read it
onTop[0].addEventListener('mouseleave', () => { hintsPaused = false; hints.forEach((h, k) => armHint(k)); });
const problemShown = new Set();
function problem(title, text, once) {
  text = plainCodes(text);
  try { window.api.logProblem(title, text).catch(() => {}); } catch { /* preview without the app */ }
  if (once) { if (problemShown.has(once)) return; problemShown.add(once); }
  if (typeof playSound === 'function') playSound('error');   // its sound, if switched on (10e-notices.js)
  problemToast(title, text);
}
// A problem stays in the toast corner until closed, with Details for the whole message (stage 10f, the maintainer: redesign what the
// research says could be better). It was a pop-up, which stops whatever you are doing; NN/g keeps pop-ups for severe errors
// that need you to act, and every problem here only offered OK. The same problem again counts up instead of stacking.
const problems = new Map();   // title + text -> { box, cnt, n }
// A close (×) button drawn with the app's own X icon, not a typed character (step 18c: characters were standing in for icons)
const xBtn = (cls = '') => { const b = el('button', cls); b.type = 'button'; b.innerHTML = icon('x', 14); b.setAttribute('aria-label', 'Close'); return b; };
function problemToast(title, text) {
  text = plainCodes(String(text || '')); logMsg('problem', title + ': ' + text);
  const key = title + '|' + text, had = problems.get(key);
  if (had) { had.n++; had.cnt.textContent = String(had.n); had.cnt.hidden = false; return; }
  if (problems.size >= 3) { const [k, o] = problems.entries().next().value; o.box.remove(); problems.delete(k); }
  const box = el('div', 'ptoast'), sign = el('span', 'psign'), body = el('div', 'pbody'), cnt = el('span', 'hcount'), x = el('button', 'hx');
  sign.innerHTML = icon('circle-x', 16); cnt.hidden = true; cnt.title = 'How many times this happened just now';
  body.append(el('b', '', title), el('span', 'ptext', text));
  const more = el('button', 'linkish', 'Details'); more.type = 'button'; more.addEventListener('click', () => { drop(); notice(title, text + ' (Also saved in debug/problems.log in your workspace.)'); });
  body.append(more);
  x.type = 'button'; x.innerHTML = icon('x', 14); x.title = 'Close'; x.setAttribute('aria-label', 'Close');
  const drop = () => { box.remove(); problems.delete(key); };
  x.addEventListener('click', drop);
  box.setAttribute('role', 'alert'); box.append(sign, body, cnt, x); onTop[0].append(box); placeToasts();
  problems.set(key, { box, cnt, n: 1 });
}
const problemFixed = (key) => problemShown.delete(key);
function openRecent() {   // Recent messages (click the status bar): newest first, each kind with its icon (stage 10f)
  const d = $('#dlg'); if (d.open) return;
  const SIGN = { status: ['clock', 'r-status', 'Message'], hint: ['triangle-alert', 'r-hint', 'Nothing happened'], problem: ['circle-x', 'r-problem', 'Problem'] };
  helpBox('Recent messages', (f) => {
    const list = el('div', 'recent'); list.tabIndex = 0; list.setAttribute('aria-label', 'Recent messages');   // scrolls by keyboard too (step 18)
    [...msgLog].reverse().forEach((m) => {
      const r = el('div', 'rrow'), [ic, c, what] = SIGN[m.kind], s = el('span', 'rsign ' + c); s.innerHTML = icon(ic, 14); s.title = what;
      const t = el('span', 'rtext', m.text); if (m.n > 1) t.append(el('span', 'rn', '×' + m.n));
      r.append(el('span', 'rtime', clock(m.at)), s, t); list.append(r);
    });
    if (!msgLog.length) list.append(el('p', 'rnote', 'Nothing yet. Messages from this run of the app appear here.'));
    f.append(list, el('p', 'nphint', 'Problems are also saved, with the date and time, in debug/problems.log in your workspace.'));
  });
}
$('#status').addEventListener('click', openRecent);
$('#status').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRecent(); } });
$('#status').title = 'Recent messages';
// buttons in index.html name their icon (data-icon); it goes before any words they have
const fillIcons = (root = document) => root.querySelectorAll('[data-icon]').forEach((b) => { if (!b.querySelector(':scope > svg.ic')) b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon, 16)); });
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const toggle = (set, k) => (set.has(k) ? set.delete(k) : set.add(k));
const project = () => state.projects.find((p) => p.id === state.pid);
// Exit codes always come with a plain reason (house rule: no code without words). Only codes we are sure of are named.
const EXIT_REASONS = {
  0: 'finished normally', 1: 'ended with an error', 9009: 'command not found',   // 9009: Windows' "is not recognized" message
  127: 'command not found', 130: 'stopped with Ctrl+C',
  3221225786: 'stopped with Ctrl+C or the window closed', [-1073741510]: 'stopped with Ctrl+C or the window closed',
  3221225477: 'the program crashed', [-1073741819]: 'the program crashed'
};
const codeText = (code) => code == null ? '' : `code ${code} (${EXIT_REASONS[code] || 'see the program\'s own help for what this code means'})`;
// The system's own error codes that can turn up inside a message ("EBUSY: resource busy or locked, …") get their reason too.
const SYS_REASONS = { EBUSY: 'the file is open in another program', EPERM: 'Windows did not allow it', EACCES: 'no permission', ENOENT: 'not found',
  ENOSPC: 'the drive is full', EEXIST: 'something with that name is already there', ENOTEMPTY: 'the folder is not empty', EMFILE: 'too many files open at once',
  ETIMEDOUT: 'it took too long to answer', ECONNREFUSED: 'nothing answered at that address' };
const plainCodes = (text) => String(text ?? '').replace(/\b(E[A-Z]{3,12})\b(?! \()/g, (m) => (SYS_REASONS[m] ? `${m} (${SYS_REASONS[m]})` : m));

// A file put back after going missing gets a fresh address, so the app does not reuse the failed attempt it remembers.
const assetVer = {};
const assetQ = (name) => (assetVer[name] ? '?v=' + assetVer[name] : '');

// ----- multi-select in the left panel: Ctrl+click adds or removes one item, Shift+click picks a range, Esc clears -----
// Shared by the Tools tab (14a-tools.js) and the Files tab (07a-file-select.js). `order` is the rows in screen order.
const makeSelection = () => ({ keys: new Set(), anchor: null, order: [] });
function selClick(sel, key, e) {   // true when the click only changed the selection (so the row should not open)
  if (e.shiftKey && sel.anchor && sel.order.includes(sel.anchor)) {
    const i = sel.order.indexOf(sel.anchor), j = sel.order.indexOf(key);
    if (!(e.ctrlKey || e.metaKey)) sel.keys.clear();
    sel.order.slice(Math.min(i, j), Math.max(i, j) + 1).forEach((k) => sel.keys.add(k)); return true;
  }
  if (e.ctrlKey || e.metaKey || e.shiftKey) { if (sel.keys.has(key)) sel.keys.delete(key); else sel.keys.add(key); sel.anchor = key; return true; }
  sel.keys.clear(); sel.keys.add(key); sel.anchor = key; return false;   // a plain click selects just this one
}

async function save() {
  state.cache[state.pid + '/' + state.bid] = state.board.items;
  if (state.fcache && state.fcache[state.pid]) state.fcache[state.pid].stale = true;
  await window.api.saveBoard(state.pid, state.bid, state.board);
  $('#saved').textContent = 'Autosaved ' + clock(Date.now());
}
