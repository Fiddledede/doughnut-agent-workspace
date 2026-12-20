// The app's own MCP server: the local web server agents reach through mcp/doughnut-mcp.js, permission for changes,
// who changed what, and page pictures.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { shotWins } = require('./fence');
const { S } = require('./state');
const { logProblem, mcpAnswer, pageTitle, projectsDir, readJson, toWin, writeJson } = require('./util');
const Win = require('./window');
const Terms = require('./terminals');
const Helpers = require('./plugin-helpers');
const McpTools = require('./mcp-tools');

// ---------- the app's own MCP server ----------
// Agents start mcp/doughnut-mcp.js (registered as the built-in "doughnut" tool), which passes each tool call to this small
// web server. It listens on 127.0.0.1 only, so nothing outside this PC can reach it, and every call must carry the secret key
// the app makes at each start. The key and port go in the connection file in the workspace, with the tool list, so agents
// still see the tools (and get a plain "the app isn't open" answer) while the app is closed.
// The app is the referee: permission checks belong here, not in the small program, because an agent can read the key and
// call this server directly. The session an agent names is its own word: fine for labels, not proof.
const connectFile = () => path.join(S.root, 'mcp-connection.json');
let mcpKey = '';

// ----- pictures of pages -----
// A hidden, offscreen window loads the app in picture mode (index.html?shot=1, see 16-startup.js): only the page, in the
// current theme and page settings. It may only use read-only actions (shotWins, at the top of this file). The page is cut
// into parts about 1400 px tall, because agents shrink tall pictures until the text cannot be read.
const SHOT_PART = 1400, SHOT_MAX = 4;
async function pagePicture(pid, pageId, width, first) {
  const w = new BrowserWindow({ show: false, width, height: SHOT_PART, useContentSize: true, backgroundColor: Win.startBg(),
    webPreferences: { preload: path.join(S.APP, 'preload.js'), contextIsolation: true, nodeIntegration: false, offscreen: true, autoplayPolicy: 'document-user-activation-required' } });
  w.webContents.setAudioMuted(true);   // a picture makes no sound (a regression test 2026-11-07: a page's music played at every picture)
  shotWins.add(w.webContents.id);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  try {
    await w.loadFile('index.html', { query: { shot: '1' } });
    const height = await w.webContents.executeJavaScript(`window.__shotPage(${JSON.stringify(pid)}, ${JSON.stringify(pageId)})`);
    const view = (await w.webContents.executeJavaScript('window.innerHeight')) || SHOT_PART;   // what the window really shows, so no strip falls between parts
    const total = Math.max(1, Math.ceil(height / view)), parts = [];
    for (let i = first - 1; i < total && parts.length < SHOT_MAX; i++) {
      const y = i * view, h = Math.min(view, height - y);
      await w.webContents.executeJavaScript(`window.scrollTo(0, ${y}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      await new Promise((r) => setTimeout(r, 120));
      const top = await w.webContents.executeJavaScript('Math.round(window.scrollY)');   // the last part scrolls less than asked
      const img = await w.webContents.capturePage({ x: 0, y: y - top, width, height: h });
      parts.push(img.toPNG().toString('base64'));
    }
    return { total, first, parts };
  } finally { shotWins.delete(w.webContents.id); w.destroy(); }
}

// An HTML page's picture: the page loaded straight from its sealed address (main/html-pages.js) in a hidden window with
// no bridge to the app (no preload) and the same rules sent with the page, so it can do no more than in its box.
async function htmlPagePicture(pid, id, width, first) {
  const { codeOf } = require('./html-pages'), file = require('./util').htmlFile(pid, id);
  if (!fs.existsSync(file)) throw mcpAnswer('That HTML page was not found.');
  const w = new BrowserWindow({ show: false, width, height: SHOT_PART, useContentSize: true, backgroundColor: '#ffffff',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true, autoplayPolicy: 'document-user-activation-required' } });
  w.webContents.setAudioMuted(true);   // silent, and nothing starts by itself (a regression test 2026-11-07: the Meadow music played at every picture)
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  try {
    await w.loadURL(`dwh://${codeOf(pid)}/pages/${encodeURIComponent(path.basename(file))}`);
    await new Promise((r) => setTimeout(r, 600));   // pictures and the page's own scripts settle
    const height = await w.webContents.executeJavaScript('Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)');
    const view = (await w.webContents.executeJavaScript('window.innerHeight')) || SHOT_PART;
    const total = Math.max(1, Math.ceil(height / view)), parts = [];
    for (let i = first - 1; i < total && parts.length < SHOT_MAX; i++) {
      const y = i * view, h = Math.min(view, height - y);
      await w.webContents.executeJavaScript(`window.scrollTo(0, ${y}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      await new Promise((r) => setTimeout(r, 120));
      const top = await w.webContents.executeJavaScript('Math.round(window.scrollY)');
      parts.push((await w.webContents.capturePage({ x: 0, y: y - top, width, height: h })).toPNG().toString('base64'));
    }
    return { total, first, parts };
  } finally { w.destroy(); }
}

// ----- changes by agents -----
// Who is asking: the session file an agent names (DOUGHNUT_SESSION) points to one of the app's tabs; anything else is an
// agent outside the app. The screen knows each tab's trust level, so every change goes there first (mcp-ask): Accept edits
// and above are let through at once, Ask (and agents outside the app) get a pop-up. The answer waits up to 10 minutes.
const sessionOf = (p) => { const m = /session-(\d+)\.txt$/i.exec(String(p || '')); const id = m ? Number(m[1]) : 0; return id && Terms.ptys.has(id) ? id : 0; };
const mcpAsks = new Map();
 let mcpAskN = 0;
const MCP_WAIT = 10 * 60000;
ipcMain.on('mcp-answer', (e, n, r) => { const f = mcpAsks.get(n); if (f) f(r); });
function mcpAllow(who, change) {
  return new Promise((resolve, reject) => {
    if (!S.win || S.win.isDestroyed()) return reject(mcpAnswer('The app window is not open, so nothing was changed.'));
    const n = ++mcpAskN, name = String((readJson(S.settingsFile, {}) || {}).userName || '').trim() || 'The person using the app';
    const done = (r) => {
      clearTimeout(timer); mcpAsks.delete(n); r = r || {};
      if (r.ok) return resolve(change && change.returnAnswer ? r : r.label || 'An agent');
      reject(mcpAnswer(r.timeout ? `Nobody answered within 10 minutes, so nothing was changed. ${name} may be away: ask again later.`
        : `${name} said no, so nothing was changed.` + (r.reason ? ` Their reason: ${r.reason}` : '')));
    };
    const timer = setTimeout(() => { toWin('mcp-ask-cancel', n); done({ timeout: true }); }, MCP_WAIT);
    mcpAsks.set(n, done);
    toWin('mcp-ask', n, { ...change, pty: who.pty });
  });
}
// offer_choices (to-do 9, stage 4c): the screen shows 2 to 4 options side by side and the person picks one, writes notes,
// or closes it. The answer comes back like an Ask answer, waiting up to 10 minutes (or `wait`). Busy people get a notice, not a window.
function mcpChoose(who, offer, wait = MCP_WAIT) {
  return new Promise((resolve) => {
    if (!S.win || S.win.isDestroyed()) return resolve({ closed: true, gone: true });
    const n = ++mcpAskN;
    const done = (r) => { clearTimeout(timer); mcpAsks.delete(n); resolve(r || { closed: true }); };
    const timer = setTimeout(() => { toWin('mcp-choices-cancel', n); done({ timeout: true }); }, wait);
    mcpAsks.set(n, done);
    toWin('mcp-choices', n, { ...offer, pty: who.pty });
  });
}
// ask_for_tool (feature area): always asks, whatever the tab's trust level, because it changes which tools agents get.
// The answer: { ok, restart } (restart: the person ticked "restart the tab when it has finished").
function mcpToolAsk(who, ask) {
  return new Promise((resolve) => {
    if (!S.win || S.win.isDestroyed()) return resolve({ gone: true });
    const n = ++mcpAskN;
    const done = (r) => { clearTimeout(timer); mcpAsks.delete(n); resolve(r || {}); };
    const timer = setTimeout(() => { toWin('mcp-ask-cancel', n); done({ timeout: true }); }, MCP_WAIT);
    mcpAsks.set(n, done);
    toWin('mcp-tool-ask', n, { ...ask, pty: who.pty });
  });
}
// code_project setup (feature area): making a project a code project, or moving it to another folder, always asks,
// whatever the tab's trust level: it decides which folder on the PC agents start in. The answer: { ok, reason }.
function mcpCodeAsk(who, ask) {
  return new Promise((resolve) => {
    if (!S.win || S.win.isDestroyed()) return resolve({ gone: true });
    const n = ++mcpAskN;
    const done = (r) => { clearTimeout(timer); mcpAsks.delete(n); resolve(r || {}); };
    const timer = setTimeout(() => { toWin('mcp-ask-cancel', n); done({ timeout: true }); }, MCP_WAIT);
    mcpAsks.set(n, done);
    toWin('mcp-code-ask', n, { ...ask, pty: who.pty });
  });
}
// show_in_app: the screen decides (idle: go there; busy: offer a "Take me there" ribbon) and says which it did.
function mcpScreen(who, target) {
  return new Promise((resolve) => {
    if (!S.win || S.win.isDestroyed()) return resolve({});
    const n = ++mcpAskN, timer = setTimeout(() => { mcpAsks.delete(n); resolve({}); }, 10000);
    mcpAsks.set(n, (r) => { clearTimeout(timer); mcpAsks.delete(n); resolve(r || {}); });
    toWin('mcp-show', n, { ...target, pty: who.pty });
  });
}
// Agents' writes are not marked as the app's own, so the usual "changed" dot and live reload happen, now with who did it.
// Agents sharing safely: each write remembers which session made it and a fingerprint of what it wrote, so a refused
// write can say who changed the page, and a second session changing the same page or board within OVERLAP_MS is noticed:
// the agent hears about it in its answer, and the screen shows a notice once (two agents may have been given the same job).
const agentWrote = new Map();   // full path -> { who (label), key (session), t, v (fingerprint) }
const OVERLAP_MS = 10 * 60000;
const pageVersion = (text) => require('crypto').createHash('sha1').update(String(text)).digest('hex').slice(0, 10);
// One change per file at a time: the last check, the move to the Recycle Bin and the write happen together, so two agents
// answered at the same moment cannot both pass the check before either has written (seen in testing).
const fileTurns = new Map();   // full path -> the change in progress
function oneAtATime(f, fn) {
  const k = path.resolve(f), prev = fileTurns.get(k) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  fileTurns.set(k, next); next.finally(() => { if (fileTurns.get(k) === next) fileTurns.delete(k); }).catch(() => {});
  return next;
}
function changedBy(f) {   // for a refusal: who made the version that is there now, if an agent did
  const w = agentWrote.get(path.resolve(f)); let now = null; try { now = fs.readFileSync(f, 'utf8'); } catch { /* gone */ }
  if (now === null) return 'it has been deleted or renamed';
  return w && w.v === pageVersion(now) ? `changed by ${w.who}, ${Math.max(1, Math.round((Date.now() - w.t) / 60000))} min ago` : 'changed in the app or by another program';
}
// Before an agent changes something: another session changed it in the last OVERLAP_MS, so it may be doing the same job.
// (a regression test, 2026-10-20: the notice after the fact came too late to stop either agent; this warns the second one first.)
// An earlier writer whose agent has said "finished" since it wrote (step 2a's signals) is not still on the
// job, so one agent following another is not an overlap (a regression test 2026-10-27: Codex added to a page Claude Code had just
// finished with). Antigravity sends no such signal, so it is still noticed.
function stillOnIt(w) {
  const pty = sessionOf(w.key);
  return !(pty && require('./notices').finishedAt(pty) > w.t);
}
function recentOther(f, from) {
  const w = agentWrote.get(path.resolve(f)), key = (from && from.session) || '';
  if (!w || !key || !w.key || w.key === key || Date.now() - w.t > OVERLAP_MS || !stillOnIt(w)) return '';
  return `\nNote: ${w.who} changed this ${Math.max(1, Math.round((Date.now() - w.t) / 60000))} min ago. If you may both have been asked to do the same thing, check what it did first, and ask the person before adding to it.`;
}
function agentWrite(f, text, who, from) {
  const full = path.resolve(f), prev = agentWrote.get(full), key = (from && from.session) || '', now = Date.now();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  agentWrote.set(full, { who, key, t: now, v: pageVersion(text) });
  const tmp = f + '.tmp'; fs.writeFileSync(tmp, text, 'utf8'); fs.renameSync(tmp, f);
  if (!prev || !key || !prev.key || prev.key === key || now - prev.t > OVERLAP_MS || !stillOnIt(prev)) return '';
  const mins = Math.max(1, Math.round((now - prev.t) / 60000)), rel = path.relative(projectsDir(), full).split(path.sep);
  const kind = rel[1] === 'boards' ? 'board' : 'page', id = path.basename(full).replace(/\.(md|json)$/i, '');
  toWin('agent-overlap', { pid: rel[0], kind, id, title: kind === 'page' ? pageTitle(text, id) : ((JSON.parse(text) || {}).title || id), a: prev.who, b: who, mins });
  return ` Note: ${prev.who} also changed this ${kind} ${mins} min ago. If you two may be doing the same job, say so to the person using the app.`;
}
// A card an agent adds while the board is open on screen must survive the screen saving its older copy of that board:
// save-board puts back agent cards added since the screen last loaded the board.
const boardLoaded = new Map(), agentCards = new Map();   // "pid|bid" -> time loaded; "pid|bid" -> [{ id, t }]
function writeConnect(running = !!S.mcpPort) {
  if (!S.root) return;
  try {
    const user = String((readJson(S.settingsFile, {}) || {}).userName || '').trim();   // what agents call you, if you gave a name
    writeJson(connectFile(), { running, port: running ? S.mcpPort : 0, key: running ? mcpKey : '', version: app.getVersion(), user,
      tools: [...McpTools.MCP_TOOLS, ...Helpers.pluginTools()].map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),   // plugin tools too (helpers)
      note: 'Written by Doughnut Workspace for its MCP server. Do not edit; it changes at every start.' });
  } catch (err) { logProblem('MCP server', 'Its connection file could not be written: ' + err.message); }
}
function startMcpServer() {
  const http = require('http'), crypto = require('crypto');
  mcpKey = crypto.randomBytes(24).toString('hex');
  const keyOk = (k) => { const a = Buffer.from(String(k || '')), b = Buffer.from(mcpKey); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  const answer = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  S.mcpServer = http.createServer((req, res) => {
    // web pages send an Origin header; the small program never does, so a page in a browser cannot use this server
    if (req.method !== 'POST' || !['/call', '/notify'].includes(req.url) || req.headers.origin || !keyOk(req.headers['x-doughnut-key'])) return answer(res, 403, { error: 'Not allowed.' });
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { body += d; if (body.length > 5e6) req.destroy(); });
    req.on('end', async () => {
      let call; try { call = JSON.parse(body); } catch { return answer(res, 400, { error: 'The request could not be read.' }); }
      if (req.url === '/notify' && call.agent === 'agy-status') return answer(res, 200, { ok: require('./usage').fromAgyStatus(call.payload, sessionOf(call.session)) });   // Antigravity's status line (main/usage.js)
      if (req.url === '/notify' && call.agent === 'claude-status') return answer(res, 200, { ok: require('./usage').fromStatus(call.payload, sessionOf(call.session)) });   // Claude Code's status line: context size and plan limits (main/usage.js)
      if (req.url === '/notify' && call.agent === 'claude-ask') return require('./agent-asks').fromHook(call, sessionOf(call.session), res, answer);   // Claude Code's permission question, answered in the app; the reply waits for the person (main/agent-asks.js)
      if (req.url === '/notify' && call.agent === 'claude-question') return require('./agent-asks').fromQuestionHook(call, sessionOf(call.session), res, answer);   // Claude Code's structured AskUserQuestion, answered in the conversation
      if (req.url === '/notify') return answer(res, 200, { ok: require('./notices').fromAgent(call, sessionOf(call.session)) });   // an agent's hook: finished, waiting (main/notices.js)
      const pt = Helpers.pluginTools(true).find((t) => t.name === call.tool);
      const tool = McpTools.MCP_TOOLS.find((t) => t.name === call.tool) || (pt && { name: pt.name, run: (a, w) => Helpers.callPluginTool(pt.h, pt.name, a, { label: Terms.ptyLabel(w.pty) }) });
      if (!tool && Helpers.switchedOff.has(call.tool)) return answer(res, 200, { error: `${call.tool} is switched off (it belongs to ${Helpers.switchedOff.get(call.tool)}, in Settings > Add-ons). Carry on without it.` });
      if (!tool) return answer(res, 200, { error: `There is no tool called "${call.tool}". Its list may be out of date: start a new session to refresh it.` });
      const who = { session: String(call.session || ''), pty: sessionOf(call.session) };
      require('./crews').seen(who.pty);   // a tool call is a sign of life for the agent's task claims (main/tasks.js)
      const log = (err) => { try { require('./activity').fromTool(tool.name, call.args, who, err); } catch { /* the log never stops a tool */ } };
      try {
        const out = await tool.run(call.args || {}, who); log();
        // the project's brief and notes, at the top of the first answer about a project in each session (main/brief.js)
        let lead = ''; try { const p = call.args && call.args.project ? require('./util').mcpProject(call.args.project) : null; if (p) lead = require('./brief').briefLead(p.id, p.title, who); } catch { /* not a project: nothing to add */ }
        if (lead && out && out.content) { const t = out.content.find((x) => x.type === 'text'); if (t) t.text = lead + t.text; else out.content.unshift({ type: 'text', text: lead }); }
        answer(res, 200, out && out.content ? out : { text: lead ? lead + out : out });   // text, or { content } with pictures
      }
      catch (err) { log(err); if (err.plain) return answer(res, 200, { error: err.message }); logProblem('MCP server', `${tool.name} failed: ${err.message}`); answer(res, 200, { error: `${tool.name} failed: ${err.message}` }); }
    });
  });
  S.mcpServer.on('error', (err) => { S.mcpError = err.message; S.mcpPort = 0; logProblem('MCP server', 'It could not start: ' + err.message); writeConnect(false); });
  S.mcpServer.listen(0, '127.0.0.1', () => { S.mcpPort = S.mcpServer.address().port; S.mcpError = ''; writeConnect(true); });   // port 0: Windows picks a free one
}

// After an agent deletes something (feature area): the screen refreshes Recently deleted, and when one session deletes
// more than MANY_DELETES things within a few minutes it shows a hint, not a pop-up, so long unattended jobs never stall.
const MANY_DELETES = 5, MANY_MS = 5 * 60000, deletesBy = new Map();   // session (or label) -> times
function agentDeleted(who, label) {
  const k = (who && who.session) || label, now = Date.now(), times = [...(deletesBy.get(k) || []).filter((x) => now - x < MANY_MS), now];
  deletesBy.set(k, times);
  toWin('deleted-changed', times.length > MANY_DELETES ? { who: label, n: times.length } : null);
}
Object.assign(module.exports, { agentCards, agentDeleted, agentWrite, agentWrote, boardLoaded, changedBy, connectFile, htmlPagePicture, mcpAllow, mcpChoose, mcpCodeAsk, mcpScreen, mcpToolAsk, oneAtATime, pagePicture, pageVersion, recentOther, startMcpServer, writeConnect });
