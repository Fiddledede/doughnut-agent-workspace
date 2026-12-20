// Crew runs (feature area, agreed with the maintainer 2026-11-06; design and sketches in design notes). An agent
// proposes a crew for a big job, with its tasks; the person picks the crew and starts it; fresh agent tabs check in (the
// roll call) and the app hands each the next ready task; finished work waits for the person ("Needs you"); when every task
// is approved, the lead (the agent that proposed it) is asked for the summary. A run is a file in the project's crews folder:
//   { type: 'crew', title, lead: { pty, session, name }, created, state: 'setup' | 'running' | 'finished' | 'cancelled',
//     members: [{ pty, agentId, name, state: 'calling' | 'ready' | 'failed' | 'gone', why, at, offer, offerAt }], items: [tasks] }
//   a task: { id, type: 'task', title, about, status: 'todo' | 'doing' | 'you' | 'done', waitsOn: [ids], touches: [pages or
//     files], claim: { pty, session, name, at } | null, log: [{ t, who, text }], back (why it came back), notes (the person's) }
// The app is the referee: agents claim through its tools, so two never hold one task, nothing starts before what it waits on
// is approved, and two tasks never change one page at once. A claim runs out after 15 minutes of silence (no terminal
// output, signal or tool call; an agent waiting for the person keeps it) or when its tab closes.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pdir, projectList, readJson, safe, toWin, writeJson } = require('./util');
const Terms = require('./terminals');

const SILENCE = 15 * 60 * 1000;    // the maintainer, 2026-11-06 ("30 sounds long"); counted from the last sign of life, not from the claim
const ROLL_CALL = 2 * 60 * 1000;   // an agent that has not checked in by then is left out (its limit may be reached)
const OFFER = 3 * 60 * 1000;       // a task offered to a member is kept for it this long, then may go to another
const STATUS = { todo: 'To do', doing: 'Doing', you: 'Needs you', done: 'Done' };
const MAX_TASKS = 60, MAX_LOG = 30, MAX_MEMBERS = 12;
// the longest text the crew keeps; the task tool refuses longer, so nothing is cut mid-sentence (a regression test 2026-11-07)
const LIMITS = { about: 1200, note: 1200, question: 600 };
const clean = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const crewsDir = (pid) => path.join(pdir(safe(pid)), 'crews');
const crewFile = (pid, id) => path.join(crewsDir(pid), safe(id) + '.json');
const isCrew = (b) => !!b && b.type === 'crew';
const load = (pid, id) => { const b = readJson(crewFile(pid, id), null); return isCrew(b) ? b : null; };

// ----- signs of life, per agent tab -----
const lastSeen = new Map(), lastState = new Map();   // pty -> time; pty -> working | waiting | finished
function seen(pty) { if (pty) lastSeen.set(Number(pty), Date.now()); }
function stateOf(pty, s) { if (!pty || !s) return; lastState.set(Number(pty), s.state); seen(pty); }
const alive = (c) => !!c && Terms.ptys.has(Number(c.pty)) && (lastState.get(Number(c.pty)) === 'waiting' || Date.now() - (lastSeen.get(Number(c.pty)) || c.at || 0) < SILENCE);

// ----- reading a run -----
const tasksOf = (b) => (b.items || []).filter((x) => x.type === 'task');
const waitingOn = (b, t) => (t.waitsOn || []).map((id) => tasksOf(b).find((x) => x.id === id)).filter((x) => x && x.status !== 'done');
const sameThing = (a, b) => String(a).toLowerCase().replace(/^assets[\\/]/, '') === String(b).toLowerCase().replace(/^assets[\\/]/, '');
const clashWith = (b, t) => tasksOf(b).find((x) => x !== t && x.status === 'doing' && (x.touches || []).some((p) => (t.touches || []).some((q) => sameThing(p, q))));
const ready = (b, t) => t.status === 'todo' && !waitingOn(b, t).length && !clashWith(b, t);
const when = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
const memberOf = (b, pty) => (b.members || []).find((m) => Number(m.pty) === Number(pty));
// The title of the running crew this tab works in (not as its lead), or '' (any project: a member may name another)
function crewOf(pty) {
  for (const p of projectList()) for (const r of list(p.name)) {
    if (r.state !== 'running') continue;
    const b = load(p.name, r.id), m = b && memberOf(b, pty);
    if (m && m.state !== 'gone' && m.state !== 'failed') return b.title;
  }
  return '';
}
// The run as agents read it: its tasks numbered, with what each waits on and who has it
function describe(b) {
  const list = tasksOf(b), num = (id) => list.findIndex((x) => x.id === id) + 1;
  const lines = list.map((t, i) => {
    const bits = [`${i + 1}. [${STATUS[t.status] || t.status}] ${t.title}`];
    if (t.about) bits.push(`   ${t.about}`);
    const w = waitingOn(b, t); if (t.status === 'todo' && w.length) bits.push(`   Waits on: ${w.map((x) => num(x.id)).join(', ')}`);
    if ((t.touches || []).length) bits.push(`   Changes: ${t.touches.join(', ')}`);
    if (t.claim) bits.push(`   Claimed by ${t.claim.name} since ${when(t.claim.at)}`);
    if (t.question) bits.push(`   Asked the person: ${t.question}`);
    if (t.flag) bits.push(`   Waiting for the person, for: ${t.flag}`);
    if (t.back) bits.push(`   Came back: ${t.back}`);
    if (t.notes) bits.push(`   The person's notes: ${t.notes}`);
    const last = (t.log || []).slice(-3); if (last.length) bits.push(...last.map((l) => `   ${when(l.t)} ${l.who}: ${l.text}`));
    return bits.join('\n');
  });
  const r = list.filter((t) => ready(b, t)).map((t) => num(t.id));
  return `Crew "${b.title}" (${{ setup: 'waiting for the person to start it', running: 'running', finished: 'finished', cancelled: 'not started' }[b.state] || b.state})` +
    (b.lead && b.lead.name ? `, lead: ${b.lead.name}` : '') + ':\n' + (lines.length ? lines.join('\n') : 'No tasks.') + (b.state === 'running' ? `\n\nReady to claim: ${r.length ? r.join(', ') : 'none right now'}.` : '');
}
function list(pid) {
  let names = []; try { names = fs.readdirSync(crewsDir(pid)).filter((n) => n.endsWith('.json')); } catch { return []; }
  return names.map((n) => { const b = load(pid, n.slice(0, -5)); return b && { id: n.slice(0, -5), title: b.title, state: b.state, created: b.created }; }).filter(Boolean).sort((a, b) => b.created - a.created);
}
const findRun = (pid, q) => { const s = String(q || '').trim().toLowerCase(); return list(pid).find((r) => r.id.toLowerCase() === s || String(r.title).toLowerCase() === s) || null; };

// ----- writing a run: one change at a time per file, read fresh each time -----
const turns = new Map(), active = new Set();   // active: "pid|id" of runs that may need the sweep
function change(pid, id, fn, write) {
  const f = crewFile(pid, id), prev = turns.get(f) || Promise.resolve();
  const next = prev.catch(() => {}).then(() => {
    const b = load(pid, id); if (!b) throw Object.assign(new Error('That crew run was not found.'), { plain: true });
    const out = fn(b); if (out === false) return out;
    const done = b.state === 'running' && tasksOf(b).length && tasksOf(b).every((t) => t.status === 'done');
    if (done) b.state = 'finished';
    if (write) write(f, JSON.stringify(b, null, 2)); else writeJson(f, b);
    active.add(pid + '|' + id);
    toWin('crew-update', { pid, id });
    if (done) { tellLead(b); toWin('crew-news', { pid, id, text: tasksOf(b).length === 1 ? `The hand-over "${clean(b.title, 80)}" is done` : `The crew "${clean(b.title, 80)}" has finished`, done: true }); }
    else if (b.state === 'running') setImmediate(() => handOut(pid, id));
    return out;
  });
  turns.set(f, next); next.finally(() => { if (turns.get(f) === next) turns.delete(f); }).catch(() => {});
  return next;
}
const note = (t, who, text) => { t.log = [...(t.log || []), { t: Date.now(), who, text: clean(text, LIMITS.note + 20) }].slice(-MAX_LOG); t.edited = Date.now(); };
const free = (t, why) => { t.back = clean(why, LIMITS.note + 80); t.claim = null; t.status = 'todo'; t.edited = Date.now(); };
// the ribbon's line is a preview: cut at a word, with "…" so it is plain there is more (the full text is in the task)
const news = (pid, id, text) => { const s = clean(text, 2000); toWin('crew-news', { pid, id, text: s.length > 200 ? s.slice(0, 200).replace(/s+S*$/, '') + '…' : s }); };
// Everything approved: the lead sums up in its own terminal and offers a page (the maintainer, 2026-11-07, replacing the summary page
// of 2026-11-06: a page every time was more than he wanted); the app types into its tab, as offer_choices answers do
function tellLead(b) {
  // no question about a page (a regression test 2026-11-07: a choice popped up after he had closed the crew); he ticks "Make a summary page" in the crew panel instead
  // a hand-over (one task, feature area): check the work once, as in a regression test).length === 1, lead = b.lead || {};
  const ok = lead.pty && Terms.typeInto(lead.pty, one
    ? `(The job you handed over, "${b.title}", is done. Read it with the crew tool, look over what was made once and fix only what is clearly wrong, then tell me here in a few short lines what was made and anything you changed.)`
    : `(Every task of the crew "${b.title}" is done, and the crew has finished. Read it with the crew tool, then tell me here in a few short lines what was made and changed. Do not make a summary page or ask about one: I can ask for one from the crew panel.)`);
  if (!ok) toWin('crew-finished-alone', b.title);
}

// ----- handing out: each checked-in member gets the next ready task, typed into its tab -----
function handOut(pid, id) {
  const b0 = load(pid, id); if (!b0 || b0.state !== 'running') return;
  change(pid, id, (b) => offerNext(b) || false).catch(() => {});   // through the queue, so it never crosses another write
}
function offerNext(b) {
  if (b.state !== 'running') return false;
  const now = Date.now(), taken = new Set((b.members || []).filter((m) => m.offer && now - (m.offerAt || 0) < OFFER).map((m) => m.offer));
  let changed = false;
  const list = tasksOf(b);
  for (const m of b.members || []) {
    if (m.state !== 'ready' || !Terms.ptys.has(Number(m.pty))) continue;
    if (list.some((t) => t.status === 'doing' && t.claim && Number(t.claim.pty) === Number(m.pty))) continue;   // busy
    if (m.offer && now - (m.offerAt || 0) < OFFER) continue;   // offered one a moment ago
    const t = list.find((x) => ready(b, x) && !taken.has(x.id)); if (!t) break;
    taken.add(t.id); m.offer = t.id; m.offerAt = now; changed = true;
    Terms.typeInto(m.pty, `(Crew "${b.title}": your next task is ${list.indexOf(t) + 1}, "${t.title}". Claim it with the task tool, do it, then finish it with a line on what you made.)`);
  }
  return changed;
}

// ----- the sweep, every minute: roll calls that ran out, claims that ran out, members whose tab closed -----
let scanned = 0;
function sweep() {
  if (!scanned || Date.now() - scanned > 10 * 60 * 1000) {   // now and then, every run (claims survive an app restart in the file)
    scanned = Date.now();
    for (const p of projectList()) for (const r of list(p.name)) if (r.state === 'running') active.add(p.name + '|' + r.id);
  }
  for (const key of [...active]) {
    const [pid, id] = key.split('|'), b = load(pid, id);
    if (!b || b.state !== 'running') { active.delete(key); continue; }
    const now = Date.now();
    const lateCall = (b.members || []).some((m) => m.state === 'calling' && now - (m.at || 0) > ROLL_CALL);
    const gone = (b.members || []).some((m) => (m.state === 'ready' || m.state === 'calling') && !Terms.ptys.has(Number(m.pty)));
    const asker = (t) => t.status === 'you' && t.question && t.claim && !Terms.ptys.has(Number(t.claim.pty));   // asked, then its tab closed
    const stale = tasksOf(b).some((t) => (t.status === 'doing' && !alive(t.claim)) || asker(t));
    if (lateCall || gone || stale) change(pid, id, (fresh) => {
      for (const m of fresh.members || []) {
        if (m.state === 'calling' && Date.now() - (m.at || 0) > ROLL_CALL) { m.state = 'failed'; m.why = 'No answer in 2 minutes: it may need signing in, or its limit is reached'; }
        if ((m.state === 'ready' || m.state === 'calling') && !Terms.ptys.has(Number(m.pty))) { m.state = 'gone'; m.why = 'Its tab closed'; }
      }
      for (const t of tasksOf(fresh)) if (asker(t)) { free(t, `${t.claim.name} asked "${t.question}", then its tab closed.`); t.question = ''; }
      for (const t of tasksOf(fresh)) if (t.status === 'doing' && !alive(t.claim)) { const c = t.claim || {}; free(t, `${c.name || 'An agent'} ${Terms.ptys.has(Number(c.pty)) ? 'went quiet for 15 minutes' : 'stopped (its tab closed)'} at ${when(Date.now())}. Its changes so far are in History.`); }
      return true;
    }).catch(() => {});
    else handOut(pid, id);
  }
}
setInterval(() => { try { sweep(); } catch { /* the next sweep tries again */ } }, 60 * 1000).unref();

// ----- what agents do (the crew and task tools in main/mcp-tools.js call these) -----
function addTasks(b, given, who) {
  const have = tasksOf(b), made = [];
  for (const x of given) {
    const title = clean(x && x.title, 120); if (!title) continue;
    if (have.length + made.length >= MAX_TASKS) break;
    made.push({ id: newId(), type: 'task', title, about: clean(x.about, LIMITS.about), status: 'todo', waitsOn: [], touches: (Array.isArray(x.touches) ? x.touches : []).map((s) => clean(s, 120)).filter(Boolean).slice(0, 12), claim: null, log: [], created: Date.now(), edited: Date.now(), _wait: x.waits_on });
  }
  const all = [...have, ...made];
  for (const t of made) {   // waits_on: task numbers (after adding), or titles
    t.waitsOn = (Array.isArray(t._wait) ? t._wait : []).map((w) => (typeof w === 'number' || /^\d+$/.test(String(w)) ? all[Number(w) - 1] : all.find((y) => y.title.toLowerCase() === String(w).toLowerCase()))).filter((y) => y && y !== t).map((y) => y.id);
    delete t._wait; note(t, who, 'added');
  }
  b.items = [...(b.items || []), ...made];
  return made.length;
}
function propose(pid, title, tasks, lead) {
  fs.mkdirSync(crewsDir(pid), { recursive: true });
  const base = safe(clean(title, 60).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Crew');
  let id = base, n = 2; while (fs.existsSync(crewFile(pid, id))) id = `${base} ${n++}`;
  const b = { type: 'crew', title: clean(title, 120) || 'Crew', lead, created: Date.now(), state: 'setup', members: [], items: [] };
  const count = addTasks(b, tasks, lead ? lead.name : 'An agent');
  writeJson(crewFile(pid, id), b);
  toWin('crew-propose', { pid, id });
  return { id, count };
}
function claim(b, t, who) {
  if (b.state !== 'running') return `The crew "${b.title}" is not running${b.state === 'setup' ? ' yet: the person has not started it' : ''}.`;
  if (t.status === 'done' || t.status === 'you') return `"${t.title}" is ${t.status === 'done' ? 'done' : 'waiting for the person'}; pick another task.`;
  if (t.status === 'doing' && t.claim && Number(t.claim.pty) === Number(who.pty)) return null;   // already yours
  if (t.status === 'doing' && alive(t.claim)) return `${t.claim.name} has "${t.title}" since ${when(t.claim.at)}. Pick another task that is ready, or ask the person.`;
  const w = waitingOn(b, t); if (w.length) return `"${t.title}" waits on ${w.map((x) => `"${x.title}"`).join(' and ')}, not done yet. Pick a task that is ready.`;
  const c = clashWith(b, t); if (c) return `"${t.title}" changes ${t.touches.join(', ')}, which "${c.title}" (${c.claim ? c.claim.name : 'another agent'}) is changing now. Pick another task, so two agents never change one page at once.`;
  t.status = 'doing'; t.claim = { pty: Number(who.pty), session: who.session || '', name: who.name, at: Date.now() }; t.back = ''; note(t, who.name, 'claimed it');
  const m = memberOf(b, who.pty); if (m) { m.offer = null; m.state = 'ready'; }
  return null;
}
// The roll call: a crew tab checks in by calling the task tool with action "ready"
function checkIn(b, pty) { const m = memberOf(b, pty); if (!m) return false; if (m.state === 'calling' || m.state === 'failed') { m.state = 'ready'; m.why = ''; } return true; }

// ----- what the person does (the screen asks; written here, one change at a time) -----
const plainErr = (m) => Object.assign(new Error(m), { plain: true });
ipcMain.handle('crew-list', (e, pid) => list(pid));
ipcMain.handle('crew-load', (e, pid, id) => load(pid, id));
ipcMain.handle('crew-alive', (e, ptys) => (Array.isArray(ptys) ? ptys : []).map((p) => ({ pty: p, state: lastState.get(Number(p)) || '' })));
const act = (fn) => (e, ...a) => Promise.resolve().then(() => fn(...a)).then((r) => ({ ok: r !== false }), (err) => ({ error: err.message }));
// Start: the screen has opened the crew's tabs (on Auto) and gives their numbers; each one now has to check in
ipcMain.handle('crew-start', act((pid, id, members) => change(pid, id, (b) => {
  if (b.state !== 'setup' && b.state !== 'running') throw plainErr('That crew has already ended.');
  const add = (Array.isArray(members) ? members : []).slice(0, MAX_MEMBERS).map((m) => ({ pty: Number(m.pty), agentId: clean(m.agentId, 30), name: clean(m.name, 60), state: 'calling', why: '', at: Date.now() }));
  b.members = [...(b.members || []), ...add].slice(0, MAX_MEMBERS); b.state = 'running'; b.started = b.started || Date.now();
  setTimeout(() => { try { sweep(); } catch { /* the minute sweep tries again */ } }, ROLL_CALL + 1500).unref();   // the roll call ends on time, not up to a minute late
  return true;
})));
ipcMain.handle('crew-cancel', act((pid, id) => change(pid, id, (b) => {
  if (b.state !== 'setup') return false;
  b.state = 'cancelled';
  if (b.lead && b.lead.pty) Terms.typeInto(b.lead.pty, `(I chose not to start the crew "${b.title}". Do the job yourself, or ask me how I would like it done.)`);
  return true;
})));
// The finished panel's "Make a summary page" tick (the maintainer, 2026-11-07): asked once, of the lead, when the person moves on
ipcMain.handle('crew-summary', act((pid, id) => change(pid, id, (b) => {
  if (b.state !== 'finished' || b.summaryAsked) return false;
  const lead = b.lead || {};
  if (!lead.pty || !Terms.ptys.has(Number(lead.pty))) throw plainErr('The tab that led the crew is closed, so ask an agent for the summary page yourself.');
  Terms.typeInto(lead.pty, `(Please write one short summary page of the crew "${b.title}": what was made and changed, with links to it. Read the crew with the crew tool first. Tell me which page it is.)`);
  b.summaryAsked = Date.now();
  return true;
})));
ipcMain.handle('crew-stop', act((pid, id) => change(pid, id, (b) => { if (b.state !== 'running') return false; b.state = 'finished'; b.stopped = Date.now(); return true; })));
ipcMain.handle('crew-act', act((pid, id, taskId, action, text) => change(pid, id, (b) => {
  if (action === 'add') return addTasks(b, [{ title: text }], 'You') ? true : false;
  const t = tasksOf(b).find((x) => x.id === taskId); if (!t) throw plainErr('That task is not in the crew any more.');
  if (action === 'approve' && t.status === 'you' && !t.question) { t.status = 'done'; t.claim = null; t.flag = ''; note(t, 'You', 'approved'); return true; }
  if (action === 'answer' && t.status === 'you' && t.question) {   // typed into the asking agent's tab, which keeps the task
    const a = clean(text, 1000); if (!a) throw plainErr('Write an answer first.');
    const c = t.claim || {}, num = tasksOf(b).indexOf(t) + 1;
    if (!c.pty || !Terms.ptys.has(Number(c.pty)) || !Terms.typeInto(c.pty, `(The person's answer about task ${num}, "${t.title}": ${a})`)) { free(t, `${c.name || 'The agent'} had asked a question, but its tab has closed. Your answer: ${a}`); t.notes = a; t.question = ''; note(t, 'You', 'answered: ' + a); return true; }
    t.status = 'doing'; t.question = ''; c.at = Date.now(); note(t, 'You', 'answered: ' + a); seen(c.pty);
    return true;
  }
  if (action === 'back' && ['you', 'doing', 'done'].includes(t.status)) { const was = t.claim; t.notes = clean(text, 1000) || 'Try again.'; free(t, `Sent back by you${was ? ' (from ' + was.name + ')' : ''}.`); note(t, 'You', 'sent it back: ' + t.notes); return true; }
  if (action === 'remove') { b.items = b.items.filter((x) => x !== t); tasksOf(b).forEach((x) => { x.waitsOn = (x.waitsOn || []).filter((w) => w !== taskId); }); return true; }
  return false;
})));

Object.assign(module.exports, { LIMITS, MAX_TASKS, ROLL_CALL, SILENCE, STATUS, addTasks, change, checkIn, claim, crewFile, crewOf, describe, findRun, free, isCrew, lastSeen, list, load, memberOf, news, note, propose, ready, seen, stateOf, sweep, tasksOf, waitingOn });   // lastSeen and sweep: the test kit ages a claim
