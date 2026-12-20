// Usage readers (feature area, 2026-11-12): what each agent's own records say about one conversation. Read-only, and
// plain Node (no Electron), so the test kit and a quick script can run them. One reader per agent, named like the profile's
// "resume.find" ("claude", "codex", "antigravity"); an agent with no reader simply reports nothing.
// Each answers null (nothing found) or:
//   { ctx: { used, size, by } | null,   how full the conversation is now; size null = the agent gives no limit;
//                                        by: 'agent' (its own count) or 'estimate' (its own estimate)
//     tokens: { in, cached, out } | null,   the whole conversation so far; "in" is new text, "cached" text read again
//     model, cost (the agent's own estimate in US dollars, or null), at (ms),
//     limits: [{ id, name, pct, resets (ms or null), plan }] }   plan limits the record carries (Codex)
// None of these files is a promised format (design notes A2 and D2): every reader ignores
// what it does not know and answers "unknown" rather than a guess (unknown beats wrong).
'use strict';
const fs = require('fs');
const path = require('path');
const { readNew } = require('./jsonl-tail');

const num = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : 0);
const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };

// ----- Claude Code: one JSONL file per conversation; every reply carries its token counts (checked with 2.1.3xx) -----
// The file only grows, so each look reads what was added since the last one. A reply is written as several lines with the
// same message id and the same counts (one per part), so counts are kept per message id, never added per line.
const claudeSeen = new Map();   // file -> { at: bytes read, msgs: Map(id -> counts), last, model, cost, when }
function claude(file) {
  let size; try { size = fs.statSync(file).size; } catch { claudeSeen.delete(file); return null; }
  let c = claudeSeen.get(file);
  if (!c || size < c.at) { c = { at: 0, msgs: new Map(), last: null, model: '', cost: null, when: 0 }; claudeSeen.set(file, c); }
  readNew(file, c, (line) => claudeLine(c, line));   // a last line still being written stays unread until its line end arrives
  if (!c.msgs.size && c.cost === null) return null;
  const t = { in: 0, cached: 0, out: 0 };
  for (const u of c.msgs.values()) { t.in += u.in + u.cw; t.cached += u.cr; t.out += u.out; }
  return { ctx: c.last ? { used: c.last.in + c.last.cr + c.last.cw, size: null, by: 'agent' } : null, tokens: t, model: c.model, cost: c.cost, at: c.when, limits: [] };
}
function claudeLine(c, line) {
  if (line.includes('"cost-state"')) { const j = parse(line); if (j && j.type === 'cost-state' && typeof j.totalCostUSD === 'number') c.cost = j.totalCostUSD; return; }
  if (line.includes('"compact_boundary"')) { const j = parse(line); if (j && j.type === 'system' && j.subtype === 'compact_boundary') c.last = null; return; }   // compacted: fullness unknown until the next reply
  if (!line.includes('"assistant"')) return;
  const j = parse(line), m = j && j.type === 'assistant' && j.message, u = m && m.usage;
  if (!u || m.model === '<synthetic>') return;
  const counts = { in: num(u.input_tokens), out: num(u.output_tokens), cr: num(u.cache_read_input_tokens), cw: num(u.cache_creation_input_tokens) };
  c.msgs.set(m.id || j.uuid || String(c.msgs.size), counts);
  if (!j.isSidechain) { c.last = counts; c.model = String(m.model || c.model); c.when = Date.parse(j.timestamp) || c.when; }   // a helper's reply counts towards the total, not towards how full this conversation is
}

// ----- Codex: a "rollout" JSONL file per conversation; after each turn a token_count line holds the running totals,
// the size of the context window and the plan limits (checked with 0.165.0). Only the end of the file is read. -----
const codexFiles = new Map();   // conversation id -> its file
function codexFile(home, id) {
  const have = codexFiles.get(id); if (have && fs.existsSync(have)) return have;
  const ls = (d) => { try { return fs.readdirSync(d).sort().reverse(); } catch { return []; } };
  const root = path.join(home, 'sessions');
  for (const y of ls(root)) for (const m of ls(path.join(root, y))) for (const d of ls(path.join(root, y, m))) {
    const f = ls(path.join(root, y, m, d)).find((x) => x.endsWith('-' + id + '.jsonl'));
    if (f) { const full = path.join(root, y, m, d, f); codexFiles.set(id, full); return full; }
  }
  return null;
}
const windowName = (minutes) => (minutes === 300 ? '5-hour' : minutes === 1440 ? 'Daily' : minutes === 10080 ? '7-day' : minutes === 43200 ? '30-day' : minutes > 0 ? (minutes >= 1440 ? Math.round(minutes / 1440) + '-day' : Math.round(minutes / 60) + '-hour') : 'Limit');
function codex(home, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null;
  const file = codexFile(home, id); if (!file) return null;
  let text = '';
  try {
    const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, n = Math.min(size, 1 << 20), b = Buffer.alloc(n);
    fs.readSync(fd, b, 0, n, size - n); fs.closeSync(fd); text = b.toString('utf8');
  } catch { return null; }
  const lines = text.split('\n');
  let tc = null, model = '', reviewer = '', compacted = false;
  for (let i = lines.length - 1; i >= 0 && !(tc && model); i--) {
    const l = lines[i];
    if (!tc && l.includes('"token_count"')) { const j = parse(l); if (j && j.payload && j.payload.type === 'token_count' && j.payload.info) tc = j; }
    else if (!tc && (l.includes('"context_compacted"') || l.startsWith('{"type":"compacted"'))) compacted = true;   // compacted after the last count
    else if (!model && l.includes('"turn_context"')) { const j = parse(l); if (j && j.type === 'turn_context' && j.payload) { const m = String(j.payload.model || ''); if (/auto-review/.test(m)) reviewer = reviewer || m; else model = m; } }   // Auto's safety reviewer has turns of its own: not the model you are talking to
  }
  model = model || reviewer;
  if (!tc) return null;
  const info = tc.payload.info, tot = info.total_token_usage || {}, last = info.last_token_usage || {}, win = num(info.model_context_window);
  const rl = tc.payload.rate_limits || {}, limits = [];
  for (const k of ['primary', 'secondary']) {
    const w = rl[k]; if (!w || typeof w.used_percent !== 'number') continue;
    limits.push({ id: k, name: windowName(num(w.window_minutes)), pct: w.used_percent, resets: w.resets_at ? w.resets_at * 1000 : null, plan: String(rl.plan_type || '') });
  }
  return { ctx: compacted || !num(last.total_tokens) ? null : { used: num(last.total_tokens), size: win || null, by: 'agent' },
    tokens: { in: Math.max(0, num(tot.input_tokens) - num(tot.cached_input_tokens)), cached: num(tot.cached_input_tokens), out: num(tot.output_tokens) },
    model, cost: null, at: Date.parse(tc.timestamp) || 0, limits };
}

// ----- Antigravity: a small database per conversation; the newest "gen_metadata" row holds its own estimate of the
// context in a compact binary form (protobuf): message 1 > 9 > 10, with field 1 the tokens used and field 4 the limit.
// Learned from Mr. Mak's app (MIT; its notes are for agy 1.4.7) and checked here with 1.5.3. No token totals.
// The model's name as Antigravity shows it ("Gemini 3.8 Flash (High)") is the text at 1 > 21 of the same row (found in
// the maintainer's records 2026-11-12, the same in every row of three conversations from October and November). -----
function protobuf(buf) {   // the fields of one message: number -> last value (a number, or the bytes of an inner message)
  const out = new Map(); let i = 0;
  const varint = () => { let v = 0, mul = 1; for (;;) { if (i >= buf.length) throw new Error('cut short'); const b = buf[i++]; v += (b & 127) * mul; if (b < 128) return v; mul *= 128; } };
  while (i < buf.length) {
    const key = varint(), field = Math.floor(key / 8), type = key % 8;
    if (field < 1) throw new Error('not a field');
    if (type === 0) out.set(field, varint());
    else if (type === 2) { const len = varint(); if (i + len > buf.length) throw new Error('cut short'); out.set(field, buf.subarray(i, i + len)); i += len; }
    else if (type === 1) i += 8; else if (type === 5) i += 4; else throw new Error('unknown kind');
  }
  return out;
}
function antigravity(dir, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null;
  const file = path.join(dir, id + '.db'); if (!fs.existsSync(file)) return null;
  let db;
  try {
    db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
    const row = db.prepare('SELECT data FROM gen_metadata ORDER BY idx DESC LIMIT 1').get();
    if (!row || !row.data) return null;
    const top = protobuf(Buffer.from(row.data)).get(1); if (!Buffer.isBuffer(top)) return null;
    let m = protobuf(top);
    const name = m.get(21), model = Buffer.isBuffer(name) && name.length < 80 && /^[\x20-\x7e]+$/.test(name.toString('latin1')) ? name.toString('latin1') : '';   // the model's name as its own screen shows it
    let ctx = null;
    try {
      for (const f of [9, 10]) { const inner = m.get(f); if (!Buffer.isBuffer(inner)) throw new Error('not there'); m = protobuf(inner); }
      const used = m.get(1), size = m.get(4);
      if (typeof used === 'number') ctx = { used, size: typeof size === 'number' && size > 0 ? size : null, by: 'estimate' };
    } catch { ctx = null; }
    if (!ctx && !model) return null;
    return { ctx, tokens: null, model, cost: null, at: fs.statSync(file).mtimeMs, limits: [] };
  } catch { return null; } finally { try { db && db.close(); } catch { /* already closed */ } }
}

// OpenCode 2: the conversation's row in "session_v2" (its model, cost and token totals) and its newest finished reply's
// tokens for how full it is (checked with 2.2.7 on 2026-11-14). It does not say its model's context size here.
function opencode(dir, id) {
  if (!/^ses_[A-Za-z0-9]{10,60}$/.test(String(id || ''))) return null;
  const file = path.join(dir, 'opencode.db'); if (!fs.existsSync(file)) return null;
  let db;
  try {
    db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
    const s = db.prepare('SELECT model, cost, tokens_input AS i, tokens_output AS o, tokens_cache_read AS cr, tokens_cache_write AS cw, time_updated AS t FROM session_v2 WHERE id = ?').get(id);
    if (!s) return null;
    let model = ''; try { const m = JSON.parse(s.model || '{}'); model = String(m.id || '').slice(0, 80); } catch { model = ''; }
    let ctx = null;
    for (const r of db.prepare("SELECT data FROM session_message WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT 20").all(id)) {
      let d = null; try { d = JSON.parse(r.data); } catch { d = null; }
      const tk = d && d.tokens; if (!tk || typeof tk.input !== 'number') continue;
      ctx = { used: tk.input + ((tk.cache && tk.cache.read) || 0) + ((tk.cache && tk.cache.write) || 0), size: null, by: 'agent' }; break;
    }
    const n = (v) => Number(v) || 0;
    return { ctx, tokens: { in: n(s.i) + n(s.cw), cached: n(s.cr), out: n(s.o) }, model, cost: typeof s.cost === 'number' ? s.cost : null, at: n(s.t), limits: [] };
  } catch { return null; } finally { try { db && db.close(); } catch { /* already closed */ } }
}

// Goose (feature area, checked with 1.60.2 on 2026-11-24): its "sessions" row holds the last turn's input_tokens (what the
// model was sent, cached reads included: the context now), the accumulated totals, accumulated_cost when its provider prices
// it, and model_config_json { model_name }; the model's context limit is in "provider_inventory_models" (Goose showed
// 6k/128k for Gemma 4 12B on the check run, the same figure).
function goose(dir, id) {
  if (!/^\d{8}_\d{1,6}$/.test(String(id || ''))) return null;
  const file = path.join(dir, 'sessions.db'); if (!fs.existsSync(file)) return null;
  let db;
  try {
    db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
    const s = db.prepare('SELECT input_tokens AS i, accumulated_input_tokens AS ai, accumulated_output_tokens AS ao, accumulated_cache_read_tokens AS ac, accumulated_cost AS cost, model_config_json AS mc, updated_at AS t FROM sessions WHERE id = ?').get(id);
    if (!s) return null;
    let model = ''; try { model = String((JSON.parse(s.mc || '{}') || {}).model_name || '').slice(0, 80); } catch { model = ''; }
    let size = null;
    if (model) { try { const m = db.prepare('SELECT MAX(context_limit) AS c FROM provider_inventory_models WHERE model_id = ? OR name = ?').get(model, model); size = m && Number(m.c) > 0 ? Number(m.c) : null; } catch { size = null; } }
    const n = (v) => Number(v) || 0, at = Date.parse(String(s.t || '').replace(' ', 'T') + 'Z') || 0;
    return { ctx: n(s.i) ? { used: n(s.i), size, by: 'agent' } : null, tokens: { in: Math.max(0, n(s.ai) - n(s.ac)), cached: n(s.ac), out: n(s.ao) }, model, cost: typeof s.cost === 'number' ? s.cost : null, at, limits: [] };
  } catch { return null; } finally { try { db && db.close(); } catch { /* already closed */ } }
}

module.exports = { antigravity, claude, codex, codexFile, goose, opencode, protobuf };
