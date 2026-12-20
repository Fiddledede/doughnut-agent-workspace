// ESLint (a build-only tool, never shipped): `npm run lint`, also run by the test kit. It mainly catches names used but
// never defined, the slip most likely when code moves between files, and lists unused code.
// The src files are classic scripts sharing ONE scope (loaded in order from index.html), so every top-level name declared
// in any of them counts as defined in all of them.
import fs from 'node:fs';
import globals from 'globals';

const shared = {}, firstIn = {}, twice = [];   // twice: a name declared at the top of two files (a regression test 2026-11-06: a second
// "hist" stopped a whole file loading and the app could not start, and no rule here caught it)
const note = (n, f) => { if (firstIn[n] && firstIn[n] !== f) twice.push(`${n} (${firstIn[n]} and ${f})`); else firstIn[n] = f; shared[n] = 'writable'; };
for (const f of fs.readdirSync('src').filter((x) => x.endsWith('.js'))) {
  for (const l of fs.readFileSync('src/' + f, 'utf8').split('\n')) {
    let m = /^(?:async\s+)?function\s*\*?\s*([\w$]+)/.exec(l) || /^class\s+([\w$]+)/.exec(l);
    if (m) { note(m[1], f); continue; }
    m = /^(?:const|let|var)\s+(.+)/.exec(l);
    if (!m) continue;
    // every declarator in "const a = 1, b = [2, 3], { c, d: e } = x": split at top-level commas, keep what is left of each "="
    // (brackets and quotes are tracked, so commas inside values do not split)
    const parts = []; let depth = 0, quote = '', cur = '', inValue = false;
    for (const ch of m[1]) {
      if (quote) { if (ch === quote) quote = ''; continue; }
      if ('\'"`'.includes(ch)) { quote = ch; continue; }
      if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--;
      if (depth === 0 && ch === ',') { parts.push(cur); cur = ''; inValue = false; continue; }
      if (depth === 0 && ch === '=' && !inValue) { inValue = true; continue; }
      if (depth === 0 && ch === ';') break;
      if (!inValue) cur += ch;
    }
    parts.push(cur);
    for (const p of parts) for (const piece of p.replace(/[{}[\]]/g, ',').split(',')) { const n = piece.split(':').pop().trim().split(/\s/)[0]; if (/^[A-Za-z_$][\w$]*$/.test(n)) note(n, f); }
  }
}

if (twice.length) throw new Error('Declared at the top of two src files (they share one scope, so the second file would not load): ' + twice.join(', '));

const rules = {
  'no-undef': 'error', 'no-redeclare': 'error', 'no-const-assign': 'error', 'no-dupe-keys': 'error', 'no-dupe-args': 'error',
  'no-unreachable': 'error', 'no-func-assign': 'error', 'no-import-assign': 'error', 'no-self-assign': 'error', 'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error', 'no-unsafe-finally': 'error', 'use-isnan': 'error', 'valid-typeof': 'error', 'no-obj-calls': 'error',
  'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', vars: 'all' }]
};

export default [
  { ignores: ['node_modules/**', 'dist/**', 'workspace/**', 'dist/**', 'Doughnut Add-ons/**', 'Doughnut Tools/**', 'Doughnut Cache/**', 'Agent homes/**', 'debug/**'] },
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  // the background process, its helpers and the MCP program (CommonJS on Node)
  { files: ['*.js', 'mcp/**/*.js', 'main/**/*.js'], languageOptions: { sourceType: 'commonjs', ecmaVersion: 'latest', globals: { ...globals.node } }, rules },
  // plugin background parts run in plugin-host.js, which provides doughnut.register
  { files: ['plugins/*/background.js', 'addons/*/background.js', 'dev/tests/fixture/addons/*/background.js'], languageOptions: { sourceType: 'commonjs', ecmaVersion: 'latest', globals: { ...globals.node, doughnut: 'readonly' } }, rules },
  // the screen: classic scripts in one shared scope
  { files: ['src/**/*.js'], languageOptions: { sourceType: 'script', ecmaVersion: 'latest', globals: { ...globals.browser, ...shared } },
    rules: { ...rules, 'no-redeclare': 'off', 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', vars: 'local' }] } },
  // screen parts of plugins and add-ons: browser, with doughnut.register
  { files: ['plugins/*/plugin.js', 'addons/*/plugin.js', 'dev/tests/fixture/addons/*/plugin.js'], languageOptions: { sourceType: 'script', ecmaVersion: 'latest', globals: { ...globals.browser, doughnut: 'readonly' } }, rules },
  // build and test scripts (ES modules on Node)
  { files: ['**/*.mjs'], languageOptions: { sourceType: 'module', ecmaVersion: 'latest', globals: { ...globals.node } }, rules }
];
