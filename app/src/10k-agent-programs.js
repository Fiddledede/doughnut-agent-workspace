// The agents' programs (feature area; background: main/agent-programs.js): in Settings > Agents each agent's
// version and one button, "Check" or, once a newer version is known, "Update" (a regression test 2026-11-14). A spinner on its row
// while it works; "up to date" shows briefly as a ribbon; an update asks first (the agent's tabs pause and start again with
// their conversations afterwards), runs in a terminal tab you can watch, and ends with a tick and "updated to version …". Above the list,
// "Check all", which becomes "Update x" while x agents have a newer version (the maintainer, 2026-11-14), from a check or the app's own.
// The app checks by itself (at start and every 6 hours); a newer version also puts "Update available" first on that agent's
// usage line under its terminal (10h-usage.js), which does the same as Update here. Nothing updates by itself.
const AGENT_UPDATES = {};   // agent id -> its program (main/agent-programs.js) while a newer version is known
const PROG = {};            // agent id -> { busy: 'check' | 'update' | 'install', done: 'ok' | 'fail' } while something runs or just finished
const PROG_ALL = { busy: false, hold: false };   // "Check all" or "Update x" at work
const PROG_SHOW_MS = 4500;  // how long "up to date" or "updated" shows before the button is back
let progList = null;
function agentProgramsBlock(only) {
  const box = el('div', 'agprogs'); if (only) box.dataset.only = only;   // only: one agent, on its own page in Settings (stage 10e) box.append(el('div', 'agpnote', 'Checking the agents on this PC…'));
  window.api.agentPrograms({}).then((list) => { progList = list; noteUpdates(list); drawAgentPrograms(box); }).catch(() => box.replaceChildren(el('div', 'agpnote', 'The agents could not be checked.')));
  return box;
}
// What a check found, kept for the list, the "Update x" count and the usage line
function noteUpdates(list) {
  for (const x of list || []) {
    if (x.newer) AGENT_UPDATES[x.id] = x; else delete AGENT_UPDATES[x.id];
    if (progList) { const p = progList.find((a) => a.id === x.id); if (p && p !== x) Object.assign(p, x); }
  }
  if (typeof paintUsage === 'function') paintUsage();
  redrawPrograms();
  if (typeof refreshReleaseNotices === 'function') refreshReleaseNotices();
}
const progBox = () => document.querySelector('#setdlg .agprogs');   // one list at a time: the Agents list or one agent's page
function redrawPrograms() { const b = progBox(); if (b && progList) drawAgentPrograms(b); }
const needUpdate = () => (progList || []).filter((a) => a.installed && a.newer && a.update && a.latest);
function drawAgentPrograms(box) {
  box.replaceChildren(); const only = box.dataset.only;
  // all at once: "Check all", or "Update x" while x agents have a newer version (not on one agent's own page)
  const top = el('div', 'agpall'), n = needUpdate().length, busy = PROG_ALL.busy || Object.values(PROG).some((p) => p.busy);
  const allMark = el('span', 'agpmark' + (PROG_ALL.busy ? ' spin' : '')); allMark.setAttribute('aria-hidden', 'true');
  const allB = n ? cBtn(`Update ${n}`, updateAllPrograms, 'primary') : cBtn(PROG_ALL.busy ? 'Checking…' : 'Check all', checkAllPrograms);
  allB.disabled = busy || PROG_ALL.hold;
  top.append(el('span', 'agpnote', n ? `${n === 1 ? 'One agent has' : n + ' agents have'} a newer version.` : 'Nothing updates by itself.'), allMark, allB);
  if (!only) box.append(top);
  progList.filter((a) => !only || a.id === only).forEach((a) => {
    const st = PROG[a.id] || {}, r = el('div', 'agprog'), info = el('div', 'agpinfo');
    // the list names each agent; what it costs is on its own page (stage 10b's rule, applied here in step 18c)
    const opens = !only && AGENTS.some((x) => x.id === a.id), head = el('div', 'agphead');
    if (opens) { const nb = el('button', 'agpname', a.name); nb.type = 'button'; nb.setAttribute('aria-label', 'Open ' + a.name + "'s page"); head.append(nb); } else head.append(el('b', '', a.name));
    if (only && COST_TEXT[a.cost]) head.append(el('span', 'agpcost', COST_TEXT[a.cost]));
    const line = !a.installed ? 'Not installed' : `Version ${a.version || 'unknown'}` + (a.newer && a.latest ? ` · Update available: ${a.latest}` : a.latest ? ' · Up to date' : '');
    info.append(head, el('div', 'agpstate' + (a.newer && a.latest ? ' new' : ''), line));
    if (a.flags && !a.flags.ok) info.append(el('div', 'agpwarn', a.flags.missing.length ? `Its help no longer lists ${a.flags.missing.join(', ')}, which the app starts it with. Tabs may not start at the level you pick.` : 'Its help could not be read.'));
    const acts = el('div', 'agpacts');
    const mark = el('span', 'agpmark' + (st.busy ? ' spin' : st.done === 'ok' ? ' ok' : st.done === 'fail' ? ' fail' : ''));
    mark.setAttribute('aria-hidden', 'true'); if (st.done === 'ok') mark.replaceChildren(iconEl('check', 12)); if (st.done === 'fail') mark.replaceChildren(iconEl('x', 12));
    let b;
    if (!a.installed) b = cBtn(st.busy === 'install' ? 'Installing…' : 'Install…', () => runAgentProgram(a, 'install'), 'primary');
    else if (a.newer || st.busy === 'update') b = cBtn(st.busy === 'update' ? 'Updating…' : 'Update', () => runAgentProgram(a, 'update'), 'primary');
    else b = cBtn('Check', () => checkAgentProgram(a));
    b.disabled = !!(st.busy || st.done || st.hold || PROG_ALL.busy);
    acts.append(mark, b); r.append(info, acts); box.append(r);
    if (opens) {   // the list in Settings > Agents: the row opens the agent's own page
      r.classList.add('agopen'); const go = el('span', 'agpgo'); go.innerHTML = icon('chevron-right', 16); go.setAttribute('aria-hidden', 'true'); acts.append(go);
      // the whole row opens it, arrow included; only its own button (Check, Update) does something else (a regression test).
      // The keyboard reaches it through the agent's name, a button of its own (step 18: no buttons inside a button)
      r.title = 'Open ' + a.name + "'s page";
      const open = () => { setAgent = a.id; renderSettings(); };
      r.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.classList.contains('agpname')) open(); });
    }
  });
}
// Check: the newest version and the start options; a newer one turns the button into Update
async function checkAgentProgram(a) {
  PROG[a.id] = { busy: 'check' }; redrawPrograms();
  let x = null; try { [x] = await window.api.agentPrograms({ id: a.id, deep: true }); } catch { x = null; }
  delete PROG[a.id];
  if (x) noteUpdates([x]);
  if (x && x.newer) { hint(`${a.name}: update ${x.latest} is available (you have ${x.version}).`); return; }
  PROG[a.id] = { hold: true }; redrawPrograms();
  hint(!x ? `${a.name} could not be checked.` : x.latest ? `${a.name} is up to date (${x.version}).` : x.update ? `${a.name} only checks for itself when it updates: press Update to let it.` : `${a.name}'s newest version could not be checked.`);
  if (x && !x.latest && x.update) a.newer = true;   // Antigravity: no address to ask, so Update is the way to check
  setTimeout(() => { delete PROG[a.id]; redrawPrograms(); }, PROG_SHOW_MS);
}
// Check all: every agent at once, a spinner on each row; then "Update x", or a short "all up to date"
async function checkAllPrograms() {
  PROG_ALL.busy = true; (progList || []).filter((a) => a.installed).forEach((a) => { PROG[a.id] = { busy: 'check' }; }); redrawPrograms();
  let list = null; try { list = await window.api.agentPrograms({ deep: true }); } catch { list = null; }
  (progList || []).forEach((a) => { if (PROG[a.id] && PROG[a.id].busy === 'check') delete PROG[a.id]; });
  PROG_ALL.busy = false;
  if (!list) { redrawPrograms(); problemToast('The agents could not be checked', 'Try Check all again in a moment.'); return; }
  noteUpdates(list);
  const n = needUpdate().length, unknown = list.filter((x) => x.installed && !x.latest && x.update).map((x) => x.name);
  if (n) { hint(`${n === 1 ? 'One agent has' : n + ' agents have'} a newer version.`); return; }
  PROG_ALL.hold = true; redrawPrograms();
  hint('Every agent is up to date.' + (unknown.length ? ` ${unknown.join(' and ')} only ${unknown.length === 1 ? 'checks' : 'check'} for itself when it updates.` : ''));
  setTimeout(() => { PROG_ALL.hold = false; redrawPrograms(); }, PROG_SHOW_MS);
}
// Update x: one question for all of them, then each in turn, in its own terminal tab
async function updateAllPrograms() {
  const list = needUpdate(); if (!list.length) return;
  const names = list.map((a) => a.name), say = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  if (!(await confirmBox(`Update ${list.length === 1 ? say : list.length + ' agents'}?`, `${list.length === 1 ? '' : say + '.\n\n'}Their tabs stop while they update, then start again with their conversations.\n\nEach runs in a terminal tab you can watch, one after another.`, 'OK'))) return;
  PROG_ALL.busy = true; redrawPrograms();
  for (const a of list) await runAgentProgram(a, 'update', { asked: true });
  PROG_ALL.busy = false; redrawPrograms();
}
// Install or update in a terminal tab you can watch. A command with a pipe (PowerShell's "irm … | iex" installers) runs in
// PowerShell; the rest through cmd's "call", so the app does not take it for the agent itself and add its settings. It
// ends with exit 0 or 1, so the app knows how it went. Resolves once it has finished (Update x waits for each in turn).
async function runAgentProgram(a, kind, o = {}) {
  const cmd = kind === 'install' ? a.install : a.update; if (!cmd || (PROG[a.id] && PROG[a.id].busy)) return;
  const open = agentState.sessions.filter((s) => s.agentId === a.id && !s.exited && !s.asleep);
  // a regression test) the tab stayed closed. Now every tab of the agent pauses in its
  // place and starts again once the update has worked: with its conversation, or afresh if nothing was said in it yet.
  const msg = (kind === 'install' ? `${a.name} will be installed.` : `${a.name}'s tabs stop while it updates, then start again with their conversations.`) + `\n\nIt runs, in a terminal tab you can watch: ${cmd}`;
  if (!o.asked && !(await confirmBox(`${kind === 'install' ? 'Install' : 'Update'} ${a.name}?`, msg, 'OK'))) return;
  const paused = open.map((s) => { clearInterval(s.convTimer); window.api.ptyKill(s.id); s.term.dispose(); s.box.remove(); const z = sleeper(sessionRecord(s)), i = agentState.sessions.indexOf(s); agentState.sessions.splice(i, 1, z); return z; });
  if (paused.length) saveSessions();
  PROG[a.id] = { busy: kind }; redrawPrograms();
  const run = /\|/.test(cmd) ? `powershell -NoProfile -ExecutionPolicy Bypass -Command "${cmd.replace(/"/g, '\\"')}"` : `call ${cmd}`;
  const keepOpen = $('#setdlg').open;
  await startSession(`${kind === 'install' ? 'Install' : 'Update'} ${a.name}`, `${run} && exit 0 || exit 1`, 'custom', '');
  if (keepOpen && !$('#setdlg').open) openSettings('agents');
  const sid = agentState.active, began = Date.now();
  await new Promise((resolve) => {
    const watch = setInterval(async () => {
      const s = agentState.sessions.find((x) => x.id === sid);
      if (s && !s.exited && Date.now() - began < 15 * 60000) return;
      clearInterval(watch);
      agentState.detectDone = false; agentState.detectPromise = null; ensureDetected();   // the chooser's "Installed" marks
      let x = null; try { [x] = await window.api.agentPrograms({ id: a.id, deep: true }); } catch { x = null; }
      const ok = !!(s && s.exitCode === 0 && x && x.installed);
      delete PROG[a.id];
      if (x) noteUpdates([x]);
      if (ok) { delete AGENT_UPDATES[a.id]; a.newer = false; if (typeof paintUsage === 'function') paintUsage(); }
      PROG[a.id] = { done: ok ? 'ok' : 'fail' }; redrawPrograms();
      hint(ok ? `${a.name} ${kind === 'install' ? 'installed' : 'updated'}: version ${x.version || 'unknown'}.` + (x.flags && !x.flags.ok ? ` Its help no longer lists ${x.flags.missing.join(', ')}: tabs may not start at the level you pick.` : '')
        : `${a.name} was not ${kind === 'install' ? 'installed' : 'updated'}${s && s.exitCode != null ? ' (' + codeText(s.exitCode) + ')' : ''}. Its terminal tab says why.`);
      setTimeout(() => { delete PROG[a.id]; redrawPrograms(); }, PROG_SHOW_MS);
      // worked: its finished terminal tab closes and the paused tabs start again; failed: both stay, so you can read why and Resume
      if (ok) {
        if (s && agentState.sessions.includes(s)) closeSession(s.id);
        for (const z of paused) if (agentState.sessions.includes(z) && z.asleep) await wakeSession(z);   // each takes its old place, the last one shown
      }
      resolve();
    }, 1500);
  });
}
// The app's own check: a while after start, then every 6 hours (a small question to npm per agent; never in the test kit)
function agentUpdateCheck() { window.api.agentPrograms({}).then((list) => { if (!progList) progList = list; noteUpdates(list); }).catch(() => {}); }
setTimeout(() => { agentUpdateCheck(); setInterval(agentUpdateCheck, 6 * 3600000); }, 20000);

// Agents ticked to install on the first start (setup.html, feature area): once the app is open, each asks first and runs
// in a tab you can watch, as Install… does in Settings > Agents. Asked once: the list is cleared before the first one.
async function firstInstalls() {
  const ids = state.settings.firstInstall; if (!Array.isArray(ids) || !ids.length) return;
  delete state.settings.firstInstall; persistSettings();
  // what you chose there is your yes: no "Install?" question and no Settings opening by itself (a regression test); each agent still installs in a terminal tab you can watch
  let list = []; try { list = await window.api.agentPrograms({}); } catch { list = []; }
  for (const id of ids) { const a = list.find((x) => x.id === id && !x.installed && x.install); if (a) await runAgentProgram(a, 'install', { asked: true }); }
  if (ids.includes('local-ai')) await firstLocal(state.settings.firstLocalModel);
}
// The first start's local agent (feature area): the Local AI add-on was fetched and approved before the app opened
// (main/addon-get.js, firstStartAddon); here it gets its engine and the model picked for this PC's card, in the background, with
// its progress in Settings > Local AI and New session. Once ready, New session starts OpenCode on this PC (its Brain choice).
async function firstLocal(model) {
  delete state.settings.firstLocalModel; persistSettings();
  for (let i = 0; i < 60 && !LOCAL.provider; i++) await new Promise((r) => setTimeout(r, 1000));   // its helper starts with the app
  const p = LOCAL.provider;
  if (!p || !p.setUp) { problem('Local AI was not set up', 'It could not be added before the app opened (offline, perhaps).\n\nAdd it from Settings > Add-ons > Get add-ons, then pick a model in Settings > Local AI.'); return; }
  hint('Setting up OpenCode on this PC in the background. You can use the app meanwhile; Settings > Local AI shows how far it is.');
  try {
    const r = await p.setUp({ model: model || '' });
    state.settings.agentBrain = { ...(state.settings.agentBrain || {}), opencode: 'local' }; persistSettings();
    hint(`Local AI is ready with ${(r && r.title) || 'its model'}: New session starts OpenCode on this PC.`);
  } catch (err) { problem('Local AI did not finish setting up', err.message + (/[.!?]$/.test(err.message) ? '' : '.') + '\n\nCarry on from Settings > Local AI.'); }
}
