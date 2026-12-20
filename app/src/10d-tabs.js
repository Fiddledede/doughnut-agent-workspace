// ----- session tabs: grouped by project ("No project" last), pinned tabs first in their group -----
function renameSession(s) {
  ask('Rename session', [{ key: 'title', label: 'Name', value: s.title }], 'Rename').then((v) => { if (v && v.title) { s.title = v.title; saveSessions(); renderDrawer(); } });
}
async function moveSession(s) {
  const live = state.projects.filter((p) => !p.archived);
  const v = await ask('Move to project', [{ key: 'p', label: 'Project (the agent is told about the change)', value: s.project || 'No project', options: ['No project', ...live.map((p) => p.title)] }], 'Move');
  if (!v || !v.p) return;
  const p = /^no project$/i.test(v.p) ? null : live.find((x) => x.title.toLowerCase() === v.p.toLowerCase());
  if (p === undefined) { hint('There is no project called "' + v.p + '"'); return; }
  moveSessionTo(s, p ? p.id : null);
}
async function moveSessionTo(s, pid) {   // also rewrites the session file, so the agent is told
  if (s.asleep) { const p = state.projects.find((x) => x.id === pid); s.pid = p ? p.id : ''; s.project = p ? p.title : ''; saveSessions(); renderDrawer(); return; }
  const r = await window.api.ptyProject(s.id, pid);
  if (r && r.error) { problem('Could not move the session', r.error); return; }
  s.project = typeof r === 'string' ? r : ''; s.pid = s.project ? pid : ''; s.byAgent = false; saveSessions(); renderDrawer();
  status(s.title + (s.project ? ' moved to ' + s.project : ' now has no project'));
}

// ----- dragging tabs: drop on a tab to put it there (in another project's row it moves project too),
// drop on the empty end of a row to move it to that project, or drop on the "+" that appears to pick any project -----
let dragSid = null;
function dropSession(targetSid, after, pid, toProject) {
  const S = agentState, s = S.sessions.find((x) => x.id === dragSid); dragSid = null; if (!s) return;
  if (targetSid !== null && targetSid !== s.id) {   // reorder: the tab order inside a group is the order of S.sessions
    S.sessions.splice(S.sessions.indexOf(s), 1);
    const i = S.sessions.findIndex((x) => x.id === targetSid); S.sessions.splice(after ? i + 1 : i, 0, s);
  }
  if (toProject && pid !== undefined && (pid || '') !== (sessionPid(s) || '')) moveSessionTo(s, pid); else { saveSessions(); renderDrawer(); }   // undefined: that row's project could not be found
}
const sessionPid = (s) => { const p = state.projects.find((x) => x.title === s.project); return s.project ? (p ? p.id : undefined) : null; };
function sessionTab(s) {
  const S = agentState, a = AGENTS.find((x) => x.id === s.agentId) || CUSTOM_AGENT;
  const t = el('div', 'atab' + (s.id === S.active ? ' active' : '') + (s.exited ? ' ended' : '') + (s.asleep ? ' sleeping' : '') + (s.pinned ? ' pinned' : ''));
  const b = el('button', '', '');
  if (s.pinned) { const pin = el('span', 'apin'); pin.innerHTML = icon('pin', 12, '', true); b.append(pin); }
  b.append(agentIcon(s.agentId), el('span', 'plabel', s.title));
  if (s.local) b.append(el('span', 'tlocal', '(local)'));   // runs on a model on this PC (step 14): a mark beside the title, never in it, so your own name for the tab stays whole (the maintainer)
  if (s.trust) b.append(el('span', 'tdot t-' + s.trust));   // permission level at a glance, same colours as the chooser
  t.dataset.sid = s.id; const mark = noticeMark(s.id); if (mark) b.append(mark);   // working, waiting for you, or a new reply (10e-notices.js)
  b.title = `${s.title} (${a.name}${s.local ? ', on this PC' + (s.local.model ? ': ' + s.local.model : '') : ''})\n${s.project ? 'Project: ' + s.project + (s.byAgent ? ' (set by the agent)' : '') : 'No project'}${s.trust ? '\nPermissions: ' + trustName(s.trust) : ''}${s.asleep ? '\nAsleep: nothing is running until you press Resume.' : ''}\nDouble-click the open tab to rename. Right-click for more.`;
  b.addEventListener('click', () => { const was = S.crewTab; S.crewTab = null; if (s.id !== S.active || was) showSession(s.id); });   // no re-draw on the open tab, so its double-click works
  b.addEventListener('dblclick', () => renameSession(s));
  t.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showCtx(e.clientX, e.clientY, [...(s.asleep ? [['Resume', () => wakeSession(s)]] : RESUMABLE[s.agentId] && !s.exited ? [['Restart (keeps the conversation)', () => restartSession(s)]] : []), ['Rename…', () => renameSession(s)], ...(typeof hoFresh === 'function' && hoFresh(s) ? [['Carry on fresh now', () => hoStart(s, ctxPct((usageOf(s) || {}).ctx) || 0), false, hoReady(s) ? '' : 'Nothing to hand over yet: the agent has not replied in this conversation']] : []), [s.pinned ? 'Unpin' : 'Pin', () => { s.pinned = !s.pinned; saveSessions(); renderDrawer(); }], ['Move to project…', () => moveSession(s)], ['Close session', () => closeSession(s.id), true]]);
  });
  t.append(b);
  if (!s.pinned) { const x = xBtn('aclose'); x.title = 'Close session'; x.addEventListener('click', () => closeSession(s.id)); t.append(x); }
  t.draggable = true;
  t.addEventListener('dragstart', (e) => { dragSid = s.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(s.id)); setTimeout(() => { t.classList.add('dragging'); document.querySelector('.atabs')?.classList.add('dragmode'); }, 0); });
  t.addEventListener('dragend', () => { if (dragSid !== null) setTimeout(renderDrawer, 0); dragSid = null; document.querySelectorAll('.atab.dragging, .atab.dropb, .atab.dropa').forEach((x) => x.classList.remove('dragging', 'dropb', 'dropa')); document.querySelector('.atabs')?.classList.remove('dragmode'); });
  const side = (e) => { const r = t.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
  // in the same row the dragged tab takes its new place as you go and the others slide aside (stage 10b; 100 ms, NN/g drag and
  // drop); into another project's row a line shows where it lands
  const dragged = () => document.querySelector(`.atab[data-sid="${dragSid}"]`);
  t.addEventListener('dragover', (e) => {
    if (dragSid === null || dragSid === s.id) return; e.preventDefault(); e.stopPropagation(); const after = side(e), src = dragged();
    if (src && src.parentElement === t.parentElement) { if ((after ? t.nextElementSibling : t.previousElementSibling) !== src) flipMove(t.parentElement, () => (after ? t.after(src) : t.before(src))); return; }
    t.classList.toggle('dropa', after); t.classList.toggle('dropb', !after);
  });
  t.addEventListener('dragleave', () => t.classList.remove('dropa', 'dropb'));
  dropToAgent(t, () => s.id);   // a file dropped on the tab is handed to that agent (10f-send-files.js)
  t.addEventListener('drop', (e) => {
    if (dragSid === null) return; e.preventDefault(); e.stopPropagation(); t.classList.remove('dropa', 'dropb'); const src = dragged();
    if (src && src.parentElement === t.parentElement) {   // already in place: its neighbour says where
      const prev = src.previousElementSibling, next = src.nextElementSibling;
      if (prev && prev.classList.contains('atab')) return dropSession(Number(prev.dataset.sid), true, sessionPid(s), true);
      if (next && next.classList.contains('atab')) return dropSession(Number(next.dataset.sid), false, sessionPid(s), true);
      dragSid = null; return;
    }
    dropSession(s.id, side(e), sessionPid(s), true);
  });
  return t;
}
// Moves a tab and lets the others slide to their new places (record where each was, move, animate from there)
function flipMove(box, move) {
  const items = [...box.querySelectorAll('.atab')], was = new Map(items.map((x) => [x, x.getBoundingClientRect()])); move();
  if (state.settings.calm || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const x of items) { const a = was.get(x), b = x.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top; if (dx || dy) x.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 100, easing: 'cubic-bezier(.65, 0, .35, 1)' }); }
}
function renderAgent(d) {
  const S = agentState; ensureDetected();
  if (!S.sessions.length) {
    // centred in the drawer, its buttons full-size (the maintainer's note, step 18c: the drawer was mostly empty space)
    const e = el('div', 'aempty'), mark = el('span', 'aemark'); mark.innerHTML = icon('bot', 32);
    e.append(mark, el('h2', '', 'No sessions yet'), el('small', '', 'Start an agent or a PowerShell terminal. It starts in your Agent files folder and is told which project you are in.'));
    const b = el('button', 'primary iconword', 'New session'); b.type = 'button'; b.insertAdjacentHTML('afterbegin', icon('plus', 16)); b.addEventListener('click', (ev) => { ev.stopPropagation(); openChooser(); }); e.append(b);
    if (sessStore.history.length) { const h = el('button', 'iconword', 'History (' + sessStore.history.length + ')'); h.type = 'button'; h.insertAdjacentHTML('afterbegin', icon('history', 16)); h.addEventListener('click', (ev) => { ev.stopPropagation(); openHistory(); }); e.append(h); }
    d.append(e); termHost.style.display = 'none'; d.append(termHost); return;
  }
  if (!S.sessions.some((s) => s.id === S.active)) S.active = S.sessions[S.sessions.length - 1].id;
  const tabs = el('div', 'atabs'), label = (s) => s.project || 'No project', own = S.sessions.filter((s) => !s.crew);   // a crew's tabs live inside its crew tab (10g-crew.js)
  const groups = [...new Set(own.map(label))].sort((a, b) => (a === 'No project') - (b === 'No project') || a.localeCompare(b));
  // the header (stage 10b, agreed with the maintainer 2026-11-15): Tabs | At a glance, one "+" (the chooser, on the project you are in)
  // and one "…" (History, Usage, Changes)
  const act0 = S.sessions.find((s) => s.id === S.active), waitingN = own.filter((s) => (NOTICE.get(s.id) || {}).state === 'waiting').length;
  const head = el('div', 'ahead'), seg = el('span', 'aseg');
  head.append(el('span', 'ahicon'), el('b', '', 'Agents')); head.firstChild.innerHTML = icon('bot', 16);
  seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Show');
  for (const [k, txt, tip] of [[false, 'Tabs', 'One row of tabs per project'], [true, 'At a glance' + (waitingN ? ` (${waitingN})` : ''), 'Every session in one list, the ones waiting for you first']]) {
    const b = el('button', '', txt); b.type = 'button'; b.title = tip; b.setAttribute('aria-pressed', String(!!S.glance === k));
    b.addEventListener('click', (e) => { e.stopPropagation(); S.glance = k; renderDrawer(); }); seg.append(b);
  }
  const plus = el('button', 'ib'); plus.type = 'button'; plus.innerHTML = icon('plus', 16); plus.title = 'New session'; plus.setAttribute('aria-label', 'New session');
  plus.addEventListener('click', (e) => { e.stopPropagation(); openChooser(); });
  const more = el('button', 'ib'); more.type = 'button'; more.innerHTML = icon('ellipsis', 16); more.title = 'More: History, Usage, Changes'; more.setAttribute('aria-label', 'More');
  more.addEventListener('click', (e) => {
    e.stopPropagation(); const r = more.getBoundingClientRect();
    showCtx(r.right - 200, r.bottom + 4, [['History: closed sessions to resume', () => openHistory()], ['Usage: plan limits and what each took', () => openTool('usage')],
      ...(act0 && !act0.asleep && !S.crewTab ? [[`Changes: what ${(AGENTS.find((a) => a.id === act0.agentId) || {}).name || 'this tab'} changed`, () => openChanges(act0)]] : [])]);
  });
  head.append(seg, plus, more); d.append(head);
  // one row of tabs per project, foldable; a long row shows the first tabs in your order that fit (plus the open tab and any
  // waiting for you) and "Show all N", which opens every tab in more rows to see or drag them (the maintainer's idea, 2026-11-15)
  const fold = state.settings.tabFold || (state.settings.tabFold = {});
  const groupRow = (g, members, crewRow) => {
    const box = el('div', 'agrp' + (fold[g] === 'folded' ? ' folded' : '') + (fold[g] === 'all' ? ' all' : '')), row = el('div', 'arow'); box.dataset.sids = members.map((s) => s.id).join(',');
    const gh = el('button', 'ghead'); gh.type = 'button'; gh.setAttribute('aria-expanded', String(fold[g] !== 'folded'));
    const waits = members.filter((s) => (NOTICE.get(s.id) || {}).state === 'waiting').length, works = members.filter((s) => (NOTICE.get(s.id) || {}).state === 'working').length;
    gh.innerHTML = icon('chevron-down', 12, 'gchev'); gh.append(el('span', 'gname', g));
    const sum = el('span', 'gsum'); void waits; void works;
    gh.append(sum); if (!crewRow) requestAnimationFrame(paintAgentSums);
    gh.addEventListener('click', (e) => { e.stopPropagation(); fold[g] = fold[g] === 'folded' ? '' : 'folded'; persistSettings(); renderDrawer(); });
    box.append(gh);
    if (!crewRow) {
      members.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)).forEach((s) => row.append(sessionTab(s)));
      const all = el('button', 'ashow hidden'); all.type = 'button'; all.dataset.group = g;
      all.addEventListener('click', (e) => { e.stopPropagation(); fold[g] = fold[g] === 'all' ? '' : 'all'; persistSettings(); renderDrawer(); });
      row.append(all);
      // dropping on the empty part of a row moves the tab to that project, at the end of the row
      const pid = sessionPid(members[0]);
      row.addEventListener('dragover', (e) => { if (dragSid === null) return; e.preventDefault(); row.classList.add('droprow'); });
      row.addEventListener('dragleave', (e) => { if (!row.contains(e.relatedTarget)) row.classList.remove('droprow'); });
      row.addEventListener('drop', (e) => { if (dragSid === null) return; e.preventDefault(); row.classList.remove('droprow'); const last = members[members.length - 1]; dropSession(last.id === dragSid ? null : last.id, true, pid, true); });
    } else crewTabsFor(row);
    box.append(row); return box;
  };
  groups.forEach((g) => tabs.append(groupRow(g, own.filter((s) => label(s) === g))));
  if (S.sessions.some((s) => s.crew)) tabs.append(groupRow('Crews', [], true));
  // only shown while a tab is being dragged: drop here to choose any project (including ones with no tabs yet)
  const dz = el('div', 'adrop', '>> Move to project…'); dz.title = 'Drop a tab here to move it to another project';
  dz.addEventListener('dragover', (e) => { if (dragSid === null) return; e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); const s = S.sessions.find((x) => x.id === dragSid); dragSid = null; if (s) moveSession(s); });
  tabs.append(dz);
  d.append(tabs);
  new ResizeObserver(() => fitTabRows(tabs)).observe(tabs); requestAnimationFrame(() => fitTabRows(tabs));
  if (S.glance) { d.append(glanceView(own)); termHost.style.display = 'none'; d.append(termHost); return; }   // every session in one list
  if (S.crewTab && !S.sessions.some((s) => s.crew === S.crewTab)) S.crewTab = null;   // its crew has ended
  if (S.crewTab) d.append(crewCompact(S.crewTab));
  else if ((S.sessions.find((s) => s.id === S.active) || {}).crew) S.active = own.length ? own[own.length - 1].id : null;   // a crew's tab only shows through its crew tab
  if (S.crewTab && S.crewMember && S.active !== S.crewMember) S.active = S.crewMember;
  const act = S.sessions.find((s) => s.id === S.active), hideTerm = act && act.asleep || (S.crewTab && !S.crewMember) || (!S.crewTab && act && act.crew);
  if (act && act.asleep && !S.crewTab) d.append(sleepPanel(act));
  // shown as messages instead of its terminal, which keeps running (10i-conversation.js); in a crew tab, for the member whose terminal is open
  const convHere = !!act && !hideTerm && (!S.crewTab || S.crewMember === act.id);
  const asConv = convHere && convOn(act);
  if (convHere && convCan(act)) d.append(convBar(act));
  termHost.style.display = hideTerm || asConv ? 'none' : 'block';
  S.sessions.forEach((s) => { if (s.box) s.box.style.display = s.id === S.active ? 'block' : 'none'; });
  d.append(termHost);
  if (asConv) d.append(convView(act), convBox(act));
  if (act && !hideTerm) d.append(usageRow(act));   // the open tab's numbers, under its terminal (10h-usage.js)
  setTimeout(fitActive, 30);
}

// The counts on each project row (waiting, working, tabs) and At a glance's number, painted again whenever a mark changes
function paintAgentSums() {
  document.querySelectorAll('.atabs .agrp[data-sids]').forEach((box) => {
    const ids = box.dataset.sids.split(',').filter(Boolean).map(Number), st = (id) => (NOTICE.get(id) || {}).state, sum = box.querySelector('.gsum'); if (!sum) return;
    const waits = ids.filter((id) => st(id) === 'waiting').length, works = ids.filter((id) => st(id) === 'working').length;
    sum.replaceChildren();
    if (waits) { const w = el('span', 'gwait'); w.innerHTML = icon('bell', 12); w.append(String(waits)); w.title = `${waits} waiting for you`; sum.append(w); }
    if (works) { const w = el('span', 'gwork'); w.append(el('span', 'anote working'), String(works)); w.title = `${works} working`; sum.append(w); }
    sum.append(`${ids.length} ${ids.length === 1 ? 'tab' : 'tabs'}`);
  });
  const g = document.querySelector('.ahead .aseg button:last-child'); if (g) { const n = agentState.sessions.filter((s) => !s.crew && (NOTICE.get(s.id) || {}).state === 'waiting').length; g.textContent = 'At a glance' + (n ? ` (${n})` : ''); }
}
// A row too long for the drawer: tuck away tabs from the end of your order until it fits, never the open tab or one waiting
// for you, and say so on "Show all N" (a bell when a tucked-away tab waits). An open row ("all") shows every tab, wrapping.
function fitTabRows(tabs) {
  tabs.querySelectorAll('.agrp:not(.folded)').forEach((box) => {
    const row = box.querySelector('.arow'), btn = row && row.querySelector('.ashow'); if (!btn) return;
    const items = [...row.querySelectorAll('.atab')], open = box.classList.contains('all');
    items.forEach((t) => t.classList.remove('tucked')); btn.classList.add('hidden');
    const over = () => row.scrollHeight > row.clientHeight + 2 || row.scrollWidth > row.clientWidth + 2;
    if (!open) {
      if (over()) { btn.classList.remove('hidden'); btn.textContent = 'Show all ' + items.length; }   // its room first, then measure
      for (let i = items.length - 1; i >= 0 && over(); i--) {
        const sid = Number(items[i].dataset.sid); if (sid === agentState.active || (NOTICE.get(sid) || {}).state === 'waiting') continue;
        items[i].classList.add('tucked');
      }
    }
    const tucked = items.filter((t) => t.classList.contains('tucked'));
    const oneRow = open && items.reduce((w, t) => w + t.offsetWidth + 2, 0) <= row.clientWidth;   // all open, but they would fit anyway
    if ((open && !oneRow) || tucked.length) {
      btn.classList.remove('hidden'); btn.textContent = '';
      if (open) { btn.append('Show fewer'); btn.insertAdjacentHTML('beforeend', icon('chevron-up', 12)); btn.title = 'Back to one row: the first tabs in your order'; }
      else {
        if (tucked.some((t) => (NOTICE.get(Number(t.dataset.sid)) || {}).state === 'waiting')) btn.insertAdjacentHTML('beforeend', icon('bell', 12));
        btn.append('Show all ' + items.length); btn.insertAdjacentHTML('beforeend', icon('chevron-down', 12));
        btn.title = 'Also open: ' + tucked.map((t) => t.querySelector('.plabel').textContent).join(', ');
      }
    }
  });
}
// At a glance (stage 10b): every session in one list, "Needs you" first, each with what it is doing and for how long
function glanceView(own) {
  const v = el('div', 'glance'), now = Date.now();
  const st = (s) => (s.asleep ? 'asleep' : s.exited ? 'ended' : (NOTICE.get(s.id) || {}).state || 'open');
  const GROUPS = [['waiting', 'Needs you'], ['working', 'Working'], ['unread', 'New reply'], ['open', 'Open'], ['asleep', 'Asleep'], ['ended', 'Ended']];
  const ago = (ms) => (ms < 60000 ? 'just now' : ms < 3600000 ? Math.round(ms / 60000) + 'm' : Math.round(ms / 3600000) + 'h');
  for (const [k, name] of GROUPS) {
    const list = own.filter((s) => st(s) === k); if (!list.length) continue;
    const g = el('div', 'gl-group'), h = el('h4', '', name); if (k === 'waiting') h.append(el('span', 'gl-n', String(list.length)));
    g.append(h);
    for (const s of list) {
      const n = NOTICE.get(s.id) || {}, r = el('button', 'gl-row' + (k === 'waiting' ? ' need' : '')); r.type = 'button';
      const t = el('span', 'gl-t'); t.append(el('b', '', s.title + (s.project ? ' · ' + s.project : '')));
      const what = k === 'waiting' ? (n.why || 'Waiting for you') : k === 'working' ? 'Working' : k === 'unread' ? 'Replied: not seen yet' : k === 'asleep' ? 'Asleep: press to wake it' : k === 'ended' ? 'This session has ended' : 'Nothing running';
      t.append(el('span', '', what));
      const side = el('span', 'gl-st'), m = noticeMark(s.id); if (m) side.append(m);
      if (k === 'working') side.append(crewClock(turnSince(s.id))); else if (n.at) side.append(ago(now - n.at));
      if (s.trust) side.append(el('span', 'tdot t-' + s.trust));
      r.append(agentIcon(s.agentId), t, side); r.title = `Open "${s.title}"`;
      r.addEventListener('click', (e) => { e.stopPropagation(); agentState.glance = false; showSession(s.id); });
      g.append(r);
    }
    v.append(g);
  }
  if (!v.childElementCount) v.append(el('p', 'tnote', 'No sessions yet.'));
  return v;
}

// What an asleep tab shows: who it is, and a Resume button. Nothing runs until it is pressed.
function sleepPanel(s) {
  const a = AGENTS.find((x) => x.id === s.agentId) || CUSTOM_AGENT, canResume = !!RESUMABLE[s.agentId];
  const z = el('div', 'asleep'), head = el('div', 'zhead');
  head.append(agentIcon(s.agentId), el('h2', '', s.title));
  const meta = el('div', 'zmeta'); meta.append(el('span', '', a.name), el('span', '', s.project || 'No project'));
  if (s.trust) { const t = el('span', 'ztrust'); t.append(el('span', 'tdot t-' + s.trust), document.createTextNode(trustName(s.trust))); meta.append(t); }
  const go = el('button', 'primary', canResume ? 'Resume' : 'Start again'); go.type = 'button'; go.addEventListener('click', () => wakeSession(s));
  if (s.trust === 'bypass') { go.classList.remove('primary'); go.classList.add('danger'); go.textContent = canResume ? 'Resume with Full bypass' : 'Start again with Full bypass'; }
  const x = el('button', '', 'Close'); x.type = 'button'; x.title = canResume ? 'Close the tab. The conversation stays in History.' : 'Close the tab'; x.addEventListener('click', () => closeSession(s.id));
  const btns = el('div', 'zbtns'); btns.append(go, x);
  z.append(head, meta, el('p', '', canResume ? (s.conv ? 'Asleep. Resume picks up the conversation where it left off.' : 'Asleep. No conversation was saved for this one, so Resume starts a new one.')
    : 'Asleep. ' + (s.agentId === 'custom' ? 'Start again runs its command fresh.' : a.builtin ? 'Start again opens a fresh terminal.' : a.name + ' cannot resume conversations yet, so this starts a new one.')), btns);
  return z;
}
// History: closed sessions that can be resumed, newest first (kept in workspace/sessions.json, up to 100).
function openHistory() {
  const d = $('#dlg'); d.replaceChildren(); d.style.width = 'min(560px, 94vw)'; d.classList.add('histdlg');
  const onClose = () => { if (d.open) return; d.removeEventListener('close', onClose); d.classList.remove('histdlg'); d.style.width = ''; };   // same late-close care as the chooser
  d.addEventListener('close', onClose);
  const h2 = el('h2', '', 'History'); h2.tabIndex = -1; h2.autofocus = true;   // opens on its heading, not ringed on its × (stage 10e)
  const head = el('div', 'chead'); head.append(h2);
  const x = el('button', 'cclose iconbtn'); x.type = 'button'; x.innerHTML = icon('x', 18); x.setAttribute('aria-label', 'Close'); x.title = 'Close (Esc)'; x.addEventListener('click', () => d.close()); head.append(x);
  const list = el('div', 'hlist');
  const paint = () => {
    list.replaceChildren();
    if (!sessStore.history.length) { list.append(el('p', 'sdesc', 'Nothing here yet. Agent sessions you close are kept here so you can resume them. (Claude Code, Antigravity and Codex can resume.)')); return; }
    sessStore.history.forEach((h) => {
      const a = AGENTS.find((y) => y.id === h.agentId) || CUSTOM_AGENT, row = el('div', 'hrow');
      const txt = el('div', 'htxt'); txt.append(el('strong', '', h.title), el('small', '', [a.name, h.project || 'No project', h.ended ? 'closed ' + whenAt(h.ended) : ''].filter(Boolean).join(' · ')));
      const go = el('button', '', 'Resume'); go.type = 'button'; go.title = 'Open it again as a tab';
      go.addEventListener('click', () => {
        d.close();
        const z = sleeper({ ...h, key: newId() }); delete z.ended;
        sessStore.history = sessStore.history.filter((y) => y !== h); saveSessions();
        if (state.drawer !== 'agent') state.drawer = 'agent';
        agentState.sessions.push(z); agentState.active = z.id; agentState.chooser = false; renderDrawer();
        wakeSession(z);
      });
      const rm = xBtn('hrm'); rm.type = 'button'; rm.title = 'Remove from History (the agent keeps its own copy of the conversation)';
      rm.addEventListener('click', () => { sessStore.history = sessStore.history.filter((y) => y !== h); saveSessions(); paint(); });
      row.append(agentIcon(h.agentId), txt);
      if (h.trust) row.append(el('span', 'tdot t-' + h.trust));
      row.append(go, rm); list.append(row);
    });
  };
  const clear = el('button', '', 'Clear History'); clear.type = 'button';
  clear.addEventListener('click', async () => {
    if (!sessStore.history.length || !(await confirmOnTop('Clear History?', 'Removes every entry from this list. The agents keep their own copies of the conversations, but the app will no longer list them here.', 'Clear History', true))) return;
    sessStore.history = []; saveSessions(); paint();
  });
  const foot = el('div', 'cfoot'); foot.append(el('small', 'sdesc', 'Resumed sessions keep their name, project and permissions. Full bypass asks again.'), el('span', 'sp'), clear);
  d.append(head, list, foot); paint(); d.showModal();
}
