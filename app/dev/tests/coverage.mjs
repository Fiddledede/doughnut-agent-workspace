// Reads what `npm test -- --coverage` recorded and reports what the kit never ran: per file the share of code lines run,
// every IPC action (ipcMain.handle / ipcMain.on) whose body never ran, and every named function that never ran.
// Several runs of the app (restarts) are merged: a line counts as run if it ran in any of them.
//   node dev/tests/coverage.mjs [file filter]      writes dist/coverage/report.txt too
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(import.meta.dirname, '..', '..');
const COV = path.join(APP, 'dist', 'coverage');
const filter = process.argv[2] || '';
const read = (d) => { try { return fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))); } catch { return []; } };
const scripts = [...read(path.join(COV, 'node')).flatMap((j) => j.result), ...read(path.join(COV, 'screen')).flatMap((j) => j.result)];

// file -> Uint8Array per character: 1 = ran in some run, 2 = compiled in some run but never ran, 0 = no information
const ran = new Map();
for (const s of scripts) {
  if (!s.url || !s.url.startsWith('file:')) continue;
  let file; try { file = path.relative(APP, fileURLToPath(s.url.split('?')[0])).replace(/\\/g, '/'); } catch { continue; }
  if (file.startsWith('..') || file.startsWith('node_modules') || file.startsWith('dev/') || file.startsWith('dist/')) continue;
  let text; try { text = fs.readFileSync(path.join(APP, file), 'utf8'); } catch { continue; }
  const mark = ran.get(file) || new Uint8Array(text.length); ran.set(file, mark);
  // V8 nests ranges; later (inner) ranges override earlier (outer) ones within one script's report
  const here = new Int8Array(text.length).fill(-1);
  for (const fn of s.functions) for (const r of fn.ranges) here.fill(r.count > 0 ? 1 : 0, r.startOffset, Math.min(r.endOffset, text.length));
  for (let i = 0; i < text.length; i++) { if (here[i] === 1) mark[i] = 1; else if (here[i] === 0 && mark[i] !== 1) mark[i] = 2; }
}

const out = [];
const files = [...ran.keys()].filter((f) => f.includes(filter)).sort();
for (const file of files) {
  const text = fs.readFileSync(path.join(APP, file), 'utf8'), mark = ran.get(file), lines = text.split('\n');
  let pos = 0, code = 0, hit = 0; const lineRan = [];
  for (const l of lines) {
    let any = false, all = true, has = false;
    for (let i = 0; i < l.length; i++) { if (/\s/.test(l[i])) continue; has = true; const m = mark[pos + i]; if (m === 1) any = true; if (m !== 1) all = false; }
    const isCode = has && !/^\s*(\/\/|\*|\/\*)/.test(l) && !/^\s*[)}\]];?,?\s*$/.test(l);
    lineRan.push(isCode ? (any ? (all ? 'ran' : 'part') : 'not') : 'skip');
    if (isCode) { code++; if (any) hit++; }
    pos += l.length + 1;
  }
  out.push(`\n== ${file}: ${hit} of ${code} code lines ran (${Math.round((hit / Math.max(1, code)) * 100)}%)`);
  const notRun = (i) => lineRan[i] === 'not';
  const ipc = [], fns = [];
  lines.forEach((l, i) => {
    let m = /ipcMain\.(handle|on)\('([^']+)'/.exec(l);
    if (m) {   // the handler's body: the first code line after the channel name (or the rest of a one-line handler)
      const at = l.indexOf(m[0]) + m[0].length, start = lines.slice(0, i).reduce((n, x) => n + x.length + 1, 0) + at;
      const body = text.slice(start, start + 400).search(/=>|\{/); const off = start + Math.max(0, body) + 2;
      if (mark[off] !== 1 && mark[off + 5] !== 1) ipc.push(`${m[2]} (line ${i + 1})`);
      return;
    }
    m = /^\s*(?:async\s+)?function\s+([\w$]+)/.exec(l) || /^\s*(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>/.exec(l);
    if (m && (notRun(i) || (lineRan[i] === 'part' && notRun(i + 1) && lines[i + 1] && !/^\s*}/.test(lines[i + 1])))) fns.push(`${m[1]} (line ${i + 1})`);
  });
  if (ipc.length) out.push(`  IPC actions never called (${ipc.length}): ${ipc.join(', ')}`);
  if (fns.length) out.push(`  functions never run (${fns.length}): ${fns.join(', ')}`);
}
if (!files.length) out.push('No coverage found: run `npm test -- --coverage` first.');
const report = out.join('\n').trim() + '\n';
fs.mkdirSync(COV, { recursive: true }); fs.writeFileSync(path.join(COV, 'report.txt'), report);
console.log(report);
