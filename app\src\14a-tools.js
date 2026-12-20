// ---------- agent tools: the Tools tab in the left panel, the tool view, and approving new tools ----------
// The list itself lives in workspace/tools.json and is kept by the background (main/tools.js). This file only shows it and sends your choices back.
state.leftTab = 'files'; state.toolId = null; state.toolEdit = false; state.tools = { tools: [], pending: [], outside: [], agents: [], skills: [], skillPending: [], problems: [], notes: [] };
const toolsAsked = new Set();   // pending tools already shown this session (a tool you put off is not asked about again until restart)
let toolTest = { name: '', msg: '', ok: false };
const agentName = (cmd) => { const a = AGENTS.find((x) => x.cmd && x.cmd.toLowerCase() === String(cmd).toLowerCase()); return a ? a.name : cmd; };
const toolArgsText = (t) => [t.command, ...(t.args || [])].map((x) => (/\s/.test(x) ? '"' + x + '"' : x)).join(' ');

function leftTabs() {
  const w = el('div', 'ltabs'); w.setAttribute('role', 'tablist');
  const waiting = state.tools.pending.length + state.tools.skillPending.length + heldTools().length + sectionsWaiting(true);   // not the Catalogue's: its count is on its own button (a regression test)
  [['files', 'Files'], ['tools', 'Tools']].forEach(([id, name]) => {
    const b = el('button', state.leftTab === id ? 'on' : '', name); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(state.leftTab === id));
    if (id === 'tools' && waiting) { const d = el('span', 'dot'); d.title = waiting + ' waiting for your approval'; b.append(d); }
    b.addEventListener('click', () => { state.leftTab = id; state.settings.leftTab = id; persistSettings(); renderLeft(); });
    w.append(b);
  });
  return w;
}

// ----- multi-select (helpers in 01-core.js, shared with the Files tab) -----
const toolSel = makeSelection();
const selMany = () => toolSel.keys.size > 1;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selMany() && !$('#dlg').open) { toolSel.keys.clear(); renderLeft(); } });

const heldTools = () => state.tools.tools.filter((t) => t.on && t.held);   // their tools changed since you approved them (main/pins.js)
function toolItems() {   // every switchable row in the Tools list, in screen order
  return [...state.tools.tools.map((t) => ({ key: 'mcp:' + t.name, kind: 'mcp', name: t.name, label: t.label, on: !!t.on })),
    ...state.tools.skills.map((sk) => ({ key: 'skill:' + sk.name, kind: 'skill', name: sk.name, label: sk.name, on: !!sk.on }))];
}
// The app's own MCP server can be switched off (to troubleshoot, or to drop it for one agent), but agents need it to work with
// the app, so switching it off asks first, wherever it is done. It is not a privacy lock, and the message says so.
const isBuiltinTool = (name) => !!(state.tools.tools.find((t) => t.name === name) || {}).builtin;
async function okBuiltinOff(what) {
  const ok = await confirmBox('Switch off ' + what + '?', 'Only do this if you know why, for example to troubleshoot. Without it, agents in the app cannot see or change your projects, boards and pages through the app, so they can do much less here.\n\nIt is not a privacy lock: agents can still read the workspace files directly.', 'Switch off', true);
  if (!ok) { renderLeft(); render(); }   // put the switch back as it was
  return ok;
}
async function switchSelected(on) {
  const list = toolItems().filter((x) => toolSel.keys.has(x.key));
  if (!list.length) return;
  const b = !on && list.find((x) => x.kind === 'mcp' && isBuiltinTool(x.name));
  if (b && !(await okBuiltinOff(b.label))) return;
  await toolsAct(window.api.toolsSwitchMany(list.map((x) => ({ kind: x.kind, name: x.name, on }))));
  status(list.length + (list.length === 1 ? ' item' : ' items') + ' switched ' + (on ? 'on' : 'off'));
}

// The on/off tag in the list is itself a switch, so you do not have to open the tool to flip it.
// If the row is part of a multi-selection, the click switches every selected item to the same state.
function switchTag(item, notFound) {
  const on = item.on, s = el('span', 'tag tagsw' + (notFound ? ' unused' : on ? ' on' : ''), notFound ? 'not found' : on ? 'on' : 'off');
  const many = () => selMany() && toolSel.keys.has(item.key);
  s.title = many() ? `Click to switch all ${toolSel.keys.size} selected ${on ? 'off' : 'on'}` : `Click to switch ${item.label} ${on ? 'off' : 'on'}`;
  s.setAttribute('role', 'switch'); s.setAttribute('aria-checked', String(on));
  s.addEventListener('click', async (e) => {
    e.stopPropagation(); e.preventDefault();   // stop: the row itself would open the tool
    if (many()) return switchSelected(!on);
    if (on && item.kind === 'mcp' && isBuiltinTool(item.name) && !(await okBuiltinOff(item.label))) return;
    await toolsAct(item.kind === 'mcp' ? window.api.toolSwitch(item.name, !on) : window.api.skillSwitch(item.name, !on));
    status(item.label + (on ? ' switched off' : ' switched on'));
  });
  return s;
}

function renderToolsLeft(l, head) {
  const lab = el('div', 'label', 'Agent tools'); lab.append(el('span', 'sp'));
  if (selMany()) {
    lab.firstChild.textContent = toolSel.keys.size + ' selected';
    const clr = el('button', '', 'Clear'); clr.title = 'Clear the selection (Esc)'; clr.addEventListener('click', () => { toolSel.keys.clear(); renderLeft(); });
    lab.append(clr);
  }
  const add = el('button', '', '+ Add'); add.title = 'Add an MCP server or a new skill';
  // stopPropagation: a click that reaches the page closes menus straight away
  add.addEventListener('click', (e) => { e.stopPropagation(); const r = add.getBoundingClientRect(); showCtx(r.left, r.bottom + 4, [['MCP server…', () => openTool('__new', true)], ['Skill…', newSkill], ...TOOL_SECTIONS.filter((s) => s.add).map((s) => [s.add[0], () => s.add[1](SECTION_UI)])]); });
  lab.append(add); (head || l).append(lab);
  if (state.tools.pending.length || state.tools.skillPending.length) {
    l.append(el('div', 'tsec', 'Waiting for your approval'));
    state.tools.skillPending.forEach((p) => {
      const { w, b } = tnode(0, { cls: 'tool', dot: true });
      b.set(null, `<span class="ti c-warn">${svgIcon('page')}</span>`, p.name, el('span', 'tag unused', p.kind === 'new' ? 'new skill' : 'changed'));
      b.title = 'A skill was added or changed outside the app. Click to review it.';
      b.addEventListener('click', () => reviewSkill(p)); l.append(w);
    });
    state.tools.pending.forEach((p) => {
      const { w, b } = tnode(0, { cls: 'tool', dot: true });
      b.set(null, `<span class="ti c-warn">${svgIcon('tool')}</span>`, p.name, el('span', 'tag unused', 'review'));
      b.title = 'Something outside the app added this tool. Click to review it.';
      b.addEventListener('click', () => reviewTool(p)); l.append(w);
    });
  }
  const items = toolItems(); toolSel.order = items.map((x) => x.key);
  [...toolSel.keys].forEach((k) => { if (!toolSel.order.includes(k)) toolSel.keys.delete(k); });   // forget items that have gone
  const row = (item, icon, openId, tip, notFound, held) => {
    const { w, b } = tnode(0, { cls: 'tool' + (selMany() && toolSel.keys.has(item.key) ? ' msel' : ''), sel: state.toolId === openId, dot: held, dotTip: 'Held: its tools changed since you approved them' });
    const tags = document.createDocumentFragment();
    const t = item.kind === 'mcp' && state.tools.tools.find((x) => x.name === item.name);
    if (t && t.on && state.pid && Array.isArray(t.projects) && !t.projects.includes(state.pid)) { const n = el('span', 'tag', 'not here'); n.title = 'Switched on, but not for this project: tabs started in it do not get it. See Projects in its entry.'; tags.append(n); }
    if (held) { const h = el('span', 'tag held', 'held'); h.title = 'Its tools changed since you approved them, so new agent sessions do not get it. Click the row to review.'; tags.append(h); }
    tags.append(switchTag(item, notFound));
    b.set(null, icon, item.label, tags);
    b.title = (tip ? tip + '\n' : '') + 'Ctrl+click or Shift+click to select several.';
    b.addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); });   // no text highlighting on Shift+click
    b.addEventListener('click', (e) => { if (selClick(toolSel, item.key, e)) renderLeft(); else openTool(openId); });
    w.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!toolSel.keys.has(item.key)) { toolSel.keys.clear(); toolSel.keys.add(item.key); toolSel.anchor = item.key; renderLeft(); }
      const n = toolSel.keys.size, what = n > 1 ? `all ${n} selected` : item.label;
      // only the switch that changes something (a regression test), and Remove for one that can go
      const sel = toolItems().filter((x) => toolSel.keys.has(x.key)), anyOn = sel.some((x) => x.on), anyOff = sel.some((x) => !x.on);
      const one = n === 1 && sel[0], tool = one && one.kind === 'mcp' && state.tools.tools.find((x) => x.name === one.name), skill = one && one.kind === 'skill' && state.tools.skills.find((x) => x.name === one.name);
      showCtx(e.clientX, e.clientY, [...(anyOff ? [['Switch ' + what + ' on', () => switchSelected(true)]] : []), ...(anyOn ? [['Switch ' + what + ' off', () => switchSelected(false)]] : []),
        ...(n > 1 ? [['Clear selection', () => { toolSel.keys.clear(); renderLeft(); }]] : []),
        ...(tool && !tool.builtin && !tool.detect ? [['Remove ' + tool.label + '…', () => removeTool(tool), true]] : []),
        ...(skill ? [['Remove ' + skill.name + '…', () => removeSkill(skill), true]] : [])]);
    });
    l.append(w);
  };
  l.append(el('div', 'tsec', 'MCP servers'));
  if (state.pid) {   // what a tab started in this project loads from the servers (the app's own is not measured)
    const here = state.tools.tools.filter((t) => !t.builtin && t.on && !t.held && t.found && (!Array.isArray(t.projects) || t.projects.includes(state.pid)));
    const cost = here.reduce((n, t) => n + ((t.pin && t.pin.cost) || 0), 0);
    if (here.length) { const n = el('div', 'tnote', `In this project: ${here.length} server${here.length === 1 ? '' : 's'}, about ${fmtNum(cost)} tokens per session`); n.title = "What a tab started in this project reads from these servers before doing anything (a rough guess; the app's own server is not counted). Set Projects in each server's entry."; l.append(n); }
  }
  state.tools.tools.forEach((t) => row(items.find((x) => x.key === 'mcp:' + t.name), `<span class="ti c-tool">${svgIcon('tool')}</span>`, t.name, t.about, !t.found && t.on, t.on && t.held));
  if (state.tools.outside.length) {
    l.append(el('div', 'tsec', 'Set up outside the app'));
    state.tools.outside.forEach((o) => {
      const { w, b } = tnode(0, { cls: 'tool' });
      b.set(null, `<span class="ti c-dir">${svgIcon('tool')}</span>`, o.name, el('span', 'tag', o.agent));
      b.title = 'Set up in ' + o.file + '. The app only reads this. Click for details.';
      b.addEventListener('click', () => outsideInfo(o)); l.append(w);
    });
  }
  l.append(el('div', 'tsec', 'Skills'));
  if (!state.tools.skills.length) l.append(el('div', 'tnote', 'None yet. Use + Add, then Skill.'));
  state.tools.skills.forEach((sk) => row(items.find((x) => x.key === 'skill:' + sk.name), `<span class="ti c-page">${svgIcon('page')}</span>`, 'skill:' + sk.name, sk.description, false));
  TOOL_SECTIONS.filter((s) => !s.browse).forEach((s) => renderToolSection(l, s));
  // a section that is browsed as its own view (the Catalogue, stage 10e, the maintainer 2026-11-16) is a button pinned to the bottom
  const browse = TOOL_SECTIONS.filter((s) => s.browse);
  if (browse.length) {
    const foot = el('div', 'lfoot');
    browse.forEach((s) => {
      const b = el('button', 'browsebtn'), id = 'sec:' + s.id + ':'; b.type = 'button'; if (state.toolId === id) b.setAttribute('aria-current', 'true');
      let n = 0, sub = ''; try { n = s.waiting ? Number(s.waiting()) || 0 : 0; sub = s.browse.sub ? String(s.browse.sub()) : ''; } catch { /* a plugin's count failed: shown without */ }
      const txt = el('span', 'browsetxt'); txt.append(el('b', '', s.browse.label || 'Browse ' + s.title)); if (sub) txt.append(el('small', '', sub));
      b.innerHTML = icon(s.browse.icon || 'library', 18); b.append(txt);
      if (n) { const p = el('span', 'browsen', String(n)); p.title = n + ' waiting for you'; b.append(p); }
      b.addEventListener('click', () => openTool(id)); foot.append(b);
    });
    l.append(foot);
  }
}

// ----- sections that plugins add under Skills (the "tools-section" doorway; the Resources plugin's Catalogue is the first) -----
// d.toolsTab.addSection({ id, title, rows, open, menu, empty, waiting }) gives back { refresh() }, for when the rows change.
//   rows(): [{ key, label, icon (a file-tree icon name), colour, tag, tagOn, tip, group, search }], in screen order; a group
//     name starts a small heading. With more than 8 rows a filter box shows (it searches label, group and search).
//   open(key, view, ui): fills the main area when a row is clicked. ui is the small kit below, so a plugin needs none of
//     the app's own variables. menu(key): right-click entries, [[label, fn]]. empty: what to say when there are no rows.
//   waiting(): how many rows wait for you (they add to the Tools tab's dot; a browsed section's count is on its own button instead); a row with dot: true gets the same dot.
//   add: [label, fn(ui)]: an entry in the tab's + Add menu. sub: a muted line beside the title. rows(ui) gets the kit too.
//   owns(toolName): a tool waiting for review that came from one of its rows: say where from (shown in the review), or null.
const TOOL_SECTIONS = [];
const sectionsWaiting = (notBrowsed) => TOOL_SECTIONS.filter((s) => !(notBrowsed && s.browse)).reduce((n, s) => { try { return n + (s.waiting ? Number(s.waiting()) || 0 : 0); } catch { return n; } }, 0);
const secFilter = {};   // section id -> its filter text
const SEC_COLOURS = ['tool', 'page', 'image', 'model', 'proj', 'dir', 'link', 'note', 'warn'];
const SECTION_UI = Object.freeze({ el, button: (label, fn, cls) => cBtn(label, fn, cls), grid: () => el('div', 'tgrid'), row: (grid, k, v) => infoRow(grid, k, v),
  confirm: (title, text, yes, danger) => confirmBox(title, text, yes, danger), status: (t) => status(t), undo: (text, fn) => undoToast(text, fn),
  openUrl: (u) => window.api.openUrl(u), close: () => closeTool(), refresh: () => { renderLeft(); if (state.toolId) render(); }, when: (t) => whenAt(t),
  ask: (title, fields, ok) => ask(title, fields, ok), open: (sectionId, key) => openTool('sec:' + sectionId + ':' + key), copy: (text) => window.api.clipboardWrite(String(text)), hint: (t) => hint(t),
  // read-only: the MCP servers agents have (on or off) and those waiting for review, by name
  tools: () => [...state.tools.tools.map((t) => ({ name: t.name, on: !!t.on })), ...state.tools.pending.map((p) => ({ name: p.name, waiting: true }))],
  openTool: (name) => openTool(name), icon: (n, s) => icon(String(n), Number(s) || 16), closeX: (fn) => closeX(fn),
  // the New session pop-up with a first message written, ready to change (as the project style's)
  startAgent: (prompt, name) => openChooser(null, { pid: state.pid || '', name: String(name || '').slice(0, 60), prompt: String(prompt || '') }) });
function addToolSection(s, from) {
  if (!s || !/^[a-z0-9-]{1,30}$/.test(s.id || '')) throw new Error('a Tools tab section needs an "id" (small letters, numbers and dashes)');
  if (TOOL_SECTIONS.some((x) => x.id === s.id)) throw new Error(`a Tools tab section called "${s.id}" is already there`);
  if (typeof s.title !== 'string' || !s.title.trim() || typeof s.rows !== 'function' || typeof s.open !== 'function') throw new Error(`the Tools tab section "${s.id}" needs a "title", "rows" and "open"`);
  TOOL_SECTIONS.push({ ...s, title: s.title.trim(), from }); pluginAdded(from, 'tools-section', s.id);
  const refresh = () => { try { renderLeft(); } catch { /* before startup */ } };
  refresh();
  return Object.freeze({ refresh });   // the plugin calls this when its rows change
}
function removeToolSections(pid, ids) {
  ids.forEach((id) => { const i = TOOL_SECTIONS.findIndex((x) => x.id === id && x.from === pid); if (i >= 0) TOOL_SECTIONS.splice(i, 1); if (String(state.toolId).startsWith('sec:' + id + ':')) closeTool(); });
  try { renderLeft(); } catch { /* before startup */ }
}
DOORWAYS['tools-section'] = { prop: 'toolsTab', make: (pid) => Object.freeze({ addSection: (s) => addToolSection(s, pid) }), live: true, off: removeToolSections };
function renderToolSection(l, s) {
  let rows = [];
  try { rows = s.rows(SECTION_UI) || []; } catch (err) { errors.push(`Tools tab section ${s.id}: ${err.message}`); }
  const head = el('div', 'tsec', s.title + (rows.length ? ` (${rows.length})` : '')); if (s.sub) head.append(' ', el('span', 'tsecsub', String(s.sub)));
  l.append(head);
  const box = el('div');
  const paint = () => {
    box.replaceChildren();
    const q = (secFilter[s.id] || '').toLowerCase().trim();
    const list = q ? rows.filter((r) => [r.label, r.group, r.search].join(' ').toLowerCase().includes(q)) : rows;
    let group = null;
    list.forEach((r) => {
      if (r.group && r.group !== group) { group = r.group; box.append(el('div', 'tsub', group)); }
      const id = 'sec:' + s.id + ':' + r.key, { w, b } = tnode(0, { cls: 'tool', sel: state.toolId === id, dot: !!r.dot, dotTip: 'Waiting for you' });
      const icon = KIND_ICONS[r.icon] ? r.icon : 'file', colour = SEC_COLOURS.includes(r.colour) ? r.colour : 'dir';
      b.set(null, `<span class="ti c-${colour}">${svgIcon(icon)}</span>`, String(r.label), r.tag ? el('span', 'tag' + (r.tagOn ? ' on' : ' unused'), String(r.tag)) : null);
      if (r.tip) b.title = String(r.tip);
      b.addEventListener('click', () => openTool(id));
      if (s.menu) w.addEventListener('contextmenu', (e) => { e.preventDefault(); let m = []; try { m = s.menu(r.key) || []; } catch { /* no menu */ } if (m.length) showCtx(e.clientX, e.clientY, m); });
      box.append(w);
    });
    if (!list.length) box.append(el('div', 'tnote', q ? 'Nothing matches “' + q + '”.' : s.empty || 'Nothing here yet.'));
  };
  if (rows.length > 8 || secFilter[s.id]) {
    const f = el('input', 'tfilter'); f.type = 'search'; f.placeholder = 'Filter ' + s.title.toLowerCase(); f.value = secFilter[s.id] || ''; f.setAttribute('aria-label', f.placeholder);
    f.addEventListener('input', () => { secFilter[s.id] = f.value; paint(); });
    l.append(f);
  }
  paint(); l.append(box);
}

async function openTool(name, edit) {
  await leavePage();
  state.toolId = name; state.toolEdit = !!edit; toolTest = { name: '', msg: '', ok: false };
  render();
}
function closeTool() { state.toolId = null; state.toolEdit = false; render(); }

// One "label | value" row in a tool's or skill's details (value: text, or an element such as a switch).
// Since stage 10e a tile (the maintainer's note on info panes): short facts side by side, long text and controls across the whole row.
function infoRow(rows, k, val) {
  const tile = el('div', 'tt' + (typeof val !== 'string' || val.length > 44 ? ' wide' : '')), d = el('div', 'tv');
  if (typeof val === 'string') { d.textContent = val; d.title = val; } else d.append(val);
  tile.append(el('div', 'tk', k), d); rows.append(tile);
}
// the × that closes a view in the main area (stage 10e: one Close everywhere)
function closeX(fn) { const x = el('button', 'iconbtn tclose'); x.type = 'button'; x.innerHTML = icon('x', 18); x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', typeof fn === 'function' ? () => fn() : closeTool); return x; }   // fn: where it goes instead (a Catalogue entry: back to the list)
// the agents that have a server or skill, in a row that folds, saying how many (the maintainer's note: the list grows with the roster)
const agentFoldOpen = new Set();
function agentFold(kind, item) {
  const list = kind === 'skill' ? (state.tools.skillAgents || []) : state.tools.agents, have = list.filter((a) => (item.agents || []).includes(a.id)).length;
  const key = kind + ':' + item.name, open = agentFoldOpen.has(key), w = el('div', 'tfold'), b = el('button', 'tfoldhead'); b.type = 'button'; b.setAttribute('aria-expanded', String(open));
  b.innerHTML = icon('chevron-down', 14); b.append(el('b', '', 'Agents that have it'), el('span', 'tfoldn', `${have} of ${list.length}`));
  b.addEventListener('click', () => { if (open) agentFoldOpen.delete(key); else agentFoldOpen.add(key); render(); });
  w.append(b); if (open) w.append(agentTicks(kind, item)); return w;
}
function renderTool() {
  const v = $('#toolView'); v.replaceChildren();
  if (String(state.toolId).startsWith('skill:')) return renderSkill(v, state.toolId.slice(6));
  if (state.toolId === 'usage') return renderUsageView(v);   // plan limits and sessions, in the main area (10h-usage.js)
  if (String(state.toolId).startsWith('crew:')) return renderCrewView(v, state.toolId.slice(5));   // a running crew, in the main area (10g-crew.js)
  if (String(state.toolId).startsWith('sec:')) {   // a row from a plugin's section: the plugin fills the view
    const [, sid, ...k] = state.toolId.split(':'), s = TOOL_SECTIONS.find((x) => x.id === sid);
    if (!s) { v.append(el('div', 'empty', 'This is no longer in the Tools tab.')); return; }
    try { s.open(k.join(':'), v, SECTION_UI); } catch (err) { v.replaceChildren(el('div', 'empty', 'This could not be shown: ' + err.message)); }
    return;
  }
  const t = state.toolId === '__new' ? null : state.tools.tools.find((x) => x.name === state.toolId);
  if (state.toolId !== '__new' && !t) { v.append(el('div', 'empty', 'This tool is no longer on the list.')); return; }
  if (state.toolEdit) return renderToolForm(v, t);
  const head = el('div', 'thead'); head.append(el('h2', '', t.label), el('span', 'sp'));
  if (t.info) head.append(cBtn('More info', () => window.api.openUrl(t.info)));
  head.append(closeX()); v.append(head);
  if (t.about) v.append(el('p', 'tabout', t.about));
  if (t.held) {
    const b = el('div', 'pinheld'), txt = el('div');
    b.innerHTML = icon('pause', 16);
    txt.append(el('b', '', 'Held: its tools changed since you approved them'),
      el('div', '', `Found ${whenAt(t.pin.since)}. New agent sessions do not get ${t.label} until you look. Sessions already open keep the list they started with.`));
    const row = el('div', 'row'); row.append(cBtn('See what changed', () => reviewPin(t.name), 'primary')); txt.append(row);
    b.append(txt); v.append(b);
  }
  const rows = el('div', 'tgrid'), line = (k, val) => infoRow(rows, k, val);
  const sw = el('label', 'tswitch'); sw.append(cToggle(() => t.on, async (on) => { if (!on && t.builtin && !(await okBuiltinOff(t.label))) return; if (on && !(await onScope(t))) { render(); return; } await toolsAct(window.api.toolSwitch(t.name, on)); status(t.label + (on ? ' switched on' : ' switched off')); }), el('span', '', t.on && t.held ? 'On, but held (see above): new sessions do not get it' : t.on ? 'On: agents can use it' : 'Off: agents cannot see it'));
  if (t.builtin) { const u = el('div'); u.append(sw, el('div', 'sdesc', '⚠︎ Agents need this to work with the app. Only switch it off if you know why.')); line('Use', u); } else line('Use', sw);
  line('Status', t.builtin ? 'Part of the app. Agents can reach it while the app is open.' : t.found ? 'Program found on this PC' : 'Program not found' + (t.detect ? '. It comes with the Blender extension in Claude Desktop; is that installed?' : '. Use Edit to set where it is.'));
  line('Runs', el('code', 'tcmd', toolArgsText(t) || '(not set)'));
  if (t.pin) pinRows(t, line);
  if (t.detect) line('Path', 'Found automatically, and fixed by itself if it moves.');
  if (t.builtin) line('Path', 'Comes with the app, and set by itself at every start.');
  line('Agents', agentFold('mcp', t));
  if (!t.builtin) line('Projects', projectTicks(t));
  if (t.claudeChoice) {
    const d = el('div', '', CLAUDE_CHOICE[t.claudeChoice]);
    if (t.claudeChoice === 'off') { d.style.color = 'var(--warn)'; d.append(' ', cBtn('Ask me again', () => askAgain(t))); }
    line('Claude Code', d);
  }
  if (t.builtin && t.agents.includes('antigravity')) line('Antigravity', 'Works (checked with Antigravity 1.5.7, 13 November 2026). It looks each tool up before its first use, and asks you before every use, even on Auto, until you choose to always allow that tool.');
  if (t.size && /^About /.test(t.size)) line('Space on C:', t.size);   // only when it really uses C: (the maintainer's note, stage 10e)
  v.append(rows);
  const act = el('div', 'tact');
  const res = el('div', 'tres' + (toolTest.name === t.name ? (toolTest.ok ? ' ok' : ' bad') : ''), toolTest.name === t.name ? toolTest.msg : '');
  act.append(cBtn('Test', async () => { res.className = 'tres'; res.textContent = 'Testing…'; const r = await window.api.toolTest(t.name); toolTest = { name: t.name, ...r }; res.className = 'tres ' + (r.ok ? 'ok' : 'bad'); res.textContent = r.msg; }, 'primary'));
  if (!t.builtin) act.append(cBtn('Edit', () => { state.toolEdit = true; render(); }));
  if (!t.detect && !t.builtin) act.append(cBtn('Remove', async () => {
    if (await removeTool(t)) closeTool();
  }, 'danger'));
  v.append(act, res, el('p', 'tnote', 'Changes reach new agent sessions. An agent that is already open needs restarting to see them.'));
}

function renderToolForm(v, t) {
  const isNew = !t; v.append(el('h2', '', isNew ? 'Add an MCP server' : 'Edit ' + t.label));
  v.append(el('p', 'tnote warnline', 'Only add MCP servers you trust. An MCP server is a program that runs on your PC whenever an agent uses it.'));
  const f = el('form', 'tform'); const inp = {};
  const field = (key, label, val, o = {}) => {
    const l = el('label', '', label); const i = el(o.multi ? 'textarea' : 'input'); if (o.multi) i.rows = 3; i.value = val || ''; if (o.ph) i.placeholder = o.ph; i.spellcheck = false;
    inp[key] = i; if (o.extra) { const r = el('div', 'trow'); r.append(i, o.extra); l.append(r); } else l.append(i);
    if (o.hint) l.append(el('div', 'sdesc', o.hint)); f.append(l);
  };
  field('label', 'Name', t && t.label, { ph: 'e.g. My server' });   // a neutral example (the maintainer: "Blender" collided with Blender MCP)
  field('name', 'Short name (what agents see)', t && t.name, { ph: 'e.g. my-server', hint: 'Lower-case letters, numbers and dashes. Made from the name if left empty.' });
  const browse = cBtn('Browse…', async () => { const p = await window.api.toolBrowse(); if (p) inp.command.value = p; });
  field('command', 'Program', t && t.command, { ph: 'C:\\…\\python.exe, or a command such as npx', extra: browse });
  field('args', 'Arguments (one per line)', t && (t.args || []).join('\n'), { multi: true, ph: '-c\nfrom blmcp import main; main()' });
  field('env', 'Settings for the program (one per line, NAME=value)', t && Object.entries(t.env || {}).map(([k, x]) => k + '=' + x).join('\n'), { multi: true, ph: 'API_KEY=…', hint: 'Optional. Stored as plain text in your workspace folder.' });
  field('about', 'What it does (for you)', t && t.about, { multi: true });
  field('info', 'More info link', t && t.info, { ph: 'https://…' });
  const row = el('div', 'tact'); const save = el('button', 'primary', isNew ? 'Add MCP server' : 'Save'); save.type = 'submit';
  row.append(save, cBtn('Cancel', () => (isNew ? closeTool() : (state.toolEdit = false, render())))); f.append(row);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const env = {}; inp.env.value.split('\n').map((x) => x.trim()).filter(Boolean).forEach((x) => { const i = x.indexOf('='); if (i > 0) env[x.slice(0, i).trim()] = x.slice(i + 1).trim(); });
    const out = { label: inp.label.value.trim(), name: inp.name.value.trim() || inp.label.value.trim(), command: inp.command.value.trim(), args: inp.args.value.split('\n').map((x) => x.trim()).filter(Boolean), env, about: inp.about.value.trim(), info: inp.info.value.trim() };
    if (!out.label || !out.command) return notice('Missing details', 'An MCP server needs at least a name and a program.');
    try {
      const r = await toolsAct(window.api.toolSave(out, t ? t.name : null));
      const saved = r.tools.find((x) => x.label === out.label) || r.tools[r.tools.length - 1];
      state.toolId = saved ? saved.name : null; state.toolEdit = false; render(); status(out.label + ' saved');
    } catch (err) { problemToast('Could not save the MCP server', String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
  });
  v.append(f); inp.label.focus();
}

// Every change goes through here, so the list, the left panel and any open tool view stay in step with the background.
async function toolsAct(promise) { const r = await promise; applyTools(r, false); return r; }
function applyTools(r, ask) {
  if (!r) return;
  const blenderWas = blenderMcpOn(); state.tools = r; renderLeft();
  if (blenderMcpOn() !== blenderWas) syncAgentRules();   // the rules file has Blender MCP's own advice only while it is on
  if (state.toolId && !state.toolEdit) render();
  else if (state.toolId && String(state.toolId).startsWith('skill:') && !r.skills.some((x) => 'skill:' + x.name === state.toolId)) closeTool();
  const msgs = [...(ask ? r.problems || [] : []), ...(r.notes || [])];   // problems (such as a missing program) pop up at start and on outside changes, not after every click
  if (msgs.length) { msgs.forEach((m) => errors.push(m)); problemToast('Agent tools', msgs.join(' ')); }
  if (ask) r.pending.filter((p) => !toolsAsked.has(p.id)).forEach((p) => { toolsAsked.add(p.id); showWhenFree(() => reviewTool(p)); });
  doughnutOffCheck(r);
  if (ask) r.tools.filter((t) => t.on && t.held && t.pin && !toolsAsked.has('pin:' + t.name + t.pin.since)).forEach((t) => { toolsAsked.add('pin:' + t.name + t.pin.since); showWhenFree(() => reviewPin(t.name)); });
  if (ask) (r.skillPending || []).filter((p) => !toolsAsked.has('skill:' + p.name + p.seen)).forEach((p) => { toolsAsked.add('skill:' + p.name + p.seen); showWhenFree(() => reviewSkill(p)); });
}
// Claude Code said "no" to the app's own MCP server (easily done: its question ends with "Press Enter to confirm", and Enter
// picks the highlighted "No"). Without it agents cannot reach your projects through the app, so say so straight away.
// "Leave it off" is remembered until the server is allowed again.
const CLAUDE_CHOICE = { on: 'Allowed', off: 'Not allowed: you chose No when Claude Code asked', 'off-mcp': 'Switched off in Claude Code (with /mcp). To switch it back on: type /mcp in a Claude Code session, choose it, then Enable.', unasked: 'Not asked: Claude Code tabs in the app use it without asking (the app gives them their list); Claude Code started outside the app asks first' };   // a regression test 2026-10-28
const askAgain = async (t) => { await toolsAct(window.api.claudeAskAgain(t.name)); status('Claude Code will ask about ' + t.label + ' at the start of its next session'); };
function doughnutOffCheck(r) {
  const t = r.tools.find((x) => x.builtin); if (!t) return;
  const off = t.on && (t.claudeChoice === 'off' || t.claudeChoice === 'off-mcp');
  if (!off) { if (state.settings.doughnutOffOk) { state.settings.doughnutOffOk = false; persistSettings(); } toolsAsked.delete('doughnut-off'); return; }
  if (state.settings.doughnutOffOk || toolsAsked.has('doughnut-off')) return;
  toolsAsked.add('doughnut-off');
  showWhenFree(async () => {
    const now = state.tools.tools.find((x) => x.builtin);   // it may have waited behind another pop-up: still true?
    if (!now || !['off', 'off-mcp'].includes(now.claudeChoice) || state.settings.doughnutOffOk) return;
    const why = 'Without it, Claude Code cannot see or change your projects, boards and pages through the app, so it can do much less here.';
    // Switched off with /mcp: that answer is in your personal settings on C:, which the app only reads, so it says how instead
    if (now.claudeChoice === 'off-mcp') {
      const c = await choiceBox('Claude Code won\'t use the app\'s tools', '"doughnut", the app\'s own MCP server, was switched off in Claude Code. ' + why + '\n\nTo switch it back on: type /mcp in a Claude Code session, choose doughnut, then Enable.', ['Leave it off', 'OK']);
      if (c === 0) { state.settings.doughnutOffOk = true; persistSettings(); }
      return;
    }
    const c = await choiceBox('Claude Code won\'t use the app\'s tools', 'You chose not to allow "doughnut", the app\'s own MCP server. ' + why + '\n\n"Ask me again" makes Claude Code ask at the start of its next session (the open one keeps your answer).', ['Leave it off', 'Ask me again']);
    if (c === 1) await askAgain(t);
    else if (c === 0) { state.settings.doughnutOffOk = true; persistSettings(); }
  });
}
// Only one pop-up at a time: wait for whatever is open to close first.
const popQueue = [];
function showWhenFree(fn) { popQueue.push(fn); nextPop(); }
function nextPop() {
  const d = $('#dlg'); if (!popQueue.length) return;
  if (d.open) { d.addEventListener('close', () => setTimeout(nextPop, 50), { once: true }); return; }
  const fn = popQueue.shift(); Promise.resolve(fn()).finally(() => setTimeout(nextPop, 50));
}

// The approval pop-up for a tool that the app did not add itself.
function reviewTool(p) {
  return new Promise((resolve) => {
    if (!state.tools.pending.some((x) => x.id === p.id)) return resolve();   // already decided (a queued review would ask again)
    const d = $('#dlg'); if (d.open) { showWhenFree(() => reviewTool(p)); return resolve(); }
    d.replaceChildren(); d.style.width = '560px';
    const who = (p.who || []).filter((c) => c);
    const whoText = who.length === 1 ? `An agent (probably ${agentName(who[0])}, the only one open)` : who.length ? 'An agent' : 'Something outside the app (an agent, or a command typed in a terminal)';
    const f = el('form'); f.method = 'dialog';
    f.append(el('h2', '', 'A new MCP server wants to be added'));
    f.append(el('p', 'msg', `${whoText} added a tool called "${p.name}" to ${p.targetLabel || 'Claude Code'}'s settings. The app has held it back: no agent can use it until you decide.`));
    if (p.blender) f.append(el('p', 'msg', 'This looks like the Blender MCP server. Approving it switches on the Blender MCP entry in your Tools tab.'));
    // set up from a Tools tab section's entry (the Catalogue's "Set it up"): the section says where it came from
    let from = null; for (const s of TOOL_SECTIONS) { try { from = s.owns ? s.owns(p.name) : null; } catch { from = null; } if (from) break; }
    if (from) f.append(el('p', 'msg', 'From: ' + String(from) + '. Approving gives it to every agent that takes MCP servers; untick any in its entry afterwards.'));
    f.append(el('div', 'tk', 'It would run this on your PC:'), el('code', 'tcmd', toolArgsText(p) || '(no program given)'));
    const envKeys = Object.keys(p.env || {}); if (envKeys.length) f.append(el('p', 'tnote', 'With these settings: ' + envKeys.join(', ') + ' (values hidden).'));
    f.append(el('p', 'tnote', p.found ? 'That program exists on this PC.' : 'That program was not found as a file on this PC. It may be a command like npx, which downloads code from the internet when it runs.'));
    f.append(el('p', 'tnote', 'Space on C: ' + (p.size || 'unknown')));
    f.append(el('p', 'msg', 'Approve only if you asked for this tool and recognise it. A tool is a program that runs whenever an agent uses it, with the same access to your PC as you.'));
    const row = el('div', 'row');
    const more = el('button', '', 'More info'); more.type = 'button';
    more.addEventListener('click', () => window.api.openUrl(p.blender ? 'https://www.blender.org/lab/mcp-server/' : 'https://duckduckgo.com/?q=' + encodeURIComponent(p.name + ' MCP server')));
    more.title = p.blender ? 'Opens the Blender Lab page for this tool' : 'Searches the web for this tool by name (results are not checked by the app)';
    const later = el('button', '', 'Decide later'); later.type = 'button';
    const no = el('button', 'danger', 'Reject'); no.type = 'button';
    const off = el('button', '', 'Approve, keep off'); off.type = 'button'; off.title = 'Keep it in your MCP servers, switched off: no agent loads it until you switch it on';
    const yes = el('button', 'primary', 'Approve and switch on'); yes.type = 'submit';
    row.append(more, el('span', 'sp'), later, no, off, yes); f.append(row); d.append(f);
    let done = false; const finish = async (choice) => {
      if (done) return; done = true;
      if (choice !== 'later') state.tools.pending = state.tools.pending.filter((x) => x.id !== p.id);   // decided: a review queued behind this one must not ask again
      if (d.open) d.close(); d.style.width = '';
      const opts = { all: !!from, off: choice === 'off', label: from ? String(from).split(',')[0].replace(/^Catalogue:\s*/, '') : '' };
      if (choice === 'yes' || choice === 'off') { await toolsAct(window.api.toolApprove(p.id, opts)); status(p.name + (choice === 'off' ? ' approved, switched off' : ' approved')); }
      else if (choice === 'no') { await toolsAct(window.api.toolReject(p.id)); status(p.name + ' rejected and removed'); }
      resolve();
    };
    later.addEventListener('click', () => finish('later')); no.addEventListener('click', () => finish('no')); off.addEventListener('click', () => finish('off'));
    d.addEventListener('cancel', () => finish('later'), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish('yes'); });
    d.showModal(); later.focus();   // the safe choice has the focus, so a stray Enter cannot approve it
  });
}

// Switching a server on while a project is open asks where (stage 10f, the maintainer 2026-11-16: every server costs space in every
// conversation): "This project only" is the main choice; "Every project" as before. With no project open, or a server
// already limited to some projects, nothing is asked. False: the person cancelled.
async function onScope(t) {
  if (t.builtin || !state.pid || Array.isArray(t.projects)) return true;
  const p = state.projects.find((x) => x.id === state.pid), name = p ? p.title : 'this project';
  const i = await choiceBox(`Switch ${t.label} on for…`, `Each server switched on takes up space in every agent conversation where it is on. You can change this later on its page, under Projects.`, ['Every project', `${name} only`]);
  if (i === 1) { await toolsAct(window.api.toolProjects(t.name, [state.pid])); return true; }
  return i === 0;
}
// Tick boxes for which agents get a tool or skill (from the agent profiles). Skills have one box per skills folder:
// Codex reads Antigravity's, and an agent with no skills folder has no box.
// Tools per project (feature area): "Every project" (new ones too), or only the ticked ones. A tab gets the set for the project it
// starts in; a tab with no project gets every switched-on server.
function projectTicks(t) {
  const w = el('div', 'tticks'), all = !Array.isArray(t.projects), list = state.projects || [];
  const set = (projects) => toolsAct(window.api.toolProjects(t.name, projects));
  const every = el('label', 'tswitch');
  every.append(cToggle(() => all, (on) => set(on ? null : list.map((p) => p.id))), el('span', '', 'Every project, new ones too'));
  w.append(every);
  if (!all) {
    list.forEach((p) => {
      const lab = el('label', 'tswitch'), have = t.projects.includes(p.id);
      lab.append(cToggle(() => have, (on) => set(list.map((x) => x.id).filter((id) => (id === p.id ? on : t.projects.includes(id))))), el('span', '', p.title || p.id));
      w.append(lab);
    });
    if (!list.length) w.append(el('div', 'tnote', 'No projects yet.'));
  }
  const agy = t.agents.includes('antigravity') && state.tools.agents.some((a) => a.id === 'antigravity');
  w.append(el('div', 'tnote', 'A tab gets the servers for the project it starts in (moving the tab to another project keeps them until it restarts); a tab with no project gets every switched-on server.' +
    (agy ? ' Antigravity reads one list for the whole workspace, so it gets this server in every project.' : '')));
  return w;
}
function agentTicks(kind, item) {
  const w = el('div', 'tticks');
  const list = kind === 'skill' ? (state.tools.skillAgents || []) : state.tools.agents;
  list.forEach((a) => {
    const lab = el('label', 'tswitch'); const have = (item.agents || []).includes(a.id);
    const name = a.label;
    lab.append(cToggle(() => have, async (on) => { if (!on && kind === 'mcp' && item.builtin && !(await okBuiltinOff(item.label + ' for ' + a.label))) return; const next = list.map((x) => x.id).filter((id) => (id === a.id ? on : (item.agents || []).includes(id))); await toolsAct(window.api.toolAgents(kind, item.name, next)); }), el('span', '', name));
    w.append(lab);
  });
  const appOnly = kind === 'mcp' ? list.filter((a) => a.appOnly && (item.agents || []).includes(a.id)).map((a) => a.label) : [];
  if (appOnly.length) w.append(el('div', 'tnote', `${appOnly.join(' and ')} get${appOnly.length === 1 ? 's' : ''} these tools when the app starts ${appOnly.length === 1 ? 'it' : 'them'}, so ${appOnly.length === 1 ? 'it does' : 'they do'} not see them when started outside the app.`));
  return w;
}
function outsideInfo(o) {
  const how = o.agent === 'Claude Code' ? 'To remove it, run  claude mcp remove ' + o.name + '  in a terminal (add  -s user  if it was set up for every folder).'
    : o.agent === 'Antigravity' ? 'To remove it, type  /mcp  inside Antigravity to open its server manager.'
    : 'To remove it, edit ' + o.file + ' yourself.';
  const inApp = o.agent === 'Claude Code' ? '\n\nClaude Code tabs in the app do not load it: the app gives them only the servers for their project.' : '';
  return notice(o.name + ' (set up outside the app)', o.agent + ' uses this MCP server for ' + o.scope + '. It is set up in ' + o.file + ', a personal settings file on C:. The app only reads that file and never changes it, so this tool skips the app\'s approval step.' + inApp + '\n\nRuns: ' + (toolArgsText(o) || '(unknown)') + '\nSpace on C: ' + o.size + '\n\n' + how);
}

// ----- tool pinning (feature area): what each server tells agents, as the app last saw it (main/pins.js) -----
function pinRows(t, line) {
  const p = t.pin, c = el('div');
  if (p.error) { c.append(`Could not check ${p.checked ? 'since ' + whenAt(p.checked) : 'yet'}: ${p.error}. It stays as it is; the app tries again later. `); c.style.color = 'var(--warn)'; }
  else if (p.checked) c.append(whenAt(p.checked) + (p.stale ? ' (its program has changed since, so it is looked at again soon) ' : ' (once a day, and whenever its program changes) '));
  else c.append(t.on ? 'Not yet: it is looked at shortly. ' : 'Not yet: it is looked at when you switch it on. ');
  const a = el('a', '', 'Check now'); a.href = '#';
  a.addEventListener('click', async (e) => {
    e.preventDefault(); a.textContent = 'Checking…';
    const r = await window.api.toolPinCheck(t.name); applyTools(r);
    status(r.error ? t.label + ' could not be checked: ' + r.error : r.held ? t.label + ' is held: its tools changed' : r.skipped ? t.label + ' is already being checked, or its program was not found'
      : t.label + ' checked: ' + (r.removed && r.removed.length ? r.removed.length + ' tool(s) removed, nothing new' : 'no changes'));
  });
  if (t.found) c.append(a);
  line('Checked', c);
  if (!p.checked) return;
  line('Tools', `${fmtNum(p.count)} tool${p.count === 1 ? '' : 's'}` + (p.instr ? `, plus ${fmtNum(p.instr)} characters of its own instructions to agents` : ''));
  line('Loaded per session', `About ${fmtNum(p.cost)} tokens (the pieces of text an AI reads), before the agent does anything. A rough guess, at about four characters each.`);
}
// Word-by-word difference, with long unchanged stretches shortened. Too long to compare word by word: old and new in full.
function wordDiff(a, b) {
  const words = (x) => String(x || '').match(/\S+\s*|\s+/g) || [];   // each word with the space after it, so spaces never split a change
  const box = el('div', 'pindiff'), A = words(a), B = words(b);
  const part = (cls, text) => box.append(cls ? el('span', cls, text) : document.createTextNode(text));
  if (A.length * B.length > 600000) { part('pdel', a); box.append(document.createElement('br')); part('pins', b); return box; }
  const L = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i].trim() === B[j].trim() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [], push = (k, x) => { const last = out[out.length - 1]; if (last && last.k === k) last.t += x; else out.push({ k, t: x }); };
  let i = 0, j = 0;
  while (i < A.length && j < B.length) { if (A[i].trim() === B[j].trim()) { push('', B[j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) push('pdel', A[i++]); else push('pins', B[j++]); }
  while (i < A.length) push('pdel', A[i++]);
  while (j < B.length) push('pins', B[j++]);
  for (let n = 0; n < out.length - 1; n++) if (out[n].k === 'pins' && out[n + 1].k === 'pdel') [out[n], out[n + 1]] = [out[n + 1], out[n]];   // old first, then new
  for (let n = out.length - 1; n > 0; n--) if (out[n].k && out[n].k === out[n - 1].k) { out[n - 1].t += out[n].t; out.splice(n, 1); }
  out.forEach((x, n) => {
    if (x.k || x.t.length <= 240) return part(x.k, x.t);
    const head = n > 0 ? x.t.slice(0, 100) : '', tail = n < out.length - 1 ? x.t.slice(-100) : '';
    part('', (head ? head + ' ' : '') + '…' + (tail ? ' ' + tail : ''));
  });
  return box;
}
// What changed in a tool's inputs: the names of inputs added, removed or changed
function inputsNote(a, b) {
  const pa = (a && a.properties) || {}, pb = (b && b.properties) || {}, J = JSON.stringify;
  const add = Object.keys(pb).filter((k) => !(k in pa)), del = Object.keys(pa).filter((k) => !(k in pb)), ch = Object.keys(pb).filter((k) => k in pa && J(pa[k]) !== J(pb[k]));
  const bits = [add.length && 'new: ' + add.join(', '), del.length && 'removed: ' + del.join(', '), ch.length && 'changed: ' + ch.join(', ')].filter(Boolean);
  return bits.length ? 'Inputs ' + bits.join('; ') + '.' : 'Its inputs changed (which ones are required, or other details).';
}
const PIN_PARTS = { description: 'description', inputSchema: 'inputs', outputSchema: 'what it gives back', annotations: 'its labels', title: 'title' };
async function reviewPin(name) {
  const t = state.tools.tools.find((x) => x.name === name); if (!t || !t.held) return;
  const d = $('#dlg'); if (d.open) { showWhenFree(() => reviewPin(name)); return; }
  const r = await window.api.toolPinDiff(name); if (!r) return;
  if (d.open) { showWhenFree(() => reviewPin(name)); return; }
  d.replaceChildren(); d.style.width = '640px';
  const f = el('form'); f.method = 'dialog';
  f.append(el('h2', '', t.label + ' changed what it tells agents'));
  f.append(el('p', 'msg', `Compared with what you approved ${whenAt(r.approved.at)}. Agents read a tool's description as instructions, so a change here can change what agents do. Until you decide, new agent sessions do not get ${t.label}.`));
  const list = el('div', 'pinlist'), old = new Map(r.approved.tools.map((x) => [x.name, x])), now = new Map(r.seen.tools.map((x) => [x.name, x]));
  const item = (badge, cls, nm, sub) => { const b = el('div', 'pinitem'), h = el('div', 'pinhead'); h.append(el('span', 'pinbadge ' + cls, badge), el('code', '', nm)); if (sub) h.append(el('span', 'tnote', sub)); b.append(h); list.append(b); return b; };
  r.added.forEach((n) => item('New', 'pnew', n).append(el('div', 'pindesc', now.get(n).description || '(no description)')));
  r.changed.forEach((c) => {
    const b = item('Changed', 'pchg', c.name, c.parts.length === 1 && c.parts[0] === 'inputSchema' ? 'inputs only' : c.parts.map((p) => PIN_PARTS[p] || p).join(', '));
    if (c.parts.includes('description')) b.append(wordDiff(old.get(c.name).description, now.get(c.name).description));
    if (c.parts.includes('inputSchema')) b.append(el('div', 'pindesc', inputsNote(old.get(c.name).inputSchema, now.get(c.name).inputSchema)));
  });
  if (r.instructions) item('Changed', 'pchg', 'its instructions to agents', 'read at the start of every session').append(wordDiff(r.approved.instructions, r.seen.instructions));
  r.removed.forEach((n) => item('Removed', 'pgone', n, 'nothing to check: agents simply lose it'));
  f.append(list);
  const cost = (look) => Math.round((JSON.stringify(look.tools).length + (look.instructions || '').length) / 400) * 100;
  f.append(el('p', 'tnote', [r.approved.version !== r.seen.version ? `Version ${r.approved.version || '?'} to ${r.seen.version || '?'}.` : '', cost(r.approved) === cost(r.seen) ? `Loaded per session: about ${fmtNum(cost(r.seen))} tokens, as before.` : `Loaded per session: about ${fmtNum(cost(r.approved))} to ${fmtNum(cost(r.seen))} tokens.`].filter(Boolean).join(' ')));
  const row = el('div', 'row');
  const keep = el('button', '', 'Keep it held'); keep.type = 'button'; keep.title = 'Decide later: it stays held, waiting in the Tools tab';
  const off = el('button', '', 'Switch it off'); off.type = 'button'; off.title = 'Switching it on later looks at it again';
  const yes = el('button', 'primary', 'Approve the new version'); yes.type = 'submit';
  row.append(el('span', 'sp'), keep, off, yes); f.append(row); d.append(f);
  let done = false; const finish = async (choice) => {
    if (done) return; done = true;
    if (d.open) d.close(); d.style.width = '';
    if (choice === 'approve' || choice === 'off') { applyTools(await window.api.toolPinDecide(name, choice)); status(t.label + (choice === 'off' ? ' switched off' : ': new version approved, so new agent sessions get it')); }
  };
  keep.addEventListener('click', () => finish('keep')); off.addEventListener('click', () => finish('off'));
  d.addEventListener('cancel', () => finish('keep'), { once: true });
  f.addEventListener('submit', (e) => { e.preventDefault(); finish('approve'); });
  d.showModal(); keep.focus();   // the safe choice has the focus, so a stray Enter cannot approve it
}

async function startTools() {
  if (state.settings.leftTab === 'tools') state.leftTab = 'tools';
  applyTools(await window.api.syncTools(), true);
  window.api.onToolsChanged((r) => applyTools(r, true));
  window.api.watchTools();
}

// Removing an MCP server, from its page or its right-click menu: asks first (stage 10f, a regression test). True once removed.
async function removeTool(t) {
  if (!(await confirmBox('Remove ' + t.label + '?', 'Agents will no longer be able to use it. The program itself is not deleted.', 'Remove', true))) return false;
  await toolsAct(window.api.toolRemove(t.name)); status(t.label + ' removed'); return true;
}
