// Agent notices (feature area, agreed with the maintainer 2026-10-23; design in design notes.md, "Core safety set"). The app learns
// an agent's state from what it already knows (Ask pop-ups, choices: the screen handles those) and from the agents' own
// signals: Claude Code's hooks, Codex's notify command and an OpenCode plugin all run mcp/doughnut-notify.ps1, which posts
// the agent's message here (POST /notify on the app's own loopback server, main/mcp-server.js). Antigravity has no such
// signal that we know of, so its tab only shows "working" from terminal activity.
// The screen decides what to show and sound; this part flashes the taskbar and shows Windows notifications for it.
const { app, ipcMain, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { agentDir, toWin, writeText } = require('./util');

const NOTIFY_PS1 = () => path.join(S.APP, 'mcp', 'doughnut-notify.ps1').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
// How an agent's hook starts the script: no shell in between (Claude Code's "args" form, Codex's notify list), so paths with
// spaces need no quoting. -ExecutionPolicy Bypass lets Windows run our own small script.
const notifyCommand = (agent) => ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', NOTIFY_PS1(), agent];

// Claude Code's notification types that mean "waiting for you" (code.claude.com/docs/en/hooks, checked 2026-10-23)
const CLAUDE_WAIT = ['permission_prompt', 'agent_needs_input', 'elicitation_dialog', 'elicitation_url_dialog'];
const short = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 160);
// What an agent's message means: { state: 'working' | 'waiting' | 'finished', message } or null (not one we show).
function readSignal(agent, payload) {
  const raw = String(payload || '').trim();
  if (agent === 'opencode') return /^session\.(idle|execution\.(succeeded|failed|interrupted|cancelled|aborted))$/.test(raw) ? { state: 'finished', message: '' } : /^(permission\.asked|form\.created)$/.test(raw) ? { state: 'waiting', message: '' } : /^(permission\.replied|form\.(replied|cancelled))$/.test(raw) ? { state: 'working', message: '' } : null;   // our plugin sends the event's name
  // form.created: OpenCode 2's own questions (its "question" tool shows a list to pick from in the terminal). Found in its
  // program on 2026-11-17 after a regression test: a reply typed in the conversation view went in as Enter, which picked the
  // highlighted answer, because the app did not know OpenCode was asking (it had listened for a guessed "question.asked").
  if (agent === 'antigravity-status') return raw === 'waiting' ? { state: 'waiting', message: '' } : raw === 'finished' ? { state: 'finished', message: '' } : null;   // from its status line (main/usage.js)
  let j = {}; try { j = JSON.parse(raw || '{}') || {}; } catch { return null; }
  if (agent === 'claude') {
    if (j.hook_event_name === 'Stop') return { state: 'finished', message: short(j.last_assistant_message) };
    if (j.hook_event_name === 'UserPromptSubmit') return { state: 'working', message: '' };
    if (j.hook_event_name === 'Notification' && CLAUDE_WAIT.includes(j.notification_type)) return { state: 'waiting', message: short(j.message) };
    return null;
  }
  if (agent === 'codex') return j.type === 'agent-turn-complete' ? { state: 'finished', message: short(j['last-assistant-message']) } : null;
  return null;
}
function fromAgent(body, pty) {
  if (!pty) return false;   // an agent outside the app, or a tab already closed
  const sig = readSignal(String(body.agent || ''), body.payload);
  if (sig && sig.state === 'finished') { lastFinished.set(pty, Date.now()); clearTimeout(oscWait.get(pty)); oscWait.delete(pty); }
  if (sig) { toWin('agent-state', pty, sig); require('./crews').stateOf(pty, sig); }
  return !!sig;
}

// Claude Code: its hooks, kept with the app's other Claude Code settings in Agent files/.claude/settings.local.json. Only our
// own entries are added or replaced; anything else there is left as it is. Outside the app the scripts find no session
// and do nothing. SessionStart/compact re-injects a short continuation reminder after Claude compacts its context.
function claudeHooks(j) {
  const ours = (h) => /doughnut-(?:notify|continue)\.ps1/.test(JSON.stringify(h || {}));
  const [command, ...args] = notifyCommand('claude'), entry = { hooks: [{ type: 'command', command, args, timeout: 10 }] };
  const hooks = j.hooks && typeof j.hooks === 'object' ? j.hooks : {}, next = { ...hooks };
  for (const ev of ['Stop', 'Notification', 'UserPromptSubmit']) next[ev] = [...(Array.isArray(hooks[ev]) ? hooks[ev].filter((g) => !ours(g)) : []), entry];
  const continueCommand = path.join(S.APP, 'mcp', 'doughnut-continue.ps1').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  const continueEntry = { matcher: 'compact', hooks: [{ type: 'command', command: continueCommand, timeout: 10 }] };
  next.SessionStart = [...(Array.isArray(hooks.SessionStart) ? hooks.SessionStart.filter((g) => !ours(g)) : []), continueEntry];
  // its permission questions, so the conversation view can put them with buttons; this one waits for the person (main/agent-asks.js)
  const [askCmd, ...askArgs] = notifyCommand('claude-ask'), ask = { hooks: [{ type: 'command', command: askCmd, args: askArgs, timeout: require('./agent-asks').HOOK_TIMEOUT_S }] };
  next.PermissionRequest = [...(Array.isArray(hooks.PermissionRequest) ? hooks.PermissionRequest.filter((g) => !ours(g)) : []), ask];
  const [questionCmd, ...questionArgs] = notifyCommand('claude-question'), question = { type: 'command', command: questionCmd, args: questionArgs, timeout: require('./agent-asks').HOOK_TIMEOUT_S };
  next.PreToolUse = [...(Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse.filter((g) => !ours(g)) : []), { matcher: 'AskUserQuestion', hooks: [question] }];
  return next;
}
// Codex: its notify command (turn finished), given on its start line like its MCP servers (TOML literal strings, typed into
// cmd.exe). Its approval questions are not passed to notify, so Codex is also asked to send its own terminal notification
// (OSC 9) for "approval-requested" only, which the app spots in the terminal output (oscSignal below). a regression test 2026-10-23:
// Codex sat waiting with no bell. Both event names ("agent-turn-complete", "approval-requested") were found in Codex's own
// program on 2026-11-17 (they first came from blogs); a finish arriving with the signal still counts as a finish.
function codexNotifyFlag() {
  const parts = notifyCommand('codex');
  const tui = ` -c "tui.notifications=['approval-requested']" -c "tui.notification_method='osc9'" -c "tui.notification_condition='always'"`;
  if (parts.some((p) => /['"%\r\n]/.test(p))) return tui;   // a path cmd.exe cannot be given safely: Codex goes without notify
  return ` -c "notify=[${parts.map((p) => "'" + p + "'").join(', ')}]"` + tui;
}
// A terminal notification (OSC 9: ESC ] 9 ; text BEL) from an agent whose profile says "codex". OSC 9;4 is a progress
// bar code (Windows Terminal), not a notification. Waits a moment: if the agent's notify says "finished" meanwhile, it was
// the end of a turn, not a question.
const OSC9 = /\x1b\]9;(?!4;)([^\x07\x1b]{0,300})(?:\x07|\x1b\\)/;
const lastFinished = new Map(), oscWait = new Map();   // pty -> time of its last finish; pending waits
function oscSignal(pty, data) {
  const m = OSC9.exec(data); if (!m) return;
  clearTimeout(oscWait.get(pty));
  oscWait.set(pty, setTimeout(() => {
    oscWait.delete(pty);
    if (Date.now() - (lastFinished.get(pty) || 0) < 3000) return;
    toWin('agent-state', pty, { state: 'waiting', message: short(m[1]) }); require('./crews').stateOf(pty, { state: 'waiting' });
  }, 1500));
}
// Goose (feature area): it says its own state on the terminal, OSC 7501 (ESC ] 7501 ; state=… ESC \), seen in a real
// terminal with 1.60.2 on 2026-11-24: "state=working:app=goose" when it starts on a message, "state=done:app=goose" when the
// turn ends, "state=blocked:kind=permission:app=goose:msg=<base64 tool name>" when it asks before a tool, and
// "state=idle" at the start (left out). No hooks or Git needed. A code can be split across two pieces of output, so the
// tail of each piece is kept.
const OSC7501 = /\x1b\]7501;([^\x07\x1b]{0,300})(?:\x07|\x1b\\)/g;
const gooseTail = new Map(), gooseLast = new Map();   // pty -> unfinished end of the last piece; last state sent
function gooseSignal(pty, data) {
  const text = (gooseTail.get(pty) || '') + data;
  const cut = text.lastIndexOf('\x1b]7501;'), done = cut >= 0 && /(\x07|\x1b\\)/.test(text.slice(cut)) ? -1 : cut;
  gooseTail.set(pty, done >= 0 ? text.slice(done).slice(0, 400) : '');
  for (const m of (done >= 0 ? text.slice(0, done) : text).matchAll(OSC7501)) {
    const f = Object.fromEntries(m[1].split(':').map((x) => { const i = x.indexOf('='); return i > 0 ? [x.slice(0, i), x.slice(i + 1)] : null; }).filter(Boolean));   // at the first "=" only: base64 ends in "="
    if (f.app && f.app !== 'goose') continue;
    let sig = null;
    if (f.state === 'working') sig = { state: 'working', message: '' };
    else if (f.state === 'done') sig = { state: 'finished', message: '' };
    else if (f.state === 'blocked') { let tool = ''; try { tool = Buffer.from(String(f.msg || ''), 'base64').toString('utf8'); } catch { tool = ''; } sig = { state: 'waiting', message: tool ? short('It asks before using ' + tool.replace(/__/g, ': ')) : '' }; }
    if (!sig || gooseLast.get(pty) === sig.state + sig.message) continue;
    gooseLast.set(pty, sig.state + sig.message);
    if (sig.state === 'finished') lastFinished.set(pty, Date.now());
    toWin('agent-state', pty, sig); require('./crews').stateOf(pty, sig);
  }
}
// OpenCode: a small plugin in Agent files/.opencode/plugins (OpenCode loads plugins from the folder it starts in). OpenCode 2
// wants a default export with an id and setup(ctx), and gives events through ctx.event.subscribe (checked with 2.2.7 on
// 2026-11-14: a plain object loads, and a run sends session.execution.succeeded at the end of a turn and permission.asked
// when it asks you). It posts those through the same script; each tab runs its own server (--standalone), so its events are its own.
const OPENCODE_PLUGIN = `// Written by Doughnut Workspace: tells the app when OpenCode finishes or is waiting for you. Changes here are replaced.
import { spawn } from 'node:child_process';
const COMMAND = ${JSON.stringify(notifyCommand('opencode'))};
const WANTED = /^(session\\.execution\\.(succeeded|failed|interrupted|cancelled|aborted)|permission\\.(asked|replied)|form\\.(created|replied|cancelled))$/;
export default {
  id: 'doughnut-notices',
  async setup(ctx) {
    if (!process.env.DOUGHNUT_SESSION || !ctx || !ctx.event || !ctx.event.subscribe) return;
    (async () => {
      try {
        for await (const event of ctx.event.subscribe({})) {
          if (!event || !WANTED.test(String(event.type))) continue;
          try { spawn(COMMAND[0], [...COMMAND.slice(1), event.type], { stdio: 'ignore', windowsHide: true }).on('error', () => {}); } catch { /* the app is not listening */ }
        }
      } catch { /* the server is closing */ }
    })();
  }
};
`;
function writeOpencodePlugin() {
  try {
    const f = path.join(agentDir(), '.opencode', 'plugins', 'doughnut-notices.js');
    let have = ''; try { have = fs.readFileSync(f, 'utf8'); } catch { /* not there yet */ }
    if (have !== OPENCODE_PLUGIN) { fs.mkdirSync(path.dirname(f), { recursive: true }); writeText(f, OPENCODE_PLUGIN); }
  } catch { /* OpenCode then simply shows "working" only */ }
}

// The screen asks for a taskbar flash and a Windows notification. Clicking the notification brings the app forward on that tab.
const shown = new Set();   // kept so a notification is not tidied away before it is clicked
ipcMain.handle('notice-show', (e, o) => {
  const w = S.win; if (!w || w.isDestroyed() || !o) return false;
  if (o.flash && !w.isFocused()) w.flashFrame(true);
  if (o.toast && Notification.isSupported()) {
    const n = new Notification({ title: String(o.title || 'Doughnut Workspace').slice(0, 120), body: String(o.body || '').slice(0, 300), silent: true });   // the app plays its own sounds
    shown.add(n);
    n.on('click', () => { shown.delete(n); if (w.isMinimized()) w.restore(); w.show(); w.focus(); toWin('notice-open', o.sid); });
    n.on('close', () => shown.delete(n));
    n.show();
  }
  return true;
});
app.on('browser-window-focus', (e, w) => { try { w.flashFrame(false); } catch { /* closing */ } });

const finishedAt = (pty) => lastFinished.get(pty) || 0;   // when that tab's agent last said it had finished (0: never)
Object.assign(module.exports, { finishedAt, fromAgent, readSignal, claudeHooks, codexNotifyFlag, gooseSignal, oscSignal, writeOpencodePlugin, notifyCommand });
