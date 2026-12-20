// ---------- handing a file to an agent (feature area, agreed with the maintainer 2026-11-06) ----------
// Our agents run in terminals, which take only typed text, so a file is handed over as its full path typed into the
// agent's prompt (as Windows Terminal does when a file is dropped on it), without Enter: the person adds their question.
// Two ways in: drop a file (a card, a file from the Files tab, or one from Windows Explorer) on an agent's tab or
// terminal, or right-click a card or file, "Send to agent…". One function types it (handToAgent), so the conversation
// view (feature area) can show the same hand-over as an attachment later.
const quotePath = (p) => (/[\s&()^'"]/.test(p) ? `"${p}"` : p);
// A file in a project's assets as a full path on this PC (from the project's assets address, file:///A:/…/assets/)
function assetFullPath(pid, file) {
  const p = pid === state.pid ? { assetsUrl: state.assetsUrl } : state.projects.find((x) => x.id === pid);
  if (!p || !p.assetsUrl) return '';
  return decodeURIComponent(new URL(p.assetsUrl + assetPath(file)).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\');
}
// Types the paths (and an optional note on where they came from) into the agent's prompt and shows its tab
function handToAgent(sid, paths, from) {
  const s = agentState.sessions.find((x) => x.id === sid), list = paths.filter(Boolean);
  if (!s || !list.length) return;
  if (s.exited || s.asleep || !s.term) { hint(`${s.title} is not running. Resume or restart it first.`); return; }
  s.term.paste(list.map(quotePath).join(' ') + (from ? ` (${from})` : '') + ' ');
  state.drawer = 'agent'; showSession(sid);
  status(`Sent to ${s.title}: add your question, then press Enter`);
}
// The paths a drag carries: a file from the Files tab, a card being moved, or files from Windows Explorer
function dragPaths(e) {
  const dt = e.dataTransfer, out = [];
  const tab = dt.getData(ASSET_DRAG);
  if (tab) { try { const a = JSON.parse(tab); out.push(assetFullPath(a.pid, a.name)); } catch { /* not ours */ } }
  const cid = dt.getData(CARD_DRAG), item = cid && state.board ? state.board.items.find((x) => x.id === cid) : null;
  if (item) out.push(...cardPaths(item));
  if (!out.length) [...(dt.files || [])].forEach((f) => out.push(window.api.pathOf(f)));
  return out.filter(Boolean);
}
const carriesFiles = (e) => [ASSET_DRAG, CARD_DRAG, 'Files'].some((t) => e.dataTransfer.types.includes(t));
// What a card hands over: its file (a version group: the version showing), or a link's address
function cardPaths(item) {
  if (item.type === 'versions') { const g = groupById(item.group), v = g && g.list[versionOn(item, g)]; return v ? [assetFullPath(state.pid, v.file)] : []; }
  if (item.file) return [assetFullPath(state.pid, item.file)];
  if (item.type === 'link' && item.url) return [item.url];
  return [];
}
// Drop targets: an agent's tab, and the terminal itself (the drag of a tab to move it is left alone: dragSid in 10d-tabs.js)
function dropToAgent(node, sidOf) {
  node.addEventListener('dragover', (e) => { if (dragSid !== null || !carriesFiles(e) || sidOf() === null) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; dropLabel(node, sidOf()); node.classList.add('filedrop'); });
  node.addEventListener('dragleave', (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('filedrop'); });
  node.addEventListener('drop', (e) => {
    node.classList.remove('filedrop');
    if (dragSid !== null || !carriesFiles(e)) return;
    e.preventDefault(); e.stopPropagation(); document.body.classList.remove('dragging'); dragInApp = false;
    const sid = sidOf(), paths = dragPaths(e);
    if (sid !== null && paths.length) handToAgent(sid, paths); else if (sid !== null) hint('Only files and links can be handed to an agent.');
  });
}
dropToAgent(termHost, () => (agentState.chooser ? null : agentState.active));
// the whole agent panel, conversation view too (stage 10c, a regression test: only the terminal's input line took a card); a tab keeps
// its own drop (that tab's agent), anywhere else it goes to the open tab
dropToAgent(document.getElementById('drawer'), () => (state.drawer === 'agent' && !agentState.chooser && !agentState.glance && agentState.sessions.some((s) => s.id === agentState.active && !s.crew) ? agentState.active : null));
// what the outline says: "+ Hand to Claude Code: Menu colours"
function dropLabel(node, sid) { const s = agentState.sessions.find((x) => x.id === sid), a = s && AGENTS.find((x) => x.id === s.agentId); const who = a ? a.name : 'the agent'; node.dataset.dropTo = s ? `+ Hand to ${who}` + (s.title && s.title !== who ? `: ${s.title}` : '') : ''; }   // the tab's name only when it was renamed (a regression test)
// "Send to agent…" in a right-click menu: straight to the only agent tab, or a list to pick from
function sendMenu(paths, from) {
  if (!paths.length) return [];
  return [['Send to agent…', () => {
    const live = agentState.sessions.filter((s) => !s.exited && !s.asleep);
    if (!live.length) { hint('No agent tab is running. Start one in the agent drawer first.'); return; }
    if (live.length === 1) { handToAgent(live[0].id, paths, from); return; }
    setTimeout(() => showCtx(ctxAt.x, ctxAt.y, live.map((s) => [`${s.title}${s.project ? ' · ' + s.project : ''}`, () => handToAgent(s.id, paths, from)])), 0);
  }]];
}
const ctxAt = { x: 200, y: 200 };   // where the last right-click was: the list of agents opens there
document.addEventListener('contextmenu', (e) => { ctxAt.x = e.clientX; ctxAt.y = e.clientY; }, true);
