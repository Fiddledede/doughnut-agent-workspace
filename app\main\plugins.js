// Plugins and add-ons: reading their labels, safe start, add-on approval, and agent profiles (the "agent" doorway).
const { app, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { logProblem, readJson, safe, toWin, writeJson } = require('./util');
const Tools = require('./tools');

// Agent profiles: every installed one (allAgents, so a switched-off agent keeps its tick boxes), and the switched-on ones.
const allAgents = () => readPlugins().plugins.filter((p) => p.agent).map((p) => ({ ...p.agent, plugin: p.id, blocked: p.blocked })).sort((a, b) => (a.order || 99) - (b.order || 99));
const liveAgents = () => { const off = new Set(((readJson(S.settingsFile, {}) || {}).pluginsOff) || []); return allAgents().filter((a) => !a.blocked && !off.has(a.plugin)); };
const agentById = (id) => allAgents().find((a) => a.id === id) || null;
const agentIds = () => allAgents().map((a) => a.id);

// ---------- plugins: built-in plugins live in plugins/<id>/ inside the app ----------
// Each has a label (plugin.json) and a screen part (plugin.js, loaded by src/02b-plugins.js), a background part (background.js,
// run in its own helper process, see "plugin helpers" below), or both. The label describes the plugin for people
// (Settings > Add-ons); it is not a permission. Built-in plugins are trusted because they ship with the app.
// "needs" in a label lists plugins that must start first; the list is sorted so they do, and a plugin whose needs are
// missing, switched off or in a loop does not start, with the reason shown in Add-ons.
const PLUGIN_DIR = path.join(S.APP, 'plugins');
const PLUGIN_TIERS = ['built-in'];   // add-ons (content and power) come in a later stage
// Safe start: every plugin off for one start, settings untouched. Offered when the last start did not finish (a marker file
// in the app's own data folder is written at each start and removed once the screen has finished starting), or asked
// for with --safe-start (e.g. a shortcut). Electron cannot tell whether a key is held down at launch, so no Shift trick.
S.safeStart = app.commandLine.hasSwitch('safe-start');
const startMarker = () => path.join(app.getPath('userData'), 'starting.json');
function checkLastStart() {
  if (S.safeStart) return;
  let last = null; try { last = JSON.parse(fs.readFileSync(startMarker(), 'utf8')); } catch { /* finished last time */ }
  if (last && !last.safe) {
    const r = dialog.showMessageBoxSync({ type: 'warning', buttons: ['Start normally', 'Start with add-ons off'], defaultId: 0, cancelId: 0, title: 'Doughnut Workspace',
      message: 'The app did not finish starting last time.', detail: 'This can happen when an add-on is broken, or when the app was closed while it was starting.\n\n"Start with add-ons off" is for this one start only: your settings are not changed, and the next start is normal again.' });
    S.safeStart = r === 1;
  }
  try { fs.mkdirSync(path.dirname(startMarker()), { recursive: true }); fs.writeFileSync(startMarker(), JSON.stringify({ at: Date.now(), safe: S.safeStart })); } catch { /* the offer just will not appear */ }
}
ipcMain.handle('startup-done', () => { try { fs.unlinkSync(startMarker()); } catch { /* already gone */ } return true; });
function readPlugins() {
  const plugins = [], skipped = [], pending = [], A = loadApproved();
  const strs = (v) => (Array.isArray(v) ? v.filter((a) => typeof a === 'string') : []), str = (v) => (typeof v === 'string' ? v.trim() : '');
  for (const [base, addon] of [[PLUGIN_DIR, false], [addonsDir(), true]]) {
    let dirs = [];
    try { dirs = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort(); } catch { continue; }   // .approved-copies is the app's
    const where = addon ? 'Doughnut Add-ons' : 'plugins';
    for (const dir of dirs) {
      const l = readJson(path.join(base, dir, 'plugin.json'), null), has = (f) => fs.existsSync(path.join(base, dir, f));
      const bad = !l || typeof l !== 'object' ? 'its label file (plugin.json) is missing or is not valid JSON'
        : l.id !== dir ? `its id ("${l.id}") does not match its folder name` : !str(l.name) ? 'its label has no name'
          : !(addon ? ADDON_TIERS : PLUGIN_TIERS).includes(l.tier) ? (addon && l.tier === 'built-in' ? 'only plugins that come inside the app can be "built-in"; an add-on is "content" or "power"' : `its tier ("${l.tier}") is not one the app knows`)
            : !Array.isArray(l.adds) ? 'its label has no "adds" list'
              : !has('plugin.js') && !has('background.js') && !(strs(l.adds).includes('agent') && has('agent.json')) ? 'it has no code (plugin.js for the screen, background.js for its helper) and no agent.json'
                : strs(l.adds).includes('agent') && !has('agent.json') ? 'it says it adds an agent, but has no agent.json'
                  : addon && strs(l.adds).includes('agent') && l.tier !== 'power' ? 'an agent starts a program on your PC, so an add-on that adds one must be a power add-on'
                    : strs(l.adds).includes('agent') && agentProblem(readJson(path.join(base, dir, 'agent.json'), null), plugins) ? 'its agent.json ' + agentProblem(readJson(path.join(base, dir, 'agent.json'), null), plugins)
                : addon && l.tier === 'content' && (has('background.js') || strs(l.powers).length) ? 'a content add-on may only use the app\'s doorways, so it cannot have a background part or powers (that would make it a power add-on)'
                  : addon && plugins.some((p) => p.id === dir && !p.addon) ? 'it has the same id as a plugin that comes with the app' : '';
      if (bad) { skipped.push(`${where}/${dir} was not loaded: ${bad}.`); continue; }
      const label = { id: dir, name: str(l.name), version: str(l.version), author: str(l.author), licence: str(l.licence), tier: l.tier, description: str(l.description),
        adds: strs(l.adds), powers: strs(l.powers), needs: strs(l.needs), startsOff: l.startsOff === true, background: has('background.js'), addon, dir: path.join(base, dir),
        script: !has('plugin.js') ? null : addon ? 'addon:' + dir : `plugins/${dir}/plugin.js`,   // an add-on's screen part is handed over as checked text (addon-script)
        blocked: S.safeStart ? 'this is a safe start, so add-ons are off until the app restarts' : '' };
      if (label.adds.includes('agent')) label.agent = readJson(path.join(base, dir, 'agent.json'), null);
      if (addon) {
        const hash = addonHash(label.dir), rec = A[dir];
        if (!rec || rec.hash !== hash) { pending.push(addonReview(label, label.dir, hash, rec)); continue; }   // waits for the review pop-up
      }
      plugins.push(label);
    }
  }
  addonPending = pending;
  // order by "needs": each plugin after the ones it needs
  const byId = new Map(plugins.map((p) => [p.id, p])), off = new Set(strs((readJson(S.settingsFile, {}) || {}).pluginsOff)), out = [], seen = new Map();
  const visit = (p, chain) => {
    if (seen.get(p.id) === 'done') return;
    if (seen.get(p.id) === 'busy') { p.blocked = `it is part of a loop of plugins that need each other (${[...chain, p.id].join(' > ')})`; return; }
    seen.set(p.id, 'busy');
    for (const n of p.needs) {
      const q = byId.get(n);
      if (!q) { p.blocked = p.blocked || `it needs "${n}", which is not installed`; continue; }
      visit(q, [...chain, p.id]);
      if (off.has(n)) p.blocked = p.blocked || `it needs ${q.name}, which is switched off`;
      else if (q.blocked) p.blocked = p.blocked || `it needs ${q.name}, which could not start`;
    }
    seen.set(p.id, 'done'); out.push(p);
  };
  plugins.forEach((p) => visit(p, []));
  return { plugins: out, skipped, safe: S.safeStart };
}
ipcMain.handle('list-plugins', () => readPlugins());
// ---------- add-ons: plugins you download or an agent makes ----------
// They live in a "Doughnut Add-ons" folder next to the workspace (switching workspaces keeps them; backups do not copy big
// downloads). An add-on runs only once you have approved its exact files: the app keeps its own record, outside the add-on,
// of each approved add-on's fingerprint (SHA-256 over every file), so a changed add-on, or a copy dropped in under the same
// name, waits for the review pop-up instead. Approved small add-ons are also copied, so "Undo change" can put them back.
// The tier is the add-on's own claim: "content" may only use the app's doorways (no background part, no powers), "power"
// has full access like any program you install. Its powers are information for your decision, not a lock.
const ADDON_TIERS = ['content', 'power'];
// An agent profile (agent.json, the "agent" doorway): what the app needs to start an agent, give it its trust level and tools,
// and resume it. Checked here, so a bad one is refused with a reason instead of breaking the chooser. Templates use {id} and {title}.
function agentProblem(a, others) {
  const str = (v) => typeof v === 'string', flagsOk = (v) => str(v) ? !/[&|<>^%\r\n]/.test(v) : !!v && typeof v === 'object' && (v.flags === undefined || (str(v.flags) && !/[&|<>^%\r\n]/.test(v.flags))) && (v.env === undefined || (typeof v.env === 'object' && Object.values(v.env).every(str)));
  if (!a || typeof a !== 'object') return 'is missing or is not valid JSON';
  if (!str(a.id) || !/^[a-z0-9-]{1,30}$/.test(a.id) || ['shell', 'custom'].includes(a.id)) return 'needs an "id" (small letters, numbers and dashes; not "shell" or "custom")';
  if (others.some((p) => p.agent && p.agent.id === a.id)) return `uses the agent id "${a.id}", which another plugin already has`;
  if (!str(a.name) || !a.name.trim()) return 'needs a "name"';
  if (!str(a.cmd) || !/^[A-Za-z0-9._-]{1,40}$/.test(a.cmd)) return 'needs a "cmd": the program\'s name only (letters, numbers, dot, dash)';
  if (a.trust !== undefined && (typeof a.trust !== 'object' || Object.entries(a.trust).some(([k, v]) => !['ask', 'edits', 'auto', 'bypass'].includes(k) || !flagsOk(v)))) return 'has a "trust" list the app cannot use (levels ask, edits, auto, bypass; plain options without & | < > ^ %)';
  if (a.mcp !== undefined && !(a.mcp && ((str(a.mcp.file) && Tools.MCP_FORMATS[a.mcp.format] && !a.mcp.file.includes('..')) || a.mcp.flags === 'codex' || a.mcp.flags === 'goose' || (str(a.mcp.env) && a.mcp.format === 'opencode')))) return 'has an "mcp" entry the app does not know how to write';
  // words after the program, always (Goose: "session"), and in place of them when the tab starts with a message ("run --interactive")
  if (a.args !== undefined && !(str(a.args) && /^[a-z][a-z -]{0,39}$/.test(a.args))) return 'has "args" that are not plain words (small letters, spaces and dashes): what follows the program\'s name';
  if (a.promptArgs !== undefined && !(str(a.promptArgs) && /^[a-z][a-z -]{0,39}$/.test(a.promptArgs) && str(a.args))) return 'has "promptArgs" that are not plain words, or without "args" for them to replace';
  if (a.mcp && a.mcp.session !== undefined && !(str(a.mcp.session) && a.mcp.session.includes('{file}') && Tools.MCP_FORMATS[a.mcp.format])) return 'has an "mcp" "session" option without {file}, or for a format the app cannot write';
  if (a.env !== undefined && (typeof a.env !== 'object' || Object.entries(a.env).some(([k, v]) => !/^[A-Z][A-Z0-9_]{0,60}$/.test(k) || typeof v !== 'string' || /[\r\n]/.test(v)))) return 'has an "env" list the app cannot use (NAMES_IN_CAPITALS with plain text values)';
  if (a.notices !== undefined && !['claude', 'codex', 'opencode', 'goose'].includes(a.notices)) return 'has a "notices" entry the app does not know (claude, codex, opencode or goose: how the agent says it has finished)';
  if (a.known !== undefined && !(Array.isArray(a.known) && a.known.every((k) => k && str(k.problem) && k.problem.length <= 200 && (k.crew === undefined || typeof k.crew === 'boolean')))) return 'has a "known" list that is not [{ "problem": text, "crew": true or false }]';
  if (a.signedInKey !== undefined && !/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(str(a.signedInKey))) return 'has a "signedInKey" that is not one plain word (the JSON field that says whether you are signed in)';
  if (a.signedIn !== undefined && !(str(a.signedIn) && /^[A-Za-z0-9 ._-]{1,60}$/.test(a.signedIn))) return 'has a "signedIn" entry that is not plain options (letters, numbers, spaces, dot, dash): what to add to the command so it says whether you are signed in';
  if (a.statusLine !== undefined && a.statusLine !== 'settings') return 'has a "statusLine" the app does not know (only "settings": its status line given through --settings for each session)';
  if (a.startReminder !== undefined && !(str(a.startReminder) && a.startReminder.startsWith('(Doughnut Workspace') && a.startReminder.length <= 600 && !/["%\r\n]/.test(a.startReminder))) return 'has a "startReminder" that is not one line starting "(Doughnut Workspace", at most 600 characters, without quotes or %';
  if (a.update !== undefined && !(str(a.update) && /^[A-Za-z0-9 ._@\/:=-]{1,120}$/.test(a.update))) return 'has an "update" command with characters the app will not run (letters, numbers, spaces and . _ @ / : = - only)';
  if (a.latest !== undefined && !(a.latest && typeof a.latest === 'object' && str(a.latest.npm) && /^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(a.latest.npm))) return 'has a "latest" entry that is not { "npm": package name }';
  if (a.local !== undefined && !(a.local && typeof a.local === 'object'
    && ((str(a.local.flags) && a.local.flags.includes('{model}') && /^[A-Za-z0-9 ._:{}=-]{1,120}$/.test(a.local.flags)) || (str(a.local.model) && a.local.model.includes('{model}') && /^[A-Za-z0-9._:{}/-]{1,80}$/.test(a.local.model))
      || (a.local.env && typeof a.local.env === 'object' && Object.values(a.local.env).some((v) => str(v) && v.includes('{model}'))))   // Goose: its model in the environment
    && (a.local.flags === undefined || (str(a.local.flags) && /^[A-Za-z0-9 ._:{}=-]{1,120}$/.test(a.local.flags)))
    && (a.local.env === undefined || (typeof a.local.env === 'object' && Object.entries(a.local.env).every(([k, v]) => /^[A-Z][A-Z0-9_]{0,60}$/.test(k) && str(v) && /^[A-Za-z0-9 ._:{}/-]{1,120}$/.test(v))))))
    return 'has a "local" entry the app cannot use ({ "flags": options with {model} }, { "model": a name with {model} } or "env" with {model} in a value; "env": NAMES with plain values; {model}, {host} and {context} are filled in)';
  // code projects (step 17): how the agent, started in a code folder, gets the app's rules (main/terminals.js, codeFlags)
  if (a.code !== undefined && !(a.code && typeof a.code === 'object' && (a.code.args === undefined || (str(a.code.args) && !/[&|<>^%\r\n]/.test(a.code.args) && a.code.args.length <= 300))
    && (a.code.env === undefined || (typeof a.code.env === 'object' && Object.entries(a.code.env).every(([k, v]) => /^[A-Z][A-Z0-9_]{0,60}$/.test(k) && str(v) && !/[\r\n]/.test(v))))
    && (a.code.config === undefined || (typeof a.code.config === 'object' && str(a.mcp && a.mcp.env)))
    && (a.code.args !== undefined || a.code.env !== undefined || a.code.config !== undefined)))
    return 'has a "code" entry the app cannot use ({ "args": options, "env": NAMES with plain values, "config": for agents given their config as text }; {rules}, {rulesFwd}, {agents} and {pointer} are filled in)';
  if (a.shiftEnter !== undefined && a.shiftEnter !== 'esc-enter') return 'has a "shiftEnter" the app does not know (only "esc-enter": Shift+Enter sends Esc then Enter, a new line in Claude Code)';
  if (a.resume !== undefined && (typeof a.resume !== 'object' || Object.entries(a.resume).some(([k, v]) => !str(v) || (['start', 'title', 'open', 'last'].includes(k) && /[&|<>^%\r\n]/.test(v))))) return 'has a "resume" entry the app cannot use';
  return '';
}
const addonsDir = () => path.join(path.dirname(S.root), 'Doughnut Add-ons');
const approvedFile = () => path.join(app.getPath('userData'), 'addons-approved.json');
// The record is tiny and stays in the app's own data folder; the copies (up to 20 MB each) stay on the add-ons drive. A changed
// copy does no harm: "Undo change" puts it back, and it must still match the fingerprint in the record to run.
const approvedCopy = (id) => path.join(addonsDir(), '.approved-copies', safe(id));
const APPROVED_COPY_MAX = 20 * 1024 * 1024;   // bigger add-ons (models) are not copied: they can be kept or removed, not undone
const TEXT_FILE = /\.(js|mjs|cjs|json|css|md|txt|html?|toml|ya?ml|py|ps1|bat|cmd|sh)$/i;
const loadApproved = () => readJson(approvedFile(), {}) || {};
function listFiles(dir) {   // [{ rel, full, size, mtime }], sorted; null when the folder is missing
  const out = [];
  const walk = (d, pre) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const rel = pre ? pre + '/' + e.name : e.name, full = path.join(d, e.name); if (e.isDirectory()) walk(full, rel); else if (e.isFile()) { const s = fs.statSync(full); out.push({ rel, full, size: s.size, mtime: s.mtimeMs }); } } };
  try { walk(dir, ''); } catch { return null; }
  return out.sort((a, b) => (a.rel < b.rel ? -1 : 1));
}
const hashCache = new Map();   // folder -> { sig, hash }: fingerprints are only worked out again when a file's size or time changed
function addonHash(dir) {
  const files = listFiles(dir); if (!files) return null;
  const sig = files.map((f) => `${f.rel}|${f.size}|${f.mtime}`).join('\n'), c = hashCache.get(dir);
  if (c && c.sig === sig) return c.hash;
  const h = require('crypto').createHash('sha256'), buf = Buffer.alloc(1 << 20);
  for (const f of files) {   // read in 1 MB pieces, so a large model is never loaded whole
    h.update(f.rel + '\0');
    const fd = fs.openSync(f.full, 'r'); try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
    h.update('\0');
  }
  const hash = h.digest('hex'); hashCache.set(dir, { sig, hash }); return hash;
}
const textOf = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// What the review pop-up shows for an add-on that is new or has changed since you approved it.
function addonReview(l, dir, hash, rec) {
  const files = listFiles(dir) || [], size = files.reduce((n, f) => n + f.size, 0);
  const r = { ...l, kind: rec ? 'changed' : 'new', hash, size, official: officialFetched.get(l.id) === hash, files: files.map((f) => ({ rel: f.rel, size: f.size })), who: Tools.runningAgents(), texts: [], diff: null };
  let budget = 400000;   // characters of code shown, so a huge add-on cannot freeze the pop-up
  const take = (rel, oldT, newT) => { const n = (oldT || '').length + (newT || '').length; if (budget - n < 0) { r.cut = true; return; } budget -= n; r.texts.push({ rel, old: oldT, new: newT }); };
  if (!rec) { for (const f of files) if (TEXT_FILE.test(f.rel)) take(f.rel, null, textOf(f.full)); return r; }
  const copy = approvedCopy(l.id), before = listFiles(copy);
  if (!before) { r.noCopy = true; for (const f of files) if (TEXT_FILE.test(f.rel)) take(f.rel, null, textOf(f.full)); return r; }
  const was = new Map(before.map((f) => [f.rel, f])), now = new Map(files.map((f) => [f.rel, f]));
  r.diff = { added: [], changed: [], removed: [] };
  for (const f of files) {
    const o = was.get(f.rel);
    if (!o) { r.diff.added.push(f.rel); if (TEXT_FILE.test(f.rel)) take(f.rel, null, textOf(f.full)); continue; }
    const a = fs.readFileSync(o.full), b = fs.readFileSync(f.full);
    if (!a.equals(b)) { r.diff.changed.push(f.rel); if (TEXT_FILE.test(f.rel)) take(f.rel, a.toString('utf8'), b.toString('utf8')); }
  }
  for (const f of before) if (!now.has(f.rel)) { r.diff.removed.push(f.rel); if (TEXT_FILE.test(f.rel)) take(f.rel, textOf(f.full), null); }
  return r;
}
let addonPending = [];   // filled by readPlugins: add-ons waiting for your approval
const officialFetched = new Map();   // id -> fingerprint of what Get add-ons just put there (main/addon-get.js), for the review pop-up's wording
const markOfficial = (id, hash) => officialFetched.set(id, hash);
const quietAddons = (ms) => { addonsQuietUntil = Date.now() + ms; };
ipcMain.handle('addons-pending', () => { const r = readPlugins(); return { pending: addonPending, skipped: r.skipped.filter((x) => x.startsWith('Doughnut Add-ons/')) }; });
ipcMain.handle('addons-info', () => { try { fs.mkdirSync(addonsDir(), { recursive: true }); } catch { /* shown as the path anyway */ } return { dir: addonsDir() }; });
ipcMain.handle('addons-open', () => { fs.mkdirSync(addonsDir(), { recursive: true }); return shell.openPath(addonsDir()); });
// The screen part of an approved add-on: read and checked against its fingerprint at this moment, then handed over as text.
ipcMain.handle('addon-script', (e, id) => {
  const rec = loadApproved()[id], dir = path.join(addonsDir(), safe(id));
  if (!rec || addonHash(dir) !== rec.hash) return null;
  return textOf(path.join(dir, 'plugin.js'));
});
// Install / Keep change. hash is the fingerprint the pop-up showed: if the add-on changed again meanwhile, nothing is approved.
ipcMain.handle('addon-approve', (e, id, hash) => approveAddon(id, hash));
// base: the add-ons folder, given by the first start before the workspace is in use (main/addon-get.js, firstStartAddon)
function approveAddon(id, hash, base = addonsDir()) {
  const dir = path.join(base, safe(id)), now = addonHash(dir);
  if (!now) return { error: 'its folder has gone' };
  if (now !== hash) return { changedAgain: true };
  const A = loadApproved(), l = readJson(path.join(dir, 'plugin.json'), {}) || {};
  A[id] = { hash, version: String(l.version || ''), tier: l.tier, at: Date.now() };
  writeJson(approvedFile(), A);
  const copy = path.join(base, '.approved-copies', safe(id)), size = (listFiles(dir) || []).reduce((n, f) => n + f.size, 0); addonsQuietUntil = Date.now() + 2500;
  try { fs.rmSync(copy, { recursive: true, force: true }); if (size <= APPROVED_COPY_MAX) fs.cpSync(dir, copy, { recursive: true }); } catch (err) { logProblem('Add-ons', `${id}: the approved copy could not be kept (${err.message}); "Undo change" will not be offered for it.`); }
  return { ok: true };
}
// Reject (new: the folder goes to the Recycle Bin) / Undo change (changed: back to the approved copy, the changed one to the Recycle Bin).
ipcMain.handle('addon-reject', async (e, id) => {
  const dir = path.join(addonsDir(), safe(id)), rec = loadApproved()[id], copy = approvedCopy(id);
  if (rec && !fs.existsSync(copy)) return { error: 'there is no approved copy to go back to (it was too big to keep)' };
  addonsQuietUntil = Date.now() + 2500;
  try { await shell.trashItem(dir); } catch (err) { return { error: 'its folder could not be moved to the Recycle Bin (' + err.message + ')' }; }
  if (rec) { fs.cpSync(copy, dir, { recursive: true }); hashCache.delete(dir); return { undone: true }; }
  return { trashed: true };
});
ipcMain.handle('addon-uninstall', async (e, id) => {
  const dir = path.join(addonsDir(), safe(id)); addonsQuietUntil = Date.now() + 2500;
  try { await shell.trashItem(dir); } catch (err) { return { error: 'its folder could not be moved to the Recycle Bin (' + err.message + ')' }; }
  const A = loadApproved(); delete A[id]; writeJson(approvedFile(), A);
  try { fs.rmSync(approvedCopy(id), { recursive: true, force: true }); } catch { /* fine */ }
  return { ok: true };
});
// Watch the add-ons folder, so a new or changed add-on (from you or an agent) is reviewed while the app is open.
let addonsWatcher = null, addonsTimer = null, addonsQuietUntil = 0;
function watchAddons() {
  if (addonsWatcher) { try { addonsWatcher.close(); } catch { /* ignore */ } addonsWatcher = null; }
  try {
    fs.mkdirSync(addonsDir(), { recursive: true });
    addonsWatcher = fs.watch(addonsDir(), { recursive: true }, (ev, name) => {
      if (String(name || '').startsWith('.approved-copies')) return;
      clearTimeout(addonsTimer);
      addonsTimer = setTimeout(() => { if (Date.now() > addonsQuietUntil) toWin('addons-changed'); }, 1500);   // the app's own moves stay quiet
    });
  } catch (err) { logProblem('Add-ons', 'The add-ons folder could not be watched: ' + err.message); }
}
// Settings > Add-ons: some plugins need a restart. Agent tabs come back asleep (or go to History) as after any restart.
// A plugin's own data (the "data" doorway): one JSON file per plugin in the workspace's "Plugin data" folder, written only
// by the app. Kept small (5 MB at most), so a plugin that needs more should say why first.
const pluginDataFile = (id) => path.join(S.root, 'Plugin data', safe(id) + '.json');
const PLUGIN_DATA_MAX = 5 * 1024 * 1024;
function loadPluginData(id) {   // null only when there is no file yet; a damaged file is an error, so it is never taken for "nothing saved"
  const f = pluginDataFile(id); if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (err) { logProblem('Plugin data', `${path.basename(f)} could not be read: ${err.message}`); throw new Error(`its saved data (${path.basename(f)}) could not be read`); }
}
// Both the plugin's screen part and its background part may save, so each save says which version it started from (rev):
// a save made from an older version is refused ("changed meanwhile"), the other side is told about every save, and reloads.
function savePluginData(id, data, from) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('a plugin\'s data must be an object');
  const old = fs.existsSync(pluginDataFile(id)) ? loadPluginData(id) : null, oldRev = (old && old.rev) || 0;
  if (old && (data.rev || 0) !== oldRev) throw new Error('its data changed meanwhile; it has been reloaded, so try again');
  const next = { ...data, rev: oldRev + 1 }, text = JSON.stringify(next, null, 2);
  if (text.length > PLUGIN_DATA_MAX) throw new Error(`a plugin's data must be under ${PLUGIN_DATA_MAX / 1048576} MB`);
  fs.mkdirSync(path.dirname(pluginDataFile(id)), { recursive: true }); writeJson(pluginDataFile(id), next);
  toWin('plugin-data-changed', id, from || 'background');
  return next.rev;
}
ipcMain.handle('plugin-data-load', (e, id) => loadPluginData(id));
ipcMain.handle('plugin-data-save', (e, id, data) => savePluginData(id, data, 'screen'));
// Choosing a file for a plugin (d.pickFile, step 14: Local AI's "Other model… > From a file"): Windows' own picker, so a plugin
// only learns the path you picked. extensions: plain words like "gguf".
ipcMain.handle('pick-file', async (e, title, extensions) => {
  const exts = (Array.isArray(extensions) ? extensions : []).map(String).filter((x) => /^[a-z0-9]{1,10}$/i.test(x));
  const r = await dialog.showOpenDialog(S.win, { title: String(title || 'Choose a file').slice(0, 100), properties: ['openFile'], filters: exts.length ? [{ name: exts.map((x) => '.' + x).join(', '), extensions: exts }] : [] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
ipcMain.handle('restart-app', () => { app.relaunch({ args: process.argv.slice(1).filter((x) => x !== '--safe-start') }); app.quit(); return true; });   // a restart is a normal start again

Object.assign(module.exports, { PLUGIN_DIR, addonHash, addonsDir, approveAddon, markOfficial, quietAddons, agentById, agentProblem, agentIds, allAgents, checkLastStart, liveAgents, loadApproved, loadPluginData, readPlugins, savePluginData, watchAddons });
