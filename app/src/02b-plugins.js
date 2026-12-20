// ---------- plugins: the loader and its doorways ----------
// A plugin is a folder in plugins/ with a label (plugin.json: name, version, licence, tier, what it adds) and its code (plugin.js).
// The background reads the labels (list-plugins, main/plugins.js); loadPlugins() runs each plugin's code before startup. The code calls
//   doughnut.register('<its id>', (d) => { d.themes.add({ ... }); });
// and may only add things through the doorways in d. A doorway its label does not list in "adds" refuses with a plain reason.
// Each doorway is added to DOORWAYS by the file that owns it: theme and web-chat (09-themes.js), agent (10-agents.js), helper (14-permissions.js),
// tools-section (14a-tools.js), agent-file (14-permissions.js); data is here.
// Built-in plugins ship with the app, so they are trusted; the label is information, not a lock.
// Switching off (Settings > Add-ons, setting pluginsOff): a plugin whose doorways are all "live" (they can take back what it
// added) switches at once; any other waits for a restart, which is never forced, so you can change your mind or switch more first.
const DOORWAYS = {};   // label word -> { prop: name in d, make: (pluginId) => what the plugin sees, live, off: (pluginId, ids) => take them back }
const plugins = new Map();   // id -> { label, running, done, error, added: { theme: [ids] } }
const doughnut = Object.freeze({
  register(id, fn) {
    const p = plugins.get(id);
    if (!p) { errors.push(`A plugin tried to register as "${id}", which has no label`); return; }
    if (p.done) { p.error = 'it registered twice'; return; }
    p.done = true;
    const d = { icon: (name, size) => icon(String(name), Number(size) || 16),   // every plugin may draw the app's icons (01a-icons.js), as SVG text
      // whether the person allows the app's own checks over the internet (Settings > About, "Check for updates"); a plugin that
      // fetches something now and then (Local AI's model list, step 14) asks this first
      checksAllowed: () => state.settings.updateCheck !== false,
      pickFile: (title, extensions) => window.api.pickFile(String(title || ''), Array.isArray(extensions) ? extensions : []) };   // Windows' file picker; the path, or null
    for (const [word, w] of Object.entries(DOORWAYS)) {
      if (p.label.adds.includes(word)) d[w.prop] = w.make(id);
      else Object.defineProperty(d, w.prop, { get() { throw new Error(`it uses the "${word}" doorway, which its label does not list in "adds"`); } });
    }
    try { fn(Object.freeze(d)); } catch (err) { p.error = err.message; }
  }
});
// The "data" doorway: a plugin's own saved data, one JSON file in the workspace's "Plugin data" folder (main/plugins.js).
// d.data.load() gives what was saved (null the first time); d.data.save(value) replaces it and gives back its new version
// number (rev): keep it in the value, since a save from an older version is refused. The plugin's background part can save
// too (agents' tool calls); d.data.onChange(fn) runs when it does, so the screen part can load again.
const dataWatchers = new Map();   // plugin id -> functions to run when its data changed in the background
try { window.api.onPluginDataChanged((id, from) => { if (from !== 'screen') (dataWatchers.get(id) || []).forEach((fn) => { try { fn(); } catch { /* the plugin's own problem */ } }); }); } catch { /* preview without the app */ }
DOORWAYS.data = { prop: 'data', live: true, off: (pid) => dataWatchers.delete(pid),
  make: (pid) => Object.freeze({ load: () => window.api.pluginDataLoad(pid), save: (v) => window.api.pluginDataSave(pid, v), onChange: (fn) => { if (typeof fn === 'function') dataWatchers.set(pid, [...(dataWatchers.get(pid) || []), fn]); } }) };
// The "screen" doorway (feature area): a plugin's screen part asks its own background part for a job (main/plugin-helpers.js,
// plugin-host.js). d.background.call(name, args, onProgress) gives a promise of the job's answer; a failure is an Error with a
// plain reason. onProgress receives whatever the job sends with job.progress(value) (Voice: how much has downloaded).
const bgProgress = new Map();   // call id -> onProgress
let bgSeq = 0;
try { window.api.onPluginProgress((callId, v) => { const f = bgProgress.get(callId); if (f) { try { f(v); } catch { /* the plugin's own problem */ } } }); } catch { /* preview without the app */ }
DOORWAYS.screen = { prop: 'background', live: true, off: () => {},
  make: (pid) => Object.freeze({ call: async (name, args, onProgress) => {
    const callId = pid + ':' + (++bgSeq); if (typeof onProgress === 'function') bgProgress.set(callId, onProgress);
    try {
      const r = (await window.api.pluginScreenCall(pid, String(name), args === undefined ? null : args, callId)) || {};
      if (r.error) throw new Error(r.error);
      return r.value;
    } finally { bgProgress.delete(callId); }
  } }) };
// Doorways call this to note what each plugin added (shown in Settings > Add-ons, and taken back when it is switched off).
const pluginAdded = (pid, word, id) => { const p = plugins.get(pid); if (p) (p.added[word] = p.added[word] || []).push(id); };
// Background doorways (in plugin-host.js): what they add comes and goes at once, but agents only see it in new sessions.
const BG_DOORWAYS = { tool: 'agents see the change in new sessions' };
const pluginLive = (p) => !p.needsRestart && p.label.adds.every((w) => (DOORWAYS[w] && DOORWAYS[w].live) || BG_DOORWAYS[w]);
const pluginsOff = () => new Set(state.settings.pluginsOff || []);
let pluginsSafe = false;   // a safe start: every plugin is off for this start (main/plugins.js), settings untouched

async function runPlugin(p) {
  Object.assign(p, { done: false, error: '', added: {} });
  if (p.label.blocked) { p.error = p.label.blocked; p.running = false; return; }   // "needs" missing, switched off, or a loop (main/plugins.js)
  if (p.label.agent) { try { addAgent(p.label.agent, p.label.id); } catch (err) { p.error = err.message; p.running = false; return; } }   // the "agent" doorway: data from agent.json
  if (!p.label.script) { p.running = true; return; }   // no screen code: a background part (it runs in its helper, see pluginBg) or an agent profile
  let src = p.label.script;
  if (p.label.addon) {   // an add-on's code comes from the background (main/plugins.js) as text, checked against its fingerprint just now
    let code = null; try { code = await window.api.addonScript(p.label.id); } catch { /* treated as changed */ }
    if (code === null) { p.error = 'its files changed since you approved them, so it waits for your review'; p.running = false; return; }
    // loaded from a blob: address, because the page's security rules refuse inline script code (index.html)
    src = URL.createObjectURL(new Blob([code + `\n//# sourceURL=addon-${p.label.id}.js`], { type: 'text/javascript' }));
  }
  await new Promise((res) => { const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); res(); }; s.onerror = () => { s.remove(); p.error = 'its code file could not be loaded'; res(); }; document.head.append(s); });
  if (src.startsWith('blob:')) URL.revokeObjectURL(src);
  if (!p.error && !p.done) p.error = 'its code never called doughnut.register';
  if (p.error) stopPlugin(p);   // take back anything it added before it failed
  p.running = !p.error;
}
function stopPlugin(p) {
  for (const [word, ids] of Object.entries(p.added)) if (DOORWAYS[word]) DOORWAYS[word].off(p.label.id, ids);
  Object.assign(p, { running: false, done: false, added: {} });
}
async function loadPlugins() {   // needs state.settings (which plugins are off)
  let r = { plugins: [], skipped: [] };
  try { r = (await window.api.listPlugins()) || r; } catch (err) { r.skipped.push('The plugin list could not be read: ' + err.message); }
  const off = pluginsOff(); pluginsSafe = !!r.safe;
  // A plugin whose label says "startsOff" is switched off the first time the app sees it (pluginsKnown); after that, your switch decides.
  const known = new Set(state.settings.pluginsKnown || []), fresh = r.plugins.filter((l) => !known.has(l.id));
  if (fresh.length && !SHOT) {
    // More themes (stage 10f) stays on for someone already using one of its four themes, so nobody loses the theme they chose
    fresh.forEach((l) => { known.add(l.id); if (l.startsOff && !(l.id === 'themes-more' && ['obsidian', 'violet', 'canopy', 'matcha'].includes(state.settings.theme))) off.add(l.id); });
    state.settings.pluginsKnown = [...known]; state.settings.pluginsOff = [...off]; persistSettings();
  }
  for (const label of r.plugins) {
    const p = { label, running: false, done: false, error: '', added: {} }; plugins.set(label.id, p);
    if (!off.has(label.id) && !pluginsSafe) await runPlugin(p);
  }
  if (pluginsSafe && !SHOT) status('Safe start: add-ons are off until the app restarts');
  const bad = [...r.skipped, ...[...plugins.values()].filter((p) => p.error).map((p) => `${p.label.name} (${p.label.id}): ${p.error}.`)];
  if (bad.length && !SHOT) problem('A plugin did not load', bad.join('\n') + '\n\nThe rest of the app works as normal; anything those plugins add is missing.');
  if ($('#setdlg').open) renderSettings();   // Settings may have opened while the add-on list was still loading.
}
// Settings > Add-ons switch. Returns what happened, for the row's message.
async function setPluginOn(id, on) {
  const p = plugins.get(id); if (!p) return;
  const off = pluginsOff(); if (on) off.delete(id); else off.add(id);
  state.settings.pluginsOff = [...off]; persistSettings();
  if (!pluginLive(p) || on === p.running) return;   // waits for a restart (see pluginWaiting), or nothing to do
  if (p.label.background) {   // its helper first: the background (main/plugin-helpers.js) may answer that this one needs a restart after all (other plugins need it)
    let r = {}; try { r = (await window.api.pluginSwitch(id, on)) || {}; } catch (err) { r = { error: err.message }; }
    if (r.restart) { p.needsRestart = true; return; }
    if (r.error) { problem(`${p.label.name} did not switch on`, `${p.label.name} (${p.label.id}): ${r.error}.`); return; }
  }
  if (on) { await runPlugin(p); if (p.error) problem(`${p.label.name} did not switch on`, `${p.label.name} (${p.label.id}): ${p.error}.`); }
  else stopPlugin(p);
  refreshPluginBg();
}
// A plugin waits for a restart when what is running differs from its switch.
const pluginWaiting = (p) => !p.error && (p.updated || p.uninstalled || (!pluginLive(p) && p.running === pluginsOff().has(p.label.id)));   // updated / uninstalled: add-ons
// Background parts run in helper processes (main/plugin-helpers.js); their state is kept here for Settings > Add-ons.
let pluginBg = {};   // id -> { state: running | idle | broken, reason, fails, restarts, tools, memoryMB }
async function refreshPluginBg() {
  let s = {}; try { s = (await window.api.pluginStatus()) || {}; } catch { return; }
  const same = (a, b) => JSON.stringify(a, (k, v) => (k === 'memoryMB' ? undefined : v)) === JSON.stringify(b, (k, v) => (k === 'memoryMB' ? undefined : v));
  const changed = !same(s, pluginBg); pluginBg = s;
  // the progress line: which plugin is starting (the splash screen of the design pass will show the same)
  const starting = Object.values(s).filter((x) => x.state === 'starting').map((x) => x.name), line = $('#status');
  if (starting.length) line.textContent = `Starting ${starting.join(', ')}…`;
  else if (line.textContent.startsWith('Starting ')) line.textContent = 'Ready';
  if (changed && $('#setdlg').open && setTab === 'addons' && !setQuery) renderSettings();
}
try {   // only the main window is sent these
  window.api.onPluginStatusChanged(refreshPluginBg);
  window.api.onPluginBroken((i) => {
    refreshPluginBg();
    if (i.startup) problem('A plugin did not start', i.text + '\n\nThe rest of the app works as normal; that plugin\'s tools are missing until it starts.');
    else problem(`${i.name} stopped working`, `${i.name} failed ${i.fails} times in a row (last: ${i.reason}).\n\nIts agent tools are switched off until the app restarts. The rest of the app is fine.`);
  });
} catch { /* preview without the app */ }
async function restartForPlugins() {
  const live = agentState.sessions.filter((s) => !s.asleep).length;
  const tabs = live ? `\n\n${live === 1 ? 'Your running agent tab stops' : `Your ${live} running agent tabs stop`} and ${state.settings.sessionRestart === 'history' ? 'go to History' : 'come back asleep'}, as after any restart. Anything an agent is in the middle of is interrupted.` : '';
  if (!await confirmBox('Restart the app now?', (pluginsSafe ? 'The app closes and opens again normally, with your add-ons on.' : 'The app closes and opens again with your plugin changes.') + tabs, 'Restart')) return;
  window.api.restartApp();
}

// ---------- add-ons waiting for your approval (main/plugins.js, "add-ons") ----------
// New or changed add-ons in the Doughnut Add-ons folder are not run until you decide here. "Decide later" asks again at the
// next start, or when the add-on changes again.
let addonsWaiting = [];   // what the background last reported (Settings > Add-ons lists them)
const addonsAsked = new Set();   // "id|hash" already shown or put off in this session
const sizeMB = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
async function checkAddons() {
  if (SHOT) return;
  let r = {}; try { r = (await window.api.addonsPending()) || {}; } catch { return; }
  addonsWaiting = r.pending || [];
  for (const s of r.skipped || []) if (!addonsAsked.has(s)) { addonsAsked.add(s); problem('An add-on cannot be used', s + '\n\nIt stays in your Doughnut Add-ons folder, switched off. Its maker (or the agent that made it) needs to fix its label.'); }
  for (const p of addonsWaiting) {
    const k = p.id + '|' + p.hash; if (addonsAsked.has(k)) continue;
    addonsAsked.add(k); showWhenFree(() => reviewAddon(p));
  }
  if ($('#setdlg').open && setTab === 'addons' && !setQuery) renderSettings();
}
function reviewAddon(p) {
  return new Promise((resolve) => {
    const d = $('#dlg'); if (d.open) { showWhenFree(() => reviewAddon(p)); return resolve(); }
    if (!addonsWaiting.some((x) => x.id === p.id && x.hash === p.hash)) return resolve();   // decided or changed meanwhile
    d.replaceChildren(); d.style.width = 'min(820px, 94vw)';
    const isNew = p.kind === 'new', who = (p.who || []).filter(Boolean);
    const whoText = who.length === 1 ? `An agent (probably ${agentName(who[0])}, the only one open), or you,` : who.length ? 'An agent, or you,' : 'Someone (you, or a program)';
    const f = el('form'); f.method = 'dialog';
    f.append(el('h2', '', isNew ? `A new add-on wants to be installed: ${p.name}` : `An add-on was changed: ${p.name}`));
    f.append(el('p', 'msg', p.official ? `You downloaded it with Get add-ons, and its fingerprint matched the official one. It will not run until you decide${isNew ? '' : ' (this is an update: the changes are below)'}.`
      : isNew ? `${whoText} put it in your Doughnut Add-ons folder. It will not run until you decide.`
        : `${whoText} changed its files since you approved it. The app keeps it switched off until you decide.`));
    const tierText = p.tier === 'power' ? 'Power add-on: it has full access to your PC, like any program you install. Only install it if you trust where it came from.'
      : 'Content add-on: it may only add things through the app\'s doorways (themes, cards, settings and so on).';
    f.append(el('p', 'tnote' + (p.tier === 'power' ? ' warnline' : ''), tierText));
    f.append(el('p', 'tnote', [p.version && 'Version ' + p.version, p.author && 'by ' + p.author, p.licence && p.licence + ' licence', sizeMB(p.size), p.files.length + ' file' + (p.files.length === 1 ? '' : 's')].filter(Boolean).join(' · ')));
    if (p.description) f.append(el('p', 'tnote', p.description));
    f.append(el('p', 'tnote', 'It says it adds: ' + (p.adds.join(', ') || 'nothing') + (p.powers.length ? ` · and asks for: ${p.powers.join(', ')} (what it says it needs; information for your decision, not a lock)` : '')));
    if (p.diff) {
      const parts = []; if (p.diff.added.length) parts.push('added ' + p.diff.added.join(', ')); if (p.diff.changed.length) parts.push('changed ' + p.diff.changed.join(', ')); if (p.diff.removed.length) parts.push('removed ' + p.diff.removed.join(', '));
      f.append(el('p', 'tnote', 'Files: ' + (parts.join('; ') || 'none changed') + '.'));
    }
    if (p.noCopy) f.append(el('p', 'tnote warnline', 'The approved version was too big to keep a copy of, so only the new files are shown, and the change cannot be undone (only kept, or the add-on uninstalled).'));
    const box = el('div', 'tdiff');
    for (const t of p.texts) {
      box.append(el('div', 'dl dfile', (t.old === null ? '+ ' : t.new === null ? '- ' : '~ ') + t.rel));
      if (t.old !== null && t.new !== null) lineDiff(t.old, t.new).forEach(([k, x]) => box.append(el('div', 'dl' + (k === '+' ? ' add' : k === '-' ? ' del' : ''), (k === ' ' ? '  ' : k + ' ') + x)));
      else String(t.new ?? t.old).split('\n').forEach((x) => box.append(el('div', 'dl' + (t.new === null ? ' del' : isNew ? '' : ' add'), x || ' ')));
    }
    if (!p.texts.length) box.append(el('div', 'dl', '(no code files to show: pictures, models or other data only)'));
    if (p.cut) box.append(el('div', 'dl', '… more code than fits here: use Open folder to see the rest.'));
    // folded (a regression test): open, a wall of code read as an error at first glance, and overwhelmed newcomers
    const fold = el('details', 'codefold'), files = p.texts.length;
    fold.append(el('summary', '', `Show code (${files} ${files === 1 ? 'file' : 'files'}${p.diff ? ', changes marked' : ''})`), box);
    f.append(fold);
    const row = el('div', 'row');
    const open = el('button', '', 'Open folder'); open.type = 'button'; open.addEventListener('click', () => window.api.addonsOpen());
    const later = el('button', '', 'Decide later'); later.type = 'button';
    const no = el('button', 'danger', isNew ? 'Reject' : 'Undo change'); no.type = 'button'; if (!isNew && p.noCopy) no.disabled = true;
    const yes = el('button', 'primary', isNew ? 'Install' : 'Keep change'); yes.type = 'submit';
    row.append(open, el('span', 'sp'), later, no, yes); f.append(row); d.append(f);
    let done = false; const finish = async (choice) => {
      if (done) return; done = true; if (d.open) d.close(); d.style.width = '';
      if (choice !== 'later') addonsAsked.delete(p.id + '|' + p.hash);   // decided: the same files turning up again are asked about again
      if (choice === 'yes') {
        const r = (await window.api.addonApprove(p.id, p.hash)) || {};
        if (r.changedAgain) { hint(`${p.name} changed again while you were looking, so it was not approved. It will be shown again.`); addonsAsked.delete(p.id + '|' + p.hash); }
        else if (r.error) problem(`${p.name} could not be approved`, r.error + '.');
        else await addonApproved(p, isNew);
      } else if (choice === 'no') {
        const r = (await window.api.addonReject(p.id)) || {};
        if (r.error) problem(`${p.name}: that did not work`, r.error + '.');
        else {
          // held back at start (changed while the app was closed), so nothing of it is running: start the approved version again
          if (r.undone && !(plugins.get(p.id) || {}).running) await addonApproved(p, false);
          status(r.undone ? `${p.name}: change undone (the changed files are in the Recycle Bin)` : `${p.name} rejected (its folder is in the Recycle Bin)`);
        }
      }
      await checkAddons(); resolve();
    };
    later.addEventListener('click', () => finish('later')); no.addEventListener('click', () => finish('no'));
    d.addEventListener('cancel', () => finish('later'), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish('yes'); });
    d.showModal(); later.focus();
  });
}
// Just approved: run it now if its doorways allow, otherwise it starts with the next restart (the Add-ons tab says so).
async function addonApproved(p, isNew) {
  let r = { plugins: [] }; try { r = (await window.api.listPlugins()) || r; } catch { /* below */ }
  const label = r.plugins.find((x) => x.id === p.id); if (!label) return problem(`${p.name} could not be started`, 'It was approved, but the app could not read it again. Restart the app to try.');
  const old = plugins.get(p.id), q = old || { label, running: false, done: false, error: '', added: {} };
  q.label = label; plugins.set(p.id, q);
  if (!pluginLive(q) || pluginsOff().has(p.id)) { if (old && old.running) q.updated = true; status(`${p.name} ${isNew ? 'installed' : 'change kept'}: it starts when the app restarts`); return; }
  if (old && old.running) await setPluginOn(p.id, false);
  await setPluginOn(p.id, true);
  status(q.error ? `${p.name} was approved but did not start: ${q.error}` : `${p.name} ${isNew ? 'installed and switched on' : 'updated'}`);
}
async function uninstallAddon(p) {
  if (!await confirmBox(`Uninstall ${p.label.name}?`, 'Its folder goes to the Recycle Bin, and the app forgets that you approved it. Anything it added goes away (some things only after a restart).', 'Uninstall', true)) return;
  const live = pluginLive(p) && p.running;
  if (live) await setPluginOn(p.label.id, false);
  const r = (await window.api.addonUninstall(p.label.id)) || {};
  if (r.error) return problem(`${p.label.name} could not be uninstalled`, r.error + '.');
  state.settings.pluginsOff = [...pluginsOff()].filter((x) => x !== p.label.id); persistSettings();
  if (live || !p.running) plugins.delete(p.label.id); else p.uninstalled = true;   // still running until the restart
  status(`${p.label.name} uninstalled (its folder is in the Recycle Bin)`); renderSettings();
}
try { window.api.onAddonsChanged(() => { checkAddons(); if (typeof refreshReleaseNotices === 'function') refreshReleaseNotices(); }); } catch { /* preview without the app */ }
