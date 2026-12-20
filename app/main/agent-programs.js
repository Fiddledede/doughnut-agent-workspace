// The agents' programs (feature area; agreed with the maintainer 2026-11-14, design notes I5
// and I8): which are installed, their version and the newest one, and whether an update still has the options the app
// starts them with. Nothing updates by itself: the screen (src/10k-agent-programs.js) shows this in Settings > Agents and
// runs Install or Update in a visible terminal tab when the person presses it. The agents' own updaters are off in the
// app's tabs (their profiles), so a version never changes mid-job.
// Each profile says how: "update" (the command), "latest" ({ "npm": package } where the newest version can be asked of
// npm's public registry; Antigravity has no such address and checks for itself), and its trust flags, whose --options
// are looked for in "<cmd> --help" after an update (a renamed option is the commonest way an update breaks us).
const { ipcMain } = require('electron');
const { execFile } = require('child_process');
const Plugins = require('./plugins');
const freshEnv = (env) => require('./terminals').freshEnv(env);   // looked up when used: terminals.js fills its exports late

const run = (cmd, args, ms = 15000) => new Promise((resolve) => {
  execFile('cmd.exe', ['/d', '/s', '/c', [cmd, ...args].join(' ')], { windowsHide: true, timeout: ms, env: freshEnv({ ...process.env }), maxBuffer: 2e6 }, (err, out, errOut) => resolve({ ok: !err, text: String(out || '') + String(errOut || '') }));
});
const versionOf = (text) => { const m = /(\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.]+)?)/.exec(String(text || '')); return m ? m[1] : ''; };
// Newer or not, by number (1.10.0 is newer than 1.9.9); a part that is not a number counts as 0
const newer = (a, b) => { const p = (v) => String(v).split(/[.-]/).map((x) => parseInt(x, 10) || 0); const x = p(a), y = p(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };

const latestCache = new Map();   // package -> { v, t }
async function latestNpm(pkg) {
  const c = latestCache.get(pkg); if (c && Date.now() - c.t < 3600000) return c.v;
  if (globalThis.__kit) return '';   // the test kit never reaches the internet
  try {
    const { net } = require('electron');
    const r = await net.fetch(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/latest`, { headers: { accept: 'application/json' } });
    if (!r.ok) return '';
    const v = versionOf((await r.json()).version); latestCache.set(pkg, { v, t: Date.now() }); return v;
  } catch { return ''; }
}
// The --options a profile starts its agent with, at every level (-c settings are left out: they are not in --help)
const longFlags = (prof) => [...new Set(Object.values(prof.trust || {}).flatMap((v) => String(typeof v === 'string' ? v : (v && v.flags) || '').split(/\s+/)).filter((f) => /^--[a-z][a-z-]+$/.test(f)))];
async function flagCheck(prof) {
  const want = longFlags(prof); if (!want.length) return { ok: true, missing: [] };
  const h = await run(prof.cmd, ['--help']);
  const missing = want.filter((f) => !h.text.includes(f));
  return { ok: h.ok && !missing.length, missing, ran: h.ok };
}
async function one(prof, deep) {
  const where = await new Promise((resolve) => execFile('where.exe', [prof.cmd], { windowsHide: true, timeout: 5000, env: freshEnv({ ...process.env }) }, (err, out) => resolve(err ? '' : String(out || '').split(/\r?\n/)[0].trim())));
  const out = { id: prof.id, name: prof.name, cost: prof.cost || '', install: prof.install || '', update: prof.update || '', installed: !!where, path: where, version: '', latest: '', asks: !!(prof.latest && prof.latest.npm), newer: false, flags: null };
  if (where) out.version = versionOf((await run(prof.cmd, ['--version'])).text);
  if (prof.latest && prof.latest.npm) out.latest = await latestNpm(prof.latest.npm);
  out.newer = !!(out.version && out.latest && newer(out.latest, out.version));
  if (where && deep) out.flags = await flagCheck(prof);
  return out;
}
ipcMain.handle('agent-programs', async (e, o) => {
  const deep = !!(o && o.deep), only = o && o.id ? String(o.id) : '';
  const profs = Plugins.allAgents().filter((a) => a.cmd && (!only || a.id === only));
  return Promise.all(profs.map((p) => one(p, deep)));
});

module.exports = { versionOf, newer, longFlags };
