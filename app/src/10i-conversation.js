// ---------- the conversation view (feature area, agreed with the maintainer 2026-11-12; main/conv-read.js) ----------
// An agent tab shown as messages instead of the agent's own screen. The terminal stays the engine: the view only reads
// along with the agent's own record of the conversation (asked for every 2 seconds while it shows), so nothing about how
// tabs start, trust levels, notices or crews changes, and the Terminal side of the switch is always one press away.
// Kept to the minimum of working detail (the maintainer): what you said, what the agent said, and its steps folded into one line.
// Part 2 adds the message box: what you write there is pasted into the agent's terminal and sent with Enter, exactly as
// if you had typed it, and Stop presses Esc. Answering an agent's own questions from here is part 3: until then the box
// steps aside whenever the agent seems to be asking something, because an Enter there would pick the offered answer.
const CONV = { by: new Map(), timer: null };   // session id -> { conv, rev, items, cut, nodes, open, atEnd, top, draft, pending, box }
const CONV_EVERY = 2000;
const CONV_READS = { claude: true, codex: true, antigravity: true, opencode: true };   // the agents with a reader, by their profile's "resume.find" (OpenCode since stage 8f)
const CONV_VERBS = { read: 'read', edit: 'changed', search: 'searched', execute: 'ran', fetch: 'fetched' };
const convCan = (s) => { const a = AGENTS.find((x) => x.id === s.agentId); return !!(a && a.resume && CONV_READS[a.resume.find]); };
const convOn = (s) => !!s && s.view === 'conv' && convCan(s);
const convEntry = (id) => { if (!CONV.by.has(id)) CONV.by.set(id, { conv: '', rev: '', items: null, cut: false, nodes: new Map(), open: new Set(), atEnd: true, top: 0, watchedFrom: Date.now() }); return CONV.by.get(id); };   // watchedFrom: replies after it are new (convNewReply)
const convShown = (s) => { const v = document.getElementById('convView'); return v && Number(v.dataset.sid) === s.id ? v : null; };

// Changing sides puts the keys where you now are: in the terminal (a regression test 2026-11-12: sent there to answer a question,
// he had to click it first), or in the message box.
function convSwitch(s, id) {
  s.view = id; saveSessions(); convEntry(s.id).focused = id === 'conv'; renderDrawer();
  if (id === 'term') setTimeout(() => { if (agentState.active === s.id && s.term) { fitActive(); s.term.focus(); } }, 60);
}
// The switch above the tab's terminal: the same session two ways.
function convBar(s) {
  const bar = el('div', 'cvbar'), sw = el('span', 'cvswitch'), a = AGENTS.find((x) => x.id === s.agentId);
  sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'View');
  // two icons (stage 10b, the maintainer's note 2026-11-12): what each shows is in its hover tip
  const tips = { conv: `Conversation: reads along with ${a ? a.name : 'the agent'}'s own record. The agent still runs in its terminal.`, term: `Terminal: ${a ? a.name : 'the agent'}'s own screen` };
  for (const [id, label, ic] of [['conv', 'Conversation', 'message-square'], ['term', 'Terminal', 'square-terminal']]) {
    const b = el('button', 'cvsw'), on = (s.view === 'conv') === (id === 'conv'); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
    b.innerHTML = icon(ic, 16); b.title = tips[id]; b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!on) convSwitch(s, id); });
    sw.append(b);
  }
  bar.append(sw);
  if (s.trust) { const tr = el('span', 'cvtrust'); tr.append(el('span', 'tdot t-' + s.trust), trustName(s.trust)); tr.title = 'This tab\'s permissions'; bar.append(tr); }
  return bar;
}
function convView(s) {
  const v = el('div', 'cview'); v.id = 'convView'; v.dataset.sid = s.id; v.tabIndex = 0; v.setAttribute('aria-label', 'Conversation');
  const e = convEntry(s.id);
  // back after a while (two minutes unseen): what you last saw is kept, for "Where it stands" (stage 10b)
  if (e.seenAt && Date.now() - e.seenAt > 120000 && !e.away) e.away = { count: e.seenCount, at: e.seenAt };
  v.addEventListener('scroll', () => { e.atEnd = v.scrollHeight - v.scrollTop - v.clientHeight < 40; e.top = v.scrollTop; });
  convFill(v, s); setTimeout(convPoll, 0);
  return v;
}

// Agent text is markdown, drawn by the same maker as pages (checked by the kit's HTML safety group). Pictures from the
// web are not loaded: an agent's reply can repeat text from a web page, and a picture address can report back to its owner.
const convSafe = (t) => String(t).replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '[$1]($2)');
function convNode(e, it, who, label) {
  // its text's length is part of the key: a message still being written grows under the same number, and is drawn again
  // as it grows (a regression test 2026-11-14: Antigravity's closing summary stayed cut off where it was first read)
  const key = it.kind[0] + it.n + (label ? 'L' : '') + ':' + String(it.text || '').length, had = e.nodes.get(key); if (had) return [key, had];
  let n;
  if (it.kind === 'user') {
    n = el('div', 'cvmsg you'); n.append(el('div', 'cvtext', it.text));
    if (it.pictures) n.append(el('small', '', it.pictures === 1 ? 'With 1 picture' : `With ${it.pictures} pictures`));
  } else if (it.kind === 'agent') {
    n = el('div', 'cvmsg agent'); if (label) { const w = el('span', 'cvwho'); if (e.agentId) w.append(agentIcon(e.agentId)); w.append(el('span', 'cvname', who)); n.append(w); }
    const doc = el('div', 'doc cvdoc');
    try { doc.innerHTML = mdBlocks(convSafe(it.text), { pid: null, assetsUrl: '' }); doc.querySelectorAll('input').forEach((x) => { x.disabled = true; x.removeAttribute('data-ln'); }); highlightBlocks(doc); } catch { doc.textContent = it.text; }
    n.append(doc);
    if (REPLY_ACTIONS.length) {   // plugins' reply buttons (Voice's speaker), at the reply's top right
      const acts = el('div', 'cvacts');
      for (const r of REPLY_ACTIONS) { try { const b = r.make(Object.freeze({ text: String(it.text || ''), agent: who })); if (b instanceof HTMLElement) acts.append(b); } catch { /* the plugin's own problem */ } }
      if (acts.childElementCount) n.prepend(acts);
    }
  } else { n = el('div', 'cvnotice' + (it.what === 'problem' ? ' problem' : ''), it.text); }
  if (!state.settings.calm && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    n.classList.add('cvnew');
    n.addEventListener('animationend', () => n.classList.remove('cvnew'), { once: true });
  }
  e.nodes.set(key, n); return [key, n];
}
// A run of steps, folded into one line: "4 steps: read 2, changed 1, ran 1". Open shows each step in plain words.
function convSteps(e, tools) {
  const d = el('details', 'cvsteps'), first = tools[0].n, counts = {}; let running = 0, failed = 0;
  for (const t of tools) { const w = CONV_VERBS[t.verb] || 'other'; counts[w] = (counts[w] || 0) + 1; if (t.status === 'in_progress') running++; else if (t.status === 'failed') failed++; }
  const parts = Object.entries(counts).map(([w, n]) => `${w} ${n}`);
  if (failed) parts.push(`${failed} failed`);
  d.append(el('summary', '', `${tools.length} ${tools.length === 1 ? 'step' : 'steps'}${running ? ' so far' : ''}: ${parts.join(', ')}`));
  const ul = el('ul');
  for (const t of tools) { const li = el('li', t.status === 'failed' ? 'failed' : t.status === 'in_progress' ? 'running' : 'done', t.title + (t.status === 'failed' ? ' (failed)' : t.status === 'in_progress' ? ' (running)' : '')); ul.append(li); }
  d.append(ul); d.open = e.open.has(first);
  d.addEventListener('toggle', () => { if (d.open) e.open.add(first); else e.open.delete(first); });
  return d;
}
// "Where it stands" (stage 10b, agreed with the maintainer 2026-11-15): back after a while, what happened since you last looked and what
// it is doing now, from the record the view already reads (no tokens). Hidden with its ×; the next time away starts afresh.
function convWhereNow(s, e, items) {
  const fresh = items.slice(e.away.count), steps = fresh.filter((i) => i.kind === 'tool'), replies = fresh.filter((i) => i.kind === 'agent').length;
  const changed = steps.filter((i) => i.verb === 'edit').length, mins = Math.max(1, Math.round((Date.now() - e.away.at) / 60000));
  const n = NOTICE.get(s.id) || {}, box = el('div', 'cvback'), h = el('div', 'cvbackh'), x = el('button', 'ib');
  h.innerHTML = icon('history', 14); h.append(el('b', '', 'Where it stands'));
  x.type = 'button'; x.innerHTML = icon('x', 14); x.title = 'Hide'; x.setAttribute('aria-label', 'Hide'); x.addEventListener('click', (ev) => { ev.stopPropagation(); e.away = null; box.remove(); });
  h.append(x); box.append(h);
  const ul = el('ul');
  const bits = [replies ? `${replies} ${replies === 1 ? 'reply' : 'replies'}` : '', steps.length ? `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${changed ? ` (${changed} changed something)` : ''}` : ''].filter(Boolean);
  ul.append(el('li', '', `Since you looked, ${mins} ${mins === 1 ? 'minute' : 'minutes'} ago: ${bits.join(', ') || 'nothing new'}.`));
  ul.append(el('li', '', n.state === 'waiting' ? 'Now: waiting for you' + (n.why ? ': ' + n.why : '') + '.' : n.state === 'working' ? 'Now: working. Nothing waits for you.' : s.exited ? 'Now: the session has ended.' : 'Now: finished. Nothing waits for you.'));
  box.append(ul); return box;
}
// The line at the end: what the tab's own mark says (10e-notices.js). A question is answered in the terminal for now.
function convState(s) {
  const st = el('div', 'cvstate'); st.id = 'convState';
  const n = NOTICE.get(s.id), state_ = n && n.state;
  if (s.exited) st.append(el('span', '', 'This session has ended.'));
  else if (state_ === 'working') { const w = el('span', '', 'Working · '); w.append(crewClock(turnSince(s.id))); st.append(el('span', 'cvdot'), w); }
  else if (state_ === 'waiting') {
    st.classList.add('waiting'); st.append(el('span', '', 'Waiting for you' + (n.why ? ': ' + n.why : '')));   // the message box below offers its terminal
  }
  return st;
}
function convPaintState(id) {   // the tab's mark changed
  const s = agentState.sessions.find((x) => x.id === id), v = s && convShown(s), old = v && v.querySelector('#convState');
  if (old) { old.replaceWith(convState(s)); const e = convEntry(id); if (e.atEnd) v.scrollTop = v.scrollHeight; }
  if (v) convBoxPaint(s);
}

// ----- the agent's own questions, answered here (part 3; main/agent-asks.js) -----
// Claude Code hands the app each permission question the moment it asks, and shows the same question in its terminal.
// Whichever is answered first counts. The app is not told about an answer given in the terminal, so the card goes when
// keys are typed into that tab or the conversation moves on. The strip along its foot drains as the time to answer here
// runs out (the maintainer, 2026-11-12); after that the card greys and only the terminal can answer.
const CONV_ASKS = new Map();   // question id -> { id, pty, what, detail, note, at, until, expired, node }
const CONV_QUESTIONS = new Map();   // Claude Code AskUserQuestion: structured choices answered through PreToolUse.updatedInput
function convAskCard(s, a) {
  if (a.node) return a.node;
  const who = (AGENTS.find((x) => x.id === s.agentId) || {}).name || 'The agent';
  const c = el('div', 'cvask'); c.setAttribute('role', 'group'); c.setAttribute('aria-label', 'The agent is asking');
  const head = el('b', 'cvaskhead', `${who} ${a.what}`), btns = el('div', 'cvaskbtns');
  const mk = (label, cls, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); btns.append(b); return b; };
  const answer = (d) => { CONV_ASKS.delete(a.id); window.api.agentAskAnswer(a.id, d).catch(() => {}); convAskPaint(a.pty); };
  mk('Allow once', 'primary cvasklive', () => answer('allow')); mk('Don\'t allow', 'cvasklive', () => answer('deny'));
  mk('Answer in the terminal', '', () => convSwitch(s, 'term')).title = 'For its other answers, such as "always allow"';
  c.append(head);
  if (a.detail) c.append(el('pre', 'cvaskwhat', a.detail));
  if (a.note) c.append(el('small', '', a.note));
  const drain = el('div', 'cvdrain'), bar = el('i'); drain.append(bar); drain.title = 'Time left to answer here. After that, answer in its terminal.';
  c.append(btns, drain);
  // Derive progress from the deadline even when Windows disables CSS transitions.
  const all = Math.max(1, a.until - a.at);
  const progress = () => {
    if (a.expired || !CONV_ASKS.has(a.id)) return;
    const left = Math.max(0, a.until - Date.now());
    bar.style.width = (left / all * 100) + '%';
    if (left) setTimeout(progress, Math.min(left, 1000));
  };
  progress();
  a.node = c; if (a.expired) convAskExpire(a);
  return c;
}
function convAskExpire(a) {
  a.expired = true; if (!a.node) return;
  a.node.classList.add('expired'); a.node.querySelectorAll('.cvasklive').forEach((b) => { b.hidden = true; });
  const bar = a.node.querySelector('.cvdrain i'); bar.style.transition = 'none'; bar.style.width = '0%';
  if (!a.node.querySelector('.cvasklate')) a.node.querySelector('.cvaskbtns').before(el('span', 'cvasklate', 'Time expired. Answer in the terminal.'));
}
function convAskPaint(pty) { const s = agentState.sessions.find((x) => x.id === pty), v = s && convShown(s); if (v) { convFill(v, s); convBoxPaint(s); } }
// Settled somewhere else: keys went into that tab's terminal, or its conversation moved on. The app lets the question go
// without a decision (the hook that carried it then says nothing).
function convAsksDrop(pty) {
  let any = false;
  for (const a of [...CONV_ASKS.values()]) if (a.pty === pty) { CONV_ASKS.delete(a.id); if (!a.expired) window.api.agentAskAnswer(a.id, '').catch(() => {}); any = true; }
  if (any) convAskPaint(pty);
}
window.api.onAgentAsk((a) => {
  if (!a || !agentState.sessions.some((s) => s.id === a.pty)) return;
  for (const old of [...CONV_ASKS.values()]) if (old.pty === a.pty) CONV_ASKS.delete(old.id);
  CONV_ASKS.set(a.id, a); convEntry(a.pty).atEnd = true; convAskPaint(a.pty);
});
window.api.onAgentAskClosed((c) => {
  const a = c && CONV_ASKS.get(c.id); if (!a) return;
  if (c.why === 'expired') convAskExpire(a); else CONV_ASKS.delete(a.id);
  convAskPaint(a.pty);
});
function convQuestionCard(s, a) {
  if (a.node) return a.node;
  const who = (AGENTS.find((x) => x.id === s.agentId) || {}).name || 'Claude Code', c = el('div', 'cvask cvquestion');
  c.setAttribute('role', 'group'); c.setAttribute('aria-label', `${who} is asking a question`); c.append(el('b', 'cvaskhead', `${who} is asking`));
  const answers = [];
  (a.questions || []).forEach((q, qi) => {
    const f = el('fieldset', 'cvq'), legend = el('legend', 'cvqtitle', q.header ? `${q.header}: ${q.question}` : q.question); f.append(legend);
    if (a.answered) { f.append(el('div', 'cvqanswer', a.answers && a.answers[qi] || '')); c.append(f); return; }
    const options = el('div', 'cvqoptions'), type = q.multiSelect ? 'checkbox' : 'radio', name = `cvq-${a.id}-${qi}`;
    (q.options || []).forEach((o, oi) => {
      const label = el('label', 'cvqoption'), input = el('input'); input.type = type; input.name = name; input.value = o.label; input.id = `${name}-${oi}`;
      label.append(input, el('span', '', o.label)); if (o.description) label.append(el('small', '', o.description)); options.append(label);
    });
    const other = el('label', 'cvqotherlabel'); other.append(el('span', '', 'Other answer (optional)'));
    const text = el('input', 'cvqother'); text.type = 'text'; text.autocomplete = 'off'; text.maxLength = 1000; text.placeholder = 'Write your own answer'; other.append(text);
    f.append(options, other); c.append(f);
    answers.push(() => {
      const chosen = [...options.querySelectorAll('input:checked')].map((x) => x.value), custom = text.value.trim();
      return custom ? (q.multiSelect && chosen.length ? [...chosen, custom] : custom) : q.multiSelect ? chosen : chosen[0] || '';
    });
  });
  if (a.answered) c.append(el('span', 'cvqsent', 'Answer sent to Claude Code.'));
  else if (a.terminal) c.append(el('span', 'cvqsent', 'Continue the question in the terminal.'));
  else if (a.expired) c.append(el('span', 'cvqsent', 'This question timed out. Continue it in the terminal.'));
  else {
    const btns = el('div', 'cvaskbtns'), send = el('button', 'primary', a.sending ? 'Sending…' : 'Send answer'), terminal = el('button', '', 'Answer in the terminal'); send.type = terminal.type = 'button'; send.disabled = !!a.sending;
    const values = () => answers.map((fn) => fn());
    const refresh = () => { send.disabled = !!a.sending || values().some((v) => Array.isArray(v) ? !v.length : !String(v).trim()); };
    c.querySelectorAll('.cvq input').forEach((x) => x.addEventListener('input', refresh));
    send.disabled = true; send.addEventListener('click', () => {
      const picked = values(); if (a.sending || picked.some((v) => Array.isArray(v) ? !v.length : !String(v).trim())) return;
      a.sending = true; send.disabled = true; send.textContent = 'Sending…';
      window.api.agentQuestionAnswer(a.id, picked).then((ok) => { if (!ok) { a.sending = false; send.disabled = false; send.textContent = 'Send answer'; } }).catch(() => { a.sending = false; send.disabled = false; send.textContent = 'Send answer'; });
    });
    terminal.addEventListener('click', () => { a.terminal = true; a.node = null; convQuestionPaint(a.pty); window.api.agentQuestionTerminal(a.id).catch(() => {}); convSwitch(s, 'term'); });
    btns.append(send, terminal); c.append(btns);
  }
  a.node = c; return c;
}
function convQuestionPaint(pty) { const s = agentState.sessions.find((x) => x.id === pty), v = s && convShown(s); if (v) { convFill(v, s); convBoxPaint(s); } }
window.api.onAgentQuestion((a) => {
  if (!a || !agentState.sessions.some((s) => s.id === a.pty)) return;
  for (const old of [...CONV_QUESTIONS.values()]) if (old.pty === a.pty) CONV_QUESTIONS.delete(old.id);
  CONV_QUESTIONS.set(a.id, a); convEntry(a.pty).atEnd = true; convQuestionPaint(a.pty);
});
window.api.onAgentQuestionClosed((c) => {
  const a = c && CONV_QUESTIONS.get(c.id); if (!a) return;
  if (c.why === 'answered') { a.answered = true; a.answers = c.answers || a.answers || []; }
  else if (c.why === 'terminal') a.terminal = true;
  else if (c.why === 'expired') a.expired = true;
  else CONV_QUESTIONS.delete(a.id);
  a.node = null; convQuestionPaint(a.pty);
});

// ----- the message box -----
// Is the agent asking something in its terminal? Its own "waiting" signal, or a list of numbered answers with one marked,
// or a yes/no question, on the terminal's screen now. Not proof, only caution: while it looks so, the box sends nothing.
const CONV_MENU = /^\s*[❯›▶>→]\s*\d+[.)]\s+\S/m, CONV_YN = /[([](?:y\/n|Y\/n|y\/N|yes\/no)[)\]]/, CONV_LATE = 60000;
// Also held back: the agent's program is not running in the tab at all. A tab is a command prompt with the agent started
// in it, so an agent that stopped (an error at the start, or you left it) leaves the bare prompt as the screen's last
// line, and a message sent now would be run as a command (a regression test 2026-11-12: Codex ended with an error and the view
// showed nothing of it). Answers 'asking', 'gone' or ''.
const CONV_PROMPT = /^(PS )?[A-Za-z]:\\[^<>|"]*>\s*$/;
const convScreen = (s) => (s.term && s.term.screenLines ? s.term.screenLines() : []);
function convHeld(s) {
  const n = NOTICE.get(s.id); if (n && n.state === 'waiting') return 'asking';
  const lines = convScreen(s), text = lines.join('\n'), last = [...lines].reverse().find((l) => l.trim()) || '';
  if (CONV_PROMPT.test(last)) return 'gone';
  if (CONV_NEWS.test(text)) return 'news';
  return CONV_MENU.test(text) || CONV_YN.test(text) || (CONV_PICK.test(text) && CONV_PICKHINT.test(text)) ? 'asking' : '';
}
// An unnumbered list to pick from, as the agents' first-run screens use (checked on fresh installs, 2026-11-17, a regression test:
// Claude Code's "Choose the text style" picker, Antigravity's "Do you trust the contents of this project?"): a line marked
// with an arrow, and a hint about moving or confirming. The marker alone is not enough: Claude Code's own input line starts with one.
const CONV_PICK = /^\s*[❯›▶>→]\s*[✔✓]?\s*[A-Za-z(]/m, CONV_PICKHINT = /(enter to (confirm|select|continue)|press enter|↑\/↓|↑↓|navigate|esc to (cancel|exit|go back))/i;
// An agent's set-up before its first conversation (signing in, trusting the folder, a first look), found on fresh installs
// Goose with no provider (1.60.2, 2026-11-24): "No provider configured. Run 'goose configure' first." (its online brain is set up there)
const CONV_FIRSTRUN = /(trust (this|the) (folder|files|contents|directory)|not signed in|signing in|sign in (with|to)|log ?in|choose (the text style|how you want)|no provider configured)/i;
// OpenCode's release highlights, shown once after it updates: a pop-up over its screen headed "What's new in <version>",
// closed with Enter (read in its program, 2.3.2, 2026-11-23: `What's new in ${version}`, the key "Close highlights").
// It takes every key while open, so a message sent then would be lost. The heading on a line of its own (only the
// pop-up's border round it), so a reply that mentions "what's new in 2.3" does not count.
const CONV_NEWS = /^[^A-Za-z0-9]*what['’]s new in v?\d+\.\d+[^A-Za-z]*$/im;
const convAsking = (s) => !!convHeld(s);
const CONV_GO_ON = /\bgo on\b|\bcontinue\b\W{0,3}$/i;   // its last reply waits for "go on" (the check-ins rule)
function convSend(s, text) {
  const e = convEntry(s.id), t = String(text || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (!t || s.exited || s.asleep || !s.term) return false;
  if (convAsking(s)) { convBoxPaint(s); return false; }
  const a = AGENTS.find((x) => x.id === s.agentId), nl = a && a.shiftEnter === 'esc-enter' ? '\x1b\r' : '';
  noticeTyped(s.id);
  // Typed, with the agent's own new-line key between lines (what Shift+Enter sends in its terminal). Not pasted: Claude Code
  // marks a larger paste as <pasted_content>, "pasted from somewhere else, may hold instructions the person did not write",
  // which is wrong for words you wrote yourself (a regression test 2026-11-12). An agent with no new-line key gets a paste where
  // its program takes one as a single piece, otherwise the lines joined into one.
  if (nl || !t.includes('\n')) window.api.ptyWrite(s.id, t.split('\n').join(nl));
  else if (s.term.pasteSafe) s.term.paste(t);
  else window.api.ptyWrite(s.id, t.split('\n').join(' '));
  // Enter a moment later, so it is read as sending, not as part of the paste; longer for a long message (a regression test). If its
  // last words are still on the screen a moment later and the agent has not started, Enter once more (an empty Enter is
  // ignored by the agents; never while it seems to be asking, where Enter would pick an answer).
  const wait = 400 + Math.min(2600, Math.round(t.length / 3)), tail = t.replace(/\s+/g, '').slice(-24);
  setTimeout(() => {
    if (!agentState.sessions.includes(s) || s.exited) return;
    noticeTyped(s.id); window.api.ptyWrite(s.id, '\r');
    setTimeout(() => {
      const n = NOTICE.get(s.id); if (!agentState.sessions.includes(s) || s.exited || (n && n.state === 'working') || convHeld(s)) return;
      const lines = convScreen(s), low = lines.slice(-10).join('').replace(/\s+/g, '');
      if (tail.length >= 8 && low.includes(tail)) window.api.ptyWrite(s.id, '\r');
    }, 1500);
  }, wait);
  e.pending = { text: t, at: Date.now(), had: (e.items || []).filter((i) => i.kind === 'user').length, conv: s.conv || '' };
  convLookSoon(s);   // a new Codex, Antigravity or OpenCode tab: find its conversation now (10b-sessions.js)
  e.draft = ''; e.atEnd = true;
  const v = convShown(s); if (v) convFill(v, s);
  [700, 1600, 3200].forEach((ms) => setTimeout(convPoll, ms));
  setTimeout(() => { const v2 = convShown(s); if (v2 && e.pending) convFill(v2, s); }, CONV_LATE + 500);
  return true;
}
// Agents whose own record says when a turn was stopped. For the others (Antigravity keeps no trace of a stop: a regression test
// 2026-11-12) the view writes "Stopped by you" itself when Stop is pressed here, so every conversation reads the same.
// An Esc typed in the terminal itself is not seen for those agents.
const CONV_STOP_RECORDED = { claude: true, codex: true, opencode: true };   // their records say "stopped" themselves (OpenCode: an idle row, "interrupted")
// What such an agent prints in its terminal when it is stopped, so an Esc typed there shows too (Antigravity: the maintainer, 2026-11-12)
const CONV_STOP_SCREEN = { antigravity: /Interrupted\s*·\s*What should/ };
function convStopSeen(s, e) {   // its screen says it stopped, after a message of yours that got no reply: write it once
  const a = AGENTS.find((x) => x.id === s.agentId), find = a && a.resume ? a.resume.find : '', items = e.items || [];
  if (CONV_STOP_RECORDED[find] || !CONV_STOP_SCREEN[find] || !items.length || items[items.length - 1].kind !== 'user') return;
  if ((e.stops || []).includes(items.length) || !CONV_STOP_SCREEN[find].test(convScreen(s).join('\n'))) return;
  (e.stops || (e.stops = [])).push(items.length);
  const v = convShown(s); if (v) convFill(v, s);
}
function convStop(s) {
  if (s.exited || s.asleep) return;
  noticeTyped(s.id); window.api.ptyWrite(s.id, '\x1b');   // Esc: what Claude Code, Codex and Antigravity read as "stop"
  const a = AGENTS.find((x) => x.id === s.agentId), find = a && a.resume ? a.resume.find : '';
  if (!CONV_STOP_RECORDED[find]) { const e = convEntry(s.id); if ((e.stops || []).includes((e.items || []).length)) return; (e.stops || (e.stops = [])).push((e.items || []).length); const v = convShown(s); if (v) convFill(v, s); }
}
// One box per tab, kept while the tab lives, so a half-written message survives switching tabs and redraws.
function convBox(s) {
  const e = convEntry(s.id); if (e.box) { convBoxPaint(s); if (e.focused) setTimeout(() => e.box.querySelector('textarea').focus(), 0); return e.box; }
  const a = AGENTS.find((x) => x.id === s.agentId), who = a ? a.name : 'the agent';
  const box = el('div', 'cvbox'), ta = el('textarea'), stop = el('button', 'cvstop', 'Stop'), go = el('button', 'primary', 'Send'), note = el('div', 'cvasks');
  ta.rows = 1; ta.setAttribute('aria-label', 'Message ' + who); ta.placeholder = `Message ${who}…  (Shift+Enter for a new line)`; ta.value = e.draft || ''; ta.spellcheck = true;
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight + 2) + 'px'; };
  const send = () => { if (convSend(s, ta.value)) { ta.value = ''; grow(); } convBoxPaint(s); ta.focus(); };
  ta.addEventListener('input', () => { e.draft = ta.value; grow(); convBoxPaint(s); });
  ta.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.isComposing) { ev.preventDefault(); send(); } });
  ta.addEventListener('focus', () => { e.focused = true; }); ta.addEventListener('blur', () => { if (ta.isConnected) e.focused = false; });
  stop.type = 'button'; stop.title = 'Stop what it is doing (presses Esc in its terminal)'; stop.addEventListener('click', (ev) => { ev.stopPropagation(); convStop(s); });
  go.type = 'button'; go.addEventListener('click', (ev) => { ev.stopPropagation(); send(); });
  const term = el('button', '', 'Answer in the terminal'); term.type = 'button'; term.addEventListener('click', (ev) => { ev.stopPropagation(); convSwitch(s, 'term'); });
  note.append(el('span', 'cvwhy', ''), term);
  // "Go on" (a regression test): at a check-in the agent stops and waits for "go on" (the rules file's Check-ins line), so a
  // long job meant typing it over and over. Offered when its last reply asks for it and the box is empty.
  const goOn = el('button', 'cvgoon', 'Go on'); goOn.type = 'button'; goOn.title = 'Tell it to carry on';
  goOn.addEventListener('click', (ev) => { ev.stopPropagation(); if (convSend(s, 'Go on')) convBoxPaint(s); });
  const row = el('div', 'cvrow'); row.append(ta, stop, go); box.append(note, goOn, row);
  e.box = box; e.boxSend = send; e.boxGrow = grow; convBoxPaint(s); setTimeout(grow, 0);
  for (const c of MSG_CONTROLS) convMount(s, c);
  return box;
}
// ----- the "message-box" and "reply" doorways (feature area: Voice's microphone and speaker) -----
// d.messageBox.add({ id, make(box) }): a control beside Send in every tab's message box. box: { textarea, insert(text) (at the
// cursor, as typed), send(text) (as Send does; false while the agent is asking something), line(text) (a line above the box;
// '' hides it), agent (its name), tab (the session id) }.
// d.replies.add({ id, make(reply) }): a small button on every reply; reply: { text (its markdown), agent }.
// d.replies.onNew(fn): fn({ text, agent, tab }) once for each new finished reply in the conversation on screen.
const MSG_CONTROLS = [], REPLY_ACTIONS = [], REPLY_NEW = [];
function convMount(s, c) {
  const e = convEntry(s.id), box = e.box; if (!box || box.querySelector(`[data-ctl="${CSS.escape(c.key)}"]`)) return;
  const ta = box.querySelector('textarea'), a = AGENTS.find((x) => x.id === s.agentId), line = el('div', 'cvline'); line.hidden = true; line.dataset.ctl = c.key + ':line';
  const api = Object.freeze({ textarea: ta, agent: a ? a.name : 'the agent', tab: s.id,
    insert: (text) => { const t = String(text || '').trim(); if (!t) return; const at = ta.selectionStart ?? ta.value.length, before = ta.value.slice(0, at), after = ta.value.slice(ta.selectionEnd ?? at);
      const pre = before && !/\s$/.test(before) ? ' ' : '', post = after && !/^\s/.test(after) ? ' ' : ''; ta.value = before + pre + t + post + after; const end = (before + pre + t + post).length; ta.setSelectionRange(end, end);
      e.draft = ta.value; if (e.boxGrow) e.boxGrow(); convBoxPaint(s); },
    send: (text) => { const ok = convSend(s, text); convBoxPaint(s); return ok; },
    line: (text) => { line.textContent = String(text || ''); line.hidden = !text; } });
  let node = null; try { node = c.make(api); } catch (err) { console.warn(`${c.pid}: its message box control failed: ${err.message}`); }
  if (!(node instanceof HTMLElement)) return;
  node.dataset.ctl = c.key; box.insertBefore(line, box.querySelector('.cvrow')); box.querySelector('.cvrow').insertBefore(node, box.querySelector('.cvstop'));
}
const convRedraw = () => { for (const e of CONV.by.values()) e.nodes.clear(); const s = agentState.sessions.find((x) => x.id === agentState.active), v = s && convShown(s); if (v) convFill(v, s); };
DOORWAYS['message-box'] = { prop: 'messageBox', live: true,
  off: (pid) => { for (let i = MSG_CONTROLS.length - 1; i >= 0; i--) if (MSG_CONTROLS[i].pid === pid) { const k = MSG_CONTROLS[i].key; document.querySelectorAll(`[data-ctl^="${CSS.escape(k)}"]`).forEach((n) => n.remove()); for (const e of CONV.by.values()) if (e.box) e.box.querySelectorAll(`[data-ctl^="${CSS.escape(k)}"]`).forEach((n) => n.remove()); MSG_CONTROLS.splice(i, 1); } },
  make: (pid) => Object.freeze({ add(c) {
    if (!c || typeof c.id !== 'string' || typeof c.make !== 'function') throw new Error('a message box control needs an id and a make function');
    const ctl = { pid, key: pid + '.' + c.id, make: c.make }; MSG_CONTROLS.push(ctl); pluginAdded(pid, 'message-box', c.id);
    for (const s of agentState.sessions) convMount(s, ctl);
  } }) };
DOORWAYS.reply = { prop: 'replies', live: true,
  off: (pid) => { for (const L of [REPLY_ACTIONS, REPLY_NEW]) for (let i = L.length - 1; i >= 0; i--) if (L[i].pid === pid) L.splice(i, 1); convRedraw(); },
  make: (pid) => Object.freeze({
    add(c) { if (!c || typeof c.id !== 'string' || typeof c.make !== 'function') throw new Error('a reply button needs an id and a make function'); REPLY_ACTIONS.push({ pid, id: c.id, make: c.make }); pluginAdded(pid, 'reply', c.id); convRedraw(); },
    onNew(fn) { if (typeof fn === 'function') REPLY_NEW.push({ pid, fn }); }
  }) };
// After a fresh read: the newest reply, once the agent has finished its turn, is told to onNew listeners once. A reply from
// before the app started watching this tab is never told, so opening a tab never reads out its old replies; one written
// since is, even when it is the first thing read (a new tab's first reply). Records without times fall back to "the
// first read only notes where it stands".
function convNewReply(s, e) {
  const items = e.items || [], last = [...items].reverse().find((i) => i.kind === 'agent'); if (!last) return;
  const key = (s.conv || '') + ':' + last.n + ':' + String(last.text || '').length, n = NOTICE.get(s.id);
  if (!e.watchedFrom) e.watchedFrom = Date.now();
  if (e.toldReply === undefined && !(last.at && last.at > e.watchedFrom)) { e.toldReply = key; return; }
  if (key === e.toldReply || (n && n.state === 'working')) return;
  e.toldReply = key;
  const a = AGENTS.find((x) => x.id === s.agentId);
  for (const l of REPLY_NEW) { try { l.fn({ text: String(last.text || ''), agent: a ? a.name : 'the agent', tab: s.id }); } catch { /* the plugin's own problem */ } }
}
function convBoxPaint(s) {   // what the box offers now: Stop only while it works; nothing is sent while it seems to be asking
  const e = convEntry(s.id), box = e.box; if (!box) return;
  const n = NOTICE.get(s.id), working = !!n && n.state === 'working', held = s.exited ? '' : convHeld(s), asking = !!held, ta = box.querySelector('textarea');
  const a = AGENTS.find((x) => x.id === s.agentId), who = a ? a.name : 'The agent';
  box.querySelector('.cvasks').hidden = !asking;
  const card = [...CONV_ASKS.values()].some((q) => q.pty === s.id && !q.expired) || [...CONV_QUESTIONS.values()].some((q) => q.pty === s.id && !q.answered);
  box.querySelector('.cvwhy').textContent = held === 'gone' ? `${who} is not running in this tab: its terminal shows a command prompt. Look there for why.` : held === 'news' ? `${who} is showing what's new after an update. Press Enter in its terminal to close it. Your message waits here.` : card ? 'Answer the question above first. Your message waits here.' : `${who} seems to be asking something. Your message waits here.`;
  box.querySelector('.cvasks button').textContent = held === 'gone' ? 'Open the terminal' : 'Answer in the terminal';
  box.querySelector('.cvasks button').hidden = card && held !== 'gone';   // the card above has that button already
  box.querySelector('.cvstop').hidden = !working || s.exited;
  const items = e.items || [], last = items[items.length - 1];
  box.querySelector('.cvgoon').hidden = working || asking || !!s.exited || !!e.pending || !!ta.value.trim() || !last || last.kind !== 'agent' || !CONV_GO_ON.test(String(last.text || '').slice(-400));
  box.querySelector('.primary').disabled = asking || s.exited || !ta.value.trim();
  ta.disabled = !!s.exited; if (s.exited) ta.placeholder = 'This session has ended.';
}
function convFill(v, s) {
  const e = convEntry(s.id), a = AGENTS.find((x) => x.id === s.agentId), who = a ? a.name : 'Agent', items = e.items || []; e.agentId = s.agentId;
  const atEnd = e.atEnd, top = e.top, used = new Set();
  v.textContent = '';
  if (!state.settings.convIntroDone && typeof convIntro === 'function') v.append(convIntro());   // the first-time set-up (10j-handover.js)
  // after a hand over: the conversation before this one, then the quiet line (10j-handover.js)
  const f = typeof hoLine === 'function' ? s.handedFrom : null;
  if (f && Array.isArray(f.items)) {
    let last = '';
    const old = f.items.filter((x, k) => !hoSkip(f.items, k)).map((i) => ({ ...i, n: 'o' + i.n }));
    for (let i = 0; i < old.length;) {
      const it = old[i];
      if (it.kind === 'tool') { let j = i; while (j < old.length && old[j].kind === 'tool') j++; v.append(convSteps(e, old.slice(i, j))); i = j; last = 'tool'; continue; }
      const [key, node] = convNode(e, it, who, last !== 'agent'); used.add(key); v.append(node); last = it.kind; i++;
    }
    v.append(hoLine(s));
  }
  if (!items.length && !f) {
    const m = el('div', 'cvempty'); m.append(el('b', '', 'Nothing to show yet'), el('span', '', s.conv ? 'Messages appear here once the conversation has started.' : `${who} has not started a conversation in this tab yet.`), el('span', '', 'Write your first message below.'));
    v.append(m);
    // Until there are messages, and only when the agent has stopped running (a start-up error), the terminal's last lines
    // show here too. Not while it runs: that is its own start-up screen, which looked like a mistake here (a regression test 2026-11-12).
    const held = convHeld(s), screen = convScreen(s), ownQuestion = [...CONV_ASKS.values()].some((q) => q.pty === s.id && !q.expired) || [...CONV_QUESTIONS.values()].some((q) => q.pty === s.id && !q.answered);
    const firstRun = !s.exited && !ownQuestion && (held === 'news' || CONV_FIRSTRUN.test(screen.join('\n')));
    const said = held === 'gone' || firstRun ? screen.map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-12) : [];
    if (firstRun) {   // its set-up waits in the terminal: say so plainly, show it, and offer the terminal (a regression test)
      const card = el('div', 'cvfirst'), go = el('button', 'primary', 'Answer in the terminal'); go.type = 'button'; go.addEventListener('click', () => convSwitch(s, 'term'));
      const why = held === 'news' ? `${who} updated and shows what's new, once, in its terminal. Press Enter there to close it, then come back here.` : 'Its first-time set-up (signing in, trusting this folder or a first choice) only shows in the terminal. Once it is done, come back here: your messages will work.';
      card.append(el('b', '', `${who} needs you in its terminal first`), el('span', '', why), el('pre', '', said.join('\n')), go);
      v.replaceChildren(...[...v.children].filter((x) => !x.classList.contains('cvempty')), card);
    } else if (!s.exited && held === 'asking' && !ownQuestion) {
      const lines = screen.map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-18), card = el('div', 'cvfirst cvterminalask');
      const go = el('button', 'primary', 'Answer in the terminal'); go.type = 'button'; go.addEventListener('click', () => convSwitch(s, 'term'));
      card.append(el('b', '', `${who} is asking in its terminal`), el('span', '', 'This question needs an answer in the terminal. The message box is paused until you answer.'), el('pre', '', lines.join('\n')), go); v.append(card);
    } else if (said.length) { const pk = el('div', 'cvpeek'); pk.append(el('small', '', 'The terminal says:'), el('pre', '', said.join('\n'))); v.append(pk); }
  } else {
    if (e.away && items.length > e.away.count) v.append(convWhereNow(s, e, items));
    if (e.cut) v.append(el('div', 'cvnotice', 'Earlier messages are not shown here. The terminal keeps the full history.'));
    let last = '';
    const stopsAt = (k) => (e.stops || []).filter((x) => x === k).forEach(() => { v.append(el('div', 'cvnotice', 'Stopped by you')); last = 'notice'; });   // written by the view (convStop)
    for (let i = 0; i < items.length;) {
      stopsAt(i);
      const it = items[i];
      if (typeof hoSkip === 'function' && hoSkip(items, i)) { i++; continue; }   // the app's own hand over messages, and the "Ready" after one, are for agents (10j-handover.js)
      if (it.kind === 'tool') { let j = i; while (j < items.length && items[j].kind === 'tool' && !(j > i && (e.stops || []).includes(j))) j++; v.append(convSteps(e, items.slice(i, j))); i = j; last = 'tool'; continue; }   // a stop splits a run of steps
      const [key, node] = convNode(e, it, who, last !== 'agent'); used.add(key); v.append(node); last = it.kind; i++;
    }
    (e.stops || []).filter((x) => x >= items.length).forEach(() => v.append(el('div', 'cvnotice', 'Stopped by you')));
    const held = s.exited ? '' : convHeld(s), ownQuestion = [...CONV_ASKS.values()].some((q) => q.pty === s.id && !q.expired) || [...CONV_QUESTIONS.values()].some((q) => q.pty === s.id && !q.answered);
    if (held === 'asking' && !ownQuestion) {
      const lines = convScreen(s).map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-18), card = el('div', 'cvfirst cvterminalask');
      const go = el('button', 'primary', 'Answer in the terminal'); go.type = 'button'; go.addEventListener('click', () => convSwitch(s, 'term'));
      card.append(el('b', '', `${who} is asking in its terminal`), el('span', '', 'This question needs an answer in the terminal. The message box is paused until you answer.'), el('pre', '', lines.join('\n')), go); v.append(card);
    }
  }
  for (const k of [...e.nodes.keys()]) if (!used.has(k)) e.nodes.delete(k);
  // what you just sent, until the agent's record shows it (an agent that is busy takes it when its turn ends)
  if (e.pending && (items.filter((i) => i.kind === 'user').length > e.pending.had || e.pending.conv !== (s.conv || ''))) e.pending = null;
  if (e.pending) {
    const late = Date.now() - e.pending.at > CONV_LATE, m = el('div', 'cvmsg you pending'); const sm = el('small', late ? '' : 'cvsent' + (Date.now() - e.pending.at < 1500 ? ' pop' : '')); if (late) sm.textContent = 'Not in the agent\'s record yet. Check the terminal.'; else { sm.innerHTML = icon('check', 13); sm.append('Sent'); }
    m.append(el('div', 'cvtext', e.pending.text), sm);
    v.append(m);
  }
  for (const a of CONV_ASKS.values()) if (a.pty === s.id) v.append(convAskCard(s, a));   // its own question, with buttons
  for (const q of CONV_QUESTIONS.values()) if (q.pty === s.id) v.append(convQuestionCard(s, q));
  if (document.hasFocus() && state.drawer === 'agent') { e.seenCount = items.length; e.seenAt = Date.now(); }
  v.append(convState(s));
  const place = () => { v.scrollTop = atEnd ? v.scrollHeight : top; };
  place(); requestAnimationFrame(place);   // again once it is on screen: a view just made has no height yet
}
async function convPoll() {
  const S = agentState, s = S.sessions.find((x) => x.id === S.active);
  if (state.drawer !== 'agent' || !convOn(s) || !convShown(s)) return;
  convBoxPaint(s);   // the terminal's screen may have changed: asking, or no longer
  const e = convEntry(s.id);
  if (!(e.items || []).length) { const v0 = convShown(s); if (v0) convFill(v0, s); }   // nothing yet: keep its look at the terminal fresh
  if (!s.conv) return;
  const other = e.conv !== s.conv;
  if (other) { e.conv = s.conv; e.rev = ''; e.items = null; e.cut = false; e.nodes.clear(); e.open.clear(); e.atEnd = true; e.stops = []; }   // a new conversation in the same tab
  let r; try { r = await window.api.convRead({ agentId: s.agentId, conv: s.conv, have: e.rev }); } catch { return; }   // a failed look keeps what is shown
  if (r && r.same) { convStopSeen(s, e); if (REPLY_NEW.length) convNewReply(s, e); return; }   // nothing new to read, but the turn may have just ended
  if (!r) { if (!other) return; }   // no record (yet): what is shown stays, unless it belonged to another conversation
  else {
    e.rev = r.rev; e.items = r.items || []; e.cut = !!r.cut;
    // the conversation moved on and no step is still waiting to run: a question held here was answered in the terminal
    const newest = Math.max(0, ...[...CONV_ASKS.values()].filter((q) => q.pty === s.id).map((q) => q.at));
    if (newest && Date.now() - newest > 4000 && !e.items.some((i) => i.kind === 'tool' && i.status === 'in_progress')) convAsksDrop(s.id);
  }
  const v = convShown(s); if (v) convFill(v, s);
  convStopSeen(s, e);
  if (REPLY_NEW.length) convNewReply(s, e);
}
CONV.timer = setInterval(convPoll, CONV_EVERY);
