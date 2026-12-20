// Every script parses. One syntax error in a src file blanks the whole app (they share one scope).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Syntax of every script';
export const always = true;
export default async (t) => {
  const list = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'fixture') walk(f); } else if (/\.(js|mjs|cjs)$/.test(e.name)) list.push(f); } };
  for (const f of fs.readdirSync(t.APP)) if (/\.js$/.test(f)) list.push(path.join(t.APP, f));
  for (const d of ['src', 'plugins', 'mcp', 'dev']) walk(path.join(t.APP, d));
  const bad = [];
  for (const f of list) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { bad.push(path.relative(t.APP, f) + ': ' + String(e.stderr).split('\n').filter(Boolean).slice(0, 4).join(' / ')); }
  }
  t.ok(`${list.length} scripts parse`, !bad.length, bad.join('\n      '));
};
