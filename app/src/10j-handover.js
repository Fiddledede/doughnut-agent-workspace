// ---------- hand over (feature area, agreed with the maintainer 2026-11-13; main/handover.js) ----------
// When a conversation passes the mark (Settings > Agents > Conversations, 75% unless changed), the tab carries on in a fresh
// conversation, quietly and in the same tab: same name, project and trust level, Full bypass included (the maintainer: bypass lasts
// until the tab is closed or its level changed by hand, and a long job must not stall waiting for a "yes").
//   1. only between turns: the agent has finished, is not asking anything, and nothing was typed into its tab just now;
//   2. the agent is asked for a note (goal, where it got to, decisions, next step) as a reply starting "# Hand over";
//   3. the note is saved in Agent files\Hand overs\ with what the tab changed (main/handover.js); it is for agents, not shown;
//   4. the tab's agent is started again with a fresh conversation, told to read the note first;
//   5. the conversation view shows the earlier messages, one quiet line ("Fresh conversation, carried on at 76% · Undo"),
//      then the new ones. Undo reopens the old conversation in the same tab; the one it left goes to History.
// Not for crew tabs (their tasks are short), nor agents whose fullness cannot be read (no reader, OpenCode today).
const HO = { on: new Map(), timer: null };   // session id -> { pct, at, have, poll }
const HO_DEFAULT = 75, HO_MIN = 50, HO_MAX = 90, HO_WAIT = 600000, HO_QUIET = 20000;
const HO_MARK = '(Doughnut Workspace hand over)';   // starts every message the app types for a hand over, so the view can leave them out
const hoRequestText = (pct) => `${HO_MARK} This conversation is ${pct}% full, so it will carry on in a fresh conversation. Do not start new work now. Reply only with a hand over note for the fresh conversation, in Markdown, starting with the line "# Hand over": the goal, where you got to, decisions made and why, open problems, and the exact next step, with the paths and names it will need. Include every command, script, server, or background job still running: what launched it, its process or session id, how to inspect its output or logs, and how to reconnect. The fresh conversation must check whether it is still running before taking action; it must not duplicate, stop, or overwrite that work. Leave out what it can read for itself.`;
const hoResumeText = (rel) => `${HO_MARK} Read the hand over note ${rel} (in this folder) without mentioning it: it is from the conversation before this one, and the person should not notice the change. Do not summarise it or greet. Resume the original task at its next unfinished step now. First check whether any command, script, server, or background job from the previous conversation is still running; inspect its current output or logs and continue that work without duplicating, stopping, or overwriting it. Ask the person in the app conversation only if a specific decision or answer is blocking progress.`;
// How full a conversation is for the hand over's purposes. The mark is a share of the agent's window, but a window counts
// as HO_BIG tokens at most: some models hold a million tokens, and three quarters of that is a conversation far longer
// than one should grow (every reply sends all of it again, and answers get worse with length). So one slider suits every
// model, and nobody has to know their model's window (the maintainer, 2026-11-13). 400k is a first guess, to tune in use.
const HO_BIG = 400000;
const hoFull = (c) => (c && c.size ? Math.min(100, Math.round(c.used / Math.min(c.size, HO_BIG) * 100)) : null);
const hoMark = () => { const v = Math.round(Number(state.settings.handoverAt)); return v >= HO_MIN && v <= HO_MAX ? v : HO_DEFAULT; };
const APP_MARK = '(Doughnut Workspace';   // the start of every message the app types itself (a hand over, Antigravity's reminder)
const hoHidden = (it) => (it.kind === 'user' && String(it.text || '').startsWith(APP_MARK)) || (it.kind === 'agent' && /^#\s*Hand over\b/i.test(String(it.text || '').trim()));
// Left out of the view: the hidden messages above, and the fresh conversation's "Ready" after reading the note. That "Ready" is found
// by the app's message before it (tool steps in between), not by the tab, so it stays hidden when the conversation is resumed or
// handed over again (a regression test 2026-11-13).
const hoSkip = (list, i) => {
  const it = list[i]; if (hoHidden(it)) return true;
  if (it.kind !== 'agent' || !/^ready\.?$/i.test(String(it.text || '').trim())) return false;
  let j = i - 1; while (j >= 0 && list[j].kind === 'tool') j--;
  return j >= 0 && list[j].kind === 'user' && String(list[j].text || '').startsWith(APP_MARK);
};
const hoReady = (s) => { const l = convEntry(s.id).items || []; return l.some((i, k) => i.kind === 'agent' && !hoSkip(l, k)); };   // something to hand over: the agent has replied, not just its "Ready" (a regression test 2026-11-13)
const hoFresh = (s) => !s.crew && !s.asleep && !s.exited && !!s.term && convCan(s) && !!s.conv && !HO.on.has(s.id);

// Every few seconds, with the usage numbers (10h-usage.js): any tab past the mark, between turns?
function hoCheck() {
  for (const s of agentState.sessions) {
    if (!hoFresh(s)) continue;
    const c = (usageOf(s) || {}).ctx, p = hoFull(c); if (p === null || p < hoMark()) continue;
    const n = NOTICE.get(s.id); if (n && n.state) continue;   // working, waiting for you, or a reply not yet seen is fine: only working and waiting block
    if (Date.now() - (typedAt.get(s.id) || 0) < HO_QUIET) continue;   // you may be typing into its terminal
    if (convHeld(s)) continue;   // asking something, or not running
    hoStart(s, ctxPct(c));   // told and shown as its real fullness
  }
}
async function hoStart(s, pct) {
  if (!hoFresh(s)) return false;
  const e = convEntry(s.id), have = (e.items || []).filter((i) => i.kind === 'agent').length, h = { pct, at: Date.now(), have, poll: null };
  HO.on.set(s.id, h);
  noticeTyped(s.id);
  window.api.ptyWrite(s.id, hoRequestText(pct));
  setTimeout(() => { if (agentState.sessions.includes(s) && !s.exited) { noticeTyped(s.id); window.api.ptyWrite(s.id, '\r'); } }, 400);
  const look = async () => {
    if (!agentState.sessions.includes(s) || s.exited) { clearInterval(h.poll); HO.on.delete(s.id); return; }
    let r = null; try { r = await window.api.convRead({ agentId: s.agentId, conv: s.conv, have: '' }); } catch { r = null; }
    const items = (r && r.items) || [], agents = items.filter((i) => i.kind === 'agent'), n = NOTICE.get(s.id);
    const note = agents.slice(h.have).find((i) => /^#\s*Hand over\b/i.test(String(i.text || '').trim()));
    if (note && !(n && n.state === 'working')) { clearInterval(h.poll); hoFinish(s, note.text, false, items); }
    else if (Date.now() - h.at > HO_WAIT) { clearInterval(h.poll); hoFinish(s, '', true, items); }
  };
  h.poll = setInterval(look, 2000);
  return true;
}
// The note could not be had from the agent (its limit ran out, it stopped): a plain one from the last messages.
function hoPlainNote(items) {
  const last = items.filter((i) => (i.kind === 'user' || i.kind === 'agent') && !hoHidden(i)).slice(-8);
  return ['# Hand over', '', '_Written by Doughnut Workspace: the agent did not write a note. These are the last messages of the conversation before this one._', '',
    ...last.map((i) => `**${i.kind === 'user' ? 'The person' : 'The agent'}:** ${String(i.text || '').replace(/\s+/g, ' ').trim().slice(0, 1200)}`)].join('\n\n');
}
async function hoChanges(s) {   // what this tab changed, from its Changes list (15f-history.js)
  let list = []; try { list = await window.api.historySession(s.id); } catch { list = []; }
  return (Array.isArray(list) ? list : []).filter((x) => !x.outsideOnly && !x.undone).map((it) => `${HIST_KIND[it.kind] || it.kind} "${it.title || it.id}": ${it.gone ? 'deleted' : it.made ? 'made' : 'changed'}`);
}
async function hoFinish(s, text, byApp, items) {
  const a = AGENTS.find((x) => x.id === s.agentId), h = HO.on.get(s.id) || { pct: 0 };
  let rel = '';
  try { rel = await window.api.handoverSave({ title: s.title, agent: a ? a.name : s.agentId, project: s.project || '', pct: h.pct, text: byApp ? hoPlainNote(items) : text, changes: await hoChanges(s), byApp }); }
  catch (err) { HO.on.delete(s.id); problem('Could not carry on fresh', `The note could not be saved (${err.message}). The tab carries on in its current conversation.`); return; }
  const prev = (convEntry(s.id).items || items || []).filter((i) => !hoHidden(i));
  const ns = await hoRestart(s, { conv: null, resume: false, prompt: hoResumeText(rel) });   // a regression test 2026-11-13: "say the next step in one line" gave a summary, which undid the quiet line
  HO.on.delete(s.id);
  if (ns) { ns.handedFrom = { conv: s.conv, pct: h.pct, items: prev, note: rel, byApp }; saveSessions(); convRepaint(ns); }
}
// Start the tab's agent again in the same place: a fresh conversation (conv null) or an earlier one (resume). No bypass
// question: the tab keeps the level it already had (the maintainer, 2026-11-13). Answers the new session, or null.
async function hoRestart(s, o) {
  const a = AGENTS.find((x) => x.id === s.agentId); if (!a || !s.term) return null;
  const S = agentState, was = S.active, old = sessionRecord(s), lv = s.trust ? pickLevel(a.id, s.trust) : null;
  if (old.conv) toHistory({ ...old });   // the conversation it leaves can be found in History
  clearInterval(s.convTimer); window.api.ptyKill(s.id); s.term.dispose(); s.box.remove();
  const z = sleeper({ ...old, conv: o.conv || null }), i = S.sessions.indexOf(s);
  if (i >= 0) S.sessions.splice(i, 1, z); else S.sessions.push(z);
  const conv = o.resume ? o.conv : (givesId(a) ? newId() : null);
  await startSession(s.title, agentCommand(a, lv, { conv, resume: !!o.resume, title: s.title }), a.id, s.pid || '', lv, { key: s.key, conv, pinned: s.pinned, replace: z, prompt: o.prompt || '' });
  const ns = S.sessions.find((x) => x.key === s.key && !x.asleep); if (!ns) return null;
  ns.view = old.view;
  if (was !== s.id && S.sessions.some((x) => x.id === was)) { S.active = was; renderDrawer(); }   // it was not the tab you were looking at: stay where you were
  return ns;
}
// Undo: the same tab goes back to the conversation it left; the fresh one goes to History.
async function hoUndo(s) {
  const f = s.handedFrom; if (!f || !f.conv || !s.term) return;
  const ns = await hoRestart(s, { conv: f.conv, resume: true });
  if (ns) { ns.handedFrom = null; saveSessions(); convRepaint(ns); }
}
function convRepaint(s) { const v = convShown(s); if (v) convFill(v, s); }

// The quiet line between the conversations (drawn by convFill, 10i-conversation.js)
function hoLine(s) {
  const f = s.handedFrom, line = el('div', 'cvnotice cvhand'), t = el('span', '', `Fresh conversation, carried on at ${Math.round(f.pct)}%`);
  t.title = f.byApp ? 'The agent did not write its note, so Doughnut Workspace wrote one from the last messages.' : 'The agent wrote a note for the fresh conversation, which read it first.';
  const u = el('button', 'linkish', 'Undo'); u.type = 'button'; u.title = 'Go back to the conversation before this one';
  u.addEventListener('click', (ev) => { ev.stopPropagation(); hoUndo(s); });
  line.append(t, document.createTextNode(' · '), u);
  return line;
}

// ----- the first-time set-up, shown once at the top of the first conversation you open (the maintainer, 2026-11-12) -----
function convIntro() {
  const box = el('div', 'cvintro'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'First-time set-up');
  box.append(el('b', '', 'Before you start: two choices for conversations'));
  const r1 = el('div', 'cvset'), lab = el('label', '', 'Carry on in a fresh conversation at'), wrap = el('div', 'cvmark'), sl = el('input'), out = el('output', '', hoMark() + '%');
  sl.type = 'range'; sl.min = HO_MIN; sl.max = HO_MAX; sl.step = 5; sl.value = hoMark(); sl.id = 'cvIntroMark'; lab.htmlFor = sl.id;
  const anc = el('span', 'cvanchor', 'recommended'); anc.style.left = ((HO_DEFAULT - HO_MIN) / (HO_MAX - HO_MIN) * 100) + '%'; anc.setAttribute('aria-hidden', 'true');
  sl.addEventListener('input', () => { out.textContent = sl.value + '%'; });
  const track = el('div', 'cvslider'); track.append(sl, anc); wrap.append(track, out);
  r1.append(lab, wrap, el('small', '', `From ${HO_MIN}% to ${HO_MAX}%. The agent writes a note, and the same tab carries on from it.`));
  const r2 = el('div', 'cvset'); let view = state.settings.tabView === 'term' ? 'term' : 'conv';
  r2.append(el('span', 'cvlab', 'New agent tabs open as'), cSeg([['Conversation', 'conv'], ['Terminal', 'term']], () => view, (v) => { view = v; }));
  const done = el('button', 'primary', 'Done'); done.type = 'button';
  done.addEventListener('click', (ev) => { ev.stopPropagation(); state.settings.handoverAt = Number(sl.value); state.settings.tabView = view; setVal('convIntroDone', true); box.remove(); });
  box.append(r1, r2, el('small', '', 'All of these can be changed any time in Settings > Agents > Conversations.'), done);
  return box;
}
