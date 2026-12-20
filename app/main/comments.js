// Page comments (feature area, agreed with the maintainer 2026-11-13: design notes H7). Comments sit
// beside a page, never in it: "<page file>.comments.json" in the pages folder ("Lighting.md.comments.json"), so agents
// editing the page cannot mangle them and the page's text stays clean. Each comment keeps its words with a little before
// and after (src/12f-comment-anchor.js finds them again). People and agents both comment; agents need no approval at any
// trust level (a comment never changes the page; every tool call is in the activity log; a comment can be deleted), and
// may complete one ("resolve" in the file) once it is done, or say it needed no change. The screen part is src/12g-comments.js.
// A sealed HTML page is reached only from here, through its frame (webFrameMain.executeJavaScript, checked 2026-11-13):
// the screen cannot reach into it, and the page cannot reach out.
const { ipcMain } = require('electron');
const fs = require('fs');
const { S } = require('./state');
const { htmlFile, pageFile, readJson, toWin, writeJson } = require('./util');
const { commentAnchorKit } = require('../src/12f-comment-anchor.js');

const LIMITS = { threads: 300, text: 4000, quote: 1000, msgs: 100 };
const fileOf = (pid, kind, id) => (kind === 'html' ? htmlFile(pid, id) : pageFile(pid, id));
const commentsFile = (pid, kind, id) => fileOf(pid, kind, id) + '.comments.json';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clean = (s, n) => String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim().slice(0, n);

// What a comment is on (a regression test 2026-11-13): words (the default), a thing shown on the page (a picture, video, sound, 3D
// model or file: its file name, and which one if it is shown more than once), or a part (a paragraph, heading, table…,
// found by its opening words and outlined whole). label is what the person and agents read: "picture", "table"…
const what = (t) => (t.on === 'file' ? { on: 'file', file: clean(t.file, 300), nth: Math.max(0, Math.floor(Number(t.nth) || 0)), label: clean(t.label, 30) || 'file' }
  : t.on === 'part' ? { on: 'part', label: clean(t.label, 30) || 'part' } : t.on === 'page' ? { on: 'page', label: 'page' } : {});   // page: the page as a whole (the "+" in the panel)
// Read a page's comments; anything malformed is left out, so a hand-edited file never breaks the page
function load(pid, kind, id) {
  const j = readJson(commentsFile(pid, kind, id), null), out = { next: 1, threads: [] };
  if (!j || !Array.isArray(j.threads)) return out;
  const by = (b) => (b && typeof b === 'object' ? { kind: b.kind === 'agent' ? 'agent' : 'person', name: clean(b.name, 120), agent: clean(b.agent, 40), pty: Number(b.pty) || 0 } : { kind: 'person', name: '' });
  for (const t of j.threads) {
    if (!t || typeof t !== 'object' || !t.id || !String(t.quote || '').trim() || !Array.isArray(t.msgs)) continue;
    out.threads.push({ id: String(t.id), n: Number(t.n) || 0, ...what(t), quote: clean(t.quote, LIMITS.quote), prefix: String(t.prefix || '').slice(0, 64), suffix: String(t.suffix || '').slice(0, 64),
      at: Number(t.at) || 0, open: t.open !== false, resolved: t.resolved && typeof t.resolved === 'object' ? { by: by(t.resolved.by), at: Number(t.resolved.at) || 0, nochange: t.resolved.nochange === true } : null,
      msgs: t.msgs.filter((m) => m && String(m.text || '').trim()).map((m) => ({ id: String(m.id || newId()), at: Number(m.at) || 0, by: by(m.by), text: clean(m.text, LIMITS.text) })) });
  }
  out.next = Math.max(Number(j.next) || 1, ...out.threads.map((t) => t.n + 1));
  out.threads.filter((t) => !t.n).forEach((t) => { t.n = out.next++; });
  return out;
}
function save(pid, kind, id, data, who) {
  const f = commentsFile(pid, kind, id);
  if (!data.threads.length) { try { fs.unlinkSync(f); } catch { /* there was none */ } }
  else writeJson(f, { note: 'Comments on the page beside this file, kept by Doughnut Workspace. Agents: use the comments tool rather than editing this file.', next: data.next, threads: data.threads });
  toWin('comments-changed', { pid, kind, id, who: who && who.kind === 'agent' ? who.name : '' });
  return data;
}
// One change: add, reply, resolve, reopen or delete. who: { kind: 'person' } or { kind: 'agent', name, agent, pty }.
// Read, changed and written in one go (no waiting in between), so two changes cannot overwrite each other.
function change(pid, kind, id, op, who) {
  if (!fs.existsSync(fileOf(pid, kind, id))) throw new Error('That page was not found. It may have been renamed or deleted.');
  const data = load(pid, kind, id), now = Date.now(), text = clean(op.text, LIMITS.text);
  const t = op.thread ? data.threads.find((x) => x.id === String(op.thread) || x.n === Number(op.thread)) : null;
  if (op.action !== 'add' && !t) throw new Error('That comment was not found. It may have been deleted.');
  if (op.action === 'add') {
    const quote = clean(op.quote, LIMITS.quote);
    if (!quote) throw new Error('A comment needs the words it is about.');
    if (!text) throw new Error('A comment needs some text.');
    if (data.threads.length >= LIMITS.threads) throw new Error(`A page holds at most ${LIMITS.threads} comments. Delete some resolved ones first.`);
    if (op.on === 'file' && !clean(op.file, 300)) throw new Error('A comment on a file needs its name.');
    const th = { id: newId(), n: data.next++, ...what(op), quote, prefix: String(op.prefix || '').slice(-64), suffix: String(op.suffix || '').slice(0, 64), at: now, open: true, resolved: null, msgs: [{ id: newId(), at: now, by: who, text }] };
    data.threads.push(th); save(pid, kind, id, data, who); return th;
  }
  if (op.action === 'reply') {
    if (!text) throw new Error('A reply needs some text.');
    if (t.msgs.length >= LIMITS.msgs) throw new Error('That comment has too many replies; start a new one.');
    t.msgs.push({ id: newId(), at: now, by: who, text });
  } else if (op.action === 'resolve') {
    if (text) t.msgs.push({ id: newId(), at: now, by: who, text });
    t.open = false; t.resolved = { by: who, at: now, nochange: op.nochange === true };
  } else if (op.action === 'reopen') { t.open = true; t.resolved = null; }
  else if (op.action === 'delete') data.threads = data.threads.filter((x) => x !== t);
  else throw new Error('Unknown change.');
  save(pid, kind, id, data, who); return t;
}
// A page renamed (rename-page in main/files.js): its comments go with it
function moved(pid, kind, from, to) {
  const a = commentsFile(pid, kind, from), b = commentsFile(pid, kind, to);
  if (a !== b && fs.existsSync(a) && !fs.existsSync(b)) { try { fs.renameSync(a, b); } catch { /* left behind: the page still opens without them */ } }
}

// ----- the screen -----
ipcMain.handle('comments-load', (e, pid, kind, id) => load(pid, kind === 'html' ? 'html' : 'page', id));
ipcMain.handle('comments-change', (e, pid, kind, id, op) => { change(pid, kind === 'html' ? 'html' : 'page', id, op || {}, { kind: 'person', name: '' }); return load(pid, kind === 'html' ? 'html' : 'page', id); });

// ----- inside a sealed HTML page -----
// The page frame showing this address (the screen passes the frame's src), or null
const sameUrl = (a, b) => { try { return decodeURI(new URL(a).href) === decodeURI(new URL(b).href); } catch { return a === b; } };
const frameAt = (url) => { const w = S.win; if (!w || w.isDestroyed()) return null; try { return w.webContents.mainFrame.framesInSubtree.find((f) => /^dwh:/.test(f.url) && sameUrl(f.url, url)) || null; } catch { return null; } };
// The kit, put into the frame once per load. A click on a mark, and a right-click on selected words (for the screen's
// Copy and Comment… menu, at the frame's own coordinates), tell the screen by postMessage, which only reaches the app's
// own window; it checks that the message came from the page frame. Electron's own right-click event could not be relied
// on to name the frame (a check on 2026-11-13 named the main window for a click inside the frame), so the page does it.
const KIT = `(() => { if (!window.__doughnutComments) { const K = window.__doughnutComments = (${commentAnchorKit.toString()})(); window.__doughnutList = [];
  try { const st = new CSSStyleSheet(); st.replaceSync('::highlight(dwc){background-color:rgba(255,190,40,.38)}::highlight(dwc-on){background-color:rgba(255,160,0,.7)}[data-dwc]{outline:2px solid rgba(255,170,0,.7)!important;outline-offset:3px}[data-dwc=on]{outline:3px solid rgba(255,140,0,.95)!important}[data-dwc-try]{outline:3px dashed rgba(255,140,0,.95)!important;outline-offset:3px}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, st]; } catch { /* no marks, comments still work */ }
  document.addEventListener('click', (e) => { const id = K.hit(e.clientX, e.clientY, window.__doughnutList); if (id) parent.postMessage({ doughnutComment: id }, '*'); }, true);
  let down = null; document.addEventListener('mousedown', (e) => { if (e.button === 2) down = [e.clientX, e.clientY]; }, true);
  document.addEventListener('contextmenu', (e) => { const moved = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6; down = null; if (moved) return;
    const sel = K.selection(document.body), opts = sel ? [] : K.options(document.body, e.target, e.clientX, e.clientY); e.preventDefault(); parent.postMessage({ doughnutContext: { x: e.clientX, y: e.clientY, sel, opts } }, '*'); }, true); } return window.__doughnutComments; })()`;
async function inFrame(url, body) {
  const f = frameAt(url); if (!f) return null;
  try { return await f.executeJavaScript(`(() => { const K = ${KIT}; ${body} })()`); } catch { return null; }
}
ipcMain.handle('comments-html-paint', (e, url, list, active) => inFrame(url, `window.__doughnutList = ${JSON.stringify(list || [])}; return K.paint(document.body, window.__doughnutList, ${JSON.stringify(String(active || ''))});`));
ipcMain.handle('comments-html-preview', (e, url, o) => inFrame(url, `return K.preview(document.body, ${JSON.stringify(o && typeof o === 'object' ? o : null)});`));
ipcMain.handle('comments-html-scroll', (e, url, id) => inFrame(url, `return K.scrollTo(${JSON.stringify(String(id))});`));

module.exports = { LIMITS, change, load, moved };
