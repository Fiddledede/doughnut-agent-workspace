// The test kit: `npm test` (or `node dev/tests/run.mjs`). Runs every check in checks/ in order against a separate copy of
// the app, started on a fresh copy of the sample workspace in dev/tests/fixture (never the maintainer's workspace or data folder),
// then prints one pass/fail list. Run it after every refactor step.
//   --update-golden   save what the app produces now as the expected answer (only after checking the change is intended)
//   --only <word>     run only the checks whose file name contains the word (the app checks still start the app)
//   --coverage        record which functions ran under dist/coverage, then report what never ran
//   --packed          test the trial-packed program (npm run trial-pack first) instead of the code; golden files are skipped
//   --keep            leave the test copy under dist/test-run for a look afterwards
// While it runs, a test window opens: leave it alone (clicks there can upset a check). It closes itself at the end.
import fs from 'node:fs';
import path from 'node:path';
const COV = path.resolve(import.meta.dirname, '..', '..', 'dist', 'coverage');
if (process.argv.includes('--packed')) process.env.KIT_EXE = 'dist/win-unpacked/Doughnut Workspace.exe';
if (process.argv.includes('--coverage')) { fs.rmSync(COV, { recursive: true, force: true }); process.env.KIT_COVERAGE = COV; }
const L = await import('./lib.mjs');

const argv = process.argv.slice(2);
const opt = { update: argv.includes('--update-golden'), keep: argv.includes('--keep'), only: argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : '' };
const results = [];   // { group, name, pass, detail }
let group = '';
const t = {
  ...L, opt, page: null, ui: null,
  ok(name, pass, detail = '') { results.push({ group, name, pass: !!pass, detail: pass ? '' : String(detail) }); if (process.env.KIT_TRACE) console.log('    ' + (pass ? 'pass' : 'FAIL') + '  ' + name); return !!pass; },
  // compares text with golden/<file>; --update-golden writes it instead
  golden(name, file, text) {
    if (L.PACKED) return t.ok(name + ' (skipped: the packed program has other paths)', true);
    const f = path.join(L.GOLDEN, file);
    if (opt.update || !fs.existsSync(f)) { fs.mkdirSync(L.GOLDEN, { recursive: true }); fs.writeFileSync(f, text); return t.ok(name + ' (golden file saved)', true); }
    const want = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    if (want === text) return t.ok(name, true);
    const a = want.split('\n'), b = text.split('\n'), i = a.findIndex((x, k) => x !== b[k]);
    return t.ok(name, false, `differs from golden/${file} at line ${i + 1}:\n      expected: ${a[i] ?? '(end)'}\n      got:      ${b[i] ?? '(end)'}`);
  },
  async start(extra = []) {
    t.page = await L.startApp(extra); t.ui = L.ui(t.page); t.main = L.main;
    await t.page.send('Runtime.enable');
    return t.page;
  },
  uiOf: (pg) => L.ui(pg), mainNow: () => L.main,
  async reattach() { t.page = await L.reattach(); t.ui = L.ui(t.page); t.main = L.main; await t.page.send('Runtime.enable'); return t.page; },
  async restart(extra = []) { await t.screenErrors('(before the restart)'); await L.stopApp(); return t.start(extra); },
  // uncaught errors in the screen since the app started count as a failure
  async screenErrors(why = '') {
    if (!t.page) return;
    const ex = t.page.events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text).split('\n').slice(0, 3).map((l) => l.trim().replace(/file:\/\/\/.*?\/(src|plugins)\//, '$1/')).join(' '));
    t.ok(why ? 'no uncaught errors in the screen ' + why : 'no uncaught errors in the screen', !ex.length, ex.join('\n      '));
    t.page.events.length = 0;
    let bg = []; try { bg = JSON.parse(await t.main.ev('JSON.stringify(__kit.errors.splice(0))')); } catch { /* the background has gone (a restart) */ }
    t.ok(why ? 'no uncaught errors in the background ' + why : 'no uncaught errors in the background', !bg.length, bg.join('\n      '));
  }
};

const files = fs.readdirSync(path.join(import.meta.dirname, 'checks')).filter((f) => f.endsWith('.mjs')).sort();
const t0 = Date.now();
L.freshRun();
try {
  for (const f of files) {
    const mod = await import('./checks/' + f);
    group = mod.title || f;
    if (opt.only && !f.includes(opt.only) && !mod.always) continue;
    process.stdout.write(`- ${group} ... `);
    const before = results.length, g0 = Date.now();
    try {
      if (mod.needsApp && !t.page) await t.start();
      await mod.default(t);
    } catch (e) { t.ok('ran to the end', false, e.stack.split('\n').slice(0, 3).join('\n      ')); try { await t.ui?.closeAll(); } catch { /* app gone */ } }
    const mine = results.slice(before), bad = mine.filter((r) => !r.pass).length;
    console.log(`${bad ? bad + ' FAILED' : 'ok'} (${mine.length} checks, ${((Date.now() - g0) / 1000).toFixed(1)} s)`);
  }
  group = 'End'; await t.screenErrors();
} finally {
  await L.stopApp();
}

// the problems the test copy logged (many are expected: the crash tests cause them on purpose)
let logged = ''; try { logged = fs.readFileSync(path.join(L.ROOT, 'debug', 'problems.log'), 'utf8').trim(); } catch { /* none */ }
if (!opt.keep) fs.rmSync(L.RUN, { recursive: true, force: true });

console.log('');
let last = '';
for (const r of results) {
  if (r.group !== last) { console.log(r.group); last = r.group; }
  console.log(`  ${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '\n      ' + r.detail : ''}`);
}
const failed = results.filter((r) => !r.pass).length;
if (logged) console.log(`\nThe test copy logged ${logged.split('\n').length} problem line(s) (expected ones come from the crash tests):\n  ` + logged.split('\n').slice(-12).join('\n  '));
console.log(`\n${failed ? failed + ' FAILED' : 'All passed'}: ${results.length - failed} of ${results.length} checks passed in ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
process.exitCode = failed ? 1 : 0;
