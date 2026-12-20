// Conversation readers (feature area, agreed with the maintainer 2026-11-12): what each agent's own records say was said in one
// conversation, as one common list of items whatever the agent. The terminal stays the engine; this only reads along
// (design notes A2 and A7). Read-only and plain Node, like the usage readers.
// The items are shaped on the Agent Client Protocol's "session/update" kinds, so a tab driven by that protocol could feed
// the same view one day without a redesign:
//   { kind: 'user',   text, pictures }        what the person sent
//   { kind: 'agent',  text }                  what the agent said (markdown)
//   { kind: 'tool',   id, title, verb, status }   one step; verb is ACP's tool kind (read, edit, search, execute, fetch,
//                                             think, other); status in_progress, completed or failed
//   { kind: 'notice', what, text }            something that happened (what: 'compaction', 'stopped', 'problem')
// Every item has n (its number in this conversation, counted from the first one read) and at (ms, or 0).
// The same for every agent (the maintainer, 2026-11-12): a conversation must read the same whichever agent it is, so each reader
// gives every kind and every notice its agent's record allows, in the same words ("Stopped by you", "The conversation
// was compacted"). A new reader is checked against this list, and what its agent cannot give is written down.
// Thinking is left out on purpose (the maintainer: the minimum of working detail). None of these files is a promised format: a reader
// ignores what it does not know, and an agent with no reader simply has no conversation view.
'use strict';
const path = require('path');
const { readNew } = require('./jsonl-tail');

const KEEP = 400, TEXT_MAX = 20000, START_MAX = 16 << 20;   // the newest 400 items; a text over 20,000 characters is cut; a first look reads at most the last 16 MB
const parse = (line) => { try { return JSON.parse(line); } catch { return null; } };
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const one = (s, n = 90) => clip(String(s || '').replace(/\s+/g, ' ').trim(), n);
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || 'a file';

const seen = new Map();   // file -> what was read so far
function open(file) {
  let c = seen.get(file);
  if (!c) { c = { at: 0, items: [], tools: new Map(), ids: new Set(), cut: false, n: 0, rev: 0, skip: false, first: true }; seen.set(file, c); }
  return c;
}
function push(c, it) {
  it.n = ++c.n; c.items.push(it);
  if (c.items.length > KEEP) { const gone = c.items.shift(); c.cut = true; if (gone.kind === 'tool') c.tools.delete(gone.id); }
  return it;
}
function read(file, each, have) {
  if (!file) return null;
  let c = open(file);
  const fs = require('fs'); let size; try { size = fs.statSync(file).size; } catch { seen.delete(file); return null; }
  if (size < c.at) { seen.delete(file); c = open(file); }   // replaced by a shorter file: start again
  if (c.first) { c.first = false; if (size > START_MAX) { c.at = size - START_MAX; c.skip = true; c.cut = true; } }   // skip: the first line read is only part of one
  readNew(file, c, (line) => { if (c.skip) { c.skip = false; return; } each(c, line); });
  const rev = c.at + ':' + c.rev + ':' + c.n;
  if (rev === have) return { rev, same: true };
  return { rev, cut: c.cut, items: c.items.map((it) => ({ ...it })) };
}

// ----- Claude Code: the JSONL file of the conversation (checked with 2.1.322). A reply is written one part per line. -----
const CLAUDE_NOT_TYPED = /^<(local-command-stdout|local-command-stderr|local-command-caveat|task-notification|system-reminder|bash-stdout|bash-stderr|user-prompt-submit-hook)[\s>]/;
function claudeTyped(text) {   // what the person typed, without what Claude Code wrapped around it
  // <pasted_content id="c590">: Claude Code's own mark around text that arrived as a paste (a regression test 2026-11-12); the text inside is the person's
  let s = String(text || '').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/<pasted_content(?: id="[\w-]*")?>\n?/g, '').replace(/\n?<\/pasted_content>/g, '').trim();
  const cmd = /<command-name>([^<]*)<\/command-name>/.exec(s);
  if (cmd) { const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(s); return (cmd[1].trim() + ' ' + (args ? args[1].trim() : '')).trim(); }   // a slash command
  if (CLAUDE_NOT_TYPED.test(s)) return '';
  return s;
}
function claudeTool(name, input) {
  const i = input && typeof input === 'object' ? input : {}, n = String(name || '');
  if (n === 'Read') return { verb: 'read', title: 'Read ' + base(i.file_path) };
  if (n === 'Edit' || n === 'MultiEdit') return { verb: 'edit', title: 'Changed ' + base(i.file_path) };
  if (n === 'Write') return { verb: 'edit', title: 'Wrote ' + base(i.file_path) };
  if (n === 'NotebookEdit') return { verb: 'edit', title: 'Changed ' + base(i.notebook_path) };
  if (n === 'Bash' || n === 'PowerShell') return { verb: 'execute', title: 'Ran ' + one(i.command) };
  if (n === 'Grep' || n === 'Glob') return { verb: 'search', title: 'Searched for ' + one(i.pattern, 60) };
  if (n === 'WebFetch') return { verb: 'fetch', title: 'Fetched ' + one(i.url, 70) };
  if (n === 'WebSearch') return { verb: 'fetch', title: 'Searched the web for ' + one(i.query, 60) };
  if (n === 'Task' || n === 'Agent') return { verb: 'think', title: 'Asked a helper: ' + one(i.description, 70) };
  if (n === 'TodoWrite') return { verb: 'think', title: 'Updated its to-do list' };
  const mcp = /^mcp__(.+?)__(.+)$/.exec(n);
  if (mcp) return mcpTool(mcp[1], mcp[2]);
  return { verb: 'other', title: 'Used ' + one(n, 40) };
}
// A tool from an MCP server, the same words whichever agent used it. The app's own tools ("doughnut") are named plainly;
// what a tool does is guessed only from the first word of its name, and only to choose which count it joins.
function mcpTool(server, tool) {
  const t = one(String(tool || 'a tool').replace(/_/g, ' '), 50), s = one(String(server || 'MCP').replace(/_/g, ' '), 30);
  const verb = /^(read|list|get|find|search|file info)\b/.test(t) ? 'read' : /^(write|edit|add|delete|move|rename|restore|set|create|update)\b/.test(t) ? 'edit' : 'other';
  return { verb, title: /^doughnut$/i.test(s) ? `App tool: ${t}` : `Used ${t} (${s})` };
}
function claudeLine(c, line) {
  if (!(line.includes('"type":"user"') || line.includes('"type":"assistant"') || line.includes('"compact_boundary"'))) return;
  const j = parse(line); if (!j || j.isSidechain) return;   // a helper's own talk is not this conversation
  if (j.uuid) { if (c.ids.has(j.uuid)) return; c.ids.add(j.uuid); }
  const at = Date.parse(j.timestamp) || 0;
  if (j.type === 'system') { if (j.subtype === 'compact_boundary') push(c, { kind: 'notice', what: 'compaction', text: 'The conversation was compacted', at }); return; }
  const m = j.message, content = !m ? [] : typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? m.content : [];
  if (j.type === 'user') {
    let said = '', pictures = 0;
    for (const b of content) {
      if (!b) continue;
      if (b.type === 'tool_result') { const t = c.tools.get(b.tool_use_id); if (t) { t.status = b.is_error ? 'failed' : 'completed'; c.rev++; } }
      else if (j.isMeta || j.isCompactSummary) continue;   // written by Claude Code, not typed
      else if (b.type === 'text' && typeof b.text === 'string') said += (said ? '\n' : '') + b.text;
      else if (b.type === 'image') pictures++;
    }
    if (/^\[Request interrupted by user/.test(said.trim())) { push(c, { kind: 'notice', what: 'stopped', text: 'Stopped by you', at }); return; }
    said = claudeTyped(said);
    if (said || pictures) push(c, { kind: 'user', text: clip(said, TEXT_MAX), pictures, at });
    return;
  }
  if (j.type !== 'assistant') return;
  const made = m && m.model === '<synthetic>';   // Claude Code's own words (a problem reaching the model, for example), not the model's
  for (const b of content) {
    if (!b) continue;
    if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) push(c, made ? { kind: 'notice', what: 'problem', text: clip(b.text.trim(), 600), at } : { kind: 'agent', text: clip(b.text, TEXT_MAX), at });
    else if (b.type === 'tool_use' && b.id) c.tools.set(b.id, push(c, { kind: 'tool', id: String(b.id), ...claudeTool(b.name, b.input), status: 'in_progress', at }));
  }
}

// ----- Codex: the rollout file's "item_completed" events, one per finished item (checked with 0.165.0): UserMessage,
// AgentMessage, CommandExecution, McpToolCall, Reasoning. A step shows once it has finished. Its safety reviewer talks
// in a file of its own, so it never appears here. -----
function codexLine(c, line) {
  if (!(line.includes('"item_completed"') || line.includes('"turn_aborted"') || line.includes('"context_compacted"') || line.startsWith('{"type":"compacted"') || line.includes('"type":"error"') || line.includes('"type":"stream_error"'))) return;
  const j = parse(line); if (!j) return;
  const at = Date.parse(j.timestamp) || 0, p = j.payload || {};
  // a problem Codex reported, if it writes one (not seen in the maintainer's records; read so a failed turn is not silent here)
  if (j.type === 'event_msg' && (p.type === 'error' || p.type === 'stream_error') && typeof p.message === 'string' && p.message.trim()) { push(c, { kind: 'notice', what: 'problem', text: clip(p.message.trim(), 600), at }); return; }
  if (j.type === 'compacted' || (j.type === 'event_msg' && p.type === 'context_compacted')) { push(c, { kind: 'notice', what: 'compaction', text: 'The conversation was compacted', at }); return; }
  // a turn cut short: {"type":"turn_aborted","reason":"interrupted"} is Esc (seen in the maintainer's records, 2026-11-12); the same
  // words as Claude Code's, so a conversation reads the same whichever agent it is
  if (j.type === 'event_msg' && p.type === 'turn_aborted') { push(c, { kind: 'notice', what: 'stopped', text: p.reason === 'interrupted' ? 'Stopped by you' : 'The turn was stopped' + (p.reason ? ` (${one(p.reason, 40)})` : ''), at }); return; }
  if (j.type !== 'event_msg' || p.type !== 'item_completed' || !p.item || typeof p.item !== 'object') return;
  const it = p.item, parts = Array.isArray(it.content) ? it.content : [];
  if (it.id) { if (c.ids.has(it.id)) return; c.ids.add(it.id); }
  const text = parts.map((x) => (x && typeof x.text === 'string' ? x.text : '')).join('');
  const status = /fail|declin|error/i.test(String(it.status || '')) ? 'failed' : 'completed';
  if (it.type === 'UserMessage') { const pictures = parts.filter((x) => x && /image/i.test(String(x.type))).length; if (text.trim() || pictures) push(c, { kind: 'user', text: clip(text.trim(), TEXT_MAX), pictures, at }); }
  else if (it.type === 'AgentMessage') { if (text.trim()) push(c, { kind: 'agent', text: clip(text, TEXT_MAX), at }); }
  else if (it.type === 'Reasoning') return;
  else if (it.type === 'CommandExecution') push(c, { kind: 'tool', id: String(it.id || c.n), verb: 'execute', title: 'Ran ' + one(Array.isArray(it.command) ? it.command[it.command.length - 1] : it.command), status, at });
  else if (it.type === 'McpToolCall') push(c, { kind: 'tool', id: String(it.id || c.n), ...mcpTool(it.server, it.tool), status, at });
  else if (it.type === 'FileChange') push(c, { kind: 'tool', id: String(it.id || c.n), verb: 'edit', title: 'Changed files', status, at });
  else if (it.type === 'ImageView') push(c, { kind: 'tool', id: String(it.id || c.n), verb: 'read', title: 'Looked at a picture', status, at });
  else push(c, { kind: 'tool', id: String(it.id || c.n), verb: 'other', title: one(String(it.type || 'A step').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (x) => x.toUpperCase()).replace(/ ([A-Z])/g, (x) => x.toLowerCase()), 60), status, at });
}

// ----- Antigravity: a small database per conversation, one row per step in "steps", each a protobuf message (found in
// the maintainer's records with agy-steps.cjs, 2026-11-12; Antigravity 1.5.x; no promised format). What the rows hold:
//   step_type 14: what the person sent, text at step_payload 19 > 2
//   step_type 15: the agent's turn: what it said at 20 > 1, its thinking at 20 > 3 (left out, as for every agent)
//   any step whose metadata has 4 > 2: a tool it ran (4 > 2 the name, 4 > 3 its arguments as JSON); status 3 done, 7 failed
// The file is rewritten in place (not only added to), so each look reads the rows again, but only when it has changed. -----
function pbFields(buf) {   // every field of one message in order: [number, value] (a number, or the bytes of text or an inner message)
  const out = []; let i = 0;
  const varint = () => { let v = 0, mul = 1; for (;;) { if (i >= buf.length) throw new Error('cut short'); const b = buf[i++]; v += (b & 127) * mul; if (b < 128) return v; mul *= 128; } };
  while (i < buf.length) {
    const key = varint(), f = Math.floor(key / 8), ty = key % 8;
    if (f < 1) throw new Error('not a field');
    if (ty === 0) out.push([f, varint()]);
    else if (ty === 2) { const len = varint(); if (i + len > buf.length) throw new Error('cut short'); out.push([f, buf.subarray(i, i + len)]); i += len; }
    else if (ty === 1) i += 8; else if (ty === 5) i += 4; else throw new Error('unknown kind');
  }
  return out;
}
function pbAt(buf, ...pathTo) {   // the first value at a path of field numbers, or undefined
  let cur = buf;
  for (const f of pathTo) { if (!Buffer.isBuffer(cur)) return undefined; let fs_; try { fs_ = pbFields(cur); } catch { return undefined; } const hit = fs_.find(([n]) => n === f); if (!hit) return undefined; cur = hit[1]; }
  return cur;
}
const pbText = (v) => (Buffer.isBuffer(v) ? v.toString('utf8') : '');
function agyTool(name, args) {
  let a = {}; try { a = JSON.parse(args || '{}') || {}; } catch { a = {}; }
  const n = String(name || ''), file = a.Path || a.AbsolutePath || a.TargetFile || a.FilePath || '';
  // an MCP server's tool: {"ServerName":"doughnut","ToolName":"crew","Arguments":{…}} (seen 2026-11-13, Antigravity 1.5.7)
  if (n === 'call_mcp_tool') return mcpTool(a.ServerName || 'MCP', a.ToolName || 'a tool');
  // it reads a tool's description from a file of its own before its first use (…\antigravity-cli\mcp\<server>\<tool>.json)
  const desc = /[\\/]mcp[\\/]([^\\/]+)[\\/]([^\\/]+)\.json$/i.exec(String(file));
  if (n === 'read_file' && desc) { const t = mcpTool(desc[1], desc[2]); return { verb: 'read', title: 'Looked up ' + t.title.replace(/^Used /, '').replace(/^App tool: (.+)$/, 'the app tool "$1"') }; }
  if (n === 'run_command') return { verb: 'execute', title: 'Ran ' + one(a.CommandLine || a.Command) };
  if (/^(read_file|view_file|view_code_item)$/.test(n)) return { verb: 'read', title: 'Read ' + base(file) };
  if (/^(list_dir|find_by_name)$/.test(n)) return { verb: 'read', title: 'Looked in ' + base(a.DirectoryPath || a.SearchDirectory || file || 'a folder') };
  if (/^(grep_search|codebase_search|search)/.test(n)) return { verb: 'search', title: 'Searched for ' + one(a.Query || a.SearchPath || '', 60) };
  if (/^(write_to_file|replace_file_content|multi_replace_file_content|edit_file|create_file)$/.test(n)) return { verb: 'edit', title: 'Changed ' + base(file) };
  if (/^(read_url_content|search_web|web_search|fetch)/.test(n)) return { verb: 'fetch', title: 'Fetched ' + one(a.Url || a.query || a.Query || '', 70) };
  return { verb: 'other', title: 'Used ' + one(n.replace(/_/g, ' '), 40) };
}
const agySeen = new Map();   // file -> { stamp, res }
function antigravity(dir, id, have) {
  if (!ID.test(String(id || ''))) return null;
  const file = path.join(dir, id + '.db'), fs = require('fs');
  let stamp; try { stamp = [file, file + '-wal'].map((f) => { try { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; } catch { return '-'; } }).join('|'); } catch { return null; }
  if (stamp.startsWith('-')) { agySeen.delete(file); return null; }
  let c = agySeen.get(file);
  if (!c || c.stamp !== stamp) {
    let db; const items = [];
    try {
      db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
      const rows = db.prepare('SELECT idx, step_type, status, metadata, CASE WHEN step_type IN (14, 15) THEN step_payload END AS p FROM steps ORDER BY idx').all();
      for (const r of rows.slice(-KEEP * 2)) {
        const meta = r.metadata ? Buffer.from(r.metadata) : null, p = r.p ? Buffer.from(r.p) : null;
        const at = (Number(pbAt(meta, 1, 1)) || 0) * 1000, n = Number(r.idx) || 0;
        if (r.step_type === 14) { const t = pbText(pbAt(p, 19, 2)).trim(); if (t) items.push({ kind: 'user', text: clip(t, TEXT_MAX), pictures: 0, at, n: n * 2 + 1 }); continue; }
        if (r.step_type === 15) { const t = pbText(pbAt(p, 20, 1)).trim(); if (t) items.push({ kind: 'agent', text: clip(t, TEXT_MAX), at, n: n * 2 + 1 }); continue; }
        const name = pbText(pbAt(meta, 4, 2)); if (!name) continue;
        items.push({ kind: 'tool', id: 'g' + n, ...agyTool(name, pbText(pbAt(meta, 4, 3))), status: r.status === 3 ? 'completed' : r.status === 7 ? 'failed' : 'in_progress', at, n: n * 2 + 1 });
      }
    } catch { return null; } finally { try { db && db.close(); } catch { /* already closed */ } }
    const keep = items.slice(-KEEP);
    c = { stamp, res: { rev: 'g' + require('crypto').createHash('sha1').update(JSON.stringify(keep)).digest('hex').slice(0, 16), cut: items.length > KEEP, items: keep } };
    agySeen.set(file, c);
  }
  if (c.res.rev === have) return { rev: c.res.rev, same: true };
  return { rev: c.res.rev, cut: c.res.cut, items: c.res.items.map((it) => ({ ...it })) };
}

// ----- OpenCode 2: one database for every conversation (Agent homes/opencode/data/opencode/opencode.db), one row per
// message in "session_message" (checked with 2.2.7 on 2026-11-14): "user" (text, files), "assistant" (content: text,
// reasoning, tool { id, name, state { status, input } }), "synthetic" (instructions it read: left out) and "idle" (outcome:
// "interrupted" when you stopped it). A tool from an MCP server is named "<server>_<tool>". Compaction: not seen yet; a
// message of a kind with "compact" in its name is shown as the same notice the other agents give.
function ocTool(name, input) {
  const i = input && typeof input === 'object' ? input : {}, n = String(name || ''), file = i.filePath || i.file_path || i.path || '';
  if (n === 'read') return { verb: 'read', title: 'Read ' + base(file) };
  if (n === 'edit' || n === 'patch' || n === 'apply_patch') return { verb: 'edit', title: 'Changed ' + base(file) };
  if (n === 'write') return { verb: 'edit', title: 'Wrote ' + base(file) };
  if (n === 'shell' || n === 'bash') return { verb: 'execute', title: 'Ran ' + one(i.command) };
  if (n === 'execute') return { verb: 'execute', title: 'Ran a small script' };
  if (n === 'grep' || n === 'glob' || n === 'list') return { verb: 'search', title: 'Searched for ' + one(i.pattern || i.path || '', 60) };
  if (n === 'webfetch') return { verb: 'fetch', title: 'Fetched ' + one(i.url, 70) };
  if (n === 'websearch') return { verb: 'fetch', title: 'Searched the web for ' + one(i.query, 60) };
  if (n === 'subagent' || n === 'task') return { verb: 'think', title: 'Asked a helper: ' + one(i.description || i.prompt, 70) };
  if (n === 'todowrite' || n === 'todo') return { verb: 'think', title: 'Updated its to-do list' };
  const mcp = /^([A-Za-z0-9-]+)_(.+)$/.exec(n);
  if (mcp && !/^(opencode|experimental)$/.test(mcp[1])) return mcpTool(mcp[1], mcp[2]);
  return { verb: 'other', title: 'Used ' + one(n.replace(/_/g, ' '), 40) };
}
const ocSeen = new Map();   // session -> { stamp, res }
const OC_ID = /^ses_[A-Za-z0-9]{10,60}$/;
function opencode(dir, id, have) {
  if (!OC_ID.test(String(id || ''))) return null;
  const file = path.join(dir, 'opencode.db'), fs = require('fs');
  const stamp = [file, file + '-wal'].map((f) => { try { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; } catch { return '-'; } }).join('|');
  if (stamp.startsWith('-')) { ocSeen.delete(id); return null; }
  let c = ocSeen.get(id);
  if (!c || c.stamp !== stamp) {
    let db; const items = [];
    try {
      db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
      const rows = db.prepare('SELECT type, seq, time_created AS t, data FROM session_message WHERE session_id = ? ORDER BY seq').all(id);
      if (!rows.length) return null;
      let n = 0;
      for (const r of rows.slice(-KEEP * 2)) {
        const d = parse(r.data) || {}, at = Number(r.t) || 0;
        if (r.type === 'user') { const t = String(d.text || '').trim(); if (t) items.push({ kind: 'user', text: clip(t, TEXT_MAX), pictures: Array.isArray(d.files) ? d.files.length : 0, at, n: ++n }); continue; }
        if (r.type === 'idle') { if (d.outcome === 'interrupted') items.push({ kind: 'notice', what: 'stopped', text: 'Stopped by you', at, n: ++n }); continue; }
        if (/compact/i.test(r.type)) { items.push({ kind: 'notice', what: 'compaction', text: 'The conversation was compacted', at, n: ++n }); continue; }
        if (r.type !== 'assistant') continue;
        for (const b of Array.isArray(d.content) ? d.content : []) {
          if (!b) continue;
          if (b.type === 'text' && String(b.text || '').trim()) items.push({ kind: 'agent', text: clip(b.text, TEXT_MAX), at, n: ++n });
          else if (b.type === 'tool') {
            const st = (b.state && b.state.status) || '';
            items.push({ kind: 'tool', id: String(b.id || 'o' + n), ...ocTool(b.name, b.state && b.state.input), status: st === 'completed' ? 'completed' : /error|fail/.test(st) ? 'failed' : 'in_progress', at, n: ++n });
          }
        }
        if (d.error && d.error.type && d.error.type !== 'aborted' && d.error.message) items.push({ kind: 'notice', what: 'problem', text: clip(String(d.error.message), 600), at, n: ++n });
      }
    } catch { return null; } finally { try { db && db.close(); } catch { /* already closed */ } }
    const keep = items.slice(-KEEP);
    c = { stamp, res: { rev: 'o' + require('crypto').createHash('sha1').update(JSON.stringify(keep)).digest('hex').slice(0, 16), cut: items.length > KEEP, items: keep } };
    ocSeen.set(id, c);
  }
  if (c.res.rev === have) return { rev: c.res.rev, same: true };
  return { rev: c.res.rev, cut: c.res.cut, items: c.res.items.map((it) => ({ ...it })) };
}

// ----- Goose: one database for every conversation (Agent homes/goose/data/sessions/sessions.db), one row per message in
// "messages" (checked with 1.60.2 on 2026-11-24): role user or assistant; content_json a list of parts: text, thinking
// (left out), toolRequest { id, toolCall.value { name, arguments } } and toolResponse { id, toolResult { status, value
// { isError } } } (a response comes in a later "user" row); metadata_json userVisible false for its own notes (the time
// and folder it adds to each turn: left out). A tool from an MCP server is named "<server>__<tool>". Stopping and
// compaction: not seen yet; a part of a kind with "compact" or "cancel" in its name gives the same notice as the others.
function gooseTool(name, input) {
  const i = input && typeof input === 'object' ? input : {}, n = String(name || ''), file = i.path || i.file_path || '';
  const mcp = /^([A-Za-z0-9-]+)__(.+)$/.exec(n);
  if (mcp && mcp[1] !== 'developer') return mcpTool(mcp[1], mcp[2]);
  const t = mcp ? mcp[2] : n;
  if (t === 'write') return { verb: 'edit', title: 'Wrote ' + base(file) };
  if (t === 'edit' || t === 'text_editor') return { verb: 'edit', title: 'Changed ' + base(file) };
  if (t === 'read' || t === 'read_image' || t === 'view') return { verb: 'read', title: 'Read ' + base(file || i.source) };
  if (t === 'shell') return { verb: 'execute', title: 'Ran ' + one(i.command) };
  if (t === 'tree' || t === 'search' || t === 'grep' || t === 'glob') return { verb: 'search', title: 'Looked in ' + base(file || i.pattern || '') };
  if (/fetch|web/.test(t)) return { verb: 'fetch', title: 'Fetched ' + one(i.url || i.query, 70) };
  if (/summon|subagent|delegate/.test(t)) return { verb: 'think', title: 'Asked a helper: ' + one(i.task || i.prompt || i.instructions, 70) };
  if (/todo/.test(t)) return { verb: 'think', title: 'Updated its to-do list' };
  return { verb: 'other', title: 'Used ' + one(t.replace(/_/g, ' '), 40) };
}
const gooseSeen = new Map();   // session -> { stamp, res }
const GOOSE_ID = /^\d{8}_\d{1,6}$/;
function goose(dir, id, have) {
  if (!GOOSE_ID.test(String(id || ''))) return null;
  const file = path.join(dir, 'sessions.db'), fs = require('fs');
  const stamp = [file, file + '-wal'].map((f) => { try { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; } catch { return '-'; } }).join('|');
  if (stamp.startsWith('-')) { gooseSeen.delete(id); return null; }
  let c = gooseSeen.get(id);
  if (!c || c.stamp !== stamp) {
    let db; const items = [], tools = new Map();
    try {
      db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true });
      const rows = db.prepare('SELECT role, content_json AS c, metadata_json AS m, created_timestamp AS t FROM messages WHERE session_id = ? ORDER BY id').all(id);
      if (!rows.length) return null;
      let n = 0;
      for (const r of rows.slice(-KEEP * 2)) {
        const meta = parse(r.m) || {}, at = (Number(r.t) || 0) * 1000, parts = parse(r.c);
        if (meta.userVisible === false || !Array.isArray(parts)) continue;
        for (const p of parts) {
          if (!p || !p.type) continue;
          if (p.type === 'text' && String(p.text || '').trim()) items.push(r.role === 'user' ? { kind: 'user', text: clip(p.text, TEXT_MAX), pictures: 0, at, n: ++n } : { kind: 'agent', text: clip(p.text, TEXT_MAX), at, n: ++n });
          else if (p.type === 'image' && r.role === 'user') { const last = items[items.length - 1]; if (last && last.kind === 'user') last.pictures++; }
          else if (p.type === 'toolRequest') {
            const call = (p.toolCall && p.toolCall.value) || {};
            const it = { kind: 'tool', id: String(p.id || 'g' + n), ...gooseTool(call.name, call.arguments), status: 'in_progress', at, n: ++n };
            items.push(it); tools.set(it.id, it);
          } else if (p.type === 'toolResponse') {
            const it = tools.get(String(p.id || '')), res = p.toolResult || {};
            if (it) it.status = res.status === 'success' && !(res.value && res.value.isError) ? 'completed' : 'failed';
          } else if (/compact/i.test(p.type)) items.push({ kind: 'notice', what: 'compaction', text: 'The conversation was compacted', at, n: ++n });
          else if (/cancel|interrupt/i.test(p.type)) items.push({ kind: 'notice', what: 'stopped', text: 'Stopped by you', at, n: ++n });
        }
      }
    } catch { return null; } finally { try { db && db.close(); } catch { /* already closed */ } }
    const keep = items.slice(-KEEP);
    c = { stamp, res: { rev: 'g' + require('crypto').createHash('sha1').update(JSON.stringify(keep)).digest('hex').slice(0, 16), cut: items.length > KEEP, items: keep } };
    gooseSeen.set(id, c);
  }
  if (c.res.rev === have) return { rev: c.res.rev, same: true };
  return { rev: c.res.rev, cut: c.res.cut, items: c.res.items.map((it) => ({ ...it })) };
}

// One conversation as items. have: the "rev" of the last answer, so an unchanged conversation answers { rev, same: true }.
// Answers null when there is no record (yet).
const ID = /^[0-9a-f-]{36}$/i;
function claude(dir, id, have) { return ID.test(String(id || '')) ? read(path.join(dir, id + '.jsonl'), claudeLine, have) : null; }
function codex(home, id, have) { return ID.test(String(id || '')) ? read(require('./usage-read').codexFile(home, id), codexLine, have) : null; }

module.exports = { antigravity, claude, codex, goose, opencode };
