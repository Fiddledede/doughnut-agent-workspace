// ---------- usage (feature area, agreed with the maintainer 2026-11-12; main/usage.js) ----------
// Three things kept apart: how full a conversation is (the line under its terminal), what a
// session took (tokens from the agent, working time counted by the app), and how much of each plan's limits is gone (the
// Usage view, opened with the Usage button beside History). Every number comes from the agent's own records; where an agent
// gives none the screen says "not given" and never fills the gap with a guess.
const USAGE = { by: new Map(), limits: {}, timer: null, view: { days: 1, project: '', agent: '' }, rows: null };
const USAGE_EVERY = 5000, USAGE_HIGH = 70;   // look every 5 s; a plan limit's meter is marked from 70%
const sessWork = (s) => (s.work || 0) + (s.asleep ? 0 : workedMs(s.id));
const usageOf = (s) => USAGE.by.get(s.id) || null;
const ctxPct = (c) => (c && c.size ? Math.min(100, Math.round(c.used / c.size * 100)) : null);
const tok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
const ctxText = (c) => (!c ? '' : (ctxPct(c) !== null ? `${ctxPct(c)}% of ${tok(c.size)}` : `${tok(c.used)} tokens (limit not given)`) + (c.by === 'estimate' ? ', its own estimate' : ''));
function usageWhen(ms) {   // a reset time: the hour today, otherwise the day
  return whenAt(ms);   // step 18c: the one date rule (01b-dates.js)
}

// The line under the open tab's terminal. Empty (and no height) until its agent has reported something.
// One line by default: what does not fit is reached by scrolling it sideways (the mouse wheel works), and the button at
// its start unfolds it over as many lines as it needs (the maintainer, 2026-11-12: small windows, and agents with many limits).
// The tabs themselves carry no usage mark: a ring was tried and the maintainer found the tab too small for it.
function usageRow(s) {
  const row = el('div', 'urow'); row.id = 'usageRow';
  const u = usageOf(s), a = AGENTS.find((x) => x.id === s.agentId), upd = typeof AGENT_UPDATES === 'object' ? AGENT_UPDATES[s.agentId] : null;
  if (!upd && (!u || (!u.ctx && !u.tokens && !u.model))) return row;
  const open = !!state.settings.usageRowOpen; row.classList.toggle('open', open);
  const tog = el('button', 'utog'); tog.type = 'button'; tog.title = open ? 'Show usage on one line' : 'Show all of the usage line'; tog.setAttribute('aria-label', tog.title); tog.setAttribute('aria-expanded', String(open));
  tog.innerHTML = icon('chevron-right', 12);
  tog.addEventListener('click', (e) => { e.stopPropagation(); setVal('usageRowOpen', !open); row.replaceWith(usageRow(s)); setTimeout(fitActive, 30); });
  const items = el('div', 'uitems');
  items.addEventListener('wheel', (e) => { if (items.scrollWidth <= items.clientWidth || e.deltaX || !e.deltaY) return; e.preventDefault(); items.scrollLeft += e.deltaY; }, { passive: false });
  // a newer version of this agent, always first (the maintainer, 2026-11-14): the same as Update in Settings > Agents (10k-agent-programs.js)
  if (upd) { const b = el('button', 'uupd', '↑ Update available'); b.type = 'button'; b.title = `Version ${upd.latest} is available; you have ${upd.version}. Click to update: its tabs pause while it updates, then start again with their conversations.`; b.addEventListener('click', (e) => { e.stopPropagation(); runAgentProgram(upd, 'update'); }); items.append(b); }
  const part = (k, v, tip) => { const p = el('span'); p.append(el('span', 'uk', k + ' '), el('b', '', v)); if (tip) p.title = tip; items.append(p); };
  if (u && u.model) part('Model', u.model);
  if (u && u.ctx) part('Conversation', ctxPct(u.ctx) !== null ? ctxPct(u.ctx) + '%' : tok(u.ctx.used), 'How full this conversation is: ' + ctxText(u.ctx));
  if (u && u.tokens) part('Tokens', `${tok(u.tokens.in + u.tokens.cached)} in, ${tok(u.tokens.out)} out`, `In: ${tok(u.tokens.in)} new and ${tok(u.tokens.cached)} read again from its cache. From ${a ? a.name : 'the agent'}.`);
  for (const l of ((USAGE.limits[s.agentId] || {}).list || [])) part(l.name + ' limit', Math.round(l.pct) + '%', l.resets ? 'Resets ' + usageWhen(l.resets) : '');
  row.append(tog, items);
  return row;
}
// Fresh numbers arrived: redraw the line where it is, without redrawing the tabs or the terminal.
function paintUsage() {
  if (state.drawer !== 'agent') return;
  const row = document.getElementById('usageRow'), act = agentState.sessions.find((s) => s.id === agentState.active);
  if (!row || !act) return;
  const had = row.offsetHeight, at = (row.querySelector('.uitems') || {}).scrollLeft || 0, next = usageRow(act);
  row.replaceWith(next); const items = next.querySelector('.uitems'); if (items) items.scrollLeft = at;   // stays where it was scrolled to
  if (had !== next.offsetHeight) setTimeout(fitActive, 30);   // the terminal refits when the line appears or changes height
}
async function usagePoll() {
  const live = agentState.sessions.filter((s) => s.agentId !== 'shell' && s.agentId !== 'custom' && (!s.asleep || s.conv));
  if (!live.length) return;
  let r; try { r = await window.api.usageRead(live.map((s) => ({ id: s.id, key: s.key, agentId: s.agentId, conv: s.conv || '', title: s.title, project: s.project || '', work: sessWork(s) }))); } catch { return; }
  if (!r) return;
  const before = JSON.stringify([[...USAGE.by], USAGE.limits]);
  USAGE.by = new Map(Object.entries(r.sessions || {}).map(([id, u]) => [/^\d+$/.test(id) ? Number(id) : id, u])); USAGE.limits = r.limits || {};
  if (JSON.stringify([[...USAGE.by], USAGE.limits]) !== before) { paintUsage(); if (state.toolId === 'usage') loadUsageView(); }
  if (typeof hoCheck === 'function') hoCheck();   // a tab past its hand over mark carries on in a fresh conversation (10j-handover.js)
}
function startUsage() { clearInterval(USAGE.timer); USAGE.timer = setInterval(usagePoll, USAGE_EVERY); usagePoll(); }
window.api.onUsageChanged(() => usagePoll());
startUsage();

// ----- the Usage view (in the main area, like a tool) -----
async function loadUsageView() {
  try { const r = await window.api.usageList(Date.now() - USAGE.view.days * 864e5); USAGE.rows = r.sessions || []; USAGE.limits = r.limits || USAGE.limits; } catch { USAGE.rows = []; }
  if (state.toolId === 'usage') renderTool();
}
function renderUsageView(v) {
  const V = USAGE.view, wrap = el('div', 'usageview'), head = el('div', 'uhead');
  if (!USAGE.rows) { v.append(el('div', 'empty', 'Loading usage…')); loadUsageView(); return; }
  const close = closeX(); close.addEventListener('click', () => { USAGE.rows = null; });   // the same × as every view (stage 10e)
  head.append(el('h2', '', 'Usage'), el('span', 'sp'), close); wrap.append(head);

  // plan limits: every limit each agent reports (the maintainer, 2026-11-12), or that it reports none
  wrap.append(el('h3', '', 'Plan limits'));
  const cards = el('div', 'ulimits');
  for (const a of AGENTS.filter((x) => !x.builtin)) {
    const c = el('div', 'ulimit'), lim = USAGE.limits[a.id], top = el('div', 'uname'); top.append(agentIcon(a.id), el('b', '', a.name)); c.append(top);
    if (lim && lim.list.length) {
      for (const l of lim.list) {
        const line = el('div', 'uline'); line.append(el('span', '', l.name + (l.plan ? ` (${l.plan} plan)` : '')), el('span', '', Math.round(l.pct) + '%' + (l.usd ? ` · $${l.usd[0].toFixed(2)} of $${l.usd[1].toFixed(2)}` : '') + (l.resets ? ' · resets ' + usageWhen(l.resets) : '')));
        const m = el('div', 'umeter' + (l.pct >= USAGE_HIGH ? ' high' : '')); m.append(el('i')); m.firstChild.style.width = Math.min(100, Math.max(0, l.pct)) + '%';
        c.append(line, m);
      }
      c.append(el('small', '', `From ${a.name}, ${usageWhen(lim.at)}`));
    } else c.append(el('span', 'unone', 'Limit not reported'), el('small', '', state.settings.planLimits === false ? 'Reading plan limits is switched off in Settings > Agents' : (state.settings.planLimitsOff || {})[a.id] ? 'Switched off on its page in Settings > Agents' : 'Shown here once a session of its reports one'));
    cards.append(c);
  }
  wrap.append(cards);

  // sessions
  wrap.append(el('h3', '', 'Sessions'));
  const bar = el('div', 'ufilters'), pick = (label, list, get, set) => { const s = el('select'); s.setAttribute('aria-label', label); for (const [val, text] of list) { const o = el('option', '', text); o.value = val; s.append(o); } s.value = get(); s.addEventListener('change', () => { set(s.value); renderTool(); }); return s; };
  const all = USAGE.rows, name = (id) => (AGENTS.find((x) => x.id === id) || {}).name || id;
  bar.append(cSeg([['Today', 1], ['7 days', 7], ['30 days', 30]], () => V.days, (d) => { V.days = d; loadUsageView(); }),
    pick('Project', [['', 'All projects'], ...[...new Set(all.map((r) => r.project || ''))].sort().map((p) => [p || '-', p || 'No project'])], () => V.project, (x) => { V.project = x; }),
    pick('Agent', [['', 'All agents'], ...[...new Set(all.map((r) => r.agentId))].sort().map((id) => [id, name(id)])], () => V.agent, (x) => { V.agent = x; }));
  wrap.append(bar);
  const rows = all.filter((r) => (!V.project || (r.project || '-') === V.project) && (!V.agent || r.agentId === V.agent));
  if (!rows.length) wrap.append(el('div', 'empty', all.length ? 'No sessions match.' : 'No agent sessions in this time yet.'));
  else {
    const t = el('table', 'utable'), cell = (tr, text, cls, tip) => { const td = el('td', cls || '', text); if (tip) td.title = tip; tr.append(td); return td; }, none = (tr) => cell(tr, 'not given', 'n unone');
    const hr = el('tr'); [['Session'], ['Agent'], ['Project'], ['Conversation', 'n', 'How full it was when last seen'], ['Tokens in', 'n', 'New text plus text read again from its cache'], ['Tokens out', 'n'], ['Working', 'n', 'Counted by the app while the tab showed "working"'], ['Cost, estimate', 'n', 'The agent\'s own estimate at list prices, not your bill']].forEach(([h, cls, tip]) => { const th = el('th', cls || '', h); if (tip) th.title = tip; hr.append(th); });
    const th = el('thead'); th.append(hr); const tb = el('tbody'); t.append(th, tb);
    let tin = 0, tout = 0, work = 0, cost = 0, anyTok = false, anyCost = false;
    for (const r of rows) {
      const tr = el('tr'); cell(tr, r.title || '(no name)'); cell(tr, name(r.agentId)); cell(tr, r.project || 'No project');
      if (r.ctx) cell(tr, (ctxPct(r.ctx) !== null ? ctxPct(r.ctx) + '%' : tok(r.ctx.used)) + (r.ctx.by === 'estimate' ? ' est.' : ''), 'n', ctxText(r.ctx)); else none(tr);
      if (r.tokens) { cell(tr, tok(r.tokens.in + r.tokens.cached), 'n', `${tok(r.tokens.in)} new, ${tok(r.tokens.cached)} read again`); cell(tr, tok(r.tokens.out), 'n'); tin += r.tokens.in + r.tokens.cached; tout += r.tokens.out; anyTok = true; } else { none(tr); none(tr); }
      cell(tr, r.work >= 1000 ? crewDur(r.work) : '0s', 'n'); work += r.work || 0;
      if (typeof r.cost === 'number') { cell(tr, '$' + r.cost.toFixed(2), 'n'); cost += r.cost; anyCost = true; } else none(tr);
      tb.append(tr);
    }
    if (rows.length > 1) { const tr = el('tr', 'utotal'); cell(tr, `Total, ${rows.length} sessions`); cell(tr, ''); cell(tr, ''); cell(tr, '', 'n'); cell(tr, anyTok ? tok(tin) : '', 'n'); cell(tr, anyTok ? tok(tout) : '', 'n'); cell(tr, crewDur(work), 'n'); cell(tr, anyCost ? '$' + cost.toFixed(2) : '', 'n'); tb.append(tr); }
    const sc = el('div', 'uscroll'); sc.append(t); wrap.append(sc);
  }
  wrap.append(el('small', 'ufoot', 'Tokens come from each agent\'s own records. Working time is counted by the app. Cost is the agent\'s own estimate at list prices, not your bill.'));
  v.append(wrap);
}
