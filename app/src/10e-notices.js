// ---------- agent notices and sounds (feature area, agreed with the maintainer 2026-10-23; design in design notes.md, "Core safety set") ----------
// Each tab shows its agent's state by a shape, never a colour (amber, green, blue and red already mean trust levels, yellow
// means "changed"): a spinner while working, a bell while waiting for you, a dot for a reply you have not seen yet.
// Where the states come from: Ask pop-ups and choices (the app knows these for certain, 15c and 15d call noticeWaiting and
// noticeAnswered), the agents' own signals (main/notices.js sends agent-state), and terminal output (working only: quiet
// output never counts as "finished", because agents also go quiet while they think).
// Waiting flashes the taskbar and, if switched on, shows a Windows notification; finished plays its sound only when you are
// not already looking at that tab. Sounds are made here in code (Web Audio), so there are no sound files or licences.
const NOTICE = new Map();   // session id -> { state: 'working' | 'waiting' | 'unread', why, asks: Set of open pop-ups }
const typedAt = new Map(), burst = new Map(), doneAt = new Map();   // when you last typed in a tab; recent output per tab; when its agent last said it finished
const WORK_BYTES = 120, BURST_MS = 1500, QUIET_MS = 6000, ECHO_MS = 500, SETTLE_MS = 1500;
const workMs = new Map();   // session id -> ms its mark has said "working" since the tab started
// when this turn began: your last message if it came after the agent last finished, else when its mark turned to working
// (the mark itself blinks off in a quiet spell, so its own start time restarts; stage 10b, a regression test: the clock stuck at 1:00)
const turnSince = (id) => { const typed = typedAt.get(id) || 0, n = NOTICE.get(id) || {}; return typed > (doneAt.get(id) || 0) ? typed : n.since || n.at || Date.now(); };
const workedMs = (id) => { const n = NOTICE.get(id); return (workMs.get(id) || 0) + (n && n.state === 'working' && n.since ? Date.now() - n.since : 0); };
const noticeEntry = (id) => { if (!NOTICE.has(id)) NOTICE.set(id, { state: null, why: '', asks: new Set() }); return NOTICE.get(id); };
const looking = (id) => document.hasFocus() && state.drawer === 'agent' && agentState.active === id && !agentState.chooser;
const sessName = (id) => { const s = agentState.sessions.find((x) => x.id === id), a = s && AGENTS.find((x) => x.id === s.agentId); return { s, who: a ? a.name : 'An agent' }; };

function setNotice(id, st, why = '') {
  const n = noticeEntry(id); if (n.state === st && n.why === why) return;
  if (n.state === 'working' && st !== 'working' && n.since) { workMs.set(id, (workMs.get(id) || 0) + Date.now() - n.since); n.since = 0; }   // working time, counted by the app (10h-usage.js)
  if (st === 'working' && n.state !== 'working') n.since = Date.now();
  n.state = st; n.why = why; n.at = Date.now(); paintNotice(id);   // at: since when (At a glance, stage 10b)
  if (typeof paintAgentSums === 'function') paintAgentSums();   // the project rows' counts and At a glance's number (10d-tabs.js)
  statusWork();   // "2 agents working" in the status bar (01-core.js, stage 10f)
}
function paintNotice(id) {
  if (typeof convPaintState === 'function') convPaintState(id);   // the line at the end of its conversation view (10i-conversation.js, loaded later)
  const t =document.querySelector(`.atab[data-sid="${id}"] > button`); if (!t) return;
  const old = t.querySelector('.anote'); if (old) old.remove();
  const m = noticeMark(id); if (m) t.append(m);
}
// The mark a tab carries now (null for none); also used when the tab strip is drawn (sessionTab in 10d-tabs.js)
function noticeMark(id) {
  const n = NOTICE.get(id); if (!n || !n.state) return null;
  const m = el('span', 'anote ' + n.state);
  if (n.state === 'waiting') m.innerHTML = icon('bell', 14);
  m.title = n.state === 'working' ? 'Working' : n.state === 'waiting' ? 'Waiting for you' + (n.why ? ': ' + n.why : '') : 'A new reply you have not seen yet';
  m.setAttribute('aria-label', m.title); m.setAttribute('role', 'img');
  return m;
}

// ----- the three ways a state arrives -----
const settledAt = new Map();   // a tab just shown or resized redraws itself: that output is not the agent working
const noticeSettle = (id) => settledAt.set(id, Date.now());
function noticeOutput(id, len) {   // terminal output: "working" only
  if (Date.now() - (typedAt.get(id) || 0) < ECHO_MS || Date.now() - (settledAt.get(id) || 0) < SETTLE_MS) return;   // the echo of what you typed, or a redraw
  // An agent that has said it finished starts a new turn only when something is typed into its tab, so its output until then
  // is not work (a regression test 2026-10-28: a finished Codex tab kept its spinner). Agents with no such signal are not affected.
  if ((doneAt.get(id) || 0) > (typedAt.get(id) || 0)) return;
  const b = burst.get(id) || { bytes: 0, since: Date.now(), quiet: null }; burst.set(id, b);
  if (Date.now() - b.since > BURST_MS) { b.bytes = 0; b.since = Date.now(); }
  b.bytes += len;
  const n = noticeEntry(id);
  // only from no mark: Claude Code redraws its screen after it finishes, which must not wipe the new-reply dot (a regression test,
  // 2026-10-23), and output never hides a bell. A new turn still shows the spinner: typing clears the dot first.
  if (b.bytes >= WORK_BYTES && !n.state) setNotice(id, 'working');
  clearTimeout(b.quiet); b.quiet = setTimeout(() => { if (noticeEntry(id).state === 'working') setNotice(id, null); }, QUIET_MS);
}
function noticeTyped(id) {   // you answered in the terminal, or started something new
  typedAt.set(id, Date.now());
  if (typeof convAsksDrop === 'function') convAsksDrop(id);   // a question of its own held in the conversation view is settled there (10i-conversation.js)
  const n = noticeEntry(id); if (n.state === 'unread' || (n.state === 'waiting' && !n.asks.size)) setNotice(id, null);
}
function noticeSeen(id) { noticeSettle(id); const n = NOTICE.get(id); if (n && n.state === 'unread') setNotice(id, null); }
function noticeWaiting(id, ask, why) {   // an Ask pop-up or a choice for this tab is on its way to you
  if (!id) return; const n = noticeEntry(id); if (ask !== undefined) n.asks.add(ask);
  const was = n.state; setNotice(id, 'waiting', why || n.why);
  if (was !== 'waiting') alertWaiting(id, why);
}
function noticeAnswered(ask) {
  NOTICE.forEach((n, id) => { if (n.asks.delete(ask) && !n.asks.size && n.state === 'waiting') setNotice(id, null); });
}
window.api.onAgentState((id, sig) => {   // the agent's own signal (main/notices.js)
  if (!agentState.sessions.some((s) => s.id === id) || !sig) return;
  if (sig.state === 'working') return setNotice(id, 'working');
  if (sig.state === 'waiting') return noticeWaiting(id, undefined, sig.message);
  if (sig.state !== 'finished') return;
  doneAt.set(id, Date.now());
  const n = noticeEntry(id); if (n.asks.size) return;   // still waiting on one of our pop-ups
  const rs = agentState.sessions.find((s) => s.id === id && s.restartForTools);   // ask_for_tool: you said yes, so it restarts with the new server
  if (rs) { rs.restartForTools = false; setNotice(id, null); status(`Restarting "${rs.title}" so it can use the server you switched on`); restartSession(rs); return; }
  clearTimeout((burst.get(id) || {}).quiet);
  if (looking(id)) return setNotice(id, null);
  setNotice(id, 'unread');
  playSound('finished');
  if (state.settings.notifyFinished && !document.hasFocus()) { const { s, who } = sessName(id); window.api.noticeShow({ toast: true, title: `${who} has finished`, body: sig.message || (s ? s.title : ''), sid: id }); }
});
function alertWaiting(id, why) {
  const { s, who } = sessName(id);
  playSound('waiting');
  window.api.noticeShow({ flash: true, toast: state.settings.notifyWaiting !== false && !document.hasFocus(), title: `${who} is waiting for you`, body: why || (s ? `"${s.title}"` : ''), sid: id });
}
window.api.onNoticeOpen((id) => { if (!agentState.sessions.some((s) => s.id === id)) return; state.drawer = 'agent'; showSession(id); });
window.addEventListener('focus', () => { if (state.drawer === 'agent' && agentState.active) noticeSeen(agentState.active); });

// ----- sounds: short tones made in code, each switched on or off in Settings > Notifications -----
const SOUNDS = {   // [frequency in Hz, start in s, length in s]
  finished: [[660, 0, 0.14], [880, 0.11, 0.22]],
  waiting: [[880, 0, 0.12], [880, 0.2, 0.12]],
  error: [[392, 0, 0.18], [262, 0.17, 0.3]]
};
const SOUND_KEY = { finished: 'soundFinished', waiting: 'soundWaiting', error: 'soundError' };
let audio = null;
function playSound(kind, always) {
  const st = state.settings; if (!SOUNDS[kind]) return false;
  if (!always && (st.soundOn === false || st[SOUND_KEY[kind]] === false)) return false;
  try {
    audio = audio || new AudioContext();
    // a regression test (2026-10-23): sounds played only while the app was in front. A paused sound engine (Windows or Chromium may
    // pause it in the background) is woken first and the tones are timed from then; if it still will not run, the reason
    // goes to the messages log (status bar) so it can be found.
    const go = () => {
      const t0 = audio.currentTime + 0.02;
      for (const [f, at, len] of SOUNDS[kind]) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
        o.connect(g); g.connect(audio.destination); o.start(t0 + at); o.stop(t0 + at + len + 0.05);
      }
    };
    if (audio.state === 'running') go();
    else audio.resume().then(go, () => {}).finally(() => { if (audio.state !== 'running') logMsg('hint', `The ${kind} sound could not play: the sound engine is ${audio.state} (app ${document.hasFocus() ? 'in front' : 'in the background'}, ${document.visibilityState})`); });
    return true;
  } catch { return false; }   // no sound device: nothing to do
}
