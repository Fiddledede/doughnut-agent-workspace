// ---------- the activity log (feature area): what agents read and did through the app ----------
// A drawer beside the board or page (the clock button in the top bar). Lines come from main/activity.js: every tool call
// (with refusals and your "no"s) and outside changes the file watcher saw ("who is unknown"). Filters: session, project,
// changes only. Each line links to its thing while it still exists. Mock-up agreed with the maintainer:
// [design reference removed] (Activity)
const activity = { list: null, agent: '', pid: '', changes: false };
window.api.onActivity((a) => { if (!activity.list) return; activity.list.unshift(a); if (state.drawer === 'activity') renderActivity($('#drawer'), true); });

// A tab still named after its agent adds nothing ("Codex · Codex", the maintainer 2026-10-27), so only a renamed tab's title shows
const actTitle = (a) => (a.title && a.title !== a.who ? a.title : '');
const actWho = (a) => (a.outside ? 'outside' : `${a.who || 'An agent outside the app'}|${a.title || ''}`);
const actProject = (pid) => state.projects.find((p) => p.id === pid);
// The thing a line points at, if it is still there: { open, label }
function actTarget(a) {
  const p = actProject(a.pid); if (!p) return null;
  const same = (x, n) => [x.id, x.title].some((v) => String(v || '').toLowerCase() === String(n || '').toLowerCase());
  const kind = a.outside ? a.kind : a.target && a.target.kind, name = a.outside ? a.id : a.target && a.target.name;
  if (!kind || !name) return null;
  if (kind === 'page' || kind === 'html') {
    const md = (p.pages || []).find((x) => same(x, name) || same(x, String(name).replace(/\.md$/i, '')));
    if (md && kind !== 'html') return { label: md.title || md.id, open: () => openPage(p.id, md.id) };
    const h = (p.htmlPages || []).find((x) => same(x, name) || same(x, String(name).replace(/\.html$/i, '')));
    if (h) return { label: h.title || h.id, open: () => openHtmlPage(p.id, h.id) };
  }
  if (kind === 'board') { const b = (p.boards || []).find((x) => same(x, name) || same(x, String(name).replace(/\.json$/i, ''))); if (b) return { label: b.title || b.id, open: () => openProject(p.id, b.id) }; }
  if (kind === 'asset') return { label: name, open: () => openFilesViewer(p.id, name) };
  return null;
}
const ACT_ASK = { wrote: 'write', changed: 'change', made: 'make', added: 'add', deleted: 'delete', reported: 'report' };
const ACT_KIND = { page: 'the page', html: 'the HTML page', board: 'the board', asset: 'the file' };
// Reads by the same session in a row (within two minutes) become one line: "read 2 pages: A, B"
function actRows(list) {
  const rows = [];
  for (const a of list) {
    const last = rows[rows.length - 1];
    if (last && !a.change && !last.a.change && !a.outside && a.result === 'ok' && last.a.result === 'ok' && a.tool === last.a.tool && a.pty === last.a.pty && a.who === last.a.who && a.target && last.a.target && last.t0 - a.t < 120000) { last.more.push(a); last.t0 = a.t; continue; }
    rows.push({ a, more: [], t0: a.t });
  }
  return rows;
}
function actDay(t) {
  return dayHead(t);   // step 18c: the one date rule (01b-dates.js)
}
function actLine(r) {
  const a = r.a, line = el('div', 'actline' + (a.change || a.outside ? '' : ' read'));
  const time = el('span', 'acttime', clock(a.t));
  const body = el('span', 'actbody'), who = el('div', 'actwho');
  who.append(el('b', '', a.outside ? 'Someone outside the app' : a.who || 'An agent outside the app'));
  if (!a.outside && actTitle(a)) who.append(el('span', 'actsess', ' · ' + actTitle(a)));
  const what = el('div', 'actwhat'), link = (x) => { const t = actTarget(x), name = x.outside ? x.id : x.target && x.target.name; if (!t) return el('span', '', name); const b = el('a', '', t.label); b.href = '#'; b.addEventListener('click', (e) => { e.preventDefault(); t.open(); }); return b; };
  if (a.outside) what.append(`${a.gone ? 'removed' : 'changed'} ${ACT_KIND[a.kind] || a.kind} `, link(a), el('span', 'actnote', ' (seen by the file watcher; who is unknown)'));
  else if (r.more.length) {
    const all = [a, ...r.more].reverse(), plural = { read_page: 'pages', read_board: 'boards', page_picture: 'page pictures' }[a.tool] || 'things';
    what.append(`${a.what.replace(/ the (page|board)$/, '')} ${all.length} ${plural}: `); all.forEach((x, i) => { if (i) what.append(', '); what.append(link(x)); });
  } else {
    const asked = ['denied', 'unanswered'].includes(a.result) ? 'asked to ' + a.what.replace(/^(\w+)/, (w) => ACT_ASK[w] || w) : a.what;   // it did not happen
    what.append(asked + (a.target ? ' ' : ''));
    if (a.target) what.append(link(a));
    if (a.project && a.project !== (actProject(state.pid) || {}).title && a.target) what.append(el('span', 'actnote', ` in ${a.project}`));
  }
  if (a.result === 'denied') what.append(': ', el('span', 'actno', 'you said no'), a.reason ? el('span', 'actnote', ` ("${a.reason}")`) : '');
  else if (a.result === 'unanswered') what.append(': ', el('span', 'actno', 'nobody answered in time'));
  else if (a.result === 'refused' || a.result === 'failed') what.append(': ', el('span', 'actno', a.result === 'failed' ? 'it failed' : 'refused'), el('span', 'actnote', ` (${a.reason})`));
  else if (a.tool === 'delete') what.append(el('span', 'actnote', ' (in Recently deleted)'));
  body.append(who, what); line.append(time, body);
  return line;
}
async function renderActivity(d, keep) {
  if (!activity.list) { d.append(el('div', 'empty', 'Loading…')); activity.list = await window.api.activityList().catch(() => []); if (state.drawer !== 'activity') return; d.replaceChildren(); }
  const top = keep && d.querySelector('.actlist') ? d.querySelector('.actlist').scrollTop : 0;
  d.replaceChildren(); d.classList.add('actdrawer');
  const head = el('div', 'acthead'), close = xBtn('iconbtn');
  close.setAttribute('aria-label', 'Close the activity log'); close.title = 'Close'; close.addEventListener('click', () => { state.drawer = null; renderDrawer(); });
  head.append(el('h2', '', 'Activity'), el('span', 'actsub', 'what agents read and did through the app'), el('span', 'sp'), close);
  const sel = (label, opts, value, set) => {
    const l = el('label', 'actfilter', label), s = el('select');
    opts.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.append(o); }); s.value = opts.some(([v]) => v === value) ? value : opts[0][0];
    s.addEventListener('change', () => { set(s.value); renderActivity(d); }); l.append(s); return l;
  };
  const whos = [...new Map(activity.list.map((a) => [actWho(a), a])).entries()].map(([k, a]) => [k, a.outside ? 'Outside the app' : (a.who || 'An agent outside the app') + (actTitle(a) ? ' · ' + actTitle(a) : '')]);
  const pids = [...new Set(activity.list.map((a) => a.pid).filter(Boolean))].map((p) => [p, (actProject(p) || {}).title || p]);
  const filters = el('div', 'actfilters');
  filters.append(sel('Agent', [['', 'All sessions'], ...whos], activity.agent, (v) => { activity.agent = v; }),
    sel('Project', [['', 'All projects'], ...pids], activity.pid, (v) => { activity.pid = v; }),
    sel('Show', [['all', 'Changes and reads'], ['changes', 'Changes only']], activity.changes ? 'changes' : 'all', (v) => { activity.changes = v === 'changes'; }));
  const shown = activity.list.filter((a) => (!activity.agent || actWho(a) === activity.agent) && (!activity.pid || a.pid === activity.pid) && (!activity.changes || a.change || a.outside));
  const list = el('div', 'actlist'); let day = '';
  for (const r of actRows(shown)) { const dd = actDay(r.a.t); if (dd !== day) { day = dd; list.append(el('div', 'actday', dd)); } list.append(actLine(r)); }
  if (!shown.length) list.append(el('div', 'empty', activity.list.length ? 'Nothing matches these filters.' : 'Nothing yet. When an agent uses the app\'s tools, or a file changes from outside the app, it shows here.'));
  const foot = el('div', 'actfoot', 'Only what goes through the app is listed by name. Shell commands and files an agent edits directly show as changes from "outside the app", without a name. Kept for three months.');
  d.append(head, filters, list, foot); list.scrollTop = top;
}
