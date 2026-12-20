// Version groups and links between items (feature area, agreed with the maintainer 2026-11-06; design in design notes.md). A group
// is "<Name>.versions.md" in a project's assets (order and pick, read with src/06d-versions.js); "made from" is a line in
// a file's notes. This part lists, saves and makes groups, works out where a file is used, and opens "made from" files
// elsewhere on the PC (never programs or scripts, the same rule as opening a file from assets).
const { ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { assetsDir, boardsDir, mcpBoards, pageTitle, pagesDir, readJson, safe, writeText } = require('./util');
const V = require('../src/06d-versions.js');

const MAX_VERSIONS = 200;
const groupFile = (pid, id) => path.join(assetsDir(pid), safe(id + V.VERSIONS_EXT));
function groups(pid) {
  let names = []; try { names = fs.readdirSync(assetsDir(pid)).filter((n) => n.toLowerCase().endsWith(V.VERSIONS_EXT)); } catch { return []; }
  return names.map((n) => {
    let text; try { text = fs.readFileSync(path.join(assetsDir(pid), n), 'utf8'); } catch { return null; }   // locked or unreadable: left out, never an error
    const id = V.groupId(n), g = V.parseGroup(text, id);
    g.list.forEach((v) => { v.missing = !fs.existsSync(path.join(assetsDir(pid), v.file)); });
    return { id, ...g };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}
const findGroup = (pid, q) => { const s = String(q || '').trim().toLowerCase().replace(/\.versions\.md$/, ''); return groups(pid).find((g) => g.id.toLowerCase() === s || g.name.toLowerCase() === s) || null; };
// Checks a group before it is written: plain file names in assets, no doubles, a pick in range
function clean(g) {
  const seen = new Set(), list = [];
  for (const v of (g.list || []).slice(0, MAX_VERSIONS)) {
    const file = path.basename(String((v && v.file) || '').replace(/^assets[\\/]/i, '')).trim();
    if (!file || file.toLowerCase().endsWith(V.VERSIONS_EXT) || seen.has(file.toLowerCase())) continue;
    seen.add(file.toLowerCase()); list.push({ file, note: String((v && v.note) || '').replace(/\s+/g, ' ').trim().slice(0, 200) });
  }
  const pick = Math.min(Math.max(1, Number(g.pick) || list.length), list.length);
  return { name: String(g.name || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Versions', pick: list.length ? pick : 0, list, rest: Array.isArray(g.rest) ? g.rest.map(String) : [] };
}
function save(pid, id, g) { const c = clean(g); writeText(groupFile(pid, id), V.groupText(c)); return { id, ...c }; }
// A new group: its file is named after it, made unique ("Dragon concept 2.versions.md")
function make(pid, name, files) {
  const base = safe(String(name || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Versions');
  let id = base, n = 2; while (fs.existsSync(groupFile(pid, id))) id = `${base} ${n++}`;
  return save(pid, id, { name: String(name || base), list: (files || []).map((f) => (typeof f === 'string' ? { file: f } : f)), pick: (files || []).length });
}
// Where a file (or a group) shows: boards with its card or its group's card, pages that show it or its group
function usedIn(pid, file) {
  const out = [], mine = groups(pid).filter((g) => g.id === file || g.list.some((v) => v.file === file)), ids = new Set(mine.map((g) => g.id));
  let boards = []; try { boards = mcpBoards({ id: pid, dir: path.dirname(boardsDir(pid)) }); } catch { /* none */ }
  for (const b of boards) {
    const items = ((readJson(path.join(boardsDir(pid), b.id + '.json'), {}) || {}).items || []);
    if (items.some((it) => (it.file && (it.file === file || it.file.split('/')[0] === file)) || (it.type === 'versions' && ids.has(it.group)))) out.push({ kind: 'board', id: b.id, title: b.title });
  }
  let pages = []; try { pages = fs.readdirSync(pagesDir(pid)).filter((n) => /\.(md|html)$/i.test(n)); } catch { /* none */ }
  const enc = encodeURIComponent(file);
  for (const n of pages) {
    let t = ''; try { t = fs.readFileSync(path.join(pagesDir(pid), n), 'utf8'); } catch { continue; }
    const viaGroup = mine.some((g) => new RegExp('^:::versions\\s+(' + [g.name, g.id].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\s*$', 'im').test(t));
    if (t.includes(file) || t.includes(enc) || viaGroup) out.push({ kind: /\.html$/i.test(n) ? 'html' : 'page', id: n.replace(/\.(md|html)$/i, ''), title: /\.md$/i.test(n) ? pageTitle(t, n.slice(0, -3)) : n.slice(0, -5) });
  }
  return out;
}
// "made from" a file elsewhere on the PC: open it in its own program, as files in assets are (never programs or scripts)
function openOutside(p) {
  const f = String(p || '').trim();
  if (!path.isAbsolute(f)) return 'That is not a full path, so it cannot be opened.';
  if (require('./files').BLOCKED_OPEN.test(f.replace(/[. ]+$/, '')) || f.includes(':', 2)) return 'Blocked: this app will not launch programs, scripts or shortcuts.';
  if (!fs.existsSync(f)) return 'Not found: ' + f + ' (it may have been moved or deleted).';
  return shell.openPath(f);
}

ipcMain.handle('versions-list', (e, pid) => groups(pid));
ipcMain.handle('versions-save', (e, pid, id, g) => { if (!fs.existsSync(groupFile(pid, id))) throw new Error('That version group was not found.'); return save(pid, id, g); });
ipcMain.handle('versions-make', (e, pid, name, files) => make(pid, name, files));
ipcMain.handle('used-in', (e, pid, file) => usedIn(pid, String(file || '')));
ipcMain.handle('open-outside', (e, p) => openOutside(p));
Object.assign(module.exports, { MAX_VERSIONS, findGroup, groupFile, groups, make, save, usedIn });
