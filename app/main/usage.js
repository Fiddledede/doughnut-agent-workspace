// Usage (feature area, agreed with the maintainer 2026-11-12; research and decisions in design notes D).
// Three different things, kept apart: how full one conversation is, how much work a session took (tokens, and the time
// the app itself counted), and how much of a plan's limit is gone. Every number says where it came from; where an agent
// gives nothing the app shows "not given", never a guess.
// Where the numbers come from: each agent's own records (main/usage-read.js), and for Claude Code its status line, which
// runs mcp/doughnut-notify.ps1 with what only Claude Code knows: the size of the context window and the plan's limits.
// Kept in workspace/usage.json: one record per session tab (its key), a year long, and each agent's latest limits.
const { ipcMain } = require('electron');
const path = require('path');
const os = require('os');
const { S } = require('./state');
const { agentDir, readJson, toWin, writeJson } = require('./util');
const Plugins = require('./plugins');
const Read = require('./usage-read');

// Where each agent keeps its records. The test kit points these at its own sample files.
const homes = {
  // by the folder it ran in: Agent files, or a code folder (step 17), wherever that conversation's file is
  claude: (conv) => (conv ? path.dirname(require('./terminals').claudeConvFile(conv)) : path.join(os.homedir(), '.claude', 'projects', agentDir().replace(/[^A-Za-z0-9]/g, '-'))),
  codex: () => require('./terminals').codexHome(),
  antigravity: () => path.join(os.homedir(), '.gemini', 'antigravity-cli', 'conversations'),
  opencode: () => path.join(path.dirname(S.root), 'Agent homes', 'opencode', 'data', 'opencode'),   // its profile's XDG_DATA_HOME (main/terminals.js)
  goose: () => path.join(path.dirname(S.root), 'Agent homes', 'goose', 'data', 'sessions')   // its profile's GOOSE_PATH_ROOT (step 16)
};
const KEEP_MS = 365 * 864e5, FILE = () => path.join(S.root, 'usage.json');
let store = null, dirty = false, saveT = null;
function load() {
  if (store && store.root === S.root) return store;
  const j = readJson(FILE(), {}) || {};
  store = { root: S.root, sessions: j.sessions && typeof j.sessions === 'object' ? j.sessions : {}, limits: j.limits && typeof j.limits === 'object' ? j.limits : {} };
  const old = Date.now() - KEEP_MS;
  for (const [k, r] of Object.entries(store.sessions)) if (!r || !(r.last > old)) { delete store.sessions[k]; dirty = true; }
  return store;
}
function save() {
  dirty = true; if (saveT) return;
  const st = store, file = path.join(st.root, 'usage.json');   // this workspace's, even if another is opened before the timer fires
  saveT = setTimeout(() => { saveT = null; if (!dirty) return; dirty = false; try { writeJson(file, { sessions: st.sessions, limits: st.limits }); } catch { /* shown numbers still work; saved at the next change */ } }, 3000);
}

// ----- plan limits: the newest report per agent; a window whose reset time has passed is no longer true, so it goes -----
// Settings > Agents > "Read agents' plan limits": one switch for every agent, and since stage 10e each agent's own page can
// switch it off for that agent alone (planLimitsOff: { claude: true }; the maintainer's note: Claude Code's status line on its own).
// Off: no limit is kept or shown, and Claude Code gets no status line from the app (main/rules.js).
const limitsWanted = (agentId) => { const s = readJson(S.settingsFile, {}) || {}; return s.planLimits !== false && !(agentId && s.planLimitsOff && s.planLimitsOff[agentId]); };
function setLimits(agentId, list, at) {
  const st = load(), have = st.limits[agentId];
  if (!list.length || (have && have.at > at) || !limitsWanted(agentId)) return;
  const next = { at, list: list.map((l) => ({ id: String(l.id), name: String(l.name), pct: Math.round(l.pct * 10) / 10, resets: l.resets || null, plan: l.plan || '', usd: l.usd || null })) };
  if (JSON.stringify(have) !== JSON.stringify(next)) { st.limits[agentId] = next; save(); }
}
function limitsNow() {
  const out = {}, now = Date.now();
  if (!limitsWanted()) return out;
  for (const [a, v] of Object.entries(load().limits)) { if (!limitsWanted(a)) continue; const list = (v.list || []).filter((l) => !l.resets || l.resets > now); if (list.length) out[a] = { at: v.at, list }; }
  return out;
}

// ----- Claude Code's status line (code.claude.com/docs/en/statusline, read 2026-11-11): it hands our script the session's
// facts on every update. Kept per tab while it runs; the limits appear only on a subscription, after the first reply. -----
const status = new Map();   // pty -> { size, pct, cost, model, at }
function fromStatus(payload, pty) {
  let j; try { j = JSON.parse(String(payload || '')); } catch { return false; }
  if (!j || typeof j !== 'object') return false;
  const cw = j.context_window || {}, now = Date.now();
  if (pty) status.set(pty, { size: cw.context_window_size > 0 ? cw.context_window_size : null, pct: typeof cw.used_percentage === 'number' ? cw.used_percentage : null,
    cost: j.cost && typeof j.cost.total_cost_usd === 'number' ? j.cost.total_cost_usd : null, model: String((j.model && (j.model.display_name || j.model.id)) || ''), at: now });
  const rl = j.rate_limits || {}, list = [];
  for (const [id, name] of [['five_hour', '5-hour'], ['seven_day', '7-day'], ['spend_limit', 'Spend limit']]) {
    const w = rl[id]; if (!w || typeof w.used_percentage !== 'number') continue;
    list.push({ id, name, pct: w.used_percentage, resets: w.resets_at ? w.resets_at * 1000 : null, usd: typeof w.used_usd === 'number' && typeof w.limit_usd === 'number' ? [w.used_usd, w.limit_usd] : null });
  }
  if (list.length) setLimits('claude', list, now);
  toWin('usage-changed');
  return true;
}
// Antigravity's status line (the maintainer's yes, 2026-11-14; antigravity.google/docs/cli/statusline): each tab the app starts gives it,
// for that session only (--settings, main/terminals.js), the same script as Claude Code's. It reports how full the
// conversation is, the model, its quota buckets (as plan limits), the conversation's ID (so the tab knows which one it is,
// no guessing) and "waiting" while a tool waits for your yes. Its email field is never kept.
const agyPrev = new Map();   // tab -> what its last report said, to spot a change
function fromAgyStatus(payload, pty) {
  let j; try { j = JSON.parse(String(payload || '')); } catch { return false; }
  if (!j || typeof j !== 'object') return false;
  const cw = j.context_window || {}, now = Date.now(), size = Number(cw.context_window_size) || 0;
  if (pty) status.set(pty, { size: size > 0 ? size : null, pct: typeof cw.used_percentage === 'number' ? cw.used_percentage : null,
    cost: j.cost && typeof j.cost.total_usd === 'number' && !j.cost.estimated ? j.cost.total_usd : null, model: String((j.model && (j.model.display_name || j.model.id)) || '').slice(0, 80), at: now });
  if (limitsWanted('antigravity') && j.quota && typeof j.quota === 'object') {
    const list = [];
    for (const [id, q] of Object.entries(j.quota)) {
      if (!q || q.disabled || typeof q.remaining_fraction !== 'number') continue;
      const name = String(id).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40);
      const at = q.reset_time ? Date.parse(q.reset_time) : q.reset_in_seconds ? now + q.reset_in_seconds * 1000 : null;
      list.push({ id: String(id).slice(0, 40), name, pct: Math.max(0, Math.min(100, (1 - q.remaining_fraction) * 100)), resets: Number.isFinite(at) ? at : null, usd: null });
    }
    if (list.length) setLimits('antigravity', list, now);
  }
  if (pty) {
    const conv = String(j.conversation_id || '');
    if (/^[0-9a-f-]{36}$/i.test(conv)) require('./terminals').noteConv(pty, conv);
    const prev = agyPrev.get(pty) || {}, waiting = j.tool_confirmation_pending === true, st = String(j.agent_state || '');
    const N = require('./notices');
    if (waiting && !prev.waiting) N.fromAgent({ agent: 'antigravity-status', payload: 'waiting' }, pty);
    else if (st === 'idle' && prev.state && prev.state !== 'idle' && !waiting) N.fromAgent({ agent: 'antigravity-status', payload: 'finished' }, pty);
    agyPrev.set(pty, { waiting, state: st });
  }
  toWin('usage-changed');
  return true;
}
// What the app adds to Agent files/.claude/settings.local.json (main/rules.js), unless switched off in Settings or the
// person has a status line of their own there. Forward slashes: Claude Code may run it through Git Bash, which eats "\".
const STATUS_MARK = 'doughnut-notify.ps1';
function claudeStatusLine(have, wanted) {
  const ours = have && typeof have.command === 'string' && have.command.includes(STATUS_MARK);
  if (have && !ours) return have;   // their own: left alone
  if (!wanted) return undefined;
  const ps1 = require('./notices').notifyCommand('claude-status')[6].replace(/\\/g, '/');
  if (/["$`]/.test(ps1)) return undefined;   // a path no shell can be given safely: go without
  return { type: 'command', command: `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${ps1}" claude-status` };
}

// ----- one session's usage now: its agent's records, plus what its status line said -----
function readOne(q) {
  const prof = Plugins.agentById(q.agentId), find = prof && prof.resume ? prof.resume.find : '';
  let r = null;
  try {
    if (find === 'claude' && /^[0-9a-f-]{36}$/i.test(String(q.conv || ''))) r = Read.claude(path.join(homes.claude(q.conv), q.conv + '.jsonl'));
    else if (find === 'codex') r = Read.codex(homes.codex(), q.conv);
    else if (find === 'antigravity') r = Read.antigravity(homes.antigravity(), q.conv);
    else if (find === 'opencode') r = Read.opencode(homes.opencode(), q.conv);
    else if (find === 'goose') r = Read.goose(homes.goose(), q.conv);
  } catch { r = null; }
  const st = (find === 'claude' || find === 'antigravity') && typeof q.id === 'number' ? status.get(q.id) : null;   // their status lines
  if (st) {
    r = r || { ctx: null, tokens: null, model: '', cost: null, at: st.at, limits: [] };
    if (r.ctx && st.size) r.ctx.size = st.size;
    else if (!r.ctx && st.size && st.pct !== null) r.ctx = { used: Math.round(st.size * st.pct / 100), size: st.size, by: 'agent' };
    if (st.cost !== null) r.cost = st.cost;   // the live figure, over the one last written to its record
    if (st.model) r.model = st.model;
  }
  if (r && r.limits.length && prof) setLimits(prof.id, r.limits, r.at || Date.now());
  return r;
}
const text = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
// The screen asks every few seconds for its tabs: [{ id, key, agentId, conv, title, project, work }] (work: the time the
// app counted the agent as working, in ms). Answers each tab's usage and every agent's limits, and keeps the records.
ipcMain.handle('usage-read', (e, list) => {
  const st = load(), out = {}, now = Date.now();
  for (const q of Array.isArray(list) ? list.slice(0, 60) : []) {
    if (!q || !/^[\w-]{6,60}$/.test(String(q.key || ''))) continue;
    const r = readOne(q), had = st.sessions[q.key];
    const rec = { title: text(q.title, 90), agentId: text(q.agentId, 40), project: text(q.project, 60), first: (had && had.first) || now, last: (had && had.last) || now,
      work: Math.max(0, Math.round(Number(q.work) || 0)), ctx: r ? r.ctx : (had && had.ctx) || null, tokens: r ? r.tokens : (had && had.tokens) || null, model: (r && r.model) || (had && had.model) || '', cost: r && r.cost !== null ? r.cost : had ? had.cost : null };
    const same = had && JSON.stringify({ ...had, last: 0 }) === JSON.stringify({ ...rec, last: 0 });
    if (!same) { rec.last = now; st.sessions[q.key] = rec; if (r || rec.work >= 1000 || had) save(); else delete st.sessions[q.key]; }   // a tab that has done nothing yet (no numbers, under a second of work) is not a record
    out[q.id] = { ctx: rec.ctx, tokens: rec.tokens, model: rec.model, cost: rec.cost };
  }
  return { sessions: out, limits: limitsNow() };
});
// The Usage view: every record since a time, newest first, and the limits.
ipcMain.handle('usage-list', (e, since) => {
  const st = load(), from = Number(since) || 0;
  return { sessions: Object.entries(st.sessions).filter(([, r]) => r.last >= from).map(([key, r]) => ({ key, ...r })).sort((a, b) => b.last - a.last).slice(0, 500), limits: limitsNow() };
});

Object.assign(module.exports, { claudeStatusLine, fromAgyStatus, fromStatus, homes, limitsNow, limitsWanted });
