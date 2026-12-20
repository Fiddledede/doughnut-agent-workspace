// The activity log (feature area, agreed with the maintainer 2026-10-23): every call agents make to the app's tools (reads, changes,
// deletes, and refusals with the reason) and changes to project files from outside the app ("who is unknown"). One file per
// month in the workspace's Activity folder (JSON lines, so adding one is cheap), kept KEEP_MONTHS months. Shell commands
// and files an agent edits directly do not come through here, so they only show as outside changes, without a name.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { logProblem, mcpProject, toWin } = require('./util');

const KEEP_MONTHS = 3, LIST_MAX = 3000;
const dir = () => path.join(S.root, 'Activity');
const monthOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const fileOf = (month) => path.join(dir(), month + '.jsonl');
// A session's tab title, told by the screen whenever it saves the tab list (pty id -> title)
const titles = new Map();
const setTitles = (map) => { titles.clear(); Object.entries(map || {}).forEach(([k, v]) => titles.set(Number(k), String(v || ''))); };
const titleOf = (pty) => titles.get(Number(pty)) || '';

function add(entry) {
  if (!S.root) return;
  const e = { t: Date.now(), ...entry };
  try { fs.mkdirSync(dir(), { recursive: true }); fs.appendFileSync(fileOf(monthOf(new Date(e.t))), JSON.stringify(e) + '\n', 'utf8'); }
  catch (err) { logProblem('Activity log', 'A line could not be written: ' + err.message, 'activity-write'); return; }
  toWin('activity-added', e);
}

// Which tools change things; the rest only read or show (the "Changes only" filter leaves them out)
const CHANGES = new Set(['create_project', 'create_board', 'add_card', 'write_page', 'edit_page', 'delete', 'restore_version', 'catalogue_report', 'ask_for_tool']);
const short = (v, n = 80) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
// What the call was about, in a few words, plus the thing it points at (opened from the log when it still exists)
function describe(tool, a) {
  const page = { kind: 'page', name: short(a.page || a.name) }, board = { kind: 'board', name: short(a.board || a.title) };
  switch (tool) {
    case 'list_projects': return { what: 'listed the projects' };
    case 'read_board': return { what: 'read the board', target: board };
    case 'read_page': return { what: 'read the page', target: page };
    case 'page_picture': return { what: 'took a picture of the page', target: page };
    case 'find': return { what: `searched for "${short(a.text, 60)}"` };
    case 'show_in_app': return a.file ? { what: 'showed you the file', target: { kind: 'asset', name: short(String(a.file).replace(/^assets[\\/]/, '')) } } : a.page ? { what: 'showed you the page', target: page } : { what: 'showed you the board', target: board };
    case 'offer_choices': return { what: `offered ${(a.options || []).length} options: ${short(a.question, 100)}` };
    case 'create_project': return { what: 'made the project', target: { kind: 'project', name: short(a.title) } };
    case 'create_board': return { what: 'made the board', target: { kind: 'board', name: short(a.title) } };
    case 'add_card': return { what: `added a ${short(a.kind, 10) || 'new'} card to`, target: board };
    case 'write_page': return { what: 'wrote the page', target: page };
    case 'edit_page': return { what: 'changed the page', target: page };
    case 'delete': return a.kind === 'card' ? { what: `deleted card ${short(a.card, 6)} on`, target: { kind: 'board', name: short(a.board) } }
      : { what: `deleted the ${a.kind === 'file' ? 'file' : short(a.kind, 10)}`, target: a.kind === 'file' ? { kind: 'asset', name: short(a.name) } : { kind: short(a.kind, 10), name: short(a.name) } };
    case 'crew': return { what: (a.tasks || []).length ? `proposed a crew of ${(a.tasks || []).length} tasks:` : 'read the crew', target: { kind: 'crew', name: short(a.crew) } };
    case 'task': return { what: a.action === 'ready' ? 'checked in with the crew' : `${{ claim: 'claimed', note: 'noted progress on', finish: 'finished', release: 'released' }[a.action] || short(a.action, 10)} task ${short(a.task, 4)} of the crew`, target: { kind: 'crew', name: short(a.crew) } };
    case 'file_info': return { what: 'read the details of the file', target: { kind: 'asset', name: short(String(a.file || '').replace(/^assets[\\/]/, '')) } };
    case 'comments': return { what: { add: 'commented on', reply: `replied to comment #${short(a.comment, 4)} on`, complete: `marked comment #${short(a.comment, 4)} completed on`, resolve: `marked comment #${short(a.comment, 4)} completed on` }[a.action] || 'read the comments on', target: page };
    case 'freesound': return a.action === 'download' ? { what: `downloaded Freesound sound ${short(a.sound, 12)} into`, target: { kind: 'project', name: short(a.project) } } : { what: `searched Freesound for "${short(a.query, 60)}"` };
    case 'project_memory': return a.action === 'archive' ? { what: `archived ${(a.sections || []).length} finished section${(a.sections || []).length === 1 ? '' : 's'} of`, target: { kind: 'page', name: 'Project notes' } } : { what: 'suggested a brief for the project' };
    case 'versions': return { what: a.add ? 'added a version to' : a.pick != null ? `picked V${short(a.pick, 4)} of` : 'read', target: { kind: 'versions', name: short(a.group) } };
    case 'history': return { what: `read the history of the ${a.kind === 'file' ? 'file' : short(a.kind, 10)}`, target: a.kind === 'file' ? { kind: 'asset', name: short(a.name) } : { kind: short(a.kind, 10), name: short(a.name) } };
    case 'restore_version': return { what: `brought back version ${short(a.version, 6)} of the ${a.kind === 'file' ? 'file' : short(a.kind, 10)}`, target: a.kind === 'file' ? { kind: 'asset', name: short(a.name) } : { kind: short(a.kind, 10), name: short(a.name) } };
    case 'ask_for_tool': return { what: `asked you to switch on ${short(a.server, 40)}: ${short(a.why, 100)}` };
    case 'code_project': return { what: a.action === 'setup' ? (a.folder === 'none' ? 'switched off code for' : a.folder ? 'set up the code folder of' : 'set the Run command of') : { run: 'ran', output: 'read the Run output of', stop: 'stopped', open: 'opened in your browser', changes: 'listed what changed in' }[a.action] || 'used code_project on', target: { kind: 'project', name: short(a.project) } };
    case 'catalogue_report': return { what: `reported to the Catalogue: ${short(a.name || a.id || a.find_for, 60)}` };
    case 'manage_mcp_server': return { what: a.action === 'list' ? 'listed MCP servers' : `${a.action === 'add' ? 'added' : 'edited'} MCP server ${short(a.name || a.new_name, 60)}` };
    default: return { what: `used ${short(tool, 40)}` };
  }
}
// One tool call, after it ran: who (the session's agent and tab), what, which project, and how it ended
function fromTool(tool, args, who, err) {
  const a = args || {}, Terms = require('./terminals');
  let pid = '', project = short(a.project);
  if (a.project) { try { const p = mcpProject(a.project); pid = p.id; project = p.title; } catch { /* not a project; kept as given */ } }
  const { what, target } = describe(tool, a), msg = err ? short(err.message, 300) : '';
  const result = !err ? 'ok' : / said no\b/.test(msg) ? 'denied' : /Nobody answered/.test(msg) ? 'unanswered' : err.plain ? 'refused' : 'failed';
  add({ who: who.pty ? Terms.ptyAgent(who.pty) : '', pty: who.pty || 0, title: (who.pty && titles.get(who.pty)) || '', tool, what, target: target && target.name ? target : undefined,
    pid, project, change: CHANGES.has(tool) || (tool === 'manage_mcp_server' && a.action !== 'list') || (tool === 'versions' && !!(a.add || a.pick != null)) || (tool === 'comments' && ['add', 'reply', 'complete', 'resolve'].includes(a.action)) || (tool === 'crew' && (a.tasks || []).length > 0) || tool === 'project_memory' || (tool === 'freesound' && a.action === 'download') || (tool === 'code_project' && a.action === 'setup') || (tool === 'task' && !['note', 'ready'].includes(a.action)), result, reason: result === 'denied' ? (msg.match(/Their reason: (.*)$/) || [])[1] || '' : msg });
}
// Changes the file watcher saw that neither the app nor an agent using its tools made (main/files.js). Windows also tells
// the watcher when a file is only looked at (a listing, a picture shown, a sound played), so a file still there counts only
// if it was written, created or moved in within the last FRESH_MS (a regression test 2026-10-27: an agent's "ls" logged six files).
const FRESH_MS = 15000, lastSeen = new Map();   // full path -> the change time already logged
function fromOutside(list) {
  for (const c of list) {
    if (c.exists && c.full) {
      let st; try { st = fs.statSync(c.full); } catch { continue; }
      const when = Math.max(st.mtimeMs, st.ctimeMs, st.birthtimeMs);
      if (Date.now() - when > FRESH_MS || lastSeen.get(c.full) === when) continue;
      lastSeen.set(c.full, when); if (lastSeen.size > 500) lastSeen.delete(lastSeen.keys().next().value);
    }
    add({ outside: true, pid: c.pid, kind: c.kind, id: c.id, gone: !c.exists, change: true });
  }
}

function list() {
  const now = new Date(), out = [];
  for (let k = 0; k < KEEP_MONTHS && out.length < LIST_MAX; k++) {
    const f = fileOf(monthOf(new Date(now.getFullYear(), now.getMonth() - k, 1)));
    let lines = []; try { lines = fs.readFileSync(f, 'utf8').split('\n'); } catch { continue; }
    for (let i = lines.length - 1; i >= 0 && out.length < LIST_MAX; i--) { if (!lines[i]) continue; try { out.push(JSON.parse(lines[i])); } catch { /* a damaged line is skipped */ } }
  }
  return out;   // newest first
}
// Months older than KEEP_MONTHS go (at each start; nothing else is kept in the folder)
function tidy() {
  if (!S.root) return;
  const now = new Date(), keep = new Set(Array.from({ length: KEEP_MONTHS }, (x, k) => monthOf(new Date(now.getFullYear(), now.getMonth() - k, 1)) + '.jsonl'));
  let names = []; try { names = fs.readdirSync(dir()); } catch { return; }
  names.filter((n) => /^\d{4}-\d{2}\.jsonl$/.test(n) && !keep.has(n)).forEach((n) => { try { fs.unlinkSync(path.join(dir(), n)); } catch { /* tried again next start */ } });
}
ipcMain.handle('activity-list', () => list());
Object.assign(module.exports, { add, fromOutside, fromTool, list, setTitles, tidy, titleOf, KEEP_MONTHS });
