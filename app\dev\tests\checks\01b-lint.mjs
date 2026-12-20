// ESLint: no name used without being defined (the slip most likely when code moves between files), and no unused code
// in the background process. Settings in eslint.config.mjs. Also: docs/ipc.md is up to date with the code.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
export const title = 'ESLint';
export const always = true;
export default async (t) => {
  let out;
  try { out = execFileSync(process.execPath, [path.join(t.APP, 'node_modules', 'eslint', 'bin', 'eslint.js'), '.', '-f', 'json'], { cwd: t.APP, maxBuffer: 64 << 20 }).toString(); }
  catch (e) { out = String(e.stdout || ''); if (!out.trim().startsWith('[')) return t.ok('ESLint ran', false, String(e.stderr || e.message).slice(0, 500)); }
  const files = JSON.parse(out), list = (sev) => files.flatMap((f) => f.messages.filter((m) => m.severity === sev).map((m) => `${path.relative(t.APP, f.filePath)}:${m.line}  ${m.message}`));
  const errors = list(2), warnings = list(1);
  t.ok(`no undefined names or other errors (${files.length} files)`, !errors.length, errors.slice(0, 15).join('\n      '));
  t.ok('no unused code warnings', !warnings.length, warnings.slice(0, 15).join('\n      '));
  // the table of every action the screen can ask for (docs/ipc.md) matches the code, and every action has a note
  const ipc = execFileSync(process.execPath, [path.join(t.APP, 'dev', 'make-ipc-table.mjs'), '--check'], { cwd: t.APP }).toString();
  t.ok('docs/ipc.md lists every action, each with a note (run: node dev/make-ipc-table.mjs)', ipc === 'same', ipc);
};
