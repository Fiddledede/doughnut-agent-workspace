// Recently deleted (feature area, agreed with the maintainer 2026-10-23): a "soft delete". Pages, boards, files (with their notes),
// HTML pages and whole projects are moved into the workspace's ".recently-deleted" folder, one folder per batch, and kept
// there for HOLD_DAYS. The Files tab lists them with Restore and "Delete now"; after HOLD_DAYS they go on to the Recycle
// Bin. Everything is on disk (held.json in each batch), so a restart or a moved workspace keeps the list. A log of every
// delete, restore and removal (log.jsonl) stays in the same folder after the items themselves have gone.
const { ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { inside } = require('../backup');
const { S } = require('./state');
const { assetsDir, boardFile, htmlFile, noteSelf, pageFile, pageTitle, pdir, readJson, safe, writeJson } = require('./util');

const HOLD_DAYS = 30, DAY = 86400000;
const holdRoot = () => path.join(S.root, '.recently-deleted');
const batchDir = (b) => path.join(holdRoot(), safe(String(b)));
const KINDS = ['page', 'html', 'board', 'asset', 'project', 'card'];   // a card lives inside its board, so it is kept whole in held.json

// Where an item lives: a file with its notes counts as one item, so they leave and come back together.
function pathsOf(pid, kind, id) {
  if (kind === 'page') return [pageFile(pid, id), pageFile(pid, id) + '.comments.json'];   // a page's comments (main/comments.js) go and come back with it
  if (kind === 'html') return [htmlFile(pid, id), htmlFile(pid, id) + '.comments.json'];
  if (kind === 'board') return [boardFile(pid, id)];
  if (kind === 'project') return [pdir(pid)];
  const f = path.join(assetsDir(pid), safe(id)); return [f, f + '.md'];
}
function labelOf(pid, kind, id) {   // the name people know it by, read before it goes
  try {
    if (kind === 'page') return pageTitle(fs.readFileSync(pageFile(pid, id), 'utf8'), id);
    if (kind === 'board') return readJson(boardFile(pid, id), {}).title || id;
    if (kind === 'project') return readJson(path.join(pdir(pid), 'project.json'), {}).title || pid;
  } catch { /* falls back to its name */ }
  return String(id);
}
const projectTitle = (pid) => readJson(path.join(pdir(pid), 'project.json'), null)?.title || null;

function readBatch(b) {
  const dir = batchDir(b), j = readJson(path.join(dir, 'held.json'), null);
  if (j && j.v === 2 && Array.isArray(j.items)) return j;
  if (Array.isArray(j)) {   // the first holding folder (2026-10-21) kept only a list of places: read it as files deleted by you
    let at = Date.now(); try { at = fs.statSync(dir).mtimeMs; } catch { /* now */ }
    return { v: 2, at, by: null, items: j.filter((r) => typeof r === 'string').map((r) => ({ kind: 'asset', pid: r.split(/[\\/]/)[1] || '', id: path.basename(r), label: path.basename(r), paths: [r] })) };
  }
  return null;
}
function writeBatch(b, j) { fs.mkdirSync(batchDir(b), { recursive: true }); fs.writeFileSync(path.join(batchDir(b), 'held.json'), JSON.stringify(j)); }   // a batch of cards only has no files, so no folder yet
// Only places inside the workspace, never "..": held.json could have been edited by hand.
const placeOf = (rel) => { const f = path.join(S.root, rel); return !String(rel).split(/[\\/]/).includes('..') && inside(f, S.root) ? f : null; };
const heldOf = (b, rel) => path.join(batchDir(b), rel);

function log(event, batch, by, items) {
  try {
    const f = path.join(holdRoot(), 'log.jsonl'); fs.mkdirSync(holdRoot(), { recursive: true });
    fs.appendFileSync(f, JSON.stringify({ at: Date.now(), event, batch, by: by || null, items: items.map((x) => ({ kind: x.kind, pid: x.pid, id: x.id, label: x.label })) }) + '\n');
    if (fs.statSync(f).size > 1 << 20) { const lines = fs.readFileSync(f, 'utf8').trim().split('\n'); fs.writeFileSync(f, lines.slice(-Math.floor(lines.length / 2)).join('\n') + '\n'); }   // over 1 MB: keep the newer half
  } catch { /* the log is a record, never a reason for a delete to fail */ }
}

// items: [{ pid, kind, id, label? }]; by: null for you, or { label, session } for an agent (feature area).
function hold(items, by) {
  const batch = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kept = [], failed = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!KINDS.includes(it && it.kind)) { failed.push(String(it && it.id)); continue; }
    if (it.kind === 'card') {   // the caller has taken it off its board; kept here with its place, so it can go back
      if (!it.card || !it.card.id || !it.bid) { failed.push(String(it.id)); continue; }
      kept.push({ kind: 'card', pid: String(it.pid), id: String(it.card.id), bid: String(it.bid), label: String(it.label || 'A card').slice(0, 200), card: it.card, index: Number(it.index) || 0, paths: [] }); continue;
    }
    let paths; try { paths = pathsOf(it.pid, it.kind, it.id).filter((f) => fs.existsSync(f)); } catch { failed.push(String(it.id)); continue; }
    if (!paths.length) continue;   // already gone
    const label = (typeof it.label === 'string' && it.label.trim()) ? it.label.trim().slice(0, 200) : labelOf(it.pid, it.kind, it.id);
    const moved = [];
    try {
      for (const from of paths) {
        const rel = path.relative(S.root, from), to = heldOf(batch, rel); fs.mkdirSync(path.dirname(to), { recursive: true });
        if (by) require('./history').expectAgent(from, by.label, by.session);   // page history says which agent deleted it
        noteSelf(from); fs.renameSync(from, to); moved.push(rel);
      }
      kept.push({ kind: it.kind, pid: String(it.pid), id: String(it.id), label, paths: moved });
    } catch {   // open in another program: what moved goes back, and it stays where it is
      for (const rel of moved.reverse()) { try { fs.renameSync(heldOf(batch, rel), path.join(S.root, rel)); } catch { /* stays held */ } }
      failed.push(String(it.id));
    }
  }
  if (!kept.length) { try { fs.rmSync(batchDir(batch), { recursive: true, force: true }); } catch { /* nothing there */ } return { batch: null, failed }; }
  writeBatch(batch, { v: 2, at: Date.now(), by: by || null, items: kept }); log('deleted', batch, by, kept);
  return { batch, failed };
}

function dropIfEmpty(b, j) {
  if (j.items.length) { writeBatch(b, j); return; }
  try { fs.rmSync(batchDir(b), { recursive: true, force: true }); } catch { /* tried again later */ }
}
// Puts items back (all of a batch, or one by its place in the list). Never overwrites something new with the same name,
// and never brings a page or file back into a project that is itself deleted (it would come back as a broken project).
function restore(b, index) {
  const j = readBatch(b); if (!j) return { restored: 0, clashes: [], noProject: [], noBoard: [] };
  const picked = index == null ? j.items.map((x, i) => i) : [Number(index)];
  let restored = 0; const clashes = [], noProject = [], noBoard = [], done = [];
  for (const i of picked) {
    const it = j.items[i]; if (!it) continue;
    if (it.kind === 'card') {   // back onto its board, at its old place, unless the board is gone or already has it
      const bf = boardFile(it.pid, it.bid), board = fs.existsSync(bf) ? readJson(bf, null) : null;
      if (!board) { noBoard.push(it.label); continue; }
      board.items = board.items || []; if (board.items.some((x) => x.id === it.card.id)) { clashes.push(it.label); continue; }
      board.items.splice(Math.min(it.index, board.items.length), 0, it.card); writeJson(bf, board); restored++; done.push(i); continue;
    }
    const places = it.paths.map(placeOf);
    if (places.some((f) => !f)) { clashes.push(it.label); continue; }
    if (it.kind !== 'project' && !fs.existsSync(path.join(pdir(it.pid), 'project.json'))) { noProject.push(it.label); continue; }
    if (places.some((f) => fs.existsSync(f))) { clashes.push(it.label); continue; }   // something new took its name meanwhile
    try { it.paths.forEach((rel, k) => { fs.mkdirSync(path.dirname(places[k]), { recursive: true }); noteSelf(places[k]); fs.renameSync(heldOf(b, rel), places[k]); }); restored++; done.push(i); }
    catch { clashes.push(it.label); }
  }
  const back = done.map((i) => j.items[i]); j.items = j.items.filter((x, i) => !done.includes(i));
  if (back.length) log('restored', b, null, back);
  dropIfEmpty(b, j);
  return { restored, clashes, noProject, noBoard };
}
// Sends items on to the Recycle Bin (a card has no file, so it is simply gone): each goes back to its own place first (when that is free), so restoring it from
// the Recycle Bin later still puts it in the right place.
async function remove(b, index, event = 'deleted-now') {
  const j = readBatch(b); if (!j) return { removed: 0 };
  const picked = index == null ? j.items.map((x, i) => i) : [Number(index)];
  const gone = [];
  for (const i of picked) {
    const it = j.items[i]; if (!it) continue;
    let ok = true;
    for (const rel of it.paths) {
      const held = heldOf(b, rel); if (!fs.existsSync(held)) continue;
      let at = held; const place = placeOf(rel);
      if (place && !fs.existsSync(place)) { try { fs.mkdirSync(path.dirname(place), { recursive: true }); noteSelf(place); fs.renameSync(held, place); at = place; } catch { /* trashed from where it is held */ } }
      try { noteSelf(at); await shell.trashItem(at); } catch { ok = false; if (at !== held) { try { fs.renameSync(at, held); } catch { /* left where it is */ } } }
    }
    if (ok) gone.push(i);
  }
  const out = gone.map((i) => j.items[i]); j.items = j.items.filter((x, i) => !gone.includes(i));
  if (out.length) log(event, b, null, out);
  dropIfEmpty(b, j);
  return { removed: out.length };
}
function batches() { try { return fs.readdirSync(holdRoot(), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; } }
// At start, after a workspace switch and every few hours: anything held longer than HOLD_DAYS goes to the Recycle Bin.
async function expireOld() {
  for (const b of batches()) { const j = readBatch(b); if (j && Date.now() - j.at > HOLD_DAYS * DAY) await remove(b, undefined, 'expired'); }
}
setInterval(() => { if (S.root) expireOld().catch(() => {}); }, 6 * 3600000).unref();
function list() {
  const out = [];
  for (const b of batches()) {
    const j = readBatch(b); if (!j) continue;
    j.items.forEach((it, i) => out.push({ batch: b, index: i, at: j.at, by: j.by ? j.by.label || 'an agent' : null, kind: it.kind, pid: it.pid, id: it.id, label: it.label,
      project: it.kind === 'project' ? null : projectTitle(it.pid), daysLeft: Math.max(0, Math.ceil((j.at + HOLD_DAYS * DAY - Date.now()) / DAY)) }));
  }
  return out.sort((a, b) => b.at - a.at);
}

ipcMain.handle('hold-delete', (e, items) => hold(items, null));
ipcMain.handle('undo-delete', (e, batch) => restore(batch));
ipcMain.handle('deleted-list', () => list());
ipcMain.handle('deleted-restore', (e, batch, index) => restore(batch, index));
ipcMain.handle('deleted-remove', (e, batch, index) => remove(batch, index));

Object.assign(module.exports, { hold, restore, remove, expireOld, list, HOLD_DAYS });
