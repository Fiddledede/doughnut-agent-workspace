// ---------- agents: terminal sessions ----------
// Agents: the plain terminal is part of the app; every other agent comes from a profile (plugins/agent-<id>/agent.json,
// the "agent" doorway), so a new agent needs no change to the app's code. addAgent/removeAgents keep AGENTS, TRUST_FLAGS,
// RESUMABLE and FINDS_CONV in step; profiles are checked in main/plugins.js (agentProblem) before they get here.
const AGENTS = [
  { id: 'shell', name: 'Terminal (PowerShell)', cmd: null, builtin: true, about: 'A plain terminal. No account needed, and a good place to learn Git and the command line.' }
];
// ----- trust levels (the maintainer's decision 2026-10-16): chosen per session, colour-coded from safest (green) to riskiest (red) -----
// Flags checked against each agent's official docs or its own --help on 2026-10-16. A level an agent has no flag for is not offered.
const TRUST = [
  { id: 'ask', name: 'Ask', desc: 'Asks you before file edits and commands.' },
  { id: 'edits', name: 'Accept edits', desc: 'File edits go through without asking. Commands still ask.' },
  { id: 'auto', name: 'Auto', desc: 'Runs without asking. The agent\'s own safety check reviews actions first (how it checks depends on the agent).' },
  { id: 'bypass', name: 'Full bypass', desc: 'Never asks and nothing checks. Mistakes, and instructions hidden in web pages, go straight through.' }
];
const TRUST_FLAGS = {};   // agent id -> { level: options for its start command }; a level missing from a profile is not offered
const COST_TEXT = { free: 'Free', 'free tier': 'Free tier (may change)', paid: 'Paid' };   // the free-first cornerstone: say what it costs
function addAgent(p, from) {
  if (AGENTS.some((a) => a.id === p.id)) throw new Error(`an agent called "${p.id}" is already in the list`);
  const a = { id: p.id, name: p.name, cmd: p.cmd, args: p.args || '', install: p.install || '', about: p.about || '', cost: p.cost || '', letter: p.letter || p.name.charAt(0), resume: p.resume || null, order: p.order || 99, known: Array.isArray(p.known) ? p.known : [], signedIn: !!p.signedIn, noSignIn: p.signInNeeded === false, shiftEnter: p.shiftEnter || '', local: p.local || null, from };   // known: problems the crew recommendation reads (10g-crew.js); local: how it runs on a model on this PC (step 14)
  AGENTS.splice(AGENTS.findIndex((x) => x.builtin), 0, a);   // agents in their order, the plain terminal last
  AGENTS.sort((x, y) => (x.builtin ? 1 : 0) - (y.builtin ? 1 : 0) || x.order - y.order);
  if (p.trust) TRUST_FLAGS[p.id] = Object.fromEntries(Object.entries(p.trust).map(([k, v]) => [k, typeof v === 'string' ? v : v.flags || '']));
  if (p.resume && (p.resume.open || p.resume.last)) RESUMABLE[p.id] = p.name;
  if (p.resume && p.resume.find && !p.resume.start) FINDS_CONV[p.id] = true;   // its conversation ID is found after it starts (main/terminals.js)
  pluginAdded(from, 'agent', p.id);
}
function removeAgents(pid, ids) {   // switched off: gone from the chooser; open tabs keep running
  ids.forEach((id) => { const i = AGENTS.findIndex((a) => a.id === id && a.from === pid); if (i >= 0) AGENTS.splice(i, 1); delete TRUST_FLAGS[id]; delete RESUMABLE[id]; delete FINDS_CONV[id]; });
  try { pushMenuState(); } catch { /* before startup */ }
}
DOORWAYS.agent = { prop: 'agents', make: () => Object.freeze({}), live: true, off: removeAgents };   // data only: agent.json, read by runPlugin
const trustName = (id) => (TRUST.find((t) => t.id === id) || {}).name || '';
// The level an agent actually gets: the one asked for, or the nearest safer one it supports. null = no levels (PowerShell, custom).
function pickLevel(agentId, want) {
  const f = TRUST_FLAGS[agentId]; if (!f) return null;
  for (let k = TRUST.findIndex((t) => t.id === want); k >= 0; k--) if (TRUST[k].id in f) return TRUST[k].id;
  return TRUST.find((t) => t.id in f).id;
}
const withFlags = (a, lv) => { const fl = lv && TRUST_FLAGS[a.id] ? TRUST_FLAGS[a.id][lv] : ''; return a.cmd + (fl ? ' ' + fl : ''); };
const defaultLevel = () => (state.settings.trustDefault && state.settings.trustDefault !== 'bypass' ? state.settings.trustDefault : 'auto');   // bypass is never the default
const confirmBypass = () => confirmOnTop('Turn on Full bypass?', 'This mode gives the agent total autonomy: it does whatever it decides, without asking you and without any safety check.\n\nMistakes are not caught, instructions hidden in web pages can steer it, it can reach your whole PC, and files it deletes with commands skip the Recycle Bin.\n\nBest kept for big jobs on a project that has a backup or Git.\n\nARE YOU SURE YOU WANT THIS?', 'Yes, turn on Full bypass', true);
// ----- resuming conversations. Each profile's "resume": start = give a new conversation its ID ({id}, Claude Code),
// title = name it ({title}), open = reopen one by ID, last = reopen the most recent, find/list = how main/terminals.js finds them.
// Agents that cannot be given an ID up front (Codex, Antigravity) have their conversation spotted by main/terminals.js after the start.
const RESUMABLE = {};    // agent id -> name, for agents that can reopen a conversation (filled by addAgent)
const FINDS_CONV = {};   // agents whose conversation ID is found after the start (they cannot be given one)
const givesId = (a) => !!(a && a.resume && a.resume.start);   // the app chooses the conversation ID (Claude Code)
const newId = () => { try { return crypto.randomUUID(); } catch { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }); } };
const cmdSafe = (t) => String(t || '').replace(/["%^&|<>!\r\n]/g, '').trim().slice(0, 80);   // agents start inside cmd.exe, so keep the name free of its special characters
// conv: the conversation ID; resume: reopen it (otherwise start it new). continueLast: Antigravity's "most recent one".
// ----- a model on this PC (feature area): the "local-model" doorway -----
// An add-on (Local AI) offers the app a model that runs on this PC:
//   d.localModel.provide({ name, status: async () => ({ ready, model, why }), prepare: async () => ({ model }) })
// status says whether one is ready (why not, in words); prepare starts its engine and gives { model, host, context }: the model,
// the engine's address (127.0.0.1:<port>) and how much it can hold. An agent whose profile has "local" can then start on it:
// "flags" added to its start line (Codex, Claude Code), "model" put into its settings (OpenCode), "env" given to it (Claude
// Code's server address); {model}, {host} and {context} filled in (main/terminals.js for the last two). One provider at a time.
// Optional: setUp({ model }), the first start's local agent (stage 3): it gets its engine if it has none, and that model, and
// says how far it got where its own progress shows (Settings > Local AI); resolves with { model } once ready.
const LOCAL = { provider: null };
DOORWAYS['local-model'] = { prop: 'localModel', live: true,
  off: (pid) => { if (LOCAL.provider && LOCAL.provider.pid === pid) LOCAL.provider = null; },
  make: (pid) => Object.freeze({ provide(p) {
    if (!p || typeof p.status !== 'function' || typeof p.prepare !== 'function') throw new Error('a local model needs status and prepare functions');
    LOCAL.provider = { pid, name: String(p.name || 'Local AI'), status: p.status, prepare: p.prepare, setUp: typeof p.setUp === 'function' ? p.setUp : null }; pluginAdded(pid, 'local-model', String(p.name || 'Local AI'));
  } }) };
const LOCAL_MODEL = /^[a-z0-9][a-z0-9._-]{0,60}(:[a-z0-9._-]{1,40})?$/;   // a model name as Ollama writes it, nothing that could change a command line
// Starts the provider's engine and gives { model, host, context }; a plain reason when it cannot
async function localPrepare() {
  if (!LOCAL.provider) throw new Error('Local AI is not installed or is switched off (Settings > Add-ons)');
  const r = (await LOCAL.provider.prepare()) || {}, model = String(r.model || ''), host = String(r.host || '127.0.0.1:11434'), context = Number(r.context) || 32768;
  if (!LOCAL_MODEL.test(model)) throw new Error('Local AI has no main model yet: download one in Settings > Local AI');
  if (!/^127\.0\.0\.1:\d{2,5}$/.test(host)) throw new Error('Local AI gave an engine address that is not on this PC');
  return { model, host, context: Math.max(4096, Math.min(1048576, Math.round(context))) };
}
function agentCommand(a, lv, o = {}) {
  if (!a.cmd) return null;   // the plain terminal: no command means PowerShell
  const r = a.resume || {}, fill = (t) => t.replace(/\{id\}/g, o.conv || '').replace(/\{title\}/g, cmdSafe(o.title));
  let base = a.cmd + (a.args ? ' ' + a.args : '');   // words after the program (Goose: "session"; main/terminals.js swaps them for "promptArgs" when the tab starts with a message)
  const lm = o.local && o.local.model, local = lm && a.local && typeof a.local.flags === 'string' && LOCAL_MODEL.test(lm) ? ' ' + a.local.flags.replace(/\{model\}/g, lm) : '';   // after the trust level's options, as those are
  if (o.resume && o.conv && r.open) base += ' ' + fill(r.open);
  else if (!o.resume && o.conv && r.start) base += ' ' + fill(r.start) + (r.title && cmdSafe(o.title) ? ' ' + fill(r.title) : '');
  else if (o.continueLast && r.last) base += ' ' + r.last;
  return withFlags({ ...a, cmd: base }, lv) + local;
}
const CUSTOM_AGENT ={ id: 'custom', name: 'Custom command', about: 'Any command you can type in a terminal, such as a local model or another agent.' };
const AGENT_ICON = { shell: ['>_', 'ic-shell'], custom: ['\u2026', 'ic-shell'] };   // profile agents use their own letter, coloured by an ic-<id> style if there is one
// Logos: drop claude.svg, codex.svg, antigravity.svg, shell.svg (or .png) into the "icons" folder next to index.html.
// Anything missing keeps its letter. Each file name is tried once and remembered.
const iconFound = {};   // id -> url, or '' when there is no file
function findIcon(id, done) {
  if (id in iconFound) return done(iconFound[id]);
  const tries = ['icons/' + id + '.svg', 'icons/' + id + '.png'];
  const next = () => { const u = tries.shift(); if (!u) { iconFound[id] = ''; return done(''); } const im = new Image(); im.onload = () => { iconFound[id] = u; done(u); }; im.onerror = next; im.src = u; };
  next();
}
function agentIcon(id) {
  const a = AGENTS.find((x) => x.id === id), [t, c] = AGENT_ICON[id] || (a ? [a.letter, 'ic-' + id + ' ic-agent'] : AGENT_ICON.custom), sp = el('span', 'aicon ' + c, t);
  findIcon(id, (u) => { if (!u) return; sp.textContent = ''; sp.classList.add('logo'); const im = new Image(); im.src = u; im.alt = ''; sp.append(im); });
  return sp;
}
// A logo with no letter fallback (used on the web chat buttons): nothing shows until a file exists.
function brandIcon(id) { const sp = el('span', 'aicon logo hidden'); findIcon(id, (u) => { if (!u) return; const im = new Image(); im.src = u; im.alt = ''; sp.append(im); sp.classList.remove('hidden'); }); return sp; }
const agentState = { sessions: [], active: null, chooser: true, custom: '', detected: {}, detectDone: false, detectPromise: null };

let lastMenu = '';
function pushMenuState() {
  const agents = AGENTS.filter((a) => !a.builtin).map((a) => ({ id: a.id, name: a.name, found: agentState.detectDone ? !!agentState.detected[a.cmd] : null }));
  const s = { hasProject: !!state.pid, agents, webChats: WEB_CHATS.map((w) => ({ id: w.id, name: w.name })) }, j = JSON.stringify(s);
  if (j !== lastMenu) { lastMenu = j; window.api.setMenuState(s); }
}

function ensureDetected() {
  const S = agentState;
  if (!S.detectPromise) {
    S.detectPromise = window.api.detectAgents(AGENTS.filter((a) => a.cmd).map((a) => a.cmd))
      .then((r) => { S.detected = r; }).catch(() => { S.detected = {}; })
      .then(() => { S.detectDone = true; pushMenuState(); if (state.drawer === 'agent') renderDrawer(); });
  }
  return S.detectPromise;
}
