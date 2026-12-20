// ---------- crews (feature area, agreed with the maintainer 2026-11-06; sketches [design reference removed]) ----------
// An agent proposes a crew for a big job (the crew tool, main/crews.js). Here: the setup pop-up (a recommended crew you can
// change: one line per agent, a number box, its reasons, a star at the recommended count, Recommended to put it back), the
// roll call pop-up (fresh tabs on Auto check in; a short crew gets choices), the full crew view in the main area (columns
// with Needs you's Approve and Send back, the crew's agents, what has happened), and the crew tab in the agent drawer: one
// tab for the whole crew, whose compact view (built for phone widths) has the agents' dropdown and the four counts.
const crews = new Map();   // "pid|id" -> the run, as last loaded
const crewKey = (pid, id) => pid + '|' + id;
const splitKey = (key) => { const i = key.indexOf('|'); return [key.slice(0, i), key.slice(i + 1)]; };
const CREW_COLS = [['todo', 'To do'], ['doing', 'Doing'], ['you', 'Needs you'], ['done', 'Done']];
const crewTime = (t) => clock(t);
const crewTasks = (r) => (r.items || []).filter((x) => x.type === 'task');
async function loadCrew(key) {
  const [pid, id] = splitKey(key), r = await window.api.crewLoad(pid, id).catch(() => null);
  if (r) crews.set(key, r); else crews.delete(key);
  return r;
}
const leadName = (r) => String((r.lead && r.lead.name) || '').replace(/ \((lead|tab \d+)\)$/, '');   // "Claude Code (lead)" -> "Claude Code"
// one task is a hand-over to another agent (feature area, the maintainer 2026-11-24), several a crew
const crewOne = (r) => crewTasks(r).length === 1;
const crewLabel = (r) => (crewOne(r) ? 'Hand-over: ' : 'Crew: ') + r.title;
const projTitle = (pid) => (state.projects.find((p) => p.id === pid) || {}).title || pid;

// ----- the recommendation: which agents, how many tabs, and why -----
const CREW_ROLL_CALL = 2 * 60 * 1000;   // the same as ROLL_CALL in main/crews.js
const CREW_FAIL_HOURS = 6;   // a failed roll call is remembered this long (free limits often reset within hours)
function crewFails() { const f = state.settings.crewFails || {}, now = Date.now(); return Object.fromEntries(Object.entries(f).filter(([, v]) => now - v.t < CREW_FAIL_HOURS * 3600000)); }
async function crewCandidates() {
  const fails = crewFails(), found = AGENTS.filter((a) => !a.builtin && agentState.detected[a.cmd]);
  // signed in? (a regression test 2026-11-07: two signed-out Codex tabs were recommended and never checked in); null = cannot tell
  const signed = Object.fromEntries(await Promise.all(found.map(async (a) => [a.id, a.signedIn ? await window.api.agentSignedIn(a.id).catch(() => null) : null])));
  return found.map((a) => {
    const why = [], known = (a.known || []).find((k) => k.crew === false), fail = fails[a.id], auto = !!(TRUST_FLAGS[a.id] && 'auto' in TRUST_FLAGS[a.id]), out = signed[a.id] === false;
    if (out) why.push(['bad', 'Not signed in: start it once in a tab and sign in']);
    if (!auto) why.push(['bad', 'No Auto level: it would ask before commands']);
    if (known) why.push(['bad', known.problem]);
    if (fail) why.push(['bad', `${fail.why} at ${crewTime(fail.t)}`]);
    const ok = auto && !known && !fail && !out;
    const retry = !!fail && auto && !known && !out;   // only a remembered failure keeps it out: the person may know it is fixed
    why.push([a.cost === 'paid' ? 'paid' : '', COST_TEXT[a.cost] || 'Cost not stated']);
    return { a, ok, why, retry };
  }).sort((x, y) => (y.ok - x.ok) || ((x.a.cost === 'paid') - (y.a.cost === 'paid')));   // free first (the cornerstone), then paid
}
function crewRecommend(run, cands) {
  const left = crewTasks(run).filter((t) => t.status !== 'done').length;
  const ready = crewTasks(run).filter((t) => t.status === 'todo' && !(t.waitsOn || []).some((w) => { const x = crewTasks(run).find((y) => y.id === w); return x && x.status !== 'done'; })).length;
  const want = Math.max(1, Math.min(ready, left)), ok = cands.filter((c) => c.ok), rec = Object.fromEntries(cands.map((c) => [c.a.id, 0]));
  for (let i = 0; i < want && ok.length; i++) rec[ok[i % ok.length].a.id]++;   // spread across agents first: tabs of one agent share its limit
  return { rec, left, ready };
}

// ----- the setup pop-up -----
async function crewSetup(key) {
  const run = await loadCrew(key); if (!run || run.state !== 'setup') return;
  await (agentState.detectPromise || Promise.resolve()); ensureDetected(); await (agentState.detectPromise || Promise.resolve());
  const d = $('#dlg'); if (d.open) { showWhenFree(() => crewSetup(key)); return; }
  const cands = await crewCandidates(); if (d.open) { showWhenFree(() => crewSetup(key)); return; }
  const { rec, left, ready } = crewRecommend(run, cands), pick = { ...rec };
  // Try it again: forget an agent's failed roll call (a regression test 2026-11-07: Codex stayed out for 6 hours after its sign-in was fixed)
  const tryAgain = (c) => {
    const f = state.settings.crewFails || {}; delete f[c.a.id]; state.settings.crewFails = f; persistSettings();
    c.ok = true; c.retry = false; c.why = c.why.filter(([k]) => k !== 'bad');
    Object.assign(rec, crewRecommend(run, cands).rec); Object.assign(pick, rec); paint();
  };
  d.replaceChildren(); d.style.width = 'min(680px, 96vw)'; d.classList.add('crewdlg');
  const f = el('form'); f.method = 'dialog';
  const one = crewOne(run), job = one ? crewTasks(run)[0] : null;
  f.append(el('h2', '', one ? `Hand over: ${run.title}` : `Start a crew: ${run.title}`), el('p', 'crewsub', one
    ? `${run.lead && run.lead.name ? leadName(run) + ' (your tab)' : 'An agent'} would like another agent to do this job in ${projTitle(splitKey(key)[0])}, to save its own allowance. Free agents are recommended first.`
    : `${run.lead && run.lead.name ? leadName(run) + ' (your tab) proposed it' : 'Proposed by an agent'} in ${projTitle(splitKey(key)[0])}. Recommended from the tasks and what the app knows about each agent.`));
  if (job && job.about) f.append(el('p', 'crewjob', job.about));   // the whole job, as the other agent will get it
  const facts = el('div', 'crewfacts'); f.append(facts);
  const rows = el('div', 'crewrows'); f.append(rows);
  const total = () => Object.values(pick).reduce((t, n) => t + n, 0);
  const same = () => cands.every((c) => pick[c.a.id] === rec[c.a.id]);
  f.append(el('p', 'crewtag', one ? 'It opens in a fresh tab, on Auto, in this project. Your open tabs are left alone.' : 'Crew tabs open fresh, on Auto, in this project. Your open tabs are left alone. Claims run out after 15 minutes of silence.'));
  const row = el('div', 'row'), recBtn = el('button', '', 'Recommended'), start = el('button', 'primary', one ? 'Hand over' : 'Start crew'), cancel = el('button', '', 'Cancel');
  recBtn.type = cancel.type = 'button'; start.type = 'submit'; recBtn.title = 'Put the recommended crew back';
  row.append(recBtn, el('span', 'sp'), start, cancel); f.append(row);
  function paint() {
    if (one) facts.replaceChildren(); else facts.replaceChildren(el('span', '', `Tasks to do: ${left}`), el('span', '', `Can start now: ${ready}`), el('span', '', `Crew: ${total()} of ${left} at most`));   // one job: nothing to count
    rows.replaceChildren(...cands.map((c) => {
      const r = el('div', 'crewrow' + (c.ok ? '' : ' out')), nm = el('div', 'crewname', c.a.name);
      if (c.ok) nm.append(el('span', 'tdot t-auto'));
      const st = el('div', 'crewstep'), minus = el('button', '', '−'), out = el('output', '', String(pick[c.a.id])), plus = el('button', '', '+');
      minus.type = plus.type = 'button'; minus.setAttribute('aria-label', 'Fewer ' + c.a.name + ' tabs'); plus.setAttribute('aria-label', 'More ' + c.a.name + ' tabs');
      minus.classList.toggle('gone', pick[c.a.id] === 0); plus.classList.toggle('gone', !c.ok || total() >= left);   // hidden, not greyed (the maintainer): a + that cannot be used comes back when it can
      minus.addEventListener('click', () => { pick[c.a.id]--; paint(); }); plus.addEventListener('click', () => { pick[c.a.id]++; paint(); });
      st.append(minus, out, plus);
      const star = el('span', 'crewstar', pick[c.a.id] === rec[c.a.id] && rec[c.a.id] > 0 ? '★' : ''); star.title = star.textContent ? 'The recommended number' : '';
      const why = el('div', 'crewwhy'); c.why.forEach(([k, t]) => why.append(el('span', k, t)));
      if (c.retry) { const b = el('button', 'crewretry', 'Try it again'); b.type = 'button'; b.title = 'Forget this failure, for when you have fixed it'; b.addEventListener('click', (e) => { e.stopPropagation(); tryAgain(c); }); why.append(b); }
      if (pick[c.a.id] > 1) why.append(el('span', '', 'Its tabs share one account\'s limit'));
      r.append(nm, st, star, why);
      // a hand-over has one agent: clicking its row picks it (two presses, − then +, was the only way to switch)
      if (one && c.ok) { r.classList.add('crewpick'); r.title = 'Pick ' + c.a.name; r.addEventListener('click', (e) => { if (e.target.closest('button')) return; for (const k of Object.keys(pick)) pick[k] = 0; pick[c.a.id] = 1; paint(); }); }
      return r;
    }));
    if (!cands.length) rows.append(el('p', 'crewtag', 'No agents found on this PC. Install one from the New session pop-up first.'));
    recBtn.classList.toggle('gone', same());   // hidden while the crew already matches the recommendation (the maintainer's design note)
    start.disabled = total() === 0;
  }
  recBtn.addEventListener('click', () => { Object.assign(pick, rec); paint(); });
  let done = false; const finish = (go) => {
    if (done) return; done = true; d.removeEventListener('close', onClose); d.classList.remove('crewdlg'); d.style.width = ''; if (d.open) d.close();
    if (go) startCrew(key, cands.filter((c) => pick[c.a.id] > 0).map((c) => [c.a, pick[c.a.id]]));
    else window.api.crewCancel(...splitKey(key));
  };
  const onClose = () => { if (!d.open) finish(false); };   // Esc counts as Cancel
  cancel.addEventListener('click', () => finish(false));
  f.addEventListener('submit', (e) => { e.preventDefault(); if (total() > 0) finish(true); });
  d.addEventListener('close', onClose);
  paint(); d.append(f); d.showModal();
}

// ----- starting: fresh tabs on Auto, each told to check in -----
async function startCrew(key, picks, extra) {
  const [pid, id] = splitKey(key), run = await loadCrew(key) || crews.get(key), members = [];
  const have = agentState.sessions.filter((s) => s.crew === key).length;
  let n = have;
  // names the person can match up: "Codex 1", "Codex 2" (a regression test 2026-11-07: "(tab 4)" was the app's own number, shown nowhere)
  const per = {}; (run.members || []).forEach((m) => { per[m.agentId] = (per[m.agentId] || 0) + 1; });
  for (const [a, count] of picks) for (let k = 0; k < count; k++) {
    n++; per[a.id] = (per[a.id] || 0) + 1;
    const conv = givesId(a) ? newId() : null;
    const prompt = `You are a crew member for the crew "${run.title}" in the project "${projTitle(pid)}" (Doughnut Workspace). Check in now: use the app's task tool with action "ready" (project "${projTitle(pid)}", crew "${run.title}"). Then wait: the app types your tasks here one at a time. Do only the task you are given. Do not show things on the person's screen: name what you made, and where, in your finish line.`;
    await startSession(`${run.title} ${n}`, agentCommand(a, 'auto', { conv, title: `${run.title} ${n}` }), a.id, pid, 'auto', { conv, prompt, crew: key });
    const s = agentState.sessions.find((x) => x.crew === key && !members.some((m) => m.pty === x.id) && !x.counted && x.agentId === a.id && x.title === `${run.title} ${n}`);
    if (s) { s.counted = true; members.push({ pty: s.id, agentId: a.id, name: `${a.name} ${per[a.id]}` }); }
  }
  const r = await window.api.crewStart(pid, id, members);
  if (r && r.error) { hint(r.error); return; }
  agentState.crewTab = key; state.drawer = 'agent'; renderDrawer();
  if (!extra) rollCall(key);
  // code projects (step 17): no separate copies for each agent yet, so they work in one folder (design notes)
  if (members.length > 1 && codeLink(state.projects.find((p) => p.id === pid))) hint('These agents share one code folder, so two may change the same file. Give them tasks in different files.');
}

// ----- the roll call pop-up: who checked in; a short crew gets choices -----
async function rollCall(key) {
  const d = $('#dlg'); if (d.open) { showWhenFree(() => rollCall(key)); return; }
  d.replaceChildren(); d.style.width = 'min(560px, 96vw)'; d.classList.add('crewdlg');
  const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', 'Roll call'), el('p', 'crewsub', 'Each new tab checks in with the app. That proves its model answers and the app\'s tools load.'));
  // where the new tabs are (a regression test 2026-11-07: they seemed not to open, as they sit inside the crew tab)
  const where = el('p', 'crewtag'); where.append('New tabs are inside the crew tab ', crewIcon('crew', 'crewico'), ' in the agent drawer. Your own tab stays as it is.');
  const list = el('div', 'crewcalls'), more = el('div', 'crewshort'); more.hidden = true; f.append(where, list, more);
  d.append(f); d.showModal();
  let timer = null, settled = false;
  const close = () => { clearInterval(timer); d.removeEventListener('close', onClose); d.classList.remove('crewdlg'); d.style.width = ''; if (d.open) d.close(); };
  const onClose = () => { if (!d.open) { clearInterval(timer); d.classList.remove('crewdlg'); d.style.width = ''; } };
  d.addEventListener('close', onClose);
  async function tick() {
    const r = await loadCrew(key); if (!r || !d.open) { clearInterval(timer); return; }
    const ms = r.members || [];
    // rows change in place, never re-made, so a waiting tab's spinner keeps turning: the pop-up never looks frozen (the maintainer,
    // 2026-11-07); with the time left of the 2 minutes
    ms.forEach((m) => {
      let c = list.querySelector(`[data-pty="${Number(m.pty)}"]`);
      if (!c) { c = el('div', 'crewcall'); c.dataset.pty = String(Number(m.pty)); c.append(el('span', 'mark'), el('b'), el('span', 'tnote')); list.append(c); }
      const st = m.state === 'ready' ? 'ok' : m.state === 'calling' ? 'wait' : 'no', mark = c.querySelector('.mark');
      if (c.dataset.st !== st) {
        c.dataset.st = st; c.className = 'crewcall ' + st;
        mark.replaceChildren(st === 'wait' ? el('span', 'anote working') : (st === 'ok' ? iconEl('check') : iconEl('x')));
        mark.setAttribute('aria-label', st === 'wait' ? 'Waiting' : st === 'ok' ? 'Checked in' : 'Did not check in');
      }
      c.querySelector('b').textContent = m.name;
      const left = Math.max(0, Math.ceil((CREW_ROLL_CALL - (Date.now() - (m.at || Date.now()))) / 1000));
      c.querySelector('.tnote').textContent = st === 'ok' ? 'Checked in' : st === 'wait' ? (left ? `Starting up and checking in… ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left` : 'Out of time: finishing the roll call…') : m.why || 'Left the crew';
    });
    if (settled || ms.some((m) => m.state === 'calling')) return;
    settled = true;
    const bad = ms.filter((m) => m.state !== 'ready'), good = ms.filter((m) => m.state === 'ready');
    if (bad.length) {   // remembered for the next recommendation (the maintainer: "OpenCode opens fine, then hits its limit")
      const fails = state.settings.crewFails || {}; bad.forEach((m) => { fails[m.agentId] = { t: Date.now(), why: 'Did not check in' }; }); state.settings.crewFails = fails; persistSettings();
    }
    if (!bad.length) { setTimeout(() => { close(); openCrewView(key); }, 700); return; }
    more.hidden = false;
    more.append(el('div', '', `Crew is ${good.length} of ${ms.length}.`));
    const acts = el('div', 'crewchoices');
    if (good.length) { const b = el('button', 'primary', 'Carry on with ' + good.length); b.type = 'button'; b.addEventListener('click', () => { close(); openCrewView(key); }); acts.append(b); }
    const best = (await crewCandidates()).find((c) => c.ok);
    if (best) {
      const b = el('button', '', `Open another ${best.a.name} tab`); b.type = 'button'; b.title = 'Tabs of one agent share its account\'s limit';
      b.addEventListener('click', async () => { more.hidden = true; more.replaceChildren(); settled = false; await startCrew(key, [[best.a, 1]], true); });
      acts.append(b);
    }
    const stop = el('button', '', 'Cancel crew'); stop.type = 'button'; stop.style.marginLeft = 'auto';   // Cancel on the right (the maintainer)
    stop.addEventListener('click', () => { close(); stopCrew(key); });
    acts.append(stop); more.append(acts);
  }
  timer = setInterval(tick, 1000); tick();
}
async function stopCrew(key) {
  await window.api.crewStop(...splitKey(key));
  agentState.sessions.filter((s) => s.crew === key).forEach((s) => closeSession(s.id));
  if (agentState.crewTab === key) agentState.crewTab = null;
  renderDrawer();
}

// ----- the full crew view, in the main area (the maintainer chose it over a pop-up: the rest of the app stays usable) -----
// Leaving the crew view goes back to what you had open. Boards and pages stay open underneath it by themselves; an HTML page
// is closed when the view opens, so it is remembered here (a regression test 2026-11-07: minimising showed an empty project instead
// of the showcase page he had been on).
let crewReturn = null;
function openCrewView(key, col) {
  if (!String(state.toolId || '').startsWith('crew:')) crewReturn = state.htmlId ? { pid: state.pid, htmlId: state.htmlId } : null;
  crewFocus = col || ''; openTool('crew:' + key);
}
function crewGoBack() {
  const r = crewReturn; crewReturn = null;
  if (r && state.projects.some((p) => p.id === r.pid && (p.htmlPages || []).some((x) => x.id === r.htmlId))) return openHtmlPage(r.pid, r.htmlId);
  closeTool();
}
let crewFocus = '';
async function crewAct(key, taskId, action, text) {
  const r = await window.api.crewAct(...splitKey(key), taskId, action, text || '');
  if (r && r.error) hint(r.error);
  await loadCrew(key); repaintCrew(key);
}
function repaintCrew(key) {
  if (state.toolId === 'crew:' + key && !userBusy()) renderTool();
  if (state.drawer === 'agent' && agentState.crewTab === key) renderDrawer();
}
// ----- shared pieces (round 2, a regression test 2026-11-07): icons, the progress bar, who is on what, the whole-task panel -----
const CREW_SVG = { crew: ICON_PARTS.users, shrink: ICON_PARTS['minimize-2'], grow: ICON_PARTS['maximize-2'], info: ICON_PARTS.info };   // Lucide (src/01a-icons.js)
function crewIcon(name, cls) {
  const s = el('span', 'cico' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${CREW_SVG[name]}</svg>`;   // fixed text above, never data
  return s;
}
// How long something has been going, ticking every second, the same in the full view and the drawer: units are added as they
// are needed, 50s, 3m 21s, 1h 6m 21s, 2d 4h 3m 22s (a regression test 2026-11-07: the board showed an agent's own guess and the drawer
// "1 min", which did not match; agents' estimates are guesses they never update, so a timer is the honest measure)
function crewDur(ms) {
  let s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
  return d ? `${d}d ${h}h ${m}m ${s}s` : h ? `${h}h ${m}m ${s}s` : m ? `${m}m ${s}s` : `${s}s`;
}
function crewClock(since) { const c = el('span', 'crewclock', crewDur(Date.now() - (since || Date.now()))); c.dataset.since = String(since || Date.now()); c.title = 'Time since it started'; return c; }
setInterval(() => document.querySelectorAll('.crewclock[data-since]').forEach((c) => { c.textContent = crewDur(Date.now() - Number(c.dataset.since)); }), 1000);
const waitsOnOpen = (list, t) => (t.waitsOn || []).map((id) => list.find((x) => x.id === id)).filter((x) => x && x.status !== 'done');
// What a member is doing now. A claimed task counts as working whatever its tab's notice says (a regression test: Claude Code's
// spinner was missed, so the board seemed stalled while it was still on its task)
function memberNow(r, m) {
  const live = agentState.sessions.some((s) => s.id === Number(m.pty));
  if (!live || m.state === 'gone' || m.state === 'failed') return { st: 'off', words: 'left the crew' };
  if (m.state === 'calling') return { st: 'work', words: 'starting up' };
  const list = crewTasks(r), t = list.find((x) => x.status === 'doing' && x.claim && Number(x.claim.pty) === Number(m.pty)), n = NOTICE.get(Number(m.pty)) || {};
  if (n.state === 'waiting') return { st: 'ask', words: 'asking you', t };
  if (t) return { st: 'work', words: `working on ${list.indexOf(t) + 1}`, t };
  return { st: 'idle', words: 'free' };
}
// The progress bar: done, needs you, and a moving stripe for work in progress, so the person can see it has not stalled
function crewProgress(r, small) {
  const list = crewTasks(r), n = list.length || 1, count = (k) => list.filter((t) => t.status === k).length;
  const done = count('done'), you = count('you'), doing = count('doing'), running = r.state === 'running';
  const box = el('div', 'crewprog' + (small ? ' small' : '')), head = el('div', 'crewproghead');
  head.append(el('b', '', `${done} of ${list.length} done`));
  if (running) {
    const working = (r.members || []).filter((m) => memberNow(r, m).st === 'work').length, todo = list.filter((t) => t.status === 'todo');
    const blocked = todo.filter((t) => waitsOnOpen(list, t).length).length, bits = [working ? `${working} working` : 'no agent working'];
    if (you) bits.push(`${you} need${you === 1 ? 's' : ''} you`);
    if (blocked) bits.push(`${blocked} waiting on others`);
    if (todo.length - blocked) bits.push(`${todo.length - blocked} ready for the next free agent`);
    head.append(el('span', '', bits.join(' · ')));
  }
  const bar = el('div', 'crewbar' + (running ? ' live' : '')); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${done} of ${list.length} tasks done`);
  [['done', done], ['you', you], ['doing', doing]].forEach(([k, x]) => { if (x) { const s = el('span', 'seg ' + k); s.style.width = (x / n * 100) + '%'; bar.append(s); } });
  box.append(head, bar);
  if (!small && running) {
    const key = el('div', 'crewkey');
    [['done', 'Done'], ['you', 'Needs you'], ['doing', 'Being worked on (moves while agents work)']].forEach(([k, t]) => { const s = el('span'); s.append(el('span', 'seg ' + k), t); key.append(s); });
    box.append(key);
  }
  return box;
}
// The whole task, in a small panel beside its card; the board stays where it is (the maintainer: cards were far too long)
function crewPeek(btn, t, list, key) {
  document.querySelectorAll('.crewpeek').forEach((x) => x.remove());
  const p = el('div', 'crewpeek'); p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', t.title);
  const head = el('div', 'crewpeekhead'), x = xBtn(''); x.type = 'button'; x.setAttribute('aria-label', 'Close');
  head.append(el('b', '', `${list.indexOf(t) + 1}. ${t.title}`), x); p.append(head);
  const f = t.status === 'done' && finishNote(t);   // a done task: what it made first, as on a Needs you card
  if (f) { p.append(el('div', 'tmadelab', `${f.who} says it made`), el('div', 'crewpeektext', f.text)); if ((t.made || []).length && key) p.append(crewLinks(key, t.made)); }
  if (t.about) p.append(el('div', 'tmadelab', 'The task'), el('div', 'crewpeektext', t.about));
  if ((t.touches || []).length) p.append(el('div', 'tnote', 'Changes: ' + t.touches.join(', ')));
  const w = waitsOnOpen(list, t); if (w.length) p.append(el('div', 'tnote', 'Waits on: ' + w.map((y) => list.indexOf(y) + 1).join(', ')));
  if (t.notes) p.append(el('div', 'tnote', 'Your notes: ' + t.notes));
  const log = (t.log || []).filter((l) => l.text !== 'added').slice(-6);
  if (log.length) { const l = el('div', 'crewpeeklog'); log.forEach((y) => l.append(el('div', '', `${crewTime(y.t)} ${y.who}: ${y.text}`))); p.append(l); }
  document.body.append(p);
  const r = btn.getBoundingClientRect(), wd = Math.min(340, window.innerWidth - 24); p.style.width = wd + 'px';
  let left = r.right + 8; if (left + wd > window.innerWidth - 12) left = Math.max(12, r.left - wd - 8);
  p.style.left = left + 'px'; p.style.top = Math.max(12, Math.min(r.top, window.innerHeight - p.offsetHeight - 12)) + 'px';
  const close = () => { p.remove(); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); };
  const out = (e) => { if (!p.contains(e.target) && !btn.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  x.addEventListener('click', close);
  setTimeout(() => { document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc, true); });
}
function crewInfoBtn(t, list, key) {
  const b = el('button', 'crewinfo'); b.type = 'button'; b.title = 'Read the whole task'; b.setAttribute('aria-label', 'Read the whole task: ' + t.title);
  b.append(crewIcon('info')); b.addEventListener('click', (e) => { e.stopPropagation(); crewPeek(b, t, list, key); });
  return b;
}
const finishNote = (t) => { const l = [...(t.log || [])].reverse().find((x) => /^finished: /.test(x.text)); return l ? { who: l.who, text: l.text.slice(10) } : null; };
function crewLinks(key, made) {   // what a task made, each opening where it is
  const box = el('div', 'tlinks'), pid = splitKey(key)[0];
  (made || []).forEach((m) => {
    if (m.kind === 'text') { box.append(el('span', '', m.label)); return; }
    const b = el('button', 'linkish', m.label); b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); goToTarget({ pid, kind: m.kind, id: m.id, file: m.file }); });
    box.append(b);
  });
  return box;
}
function crewTaskCard(key, t, list) {
  const n = NOTICE.get(Number(t.claim && t.claim.pty)) || {}, num = list.indexOf(t) + 1;
  if (t.status === 'done') {   // a done task is one line
    const c = el('div', 'task done'); c.dataset.id = t.id;
    const ok = [...(t.log || [])].reverse().find((l) => l.text === 'approved' || /^finished: /.test(l.text));
    c.append(iconEl('check', 13, 'tok'), el('span', 'tdone', `${num}. ${t.title}`), el('span', 'tnote', ok ? crewTime(ok.t) : ''), crewInfoBtn(t, list, key));
    return c;
  }
  const c = el('div', 'task' + (t.status === 'doing' && n.state === 'waiting' ? ' asking' : '')); c.dataset.id = t.id;
  const top = el('div', 'ttop'); top.append(el('b', '', `${num}. ${t.title}`), crewInfoBtn(t, list, key)); c.append(top);
  // Needs you holds only decisions (approve by exception, the maintainer 2026-11-07): a question to answer, or a finish the agent flagged
  if (t.status === 'you' && t.question) {
    c.append(el('div', 'tmadelab', `${(t.claim && t.claim.name) || 'The agent'} asks`), el('div', 'tmade', t.question));
  } else if (t.status === 'you') {
    const f = finishNote(t);
    if (t.flag) c.append(el('div', 'tmadelab', 'Needs your decision'), el('div', 'tmade tflag', t.flag));
    c.append(el('div', 'tmadelab', `${f ? f.who : 'The agent'} says it made`), el('div', 'tmade', f ? f.text : 'No note given.'));
    if ((t.made || []).length) c.append(crewLinks(key, t.made));
  } else if (t.about) c.append(el('div', 'tabout clamp', t.about));
  const who = el('div', 'twho');
  if (t.status === 'doing' && t.claim) {
    const live = agentState.sessions.some((s) => s.id === Number(t.claim.pty));
    const last = [...(t.log || [])].reverse().find((l) => l.who === t.claim.name && l.text !== 'claimed it');
    who.append(el('span', 'tstate ' + (!live ? 'off' : n.state === 'waiting' ? 'ask' : 'work')), (() => { const h = el('span', 'twhot', `${t.claim.name} · `); h.append(crewClock(t.claim.at), `${n.state === 'waiting' ? ' · asking you' : ''}${last ? ` · "${last.text}"` : ''}`); return h; })());
  } else if (t.status === 'todo') {
    const wait = waitsOnOpen(list, t);
    who.append(el('span', 'tchip' + (wait.length ? ' wait' : ''), wait.length ? 'Waits on ' + wait.map((x) => list.indexOf(x) + 1).join(' and ') : 'Ready'));
  }
  if (who.childNodes.length) c.append(who);
  if (t.back && t.status === 'todo') c.append(el('div', 'tback', t.back));
  if (t.notes && t.status === 'todo') c.append(el('div', 'tnotes', 'Your notes: ' + t.notes));
  const acts = el('div', 'tacts');
  if (t.status === 'you' && t.question) {
    const ta = el('textarea'); ta.rows = 2; ta.placeholder = 'Your answer'; ta.setAttribute('aria-label', 'Your answer to ' + ((t.claim && t.claim.name) || 'the agent'));
    // pressed: the card locks at once, so a second press or more typing cannot happen while the answer is on its way (a regression test 2026-11-12)
    const send = el('button', 'primary', 'Answer'); send.type = 'button'; send.addEventListener('click', () => { if (!ta.value.trim() || send.disabled) { ta.focus(); return; } const a = ta.value.trim(); ta.disabled = true; send.disabled = true; send.textContent = 'Sending…'; c.classList.add('tsending'); crewAct(key, t.id, 'answer', a); });
    send.disabled = true; ta.addEventListener('input', () => { send.disabled = !ta.value.trim(); });   // nothing to send until something is written (a regression test 2026-11-12)
    c.append(ta); acts.append(send);
  } else if (t.status === 'you') {
    const ok = el('button', 'primary', 'Approve'); ok.type = 'button'; ok.addEventListener('click', () => { if (ok.disabled) return; ok.disabled = true; ok.textContent = 'Approving…'; c.classList.add('tsending'); crewAct(key, t.id, 'approve'); });   // locks at once, like Answer
    const back = el('button', '', 'Send back…'); back.type = 'button'; back.addEventListener('click', () => crewBackForm(key, c, t));
    acts.append(ok, back);
  }
  if (t.status === 'doing' && t.claim && agentState.sessions.some((s) => s.id === Number(t.claim.pty))) {
    const go = el('button', '', 'Go to the tab'); go.type = 'button'; go.addEventListener('click', () => { state.drawer = 'agent'; agentState.crewTab = key; showSession(Number(t.claim.pty)); }); acts.append(go);
  }
  if (acts.childNodes.length) c.append(acts);
  c.addEventListener('contextmenu', (e) => {
    e.preventDefault(); e.stopPropagation();
    const m = [];
    if (t.status === 'doing' || t.status === 'done') m.push(['Send back to To do…', () => crewBackForm(key, c, t)]);
    m.push(['Remove this task', () => crewAct(key, t.id, 'remove'), true]);
    showCtx(e.clientX, e.clientY, m);
  });
  return c;
}
function crewBackForm(key, c, t) {
  if (c.querySelector('textarea')) return;
  const ta = el('textarea'); ta.rows = 2; ta.placeholder = 'What to change, or "start again"'; ta.setAttribute('aria-label', 'Notes for the next agent');
  const row = el('div', 'tacts'), send = el('button', 'primary', 'Send back'), cancel = el('button', '', 'Cancel'); send.type = cancel.type = 'button';
  send.addEventListener('click', () => crewAct(key, t.id, 'back', ta.value.trim()));
  cancel.addEventListener('click', () => { ta.remove(); row.remove(); });
  row.append(send, cancel); c.append(ta, row); ta.focus();
}
// The result to take the person to: what the last task (the one nothing waits on) made, else any approved task's
function crewResult(r) {
  const list = crewTasks(r), openable = (t) => t.status === 'done' && (t.made || []).find((m) => m.kind !== 'text');
  const last = list.filter((t) => !list.some((o) => (o.waitsOn || []).includes(t.id)));
  for (const t of [...last.reverse(), ...[...list].reverse()]) { const m = openable(t); if (m) return m; }
  return null;
}
function crewFinishedPanel(key, r) {
  const list = crewTasks(r), done = list.filter((t) => t.status === 'done').length, all = list.length > 0 && done === list.length;
  const box = el('div', 'crewdone' + (all ? ' ok' : ''));
  const one = list.length === 1;
  box.append(el('b', '', one ? (all ? 'The job is done' : 'Stopped before the job was done') : all ? `All ${list.length} tasks done` : `Crew stopped: ${done} of ${list.length} done`));
  const bar = el('div', 'crewbar'), s = el('span', 'seg done'); s.style.width = (list.length ? done / list.length * 100 : 0) + '%'; bar.append(s); box.append(bar);
  const leadOpen = r.lead && agentState.sessions.some((x) => x.id === Number(r.lead.pty));
  box.append(el('p', '', one ? (all ? `Its tab has closed.${leadOpen ? ` ${leadName(r)} (your tab) is checking it in its terminal.` : ''}` : 'Its tab has closed. The job is below.')
    : all ? `The crew's tabs have closed.${leadOpen ? ` ${leadName(r)} (your tab) is summing up in its terminal.` : ''}` : 'The crew\'s tabs have closed. Unfinished tasks are below.'));
  // "Make a summary page": a tick, acted on by whichever button is pressed (the maintainer, 2026-11-07, replacing the lead's pop-up question)
  let tick = null;
  if (r.summaryAsked) box.append(el('p', '', `Summary page asked of ${leadName(r)} (your tab).`));
  else if (all && leadOpen) {
    const lab = el('label', 'crewtick'); tick = el('input'); tick.type = 'checkbox';
    lab.append(tick, ` Make a summary page (${leadName(r)}, your tab, writes it)`); box.append(lab);
  }
  const moveOn = (then) => { if (tick && tick.checked) window.api.crewSummary(...splitKey(key)).then((x) => { if (x && x.error) hint(x.error); }); then(); };
  const acts = el('div', 'crewchoices'), res = crewResult(r);
  if (res) { const go = el('button', 'primary', 'Take me to the result'); go.type = 'button'; go.title = res.label; go.addEventListener('click', () => moveOn(() => goToTarget({ pid: splitKey(key)[0], kind: res.kind, id: res.id, file: res.file }))); acts.append(go); }
  const cont = el('button', '', 'Continue'); cont.type = 'button'; cont.title = 'Back to what you had open'; cont.addEventListener('click', () => moveOn(() => crewGoBack())); acts.append(cont);   // the maintainer's wording, 2026-11-07
  box.append(acts);
  return box;
}
function renderCrewView(v, key) {
  const r = crews.get(key);
  if (!r) { v.append(el('div', 'empty', 'Loading the crew…')); loadCrew(key).then((x) => { if (x) renderTool(); else v.replaceChildren(el('div', 'empty', 'That crew run was not found.')); }); return; }
  const wrap = el('div', 'crewview'), head = el('div', 'crewhead'), list = crewTasks(r);
  const allDone = r.state === 'finished' && list.length > 0 && list.every((t) => t.status === 'done');
  const chip = el('span', 'tchip' + (r.state === 'finished' ? ' fin' : ''), { setup: 'Waiting to start', running: 'Running · ', finished: allDone ? 'Finished' : 'Stopped', cancelled: 'Not started' }[r.state] || r.state);
  if (r.state === 'running') chip.append(crewClock(r.started));
  head.append(el('h2', '', crewLabel(r)), chip, el('span', 'sp'));
  if (r.state === 'running' || r.state === 'setup') {   // an icon, matching the crew tab's grow icon (the maintainer: the word did not fit)
    const min = el('button', 'crewicobtn'); min.type = 'button'; min.title = 'Minimise to the crew tab'; min.setAttribute('aria-label', 'Minimise to the crew tab'); min.append(crewIcon('shrink'));
    min.addEventListener('click', () => { agentState.crewTab = key; state.drawer = 'agent'; crewGoBack(); renderDrawer(); });
    head.append(min);
  }
  if (r.state === 'running') { const stop = el('button', 'danger', 'Stop crew'); stop.type = 'button'; stop.addEventListener('click', async () => { if (await choiceBox('Stop the crew?', 'Its tabs close. Tasks in Doing go back to To do; finished work stays in Needs you.', ['Stop crew']) === 0) stopCrew(key); }); head.append(stop); }
  if (r.state === 'setup') { const s = el('button', 'primary', 'Set up the crew…'); s.type = 'button'; s.addEventListener('click', () => crewSetup(key)); head.append(s); }
  wrap.append(head);
  wrap.append(r.state === 'finished' ? crewFinishedPanel(key, r) : crewProgress(r));
  if (r.state === 'running') {
    const strip = el('div', 'crewstrip'); strip.append(el('span', 'crewlab', 'Crew'));
    (r.members || []).forEach((m) => { const now = memberNow(r, m), chip = el('span', 'crewmem' + (now.st === 'off' ? ' gone' : '')); chip.append(el('span', 'tstate ' + now.st), `${m.name} · ${now.words}`); if (now.t) chip.append(' · ', crewClock(now.t.claim.at)); strip.append(chip); });
    if (!(r.members || []).length) strip.append(el('span', 'tnote', 'No agents yet'));
    if (r.lead && r.lead.name) strip.append(el('span', 'tnote crewlead', `Lead: ${leadName(r)} (your tab)`));
    wrap.append(strip);
  }
  const cols = el('div', 'crewcols'); if (allDone) cols.hidden = true;   // finished: the panel and Activity are enough
  CREW_COLS.forEach(([k, name]) => {
    const mine = list.filter((t) => t.status === k), col = el('div', 'taskcol' + (k === 'you' ? ' you' : '') + (crewFocus === k ? ' focus' : '')); col.dataset.col = k;
    const h = el('h3', '', name); h.append(el('span', 'tcount', String(mine.length))); col.append(h);
    mine.forEach((t) => col.append(crewTaskCard(key, t, list)));
    if (!mine.length) col.append(el('p', 'tempty', k === 'you' ? 'Nothing waiting for you.' : '—'));
    if (k === 'todo' && r.state !== 'finished' && r.state !== 'cancelled') {
      const add = el('button', 'taskadd', '+ Add a task'); add.type = 'button';
      add.addEventListener('click', async () => { const x = await ask('Add a task', [{ key: 'title', label: 'What needs doing' }], 'Add'); if (x && x.title && x.title.trim()) crewAct(key, null, 'add', x.title.trim()); });
      col.append(add);
    }
    cols.append(col);
  });
  wrap.append(cols);
  // Activity: written by the app from the tasks' notes, free (the maintainer, 2026-11-06: no agent spends its allowance on it); "Activity", not
  // "What has happened" (the maintainer, 2026-11-07: shorter app text)
  const events = list.flatMap((t) => (t.log || []).filter((l) => l.text !== 'added').map((l) => ({ ...l, task: t.title }))).sort((a, b) => b.t - a.t).slice(0, 15);
  const hap = el('div', 'crewhap'); hap.append(el('h3', '', 'Activity'));
  if (!events.length) hap.append(el('p', 'tempty', 'Nothing yet.'));
  events.forEach((x) => hap.append(el('div', 'crewev', `${crewTime(x.t)} · ${x.who}: ${x.text} (${x.task})`)));
  wrap.append(hap);
  v.append(wrap);
  if (crewFocus) { const c = wrap.querySelector(`[data-col="${crewFocus}"]`); crewFocus = ''; if (c) requestAnimationFrame(() => c.scrollIntoView({ block: 'nearest', inline: 'nearest' })); }
}

// ----- the crew tab in the agent drawer: one tab for the whole crew, a compact view built for phone widths -----
function crewTabsFor(row) {
  const keys = [...new Set(agentState.sessions.filter((s) => s.crew).map((s) => s.crew))];
  keys.forEach((key) => {
    const r = crews.get(key); if (!r) { loadCrew(key).then(() => renderDrawer()); return; }
    const t = el('div', 'atab crewtab' + (agentState.crewTab === key ? ' active' : '')), b = el('button', '', '');
    const you = crewTasks(r).filter((x) => x.status === 'you').length;
    b.append(crewIcon('crew', 'crewico'), el('span', 'plabel', crewLabel(r)));   // a group of people (the maintainer: the diamond read as a status)
    if (you) b.append(el('span', 'crewbadge', String(you)));
    b.title = `Crew "${r.title}": ${(r.members || []).length} agents${you ? `, ${you} waiting for you` : ''}`;
    b.addEventListener('click', () => { agentState.crewTab = key; agentState.crewMember = null; renderDrawer(); });
    t.append(b); row.append(t);
  });
}
function crewCompact(key) {
  const r = crews.get(key), box = el('div', 'crewcompact');
  if (!r) return box;
  const head = el('div', 'crewchead'); head.append(el('b', '', crewLabel(r)));
  const max = el('button', 'crewicobtn crewmax'); max.type = 'button'; max.title = 'Open the full crew view'; max.setAttribute('aria-label', 'Open the full crew view'); max.append(crewIcon('grow'));
  max.addEventListener('click', () => openCrewView(key));
  head.append(max); box.append(head, crewProgress(r, true));
  const sel = el('select', 'crewsel'); sel.setAttribute('aria-label', 'Show one of the crew\'s agents');
  const o0 = el('option', '', `Overview (${(r.members || []).length} agents)`); o0.value = ''; sel.append(o0);
  (r.members || []).forEach((m) => { const o = el('option', '', `${m.name} · ${memberNow(r, m).words}`); o.value = String(m.pty); sel.append(o); });
  sel.value = agentState.crewMember ? String(agentState.crewMember) : '';
  sel.addEventListener('change', () => { agentState.crewMember = sel.value ? Number(sel.value) : null; if (agentState.crewMember && agentState.sessions.some((s) => s.id === agentState.crewMember)) agentState.active = agentState.crewMember; renderDrawer(); });
  box.append(sel);
  if (!agentState.crewMember) {
    // the counts open their column here in the drawer, not the full view (a regression test 2026-11-07); clicked again, it folds
    const counts = el('div', 'crewcounts'), list = crewTasks(r), open = agentState.crewCol || '';
    CREW_COLS.forEach(([k, name]) => {
      const b = el('button', 'crewcount' + (k === 'you' ? ' you' : '') + (open === k ? ' on' : ''), ''); b.type = 'button'; b.setAttribute('aria-pressed', String(open === k));
      b.append(el('b', '', String(list.filter((t) => t.status === k).length)), el('span', '', name));
      b.title = open === k ? 'Fold ' + name : 'Show ' + name + ' here'; b.addEventListener('click', () => { agentState.crewCol = open === k ? '' : k; renderDrawer(); });
      counts.append(b);
    });
    box.append(counts);
    if (open) {
      const mine = list.filter((t) => t.status === open), col = el('div', 'crewccol'); col.dataset.col = open;
      col.append(el('div', 'crewlab', (CREW_COLS.find(([k]) => k === open) || [])[1] || ''));
      mine.forEach((t) => col.append(crewTaskCard(key, t, list)));
      if (!mine.length) col.append(el('p', 'tempty', open === 'you' ? 'Nothing waiting for you.' : 'None.'));
      box.append(col);
    }
    const busy = (r.members || []).map((m) => ({ m, now: memberNow(r, m) })).filter((x) => x.now.st === 'work' || x.now.st === 'ask');
    if (busy.length) {
      const w = el('div', 'crewccol'); w.append(el('div', 'crewlab', 'Working now'));
      busy.forEach(({ m, now }) => { const row = el('div', 'crewnow'); row.append(el('span', 'tstate ' + now.st), el('span', 'crewnowt', `${m.name}: ${now.t ? now.t.title : now.words}`), now.t ? crewClock(now.t.claim.at) : el('span', 'tnote', '')); w.append(row); });
      box.append(w);
    }
  }
  return box;
}

// ----- events from the background -----
window.api.onCrewPropose((n) => { const key = crewKey(n.pid, n.id); showWhenFree(() => crewSetup(key)); });
window.api.onCrewUpdate(async (n) => {
  const key = crewKey(n.pid, n.id), r = await loadCrew(key);
  if (r && (r.state === 'finished' || r.state === 'cancelled')) agentState.sessions.filter((s) => s.crew === key).forEach((s) => closeSession(s.id));   // its tabs close; the run stays readable
  repaintCrew(key);
});
window.api.onCrewNews((n) => {
  const key = crewKey(n.pid, n.id);
  if (state.toolId === 'crew:' + key) return;
  showRibbon(n.text, 'Show me', () => openCrewView(key, n.done ? '' : 'you'), false);
});
window.api.onCrewFinishedAlone((title) => hint(`Every task of the crew "${title}" is done. The tab that proposed it is closed, so ask an agent for a summary.`));
setInterval(() => {
  if (document.visibilityState !== 'visible' || userBusy()) return;
  const k = String(state.toolId || '');
  if (k.startsWith('crew:')) loadCrew(k.slice(5)).then(() => repaintCrew(k.slice(5)));
  else if (state.drawer === 'agent' && agentState.crewTab && !agentState.crewMember && !document.querySelector('.crewpeek')) loadCrew(agentState.crewTab).then(() => renderDrawer());   // the drawer's minutes and counts
}, 20000);
