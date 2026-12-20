// Agent notices and sounds (feature area, the maintainer 2026-10-23): tab marks by shape (working, waiting for you, new reply), from
// Ask pop-ups, the agents' own signals (Claude Code hooks, Codex notify, an OpenCode plugin, all through
// mcp/doughnut-notify.ps1 to POST /notify) and terminal output; sounds with Sound as the master switch in Settings.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
export const title = 'Agents: notices and sounds';
export const needsApp = true;
export default async (t) => {
  const { page: p, main, ui } = t, J = JSON.stringify;
  const AF = path.join(t.ROOT, 'Agent files'), ps1 = path.join(t.APP, 'mcp', 'doughnut-notify.ps1'), continuePs1 = path.join(t.APP, 'mcp', 'doughnut-continue.ps1');
  const keep = await p.ev(`JSON.stringify(['soundOn', 'soundFinished', 'soundError', 'soundWaiting', 'notifyWaiting', 'notifyFinished'].map((k) => [k, state.settings[k]]))`);

  // what the app writes for each agent
  const local = JSON.parse(fs.readFileSync(path.join(AF, '.claude', 'settings.local.json'), 'utf8'));
  const hookOk = (ev) => (local.hooks[ev] || []).some((g) => g.hooks.some((h) => h.command === 'powershell.exe' && h.args.includes(ps1) && h.args.at(-1) === 'claude'));
  t.ok('Claude Code gets Stop, Notification and UserPromptSubmit hooks that run the notice script, no shell in between', ['Stop', 'Notification', 'UserPromptSubmit'].every(hookOk) && Array.isArray(local.claudeMdExcludes), J(local.hooks).slice(0, 300));
  const qHook = (local.hooks.PreToolUse || []).find((g) => g.matcher === 'AskUserQuestion' && g.hooks.some((h) => h.command === 'powershell.exe' && h.args.includes(ps1) && h.args.at(-1) === 'claude-question'));
  t.ok('Claude Code hands AskUserQuestion to the in-app conversation through its documented PreToolUse hook', !!qHook && qHook.hooks.some((h) => h.args.at(-1) === 'claude-question' && h.timeout === 600), J(qHook || null));
  const compactHook = (local.hooks.SessionStart || []).find((g) => g.matcher === 'compact' && g.hooks.some((h) => h.command === continuePs1));
  const continueText = fs.existsSync(continuePs1) ? fs.readFileSync(continuePs1, 'utf8') : '';
  t.ok('Claude Code gets a SessionStart/compact hook that asks it to resume and inspect running work before taking action', !!compactHook && /previous task continues/.test(continueText) && /inspect their output or logs/.test(continueText) && /Do not duplicate, stop, or overwrite/.test(continueText) && !/reply only.*Ready/i.test(continueText), J(compactHook || null) + ' | ' + continueText);
  local.hooks.Stop.unshift({ hooks: [{ type: 'command', command: 'echo mine' }] }); local.hooks.SessionStart.unshift({ hooks: [{ type: 'command', command: 'echo mine' }] }); fs.writeFileSync(path.join(AF, '.claude', 'settings.local.json'), J(local));
  await p.ev(`window.api.syncAgentFiles(buildAgentRules()).then(() => true)`); await t.sleep(300);
  const savedHooks = JSON.parse(fs.readFileSync(path.join(AF, '.claude', 'settings.local.json'), 'utf8')).hooks, again = savedHooks.Stop;
  t.ok('a hook of your own in that file is kept, and ours is not doubled', again.length === 2 && again[0].hooks[0].command === 'echo mine', J(again));
  t.ok('syncing hooks keeps your own SessionStart hooks and writes only one Doughnut compaction hook', savedHooks.SessionStart.some((g) => g.hooks.some((h) => h.command === 'echo mine')) && savedHooks.SessionStart.filter((g) => g.matcher === 'compact' && g.hooks.some((h) => h.command === continuePs1)).length === 1, J(savedHooks.SessionStart));
  const plug = path.join(AF, '.opencode', 'plugins', 'doughnut-notices.js');
  // OpenCode 2 (2026-11-14): a default export with an id and setup(ctx), listening on ctx.event.subscribe
  const plugText = fs.existsSync(plug) ? fs.readFileSync(plug, 'utf8') : '';
  t.ok('OpenCode gets a small plugin in Agent files, in OpenCode 2\'s shape, that passes on a finished turn and permission.asked', /export default \{\s*id: 'doughnut-notices'/.test(plugText) && plugText.includes('ctx.event.subscribe') && plugText.includes('session\\.execution') && plugText.includes('permission\\.(asked|replied)') && plugText.includes('form\\.(created|replied|cancelled)'), plugText.slice(0, 400));
  const oc = await main.ev(`(() => { const N = process.mainModule.require('./main/notices'); return JSON.stringify(['session.execution.succeeded', 'session.execution.failed', 'form.created', 'permission.asked', 'form.replied', 'session.updated'].map((x) => N.readSignal('opencode', x))); })()`);
  t.ok('OpenCode 2\'s events: a finished turn is "finished"; its own question (form.created, the maintainer\'s test of step 12) and a permission are "waiting", an answer is "working" again; others are ignored', oc === J([{ state: 'finished', message: '' }, { state: 'finished', message: '' }, { state: 'waiting', message: '' }, { state: 'waiting', message: '' }, { state: 'working', message: '' }, null]), oc);
  const sig = await main.ev(`(() => { const N = process.mainModule.require('./main/notices'); return JSON.stringify([N.readSignal('claude', JSON.stringify({ hook_event_name: 'Notification', notification_type: 'idle_prompt' })), N.readSignal('codex', JSON.stringify({ type: 'agent-turn-complete', 'last-assistant-message': 'Done.' })), N.readSignal('opencode', 'permission.asked'), N.readSignal('claude', 'not json')]); })()`);
  t.ok('signals are read the right way: Claude Code\'s idle reminder is not "waiting", Codex finishes with its reply, OpenCode waits', sig === J([null, { state: 'finished', message: 'Done.' }, { state: 'waiting', message: '' }, null]), sig);

  // a real tab, and the script run the way an agent's hook runs it
  const id = await p.ev(`startSession('Kit notices', null, 'shell', 'sample-project').then(() => agentState.active)`);
  await t.sleep(600);
  const sessFile = path.join(AF, 'Sessions', `session-${id}.txt`);
  const hook = (agent, payload, asArg) => new Promise((ok) => {
    const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, agent, ...(asArg ? [payload] : [])], { env: { ...process.env, DOUGHNUT_SESSION: sessFile, DOUGHNUT_CONNECT: path.join(t.ROOT, 'mcp-connection.json') } });
    if (!asArg) c.stdin.end(payload); else c.stdin.end(); c.on('exit', ok);
  });
  await p.ev(`window.__sounds = []; window.__realPlay = playSound; playSound = (k, always) => { window.__sounds.push(k + (always ? '!' : '')); return true; }; state.drawer = 'files'; renderDrawer(); true`);
  const mark = () => p.ev(`(() => { const m = document.querySelector('.atab[data-sid="${id}"] .anote'); return m ? m.className.replace('anote ', '') : (NOTICE.get(${id}) || {}).state || ''; })()`);
  await hook('claude', J({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }));
  await t.sleep(400);
  t.ok('Claude Code asking for permission puts a bell on its tab, with its sound', (await mark()) === 'waiting' && (await p.ev(`window.__sounds.includes('waiting')`)), J({ mark: await mark(), sounds: await p.ev('window.__sounds') }));
  await p.ev(`noticeTyped(${id}); true`);
  t.ok('answering in the terminal takes the bell away', !(await mark()));
  await hook('codex', J({ type: 'agent-turn-complete', 'last-assistant-message': 'Made "Cookie recipes" & tidied up' }), true);
  await t.sleep(400);
  t.ok('Codex finishing while you look elsewhere leaves a dot for the new reply, and plays its sound (its message survives quotes)', (await mark()) === 'unread' && (await p.ev(`window.__sounds.includes('finished')`)), J({ mark: await mark(), sounds: await p.ev('window.__sounds') }));
  await p.ev(`noticeOutput(${id}, 400); true`);
  t.ok('output after it finished (Claude Code redraws its screen) keeps the dot (the maintainer\'s test)', (await mark()) === 'unread');
  await p.ev(`state.drawer = 'agent'; showSession(${id}); true`); await t.sleep(200);
  t.ok('opening the tab clears the dot', !(await mark()), await mark());
  await t.sleep(1600); await p.ev(`noticeOutput(${id}, 400); true`);   // after the tab's own redraw has settled
  t.ok('after it said it finished, output alone brings no spinner back (the maintainer\'s test 2026-10-28: a finished Codex kept spinning)', !(await mark()), await mark() + ' ' + await p.ev(`JSON.stringify([doneAt.get(${id}), typedAt.get(${id}), Date.now()])`));
  t.ok('the terminal\'s own replies (focus, cursor place, terminal kind) are not typing; keys and arrows are', await p.ev(`TERM_REPLY.test('\\x1b[I') && TERM_REPLY.test('\\x1b[O\\x1b[12;40R') && TERM_REPLY.test('\\x1b[?1;2c') && TERM_REPLY.test('\\x1b]11;rgb:0000/0000/0000\\x1b\\\\') && !TERM_REPLY.test('a') && !TERM_REPLY.test('\\x1b[A') && !TERM_REPLY.test('\\r')`));
  await p.ev(`noticeTyped(${id}); true`); await t.sleep(600); await p.ev(`noticeOutput(${id}, 400); true`);   // a new turn: you typed
  t.ok('once you type again, a burst of terminal output shows the spinner', (await mark()) === 'working');
  await hook('opencode', 'session.idle', true); await t.sleep(400);
  t.ok('a finish arriving while you look at the tab just clears it, with no sound', !(await mark()) || (await mark()) === 'unread');

  // Codex's own approval signal (OSC 9 in its terminal output), unless a finish comes with it (a regression test: no bell for Codex)
  await p.ev(`noticeTyped(${id}); window.__sounds = []; true`); await t.sleep(3100);   // clear of the finish just above
  await main.ev(`process.mainModule.require('./main/notices').oscSignal(${id}, 'x\\x1b]9;Approval requested: run npm test\\x07y')`); await t.sleep(1900);
  t.ok('Codex\'s terminal notification (OSC 9) puts the bell on its tab', (await mark()) === 'waiting', await mark());
  await p.ev(`noticeTyped(${id}); true`);
  await main.ev(`process.mainModule.require('./main/notices').oscSignal(${id}, '\\x1b]9;4;3;50\\x07')`); await t.sleep(1900);
  t.ok('a progress-bar code (OSC 9;4) is not a question', !(await mark()));
  await main.ev(`(() => { const N = process.mainModule.require('./main/notices'); N.oscSignal(${id}, '\\x1b]9;Agent turn complete\\x07'); N.fromAgent({ agent: 'codex', payload: JSON.stringify({ type: 'agent-turn-complete' }) }, ${id}); })()`); await t.sleep(1900);
  t.ok('a terminal notification that comes with a finish counts as the finish, not a question', (await mark()) !== 'waiting', await mark());
  await p.ev(`noticeTyped(${id}); true`);

  // the agents' temporary folder is on the workspace's drive, not C:
  const tmp = await p.ev(`(async () => { const r = await window.api.ptyCreate({ cols: 80, rows: 10, pid: 'sample-project' }); let out = ''; const got = new Promise((ok) => window.api.onPtyData((i, d) => { if (i === r.id) { out += d; if (/TMP=.*agent-temp/.test(out)) ok(); } })); window.api.ptyWrite(r.id, 'Write-Output ("TMP=" + $env:TEMP)\\r'); await Promise.race([got, new Promise((x) => setTimeout(x, 8000))]); window.api.ptyKill(r.id); return out; })()`);
  t.ok('terminals get a temporary folder next to the workspace (Doughnut Cache\\agent-temp)', tmp.includes('Doughnut Cache\\agent-temp'), tmp.slice(-300));

  // an Ask pop-up from that tab's agent rings the same bell, and answering it clears it
  const a = t.agent(sessFile);
  try {
    await p.ev(`state.drawer = 'files'; renderDrawer(); window.__sounds = []; true`);
    const pending = a.call('create_board', { project: 'Sample Project', title: 'Notice board' });
    await ui.waitDlg('Make a new board');
    t.ok('an Ask pop-up for a tab puts the bell on it and sounds', (await mark()) === 'waiting' && (await p.ev(`window.__sounds.includes('waiting')`)));
    await ui.press('Deny'); await pending;
    t.ok('answering the pop-up takes the bell away', !(await mark()));
  } finally { a.end(); await ui.closeAll(); }

  // Settings: Sound is the master switch, its three sounds greyed while it is off
  await p.ev(`state.settings.soundOn = false; openSettings('notifications'); true`); await t.sleep(300);
  const off = await p.ev(`[...document.querySelectorAll('#setdlg .srow.child')].map((r) => ({ name: r.querySelector('.sname').textContent, off: r.classList.contains('off'), dis: r.querySelector('input').disabled }))`);
  t.ok('with Sound off, its three sounds sit under it, greyed and not clickable', off.length === 3 && off.every((r) => r.off && r.dis), J(off));
  await p.ev(`(() => { const r = [...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname').textContent === 'Sound'); r.querySelector('input').click(); return true; })()`); await t.sleep(300);
  const on = await p.ev(`[...document.querySelectorAll('#setdlg .srow.child')].map((r) => ({ off: r.classList.contains('off'), dis: r.querySelector('input').disabled }))`);
  t.ok('switching Sound on makes them clickable again', on.length === 3 && on.every((r) => !r.off && !r.dis) && (await p.ev('state.settings.soundOn')) === true, J(on));
  await p.ev(`window.__sounds = []; [...document.querySelectorAll('#setdlg .srow.child button')].find((b) => b.textContent === 'Play').click(); true`);
  t.ok('each has a Play button to hear it', (await p.ev('window.__sounds')).join() === 'finished!');
  await p.ev(`window.__sounds = []; state.settings.soundOn = false; playSound = window.__realPlay; true`);
  t.ok('with Sound off nothing plays, but Play still does', (await p.ev(`playSound('error')`)) === false);
  await p.ev(`$('#setdlg').close(); true`);

  await p.ev(`(() => { for (const [k, v] of ${keep}) { if (v === undefined) delete state.settings[k]; else state.settings[k] = v; } persistSettings(); if (window.__realPlay) playSound = window.__realPlay; closeSession(${id}); return true; })()`).catch(() => {});
};
