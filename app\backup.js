// Copies the workspace folder to a backup folder. Plain Node, no Electron, so it can be tested on its own.
// Layout:  <target>/Doughnut Backup/current/...      the latest copy of everything
//          <target>/Doughnut Backup/_older/<stamp>/  files that were replaced or deleted since, kept for a while
const fs = require('fs');
const path = require('path');
const fsp = fs.promises;

const NAME = 'Doughnut Backup';
const stamp = (d) => { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

async function walk(dir, base, out) {
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const full = path.join(dir, e.name), rel = path.join(base, e.name);
    if (e.isDirectory()) await walk(full, rel, out);
    else if (e.isFile() && !/\.tmp$/i.test(e.name)) out.push(rel);   // .tmp files are half-written saves
  }
  return out;
}
async function moveAside(file, olderDir, rel) {
  const to = path.join(olderDir, rel); await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.rename(file, to);
}
async function pruneOlder(olderRoot, keepDays, now) {
  let ents; try { ents = await fsp.readdir(olderRoot, { withFileTypes: true }); } catch { return 0; }
  let n = 0;
  for (const e of ents) {
    const m = e.isDirectory() && e.name.match(/^(\d{4})-(\d{2})-(\d{2})_/); if (!m) continue;
    const t = new Date(+m[1], +m[2] - 1, +m[3]).getTime();
    if (now - t > keepDays * 864e5) { await fsp.rm(path.join(olderRoot, e.name), { recursive: true, force: true }); n++; }
  }
  return n;
}

// Returns { ok, copied, moved, pruned, total } or { ok:false, error }
async function runBackup(root, target, keepDays = 14, now = new Date()) {
  try {
    if (!target) return { ok: false, error: 'Choose a backup folder first.' };
    if (!fs.existsSync(root)) return { ok: false, error: 'The workspace folder was not found.' };
    if (!fs.existsSync(target)) return { ok: false, error: 'The backup folder was not found. Is the drive connected?' };
    if (same(root, target) || inside(target, root)) return { ok: false, error: 'The backup folder cannot be inside the workspace folder.' };
    if (inside(root, target) && same(path.join(target, NAME), root)) return { ok: false, error: 'Choose a different backup folder.' };
    const top = path.join(target, NAME), cur = path.join(top, 'current'), older = path.join(top, '_older', stamp(now));
    await fsp.mkdir(cur, { recursive: true });
    const src = await walk(root, '', []), have = new Set(src), dst = await walk(cur, '', []);
    let copied = 0, moved = 0;
    for (const rel of src) {
      const s = path.join(root, rel), d = path.join(cur, rel);
      let ss; try { ss = await fsp.stat(s); } catch { continue; }
      let ds = null; try { ds = await fsp.stat(d); } catch { /* new file */ }
      if (ds && ds.size === ss.size && Math.abs(ds.mtimeMs - ss.mtimeMs) < 2000) continue;   // unchanged
      if (ds) { await moveAside(d, older, rel); moved++; }
      await fsp.mkdir(path.dirname(d), { recursive: true });
      await fsp.copyFile(s, d); await fsp.utimes(d, ss.atime, ss.mtime); copied++;
    }
    for (const rel of dst) if (!have.has(rel)) { await moveAside(path.join(cur, rel), older, rel); moved++; }   // deleted from the workspace
    const pruned = await pruneOlder(path.join(top, '_older'), keepDays, now.getTime());
    return { ok: true, copied, moved, pruned, total: src.length };
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

// Copies a whole folder (empty folders too), keeping file times.
async function copyTree(src, dst) {
  await fsp.mkdir(dst, { recursive: true });
  for (const e of await fsp.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) await copyTree(s, d);
    else if (e.isFile()) { await fsp.copyFile(s, d); const st = await fsp.stat(s); await fsp.utimes(d, st.atime, st.mtime); }
  }
}
// How many files and bytes a folder holds, to check a copy against its original.
async function treeStats(dir) {
  let files = 0, bytes = 0;
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = await treeStats(p); files += r.files; bytes += r.bytes; }
    else if (e.isFile()) { files++; bytes += (await fsp.stat(p)).size; }
  }
  return { files, bytes };
}
module.exports = { runBackup, copyTree, treeStats, NAME, same, inside };
