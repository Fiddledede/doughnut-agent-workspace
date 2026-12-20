// ---------- agent sessions: starting, waking, remembering and closing them ----------
// A session is one tab: a terminal (10a-terminal.js) running an agent or PowerShell, or an asleep tab waiting for Resume.
// pending: output that arrived before its tab was ready. termHost: holds every tab's terminal box; only the open one shows.
const pending = new Map();
const termHost = el('div', 'agent-host');

function fitActive() {
  const S = agentState, s = S.sessions.find((x) => x.id === S.active);
  if (!s || s.asleep || state.drawer !== 'agent') return;
  noticeSettle(s.id);   // its redraw at the new size is not the agent working (10e-notices.js)
  try { s.term.fit(); } catch { /* not visible yet */ }
}
new ResizeObserver(fitActive).observe(termHost);

window.api.onPtyData((id, data) => {
  const s = agentState.sessions.find((x) => x.id === id);
  if (s) { s.term.write(data); noticeOutput(id, data.length); } else pending.set(id, (pending.get(id) || '') + data);
});
window.api.onSessions((map) => {
  let changed = false;
  agentState.sessions.forEach((s) => {
    if (!(String(s.id) in map)) return;
    const v = map[String(s.id)];
    if (v !== s.project) { s.project = v; s.byAgent = true; changed = true; const p = state.projects.find((x) => x.title === v); s.pid = v && p ? p.id : ''; }
  });
  if (changed) saveSessions();
  if (changed && state.drawer === 'agent') renderDrawer();
});
window.api.onPtyExit((id, code) => {
  const s = agentState.sessions.find((x) => x.id === id);
  if (!s) { pending.delete(id); return; }   // a closed tab's last output
  s.exited = true; s.exitCode = code; s.term.write(`\r\n[process ended${code != null ? ', ' + codeText(code) : ''}]\r\n`);
  if (state.drawer === 'agent') renderDrawer();
});

// ----- the remembered list (workspace/sessions.json): open tabs, and History of closed ones that can be resumed -----
const sessStore = { history: [], loaded: false };
let sessSaveT = null;
const sessionRecord = (s) => ({ crew: s.crew || '', key: s.key, title: s.title, agentId: s.agentId, custom: s.custom || '', pid: s.pid || '', project: s.project || '', trust: s.trust || null, pinned: !!s.pinned, conv: s.conv || null, local: s.local || '', work: sessWork(s), view: s.view === 'conv' ? 'conv' : 'term' });   // work: the time the app counted its agent as working (10h-usage.js)
function saveSessions() {
  clearTimeout(sessSaveT);
  sessSaveT = setTimeout(() => {
    if (!sessStore.loaded) return;   // never overwrite the saved list before it has been read
    window.api.sessionsSave({ open: agentState.sessions.filter((s) => !s.run).map(sessionRecord), history: sessStore.history.slice(0, 100) }, Object.fromEntries(agentState.sessions.map((s) => [s.id, s.title]))).then(() => problemFixed('sessions-save'))
      .catch((e) => problem('Could not save the session list', e.message + '\n\nYour open tabs and History may not be remembered after a restart.', 'sessions-save'));
  }, 300);
}
// A tab with nothing running: shown after a restart (or for one picked from History) until you press Resume.
const sleeper = (r) => ({ ...r, id: 'z' + r.key, asleep: true, exited: false });
async function loadSessions() {
  let d; try { d = await window.api.sessionsLoad(); } catch { d = null; }
  d = d || {}; sessStore.history = Array.isArray(d.history) ? d.history : [];
  const open = Array.isArray(d.open) ? d.open.filter((r) => r && r.key) : [];
  if (state.settings.sessionRestart === 'history') {
    const now = Date.now();
    open.filter((r) => r.conv && RESUMABLE[r.agentId]).reverse().forEach((r) => sessStore.history.unshift({ ...r, ended: now }));
  } else agentState.sessions.push(...open.map(sleeper));
  sessStore.loaded = true; saveSessions();
  if (agentState.sessions.length && !agentState.active) agentState.active = agentState.sessions[0].id;
  if (state.drawer === 'agent') renderDrawer();
}
// Wake a sleeping tab (or a History entry): reopen its conversation if it still exists, otherwise start a new one in its place.
async function wakeSession(s) {
  const a = AGENTS.find((x) => x.id === s.agentId);
  if (s.trust === 'bypass' && !(await confirmBypass())) return;
  if (s.agentId === 'custom') { if (!s.custom) { hint('This session has no saved command, so it cannot start again.'); return; } return startSession(s.title, s.custom, 'custom', s.pid || '', null, { key: s.key, pinned: s.pinned, custom: s.custom, replace: s }); }
  if (!a && s.agentId !== 'shell') return hint(`"${s.title}" needs an agent that is switched off or no longer installed (${s.agentId}). Switch it on in Settings > Add-ons to resume it.`);
  if (a.builtin) return startSession(s.title, null, 'shell', s.pid || '', null, { key: s.key, pinned: s.pinned, replace: s });
  await ensureDetected();
  if (!agentState.detected[a.cmd]) { problem('Could not resume this session', a.name + ' was not found on this computer, so the session cannot start. Its install command is in the New session pop-up.'); return; }
  const lv = pickLevel(a.id, s.trust || defaultLevel());
  let conv = s.conv, resume = false;
  if (conv && RESUMABLE[a.id] && await window.api.convExists(a.id, conv)) resume = true;
  else {
    if (conv) {   // usually harmless (nothing was said yet), but logged: if it keeps happening, an agent update may have changed where it saves
      hint(`No saved conversation was found for "${s.title}" (an agent only saves one after your first message), so it starts a new one.`);
      try { window.api.logProblem('Resume: ' + a.name, `No saved conversation ${conv} found for "${s.title}"; started a new one.`); } catch { /* preview */ }
    }
    conv = givesId(a) ? newId() : null;
  }
  // a tab that ran on a model on this PC starts on it again (step 14); its engine first
  let local = null;   // { model, host, context }
  if (s.local) { try { status('Starting Local AI…'); local = await localPrepare(); } catch (err) { problem(`"${s.title}" could not start on this PC`, err.message + '.'); return; } }
  startSession(s.title, agentCommand(a, lv, { conv, resume, title: s.title, local }), a.id, s.pid || '', lv, { key: s.key, conv, pinned: s.pinned, replace: s, local });
}
// Restart a running tab with the same conversation, in the same place: the agent starts afresh (so it loads tools switched on
// since), picking up where it was. Only for agents that can reopen a conversation, once one has been saved.
async function restartSession(s) {
  if (!s || s.asleep || !RESUMABLE[s.agentId] || !s.conv) { hint(`"${s ? s.title : 'This tab'}" cannot restart with its conversation (none saved yet, or the agent cannot reopen one). Close it and start a new one.`); return false; }
  clearInterval(s.convTimer); window.api.ptyKill(s.id); s.term.dispose(); s.box.remove();
  const z = sleeper(sessionRecord(s)), i = agentState.sessions.indexOf(s);
  if (i >= 0) agentState.sessions.splice(i, 1, z); else agentState.sessions.push(z);
  await wakeSession(z);
  return true;
}
// Antigravity and Codex cannot be told a conversation ID, so ask the background (main/terminals.js) now and then which one this session became.
// After your first message in such a tab, it is looked for a few times straight away (convSend calls convLookSoon), so the
// conversation view shows the first reply within seconds, not after the next 15-second look (a regression test).
function convLookSoon(s) {
  if (!FINDS_CONV[s.agentId] || s.conv) return;
  [800, 1800, 3000, 4500, 7000, 10000].forEach((ms) => setTimeout(() => {
    if (s.conv || s.exited || !agentState.sessions.includes(s)) return;
    window.api.ptyConv(s.id).then((c) => { if (c && !s.conv) { s.conv = c; saveSessions(); convPoll(); } }).catch(() => {});
  }, ms));
}
function trackConv(s) {
  if (!FINDS_CONV[s.agentId] || s.conv) return;
  const look = () => window.api.ptyConv(s.id).then((c) => { if (c) { s.conv = c; saveSessions(); } }).catch(() => {});
  look(); s.convTimer = setInterval(() => { if (s.conv || s.exited || !agentState.sessions.includes(s)) { clearInterval(s.convTimer); return; } look(); }, 15000);
}
async function toHistory(rec) {   // closed tabs that can be resumed go to History (only once a conversation was actually saved)
  if (!RESUMABLE[rec.agentId] || !rec.conv) return;
  try { if (!(await window.api.convExists(rec.agentId, rec.conv))) return; } catch { return; }
  sessStore.history = [{ ...rec, ended: Date.now() }, ...sessStore.history.filter((h) => h.conv !== rec.conv)];
  saveSessions();
}

// pid: the project picked in the chooser ('' = no project); left out = the project open now. trust: level id, shown on the tab.
// o: key and pinned (kept when a tab is woken), conv (the conversation ID), custom (a custom command, to run again), replace (the sleeping tab this takes over)
// What the terminal sends by itself, not you: focus in and out, where the cursor is, what kind of terminal it is, colour
// answers. Not typing, so it never starts a new turn for the tab's marks (a regression test 2026-10-28: opening a finished Codex tab
// brought its spinner back).
const TERM_REPLY = /^(?:\x1b\[[IO]|\x1b\[\d+;\d+R|\x1b\[[?>][\d;]*c|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\))+$/;
async function startSession(title, command, agentId, pid, trust, o = {}) {
  try { await loadTerminalLib(); } catch (e) { problem('Terminal library not found', e.message); return; }
  const S = agentState;
  S.chooser = false; S.active = null; renderDrawer();
  const box = el('div', 'termbox'); termHost.append(box);
  S.sessions.forEach((x) => { if (x.box) x.box.style.display = 'none'; });
  box.style.display = 'block';
  const term = await newTerminal(box, { theme: termTheme(), mouseSelect: state.settings.termSelect !== false, newline: ((AGENTS.find((a) => a.id === agentId) || {}).shiftEnter === 'esc-enter' ? '\x1b\r' : ''), readClipboard: () => window.api.clipboardRead(),
    writeClipboard: (t) => window.api.clipboardWrite(t).catch(() => { try { navigator.clipboard.writeText(t); } catch { /* clipboard blocked */ } }) });
  let info; const usePid = pid === undefined ? state.pid : (pid || null);
  try { info = await window.api.ptyCreate({ command, pid: usePid, cols: term.cols, rows: term.rows, agentId: agentId || 'custom', trust: trust || null, prompt: o.prompt || '', local: o.local || '', run: !!o.run, runOpen: !!o.runOpen }); }
  catch (err) { term.dispose(); box.remove(); problem('Could not start the session', String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); S.chooser = true; renderDrawer(); return; }
  const s = { id: info.id, key: o.key || newId(), title, agentId: agentId || 'custom', run: !!info.run, code: info.code || '', project: info.project || '', pid: info.project ? usePid : '', byAgent: false, cwd: info.cwd, term, box, exited: false,
    pinned: !!o.pinned, trust: trust || null, conv: o.conv || null, local: o.local || '', custom: agentId === 'custom' ? (o.custom || command) : '', crew: o.crew || '', work: (o.replace && o.replace.work) || 0, view: (o.replace && o.replace.view) || (state.settings.tabView === 'term' ? 'term' : 'conv') };   // view: Conversation or Terminal (10i-conversation.js)   // crew: the crew run it belongs to (10g-crew.js)
  const at = o.replace ? S.sessions.indexOf(o.replace) : -1;
  if (at >= 0) S.sessions.splice(at, 1, s); else S.sessions.push(s);
  S.active = s.id; saveSessions(); trackConv(s);
  term.onData((data) => { if (!TERM_REPLY.test(data)) noticeTyped(s.id); window.api.ptyWrite(s.id, data); });
  term.onResize((cols, rows) => window.api.ptyResize(s.id, cols, rows));
  if (pending.has(s.id)) { term.write(pending.get(s.id)); pending.delete(s.id); }
  renderDrawer(); term.focus();
  status(`${title} started`);   // where it started is in its session file; the whole path only crowded the status bar (stage 10g)
}

function showSession(id) { agentState.active = id; agentState.chooser = false; noticeSeen(id); renderDrawer(); const s = agentState.sessions.find((x) => x.id === id); if (s && !s.asleep) setTimeout(() => s.term.focus(), 40); }

function closeSession(id) {
  const S = agentState, s = S.sessions.find((x) => x.id === id); if (!s) return;
  const rec = sessionRecord(s);
  if (s.asleep) toHistory(rec);
  else {
    clearInterval(s.convTimer);
    // one last look for an Antigravity or Codex conversation ID before the session goes
    const last = FINDS_CONV[s.agentId] && !s.conv ? window.api.ptyConv(id).catch(() => null) : Promise.resolve(null);
    last.then((c) => { if (c) rec.conv = c; toHistory(rec); window.api.ptyKill(id); });
    s.term.dispose(); s.box.remove();
  }
  S.sessions = S.sessions.filter((x) => x.id !== id);
  if (S.active === id) { S.active = S.sessions.length ? S.sessions[S.sessions.length - 1].id : null; S.chooser = !S.active; }
  saveSessions(); renderDrawer();
}

async function openAgent(id) {
  state.drawer = 'agent'; renderDrawer();
  if (id === 'custom') return openChooser('custom');
  await ensureDetected();
  const a = AGENTS.find((x) => x.id === id); if (!a) return;
  if (a.builtin) startSession(a.name, a.cmd, a.id, '');   // menu shortcut: starts straight away, at the remembered level (never bypass)
  else if (agentState.detected[a.cmd]) { const lv = pickLevel(a.id, defaultLevel()), conv = givesId(a) ? newId() : null; startSession(a.name, agentCommand(a, lv, { conv }), a.id, undefined, lv, { conv }); }
  else { openChooser(a.id); hint(a.name + ' was not found on this computer. The install command is in the pop-up.'); }
}
