// Changes and page history (feature area, agreed with the maintainer 2026-11-06; design in design notes.md). Every version of every
// page, HTML page, board and asset file, whoever changed it: you, an agent through the app's tools, or anything writing the
// file directly. The store always holds the current version, so when anything changes a file the version before is
// already kept. The file watcher (main/files.js) is the one way in, so changes made outside the app's tools are kept too.
// Layout, in the workspace's History folder (so it moves and is backed up with the workspace):
//   objects/ab/<sha256>.gz (text) or .bin (files): each version's content, stored once however many versions share it
//   items/<project>/<kind>/<name>.jsonl: one line per version of one thing, oldest first
//   changes.jsonl: one line per version of anything, for "what this session changed"
// Kept: every version for KEEP_ALL_DAYS, then the last one of each day up to KEEP_DAYS; the current version always.
// Files over BIG are noted but not kept. Restoring and undoing write a new version, so nothing is ever overwritten.
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
const { S } = require('./state');
const { assetsDir, boardFile, boardsDir, htmlFile, logProblem, noteSelf, pageFile, pagesDir, projectsDir, readJson, safe, toWin } = require('./util');
const Diff = require('./diff');

const KEEP_ALL_DAYS = 30, KEEP_DAYS = 365, DAY = 86400000, BIG = 50 * 1048576;
const MERGE_MS = 5 * 60000;   // your own saves of one thing within this time are one version (typing saves often)
const LAUNCH = Date.now().toString(36);   // this run of the app: a tab's number is only unique within one run
const TEXT = new Set(['page', 'html', 'board']);
const KINDS = ['page', 'html', 'board', 'asset'];
const root = () => path.join(S.root, 'History');
const enc = (s) => encodeURIComponent(String(s)).replace(/\*/g, '%2A');
const indexFile = (pid, kind, id) => path.join(root(), 'items', enc(pid), kind, enc(id) + '.jsonl');
const objFile = (h, gz) => path.join(root(), 'objects', h.slice(0, 2), h + (gz ? '.gz' : '.bin'));
const changesFile = () => path.join(root(), 'changes.jsonl');
function fileOf(pid, kind, id) {
  if (kind === 'page') return pageFile(pid, id);
  if (kind === 'html') return htmlFile(pid, id);
  if (kind === 'board') return boardFile(pid, id);
  if (kind === 'asset') return path.join(assetsDir(pid), safe(id));   // names are cleaned by safe(), so nothing outside the project
  throw new Error('History keeps pages, HTML pages, boards and files only.');
}
// A full path back to what it is: { pid, kind, id }, or null when history does not keep it
function whatIs(full) {
  const rel = path.relative(projectsDir(), path.resolve(full)).split(path.sep);
  if (rel.length !== 3 || rel[0] === '..') return null;
  const [pid, sub, name] = rel;
  if (sub === 'pages' && /\.md$/i.test(name)) return { pid, kind: 'page', id: name.replace(/\.md$/i, '') };
  if (sub === 'pages' && /\.html$/i.test(name)) return { pid, kind: 'html', id: name.replace(/\.html$/i, '') };
  if (sub === 'boards' && /\.json$/i.test(name)) return { pid, kind: 'board', id: name.replace(/\.json$/i, '') };
  if (sub === 'assets' && !/\.tmp$/i.test(name)) return { pid, kind: 'asset', id: name };
  return null;
}

// ----- the store -----
const hashOf = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
function put(buf, gz) {
  const h = hashOf(buf), f = objFile(h, gz);
  if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.tmp'; fs.writeFileSync(t, gz ? zlib.gzipSync(buf) : buf); fs.renameSync(t, f); }
  return h;
}
function get(h, gz) {
  if (!h) return null;
  try { const b = fs.readFileSync(objFile(h, gz)); return gz ? zlib.gunzipSync(b) : b; } catch { return null; }
}
const cache = new Map();   // index file -> its versions
function versions(pid, kind, id) {
  const f = indexFile(pid, kind, id);
  if (cache.has(f)) return cache.get(f);
  let list = [];
  try { list = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { /* none yet */ }
  if (cache.size > 300) cache.clear();
  cache.set(f, list); return list;
}
function saveAll(pid, kind, id, list) {
  const f = indexFile(pid, kind, id); fs.mkdirSync(path.dirname(f), { recursive: true });
  const t = f + '.tmp'; fs.writeFileSync(t, list.map((v) => JSON.stringify(v)).join('\n') + (list.length ? '\n' : '')); fs.renameSync(t, f);
  cache.set(f, list);
}
// A version's content: text for pages and boards, a Buffer for files; null when gone or not kept
function contentOf(kind, v) {
  if (!v || v.gone || !v.h) return null;
  const b = get(v.h, TEXT.has(kind));
  return b === null ? null : TEXT.has(kind) ? b.toString('utf8') : b;
}

// ----- what changed between two versions -----
const boardOf = (t) => { try { const j = JSON.parse(t || '{}'); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
const cardName = (c) => (c.type === 'note' ? String(c.text || 'A note').split('\n')[0].slice(0, 70) : c.type === 'link' ? String(c.title || c.url || 'A link').slice(0, 70) : c.file ? String(c.file).replace(/^\d{10,}-/, '') : 'A card');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Cards added, removed and edited, and whether the order or the board's own settings changed
function cardChanges(beforeText, afterText) {
  const a = boardOf(beforeText), b = boardOf(afterText), A = new Map((a.items || []).map((c) => [c.id, c])), B = new Map((b.items || []).map((c) => [c.id, c]));
  const out = [];
  for (const [id, c] of B) if (!A.has(id)) out.push({ id, kind: 'added', name: cardName(c) });
  for (const [id, c] of A) if (!B.has(id)) out.push({ id, kind: 'removed', name: cardName(c) });
  for (const [id, c] of B) if (A.has(id) && !same(A.get(id), c)) out.push({ id, kind: 'edited', name: cardName(c), was: cardName(A.get(id)) });
  if (!same(a.order || null, b.order || null) || (a.sort || '') !== (b.sort || '') || !same(a.sortTags || null, b.sortTags || null)) out.push({ kind: 'order', name: 'The order of the cards' });
  if ((a.title || '') !== (b.title || '')) out.push({ kind: 'title', name: `Title: ${a.title || ''} → ${b.title || ''}` });
  return out;
}
function summary(kind, before, after) {
  if (TEXT.has(kind) && kind !== 'board') return Diff.lineCounts(before || '', after || '');
  if (kind === 'board') { const s = { added: 0, removed: 0, edited: 0, order: 0 }; for (const c of cardChanges(before, after)) if (s[c.kind] !== undefined) s[c.kind]++; return s; }
  return {};
}
// Takes back one board change (before -> after) in the board as it is now, card by card. only: one card's id. null when
// a later change touched the same card, so it cannot be done safely.
function cardsTakeBack(beforeText, afterText, nowText, only) {
  const a = boardOf(beforeText), b = boardOf(afterText), now = boardOf(nowText);
  const items = (now.items || []).slice(), at = (id) => items.findIndex((c) => c.id === id);
  const A = new Map((a.items || []).map((c) => [c.id, c])), B = new Map((b.items || []).map((c) => [c.id, c]));
  for (const id of new Set([...A.keys(), ...B.keys()])) {
    if (only && id !== only) continue;
    const was = A.get(id), became = B.get(id), k = at(id);
    if (same(was, became)) continue;
    if (!was) { if (k < 0) continue; if (!same(items[k], became)) return null; items.splice(k, 1); }   // added: take it off again
    else if (!became) { if (k >= 0) continue; items.splice(Math.min((a.items || []).findIndex((c) => c.id === id), items.length), 0, was); }   // removed: put it back
    else { if (k < 0 || !same(items[k], became)) return null; items[k] = was; }   // edited: back as it was
  }
  now.items = items;
  if (!only) for (const key of ['order', 'sort', 'sortTags', 'title']) if (!same(a[key], b[key]) && same(now[key], b[key])) { if (a[key] === undefined) delete now[key]; else now[key] = a[key]; }
  return JSON.stringify(now, null, 2);
}

// ----- recording -----
// Who made the next change to a file, when the app knows better than the watcher (restores, undos, an agent's delete)
const expected = new Map();   // full path -> { info, t }
function expect(full, info) { expected.set(path.resolve(full), { info, t: Date.now() }); }
const agentFromKey = (key) => { const m = /session-(\d+)\.txt$/i.exec(String(key || '')); return m ? Number(m[1]) : 0; };
// The agents' tabs open now, for a change nobody claims: who might have made it
function openTabs() { try { return [...require('./terminals').ptys.entries()].map(([id, p]) => ({ pty: id, agent: p.agentName || 'A terminal' })); } catch { return []; } }
function agentInfo(label, key) {
  const pty = agentFromKey(key), Terms = require('./terminals'), name = (pty && Terms.ptyAgent(pty)) || String(label || 'An agent').split(',')[0];
  return { by: 'agent', name, label: String(label || ''), pty, title: pty ? require('./activity').titleOf(pty) : '' };
}
const expectAgent = (full, label, session) => expect(full, { ...agentInfo(label, session), session: session || '' });
function record(pid, kind, id, info) {
  const full = fileOf(pid, kind, id), list = versions(pid, kind, id), last = list[list.length - 1], t = Date.now();
  let st = null; try { st = fs.statSync(full); } catch { /* gone */ }
  if (st && !st.isFile()) return null;   // a folder in assets (a model with its parts): not kept
  const v = { n: (last ? last.n : 0) + 1, t, ...info, launch: LAUNCH };
  if (!st) { if (!last || last.gone) return null; v.gone = true; }
  else if (st.size > BIG) {
    if (last && last.big && last.size === st.size && last.m === st.mtimeMs) return null;
    Object.assign(v, { big: true, size: st.size, m: st.mtimeMs });
  } else {
    let buf; try { buf = fs.readFileSync(full); } catch { return null; }
    const h = hashOf(buf);
    if (last && !last.gone && last.h === h) { if (last.m !== st.mtimeMs) { last.m = st.mtimeMs; saveAll(pid, kind, id, list); } return null; }   // the same content
    put(buf, TEXT.has(kind));
    Object.assign(v, { h, size: st.size, m: st.mtimeMs });
    const twoBack = list[list.length - 2];
    if (last && last.gone && twoBack && twoBack.h === h && !v.note) v.note = 'Brought back';
  }
  const prev = (last && last.by === 'you' && v.by === 'you' && !last.note && !v.note && !last.gone && !v.gone && t - last.t < MERGE_MS) ? list[list.length - 2] : last;
  v.sum = v.gone || v.big ? {} : summary(kind, contentOf(kind, prev), contentOf(kind, v));
  if (prev !== last) { v.n = last.n; list[list.length - 1] = v; saveAll(pid, kind, id, list); }   // your quick saves become one version
  else { list.push(v); fs.mkdirSync(path.dirname(indexFile(pid, kind, id)), { recursive: true }); fs.appendFileSync(indexFile(pid, kind, id), JSON.stringify(v) + '\n'); }
  try { fs.appendFileSync(changesFile(), JSON.stringify({ t, pid, kind, id, n: v.n, by: v.by, name: v.name, pty: v.pty || 0, launch: LAUNCH, gone: !!v.gone, made: !prev || !!prev.gone, outside: v.by === 'outside', open: v.open }) + '\n'); } catch { /* the list of changes is a convenience */ }
  return v;
}
// The watcher names an agent for any change within seconds of its write; the agent made this version only if the file
// still holds exactly what it wrote (your save or another program a moment later is not the agent's)
function agentMade(Mcp, full) {
  const aw = Mcp.agentWrote.get(full); if (!aw) return false;
  try { return Mcp.pageVersion(fs.readFileSync(full, 'utf8')) === aw.v; } catch { return false; }
}
// From the file watcher's batch (main/files.js): each change with what the watcher knows about who made it
function seen(list) {
  if (!S.root) return;
  const Mcp = require('./mcp-server');
  for (const c of list) {
    if (!KINDS.includes(c.kind)) continue;
    const full = path.resolve(fileOf(c.pid, c.kind, c.id)), ex = expected.get(full);
    let info;
    if (ex && Date.now() - ex.t < 15000) { info = ex.info; expected.delete(full); }
    else if (c.who && agentMade(Mcp, full)) { const aw = Mcp.agentWrote.get(full); info = { ...agentInfo(c.who, aw && aw.key), session: (aw && aw.key) || '' }; }
    else if (c.self) info = { by: 'you', name: 'You' };
    else info = { by: 'outside', name: 'Outside the app', open: openTabs() };
    try { const v = record(c.pid, c.kind, c.id, info); if (v) toWin('history-added', { pid: c.pid, kind: c.kind, id: c.id, n: v.n }); }
    catch (err) { logProblem('History', `A version of ${c.kind} "${c.id}" could not be kept: ${err.message}`); }
  }
}
// Before an agent changes something through the app's tools: makes sure the version there now is kept, in case the
// watcher has not seen it yet (it may have been written a moment ago by something else)
function keepCurrent(full) {
  const w = whatIs(full); if (!w || !fs.existsSync(full)) return;
  const last = versions(w.pid, w.kind, w.id).slice(-1)[0];
  try { const buf = fs.readFileSync(full); if (!last || last.gone || last.h !== hashOf(buf)) record(w.pid, w.kind, w.id, last ? { by: 'outside', name: 'Outside the app', open: openTabs() } : { by: 'first', name: 'Already there' }); }
  catch (err) { logProblem('History', 'The current version could not be kept: ' + err.message); }
}

// ----- at start: catch up with changes made while the app was closed, then tidy -----
let scanning = null;
function scan() {
  if (scanning || !S.root) return scanning;
  scanning = (async () => {
    const tick = () => new Promise((r) => setImmediate(r));
    let projects = []; try { projects = fs.readdirSync(projectsDir(), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { /* none */ }
    for (const pid of projects) {
      const seenHere = new Set(), names = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name); } catch { return []; } };
      const things = [
        ...names(pagesDir(pid)).filter((n) => /\.md$/i.test(n)).map((n) => ['page', n.replace(/\.md$/i, '')]),
        ...names(pagesDir(pid)).filter((n) => /\.html$/i.test(n)).map((n) => ['html', n.replace(/\.html$/i, '')]),
        ...names(boardsDir(pid)).filter((n) => /\.json$/i.test(n)).map((n) => ['board', n.replace(/\.json$/i, '')]),
        ...names(assetsDir(pid)).filter((n) => !/\.tmp$/i.test(n)).map((n) => ['asset', n]),
      ];
      for (const [kind, id] of things) {
        seenHere.add(kind + '/' + enc(id) + '.jsonl');
        const list = versions(pid, kind, id), last = list[list.length - 1];
        if (last && !last.gone && kind === 'asset') { try { const st = fs.statSync(fileOf(pid, kind, id)); if (st.size === last.size && st.mtimeMs === last.m) continue; } catch { /* checked below */ } }
        try { record(pid, kind, id, last ? { by: 'outside', name: 'Outside the app', note: 'Changed while the app was closed' } : { by: 'first', name: 'Already there' }); }
        catch (err) { logProblem('History', `${kind} "${id}" could not be checked: ${err.message}`); }
        await tick();
      }
      for (const kind of KINDS) {   // kept things that are gone now
        let files = []; try { files = fs.readdirSync(path.join(root(), 'items', enc(pid), kind)).filter((n) => n.endsWith('.jsonl')); } catch { continue; }
        for (const n of files) if (!seenHere.has(kind + '/' + n)) record(pid, kind, decodeURIComponent(n.slice(0, -6)), { by: 'outside', name: 'Outside the app', note: 'Removed while the app was closed' });
      }
    }
    tidy();
  })().catch((err) => logProblem('History', 'The start-up check failed: ' + err.message)).finally(() => { scanning = null; });
  return scanning;
}
// Once a day: thin out old versions and remove content no version uses any more
function tidy(force) {
  const mark = path.join(root(), 'tidied.txt');
  try { if (!force && Date.now() - Number(fs.readFileSync(mark, 'utf8')) < DAY) return; } catch { /* never tidied */ }
  const now = Date.now(), used = new Set();
  const walk = (dir, fn) => { let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of ents) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f, fn); else fn(f); } };
  walk(path.join(root(), 'items'), (f) => {
    if (!f.endsWith('.jsonl')) return;
    const rel = path.relative(path.join(root(), 'items'), f).split(path.sep); if (rel.length !== 3) return;
    const pid = decodeURIComponent(rel[0]), kind = rel[1], id = decodeURIComponent(rel[2].slice(0, -6));
    const list = versions(pid, kind, id), keep = list.filter((v, i) => {
      if (i === list.length - 1) return true;
      const age = now - v.t; if (age < KEEP_ALL_DAYS * DAY) return true; if (age > KEEP_DAYS * DAY) return false;
      const next = list[i + 1]; return new Date(next.t).toDateString() !== new Date(v.t).toDateString();   // the last of its day
    });
    if (keep.length !== list.length) saveAll(pid, kind, id, keep);
    keep.forEach((v) => v.h && used.add(v.h));
  });
  walk(path.join(root(), 'objects'), (f) => { const h = path.basename(f).replace(/\.(gz|bin)$/, ''); if (!used.has(h) && !f.endsWith('.tmp')) { try { fs.unlinkSync(f); } catch { /* next time */ } } });
  try {   // the list of changes keeps the same year
    const lines = fs.readFileSync(changesFile(), 'utf8').split('\n').filter(Boolean), kept = lines.filter((l) => { try { return now - JSON.parse(l).t < KEEP_DAYS * DAY; } catch { return false; } });
    if (kept.length !== lines.length) fs.writeFileSync(changesFile(), kept.join('\n') + (kept.length ? '\n' : ''));
  } catch { /* no changes yet */ }
  try { fs.mkdirSync(root(), { recursive: true }); fs.writeFileSync(mark, String(now)); } catch { /* tried again next start */ }
}
function space() {
  let text = 0, files = 0, versionsN = 0;
  const walk = (dir, fn) => { let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of ents) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f, fn); else fn(f); } };
  walk(path.join(root(), 'objects'), (f) => { try { const s = fs.statSync(f).size; if (f.endsWith('.gz')) text += s; else files += s; } catch { /* gone */ } });
  walk(path.join(root(), 'items'), (f) => { try { versionsN += fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).length; } catch { /* unreadable */ } });
  return { text, files, versions: versionsN, folder: root(), keepAllDays: KEEP_ALL_DAYS, keepDays: KEEP_DAYS, bigMB: BIG / 1048576 };
}

// ----- reading history -----
const idx = (list, n) => list.findIndex((v) => v.n === n);
function listOf(pid, kind, id) { return versions(pid, kind, id).slice().reverse(); }
// One version as the screen shows it: its text (or a picture), and its changes against the version before
function showVersion(pid, kind, id, n) {
  const list = versions(pid, kind, id), i = idx(list, n); if (i < 0) return null;
  const v = list[i], before = i > 0 ? list[i - 1] : null, out = { v, prev: before ? before.n : 0 };
  if (kind === 'asset') {
    const pic = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.exec(id), mime = pic && ({ jpg: 'jpeg', svg: 'svg+xml' }[pic[1].toLowerCase()] || pic[1].toLowerCase());
    const toUrl = (x) => { const b = x && x.size < 8 * 1048576 ? contentOf(kind, x) : null; return b && mime ? `data:image/${mime};base64,` + b.toString('base64') : ''; };
    return { ...out, picture: toUrl(v), before: toUrl(before) };
  }
  const text = contentOf(kind, v), old = contentOf(kind, before);
  out.text = text;
  if (kind === 'board') out.cards = cardChanges(old || '', text || '');
  else out.parts = v.gone || text === null ? null : Diff.parts(old || '', text);
  return out;
}

// ----- restoring and undoing: always a new version, so each can itself be undone -----
function writeBack(pid, kind, id, content, info) {
  const full = fileOf(pid, kind, id);
  expect(full, info); noteSelf(full);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const tmp = full + '.tmp'; fs.writeFileSync(tmp, content); fs.renameSync(tmp, full);
  return record(pid, kind, id, info) || versions(pid, kind, id).slice(-1)[0];   // recorded now, so the answer can say which version it is
}
const whenText = (t) => { const d = new Date(t), today = new Date().toDateString(), y = new Date(Date.now() - DAY).toDateString(); const hm = d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }); return d.toDateString() === today ? hm : d.toDateString() === y ? 'yesterday ' + hm : d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' }) + ' ' + hm; };
const youInfo = (note, extra) => ({ by: 'you', name: 'You', note, ...extra });
function restore(pid, kind, id, n, info) {
  const list = versions(pid, kind, id), v = list[idx(list, n)];
  if (!v) throw new Error('That version is no longer kept.');
  if (v.gone) throw new Error('That version is the moment it was deleted, so there is nothing to bring back from it.');
  const c = contentOf(kind, v); if (c === null) throw new Error(v.big ? `Files over ${BIG / 1048576} MB are not kept, so that version cannot be brought back.` : 'That version\'s content is missing from the History folder.');
  const cur = list[list.length - 1];
  if (cur && !cur.gone && cur.h === v.h) return { same: true, v: cur };
  return { v: writeBack(pid, kind, id, c, { ...(info || youInfo()), note: `Restored the version from ${whenText(v.t)}`, restores: n }) };
}
// What undoing some versions would mean. ns: the versions (one session's changes to one thing). Gives
// { later: names of others who changed it since, part: undoing only these is possible, whole: going back is possible }
function undoPlan(pid, kind, id, ns) {
  const list = versions(pid, kind, id), mine = new Set(ns), first = Math.min(...ns.map((n) => idx(list, n)).filter((i) => i >= 0));
  if (!isFinite(first)) return { missing: true };
  const base = first > 0 ? list[first - 1] : null, after = list.slice(first).filter((v) => !mine.has(v.n));
  const later = [...new Set(after.map((v) => v.name))];
  const whole = !base || base.gone || contentOf(kind, base) !== null;
  let part = !after.length;
  if (after.length && kind !== 'asset') part = takeBackAll(pid, kind, id, ns) !== null;
  return { later, part, whole, base: base ? base.n : 0, made: !base || !!base.gone };
}
// The text after taking back each of ns, newest first, from the current version; null if one of them cannot be
function takeBackAll(pid, kind, id, ns, only) {
  const list = versions(pid, kind, id); let now = contentOf(kind, list[list.length - 1]);
  for (const n of [...ns].sort((a, b) => b - a)) {
    const i = idx(list, n); if (i < 0) return null;
    const v = list[i], b = i > 0 ? list[i - 1] : null;
    if (v.gone || (b && b.gone) || !b || now === null) return null;   // a delete or a first version: not undone part by part
    const before = contentOf(kind, b), after = contentOf(kind, v); if (before === null || after === null) return null;
    now = kind === 'board' ? cardsTakeBack(before, after, now, only) : Diff.takeBack(before, after, now);
    if (now === null) return null;
  }
  return now;
}
// how: 'part' (only these changes; later ones stay) or 'whole' (back to just before them). Gives the new version.
async function undo(pid, kind, id, ns, how, info, only) {
  const plan = undoPlan(pid, kind, id, ns); if (plan.missing) throw new Error('Those versions are no longer kept.');
  const list = versions(pid, kind, id), names = [...new Set(ns.map((n) => (list[idx(list, n)] || {}).name).filter(Boolean))].join(' and ') || 'that';
  const note = `Undid ${names === 'You' ? 'your' : names + '\'s'} change${ns.length > 1 ? 's' : ''}`, full = fileOf(pid, kind, id);
  info = { ...(info || youInfo()), note, undoes: ns };
  if (how === 'part' || only) {
    const text = takeBackAll(pid, kind, id, ns, only); if (text === null) throw new Error('Later changes touch the same part, so only going back is possible.');
    return writeBack(pid, kind, id, text, info);
  }
  if (!plan.whole) throw new Error('The version before is no longer kept.');
  if (plan.made) {   // the change made it: undoing it deletes it again, into Recently deleted
    if (!fs.existsSync(full)) return null;
    expect(full, info);
    const r = require('./deleted').hold([{ pid, kind, id }], info.by === 'agent' ? { label: info.label, session: info.session || null } : null);
    if (r.failed.length) throw new Error('It could not be moved to Recently deleted (perhaps it is open in another program).');
    return record(pid, kind, id, info);
  }
  const base = list[idx(list, plan.base)];
  if (!fs.existsSync(full)) {   // deleted: from Recently deleted when it is still there, so it does not wait there as well
    const Del = require('./deleted'), held = Del.list().find((x) => x.pid === pid && x.kind === kind && x.id === id);
    if (held) { expect(full, info); Del.restore(held.batch, held.index); if (fs.existsSync(full)) { const v = record(pid, kind, id, info); if (contentOf(kind, v) === contentOf(kind, base)) return v; } }
  }
  return writeBack(pid, kind, id, contentOf(kind, base), info);
}

// ----- one session's changes, for its Changes list -----
function sessionChanges(launch, pty) {
  let lines = []; try { lines = fs.readFileSync(changesFile(), 'utf8').split('\n'); } catch { return []; }
  const items = new Map();
  for (const l of lines) {
    if (!l) continue; let c; try { c = JSON.parse(l); } catch { continue; }
    if (c.launch !== launch) continue;
    const mineNow = c.by === 'agent' && c.pty === pty, maybe = c.outside && (c.open || []).some((o) => o.pty === pty);
    if (!mineNow && !maybe) continue;
    const key = [c.pid, c.kind, c.id].join('|');
    if (!items.has(key)) items.set(key, { pid: c.pid, kind: c.kind, id: c.id, ns: [], maybe: [], made: c.made, gone: false, t: c.t });
    const it = items.get(key); (mineNow ? it.ns : it.maybe).push(c.n); it.gone = c.gone; it.t = c.t;
  }
  return [...items.values()].map((it) => {
    const list = versions(it.pid, it.kind, it.id), ns = it.ns.length ? it.ns : it.maybe;
    const undoV = list.slice().reverse().find((v) => (v.undoes || []).some((n) => ns.includes(n)) && !list.some((w) => (w.undoes || []).includes(v.n)));   // an undo nobody has undone (redone) since
    const undone = !!undoV, undoneBy = undoV ? undoV.n : 0;
    const sum = ns.map((n) => (list[idx(list, n)] || {}).sum || {}).reduce((s, x) => { for (const k in x) s[k] = (s[k] || 0) + x[k]; return s; }, {});
    return { ...it, sum, undone, undoneBy, plan: undoPlan(it.pid, it.kind, it.id, ns), outsideOnly: !it.ns.length, title: titleOf(it.pid, it.kind, it.id) };
  }).filter((it) => !it.plan.missing).sort((a, b) => b.t - a.t);
}
function titleOf(pid, kind, id) {
  try {
    if (kind === 'board') return readJson(boardFile(pid, id), {}).title || id;
    const list = versions(pid, kind, id); for (let i = list.length - 1; i >= 0; i--) { const t = contentOf(kind, list[i]); if (t) return kind === 'page' ? require('./util').pageTitle(t, id) : kind === 'html' ? require('../workspace-read').htmlTitle(t, id) : id; }
  } catch { /* falls back to its name */ }
  return id;
}

const P = (fn) => (e, ...a) => { try { return fn(...a); } catch (err) { return { error: err.message }; } };
ipcMain.handle('history-list', P((pid, kind, id) => listOf(pid, kind, id)));
ipcMain.handle('history-show', P((pid, kind, id, n) => showVersion(pid, kind, id, n)));
ipcMain.handle('history-restore', P((pid, kind, id, n) => restore(pid, kind, id, n)));
ipcMain.handle('history-plan', P((pid, kind, id, ns) => undoPlan(pid, kind, id, ns)));
ipcMain.handle('history-undo', async (e, pid, kind, id, ns, how, only) => { try { return { v: await undo(pid, kind, id, ns, how, null, only) }; } catch (err) { return { error: err.message }; } });
ipcMain.handle('history-session', P((pty) => sessionChanges(LAUNCH, pty)));
ipcMain.handle('history-space', P(() => space()));
Object.assign(module.exports, { KEEP_ALL_DAYS, KEEP_DAYS, LAUNCH, cardChanges, expect, expectAgent, fileOf, keepCurrent, listOf, record, restore, scan, seen, sessionChanges, showVersion, tidy, undo, undoPlan, versions, whatIs, whenText });
