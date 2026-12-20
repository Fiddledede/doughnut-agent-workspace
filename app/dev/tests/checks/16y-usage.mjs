// Usage (feature area, the maintainer 2026-11-12): what each agent's own records say about a conversation (how full, tokens, cost,
// plan limits), Claude Code's status line, the ring on a tab, the line under its terminal and the Usage view. The readers
// run on sample records written here, never on the person's own.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
export const title = 'Usage';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, dir = path.join(t.RUN, 'usage-kit');
  const CL = '11111111-1111-4111-8111-111111111111', CX = '22222222-2222-4222-8222-222222222222', AG = '33333333-3333-4333-8333-333333333333';
  const soon = Math.floor(Date.now() / 1000) + 3600, gone = Math.floor(Date.now() / 1000) - 60;
  const U = `process.mainModule.require(${J(path.resolve('main/usage.js'))})`, R = `process.mainModule.require(${J(path.resolve('main/usage-read.js'))})`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'claude'), { recursive: true });

  // ----- Claude Code's record -----
  const cfile = path.join(dir, 'claude', CL + '.jsonl');
  const reply = (id, u, extra = {}) => J({ type: 'assistant', uuid: id + Math.random(), timestamp: '2026-11-12T10:00:00.000Z', message: { id, model: 'claude-test-1', usage: u }, ...extra });
  const first = { input_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 5000, output_tokens: 50 };
  fs.writeFileSync(cfile, [J({ type: 'user', message: { content: 'hello' } }), reply('msg_a', first), reply('msg_a', first), 'not json at all', J({ type: 'something-new', x: 1 }),
    reply('msg_side', { input_tokens: 10, output_tokens: 5 }, { isSidechain: true }), J({ type: 'assistant', message: { id: 'msg_syn', model: '<synthetic>', usage: { input_tokens: 999999 } } }),
    reply('msg_b', { input_tokens: 200, cache_read_input_tokens: 6000, output_tokens: 70 }), J({ type: 'cost-state', totalCostUSD: 0.42 })].join('\n') + '\n');
  const claude = async () => JSON.parse(await t.main.ev(`JSON.stringify(${R}.claude(${J(cfile)}))`));
  let c = await claude();
  t.ok('Claude Code: a reply written as several lines counts once, a helper\'s reply adds to the total, made-up and unknown lines are ignored', c && c.tokens.in === 1310 && c.tokens.cached === 11000 && c.tokens.out === 125, J(c));
  t.ok('Claude Code: how full is the last reply of the main conversation; its model and its own cost estimate are read', c && c.ctx.used === 6200 && c.ctx.size === null && c.ctx.by === 'agent' && c.model === 'claude-test-1' && c.cost === 0.42, J(c));
  const half = reply('msg_c', { input_tokens: 300, cache_read_input_tokens: 7000, output_tokens: 30 });
  fs.appendFileSync(cfile, half.slice(0, 40)); c = await claude();
  t.ok('a line still being written is left until it is whole', c.tokens.out === 125, J(c));
  fs.appendFileSync(cfile, half.slice(40) + '\n'); c = await claude();
  t.ok('only what was added is read at the next look', c.tokens.out === 155 && c.ctx.used === 7300, J(c));
  fs.appendFileSync(cfile, J({ type: 'system', subtype: 'compact_boundary' }) + '\n'); c = await claude();
  t.ok('after a compaction the fullness is unknown, not the old number', c.ctx === null && c.tokens.out === 155, J(c));
  fs.appendFileSync(cfile, reply('msg_d', { input_tokens: 100, cache_read_input_tokens: 6100, output_tokens: 20 }) + '\n');

  // ----- Codex's record -----
  const cxdir = path.join(dir, 'codex', 'sessions', '2026', '11', '12'); fs.mkdirSync(cxdir, { recursive: true });
  const count = (used, total) => J({ timestamp: '2026-11-12T10:05:00.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: total, cached_input_tokens: total - 500, output_tokens: 90, total_tokens: total + 90 }, last_token_usage: { total_tokens: used }, model_context_window: 100000 },
    rate_limits: { primary: { used_percent: 12.5, window_minutes: 300, resets_at: soon }, secondary: { used_percent: 40, window_minutes: 10080, resets_at: gone }, plan_type: 'free' } } });
  fs.writeFileSync(path.join(cxdir, `rollout-2026-11-12T10-00-00-${CX}.jsonl`), [J({ type: 'session_meta', payload: {} }), J({ type: 'turn_context', payload: { model: 'gpt-test' } }), count(20000, 30000),
    J({ type: 'turn_context', payload: { model: 'codex-auto-review' } }), J({ type: 'event_msg', payload: { type: 'token_count', info: null } }), count(25000, 60000)].join('\n') + '\n');
  const x = JSON.parse(await t.main.ev(`JSON.stringify(${R}.codex(${J(path.join(dir, 'codex'))}, ${J(CX)}))`));
  t.ok('Codex: the newest count gives how full (with its window), the totals and the model you talk to, not its safety reviewer', x && x.ctx.used === 25000 && x.ctx.size === 100000 && x.tokens.in === 500 && x.tokens.cached === 59500 && x.tokens.out === 90 && x.model === 'gpt-test', J(x));
  t.ok('Codex: every plan limit it reports, named by its window', x.limits.length === 2 && x.limits[0].name === '5-hour' && x.limits[0].pct === 12.5 && x.limits[1].name === '7-day' && x.limits[0].plan === 'free', J(x.limits));
  t.ok('a conversation with no record gives nothing', (await t.main.ev(`${R}.codex(${J(path.join(dir, 'codex'))}, '99999999-9999-4999-8999-999999999999')`)) === null);

  // ----- Antigravity's record: a small database with its estimate inside nested messages (1 > 9 > 10; fields 1 and 4) -----
  fs.mkdirSync(path.join(dir, 'agy'), { recursive: true });
  const wrap = (field, b) => Buffer.concat([Buffer.from([field * 8 + 2, b.length]), b]);
  const blob = wrap(1, Buffer.concat([wrap(9, wrap(10, Buffer.from([0x08, 0xac, 0x02, 0x20, 0xe8, 0x07]))), Buffer.from([0xaa, 0x01, 11]), Buffer.from('Test Flash0')]));   // used 300, limit 1000; field 21: the model's name
  const db = new DatabaseSync(path.join(dir, 'agy', AG + '.db'));
  db.exec('CREATE TABLE gen_metadata (idx integer, data blob, size integer, PRIMARY KEY (idx))');
  db.prepare('INSERT INTO gen_metadata VALUES (?, ?, 0)').run(0, Buffer.from([0x08, 0x01])); db.prepare('INSERT INTO gen_metadata VALUES (?, ?, 0)').run(1, blob); db.close();
  const g = JSON.parse(await t.main.ev(`JSON.stringify(${R}.antigravity(${J(path.join(dir, 'agy'))}, ${J(AG)}))`));
  t.ok('Antigravity: its newest estimate is read and labelled an estimate, with the model\'s name; it gives no token totals', g && g.ctx.used === 300 && g.ctx.size === 1000 && g.ctx.by === 'estimate' && g.tokens === null && g.model === 'Test Flash0', J(g));
  const db2 = new DatabaseSync(path.join(dir, 'agy', AG + '.db')); db2.prepare('INSERT INTO gen_metadata VALUES (?, ?, 0)').run(2, Buffer.from([0x0a, 0x7f, 0x01])); db2.close();
  t.ok('a record in a shape it does not know gives nothing, not a guess', (await t.main.ev(`${R}.antigravity(${J(path.join(dir, 'agy'))}, ${J(AG)})`)) === null);
  const db3 = new DatabaseSync(path.join(dir, 'agy', AG + '.db')); db3.prepare('DELETE FROM gen_metadata WHERE idx = 2').run(); db3.close();

  // ----- the status line setting -----
  const line = async (have, wanted) => JSON.parse(await t.main.ev(`JSON.stringify(${U}.claudeStatusLine(${J(have)}, ${wanted}) || null)`));
  const ours = await line(undefined, true), local = JSON.parse(fs.readFileSync(path.join(t.ROOT, 'Agent files', '.claude', 'settings.local.json'), 'utf8'));
  t.ok('Claude Code\'s settings in Agent files carry the app\'s status line, written with forward slashes', ours && ours.type === 'command' && /doughnut-notify\.ps1" claude-status$/.test(ours.command) && !ours.command.includes('\\') && J(local.statusLine) === J(ours), J([ours, local.statusLine]));
  const mine = { type: 'command', command: 'echo mine' };
  t.ok('a status line of your own is left alone; switched off, the app\'s goes', J(await line(mine, true)) === J(mine) && J(await line(mine, false)) === J(mine) && (await line(ours, false)) === null);

  // ----- in the app -----
  let sid = 0;
  try {
    await t.main.ev(`(() => { const u = ${U}; u.homes.claude = () => ${J(path.join(dir, 'claude'))}; u.homes.codex = () => ${J(path.join(dir, 'codex'))}; u.homes.antigravity = () => ${J(path.join(dir, 'agy'))}; })(); 1`);
    sid = await p.ev(`startSession('Kit usage', null, 'shell', 'sample-project').then(() => agentState.active)`);
    // the real script, as Claude Code's status line would run it for this tab
    const conn = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/mcp-server.js'))}).connectFile()`);
    const said = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('mcp/doughnut-notify.ps1'), 'claude-status'], { encoding: 'utf8', timeout: 20000,
      input: J({ model: { display_name: 'Test model' }, context_window: { context_window_size: 200000, used_percentage: 3.1 }, cost: { total_cost_usd: 0.5 }, rate_limits: { five_hour: { used_percentage: 38, resets_at: soon }, seven_day: { used_percentage: 61.4, resets_at: soon + 86400 } } }),
      env: { ...process.env, DOUGHNUT_CONNECT: conn, DOUGHNUT_SESSION: path.join(t.ROOT, 'Agent files', 'Sessions', `session-${sid}.txt`) } });
    t.ok('the status line script prints one short line for Claude Code\'s own screen', /^Context 3%\s+\|\s+5-hour limit 38%\s+\|\s+7-day limit 61%$/.test(String(said.stdout).trim()), J([said.stdout, said.stderr]));
    // Antigravity's status line (the maintainer's yes, 2026-11-14), through the same script: fullness, quota as plan limits, its
    // conversation's ID, "waiting" while a tool waits for you; its email is never kept
    const sid2 = await p.ev(`startSession('Kit agy', null, 'shell', 'sample-project').then(() => agentState.active)`);
    const AGC = '44444444-aaaa-4bbb-8ccc-555555555555', agyPayload = J({ conversation_id: AGC, model: { display_name: 'Gemini Kit' }, context_window: { context_window_size: 1048576, used_percentage: 14.2 },
      quota: { 'gemini-weekly': { remaining_fraction: 0.9378, reset_in_seconds: 3600 } }, agent_state: 'tool_use', tool_confirmation_pending: true, email: 'kit-private@example.invalid' });
    const agySaid = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('mcp/doughnut-notify.ps1'), 'agy-status'], { encoding: 'utf8', timeout: 20000, input: agyPayload,
      env: { ...process.env, DOUGHNUT_CONNECT: conn, DOUGHNUT_SESSION: path.join(t.ROOT, 'Agent files', 'Sessions', `session-${sid2}.txt`) } });
    await t.sleep(400);
    const lim = JSON.parse(await t.main.ev(`JSON.stringify(${U}.limitsNow().antigravity || null)`));
    t.ok('Antigravity\'s status line: its quota becomes a plan limit (6% used of "Gemini weekly"), and the script prints its fullness', lim && lim.list[0].name === 'Gemini weekly' && Math.round(lim.list[0].pct) === 6 && lim.list[0].resets > Date.now() && /^Context 14%$/.test(String(agySaid.stdout).trim()), J([lim, agySaid.stdout, agySaid.stderr]));
    t.ok('…the tab learns its conversation\'s ID from it, and its email is kept nowhere', (await p.ev(`window.api.ptyConv(${sid2})`)) === AGC && !(fs.existsSync(path.join(t.ROOT, 'usage.json')) && fs.readFileSync(path.join(t.ROOT, 'usage.json'), 'utf8').includes('kit-private')));
    const agySig = await t.main.ev(`JSON.stringify(['waiting', 'finished', 'other'].map((x) => process.mainModule.require(${J(path.resolve('main/notices.js'))}).readSignal('antigravity-status', x)))`);
    t.ok('…and a tool waiting for your yes means "waiting", a turn ending "finished"', agySig === J([{ state: 'waiting', message: '' }, { state: 'finished', message: '' }, null]), agySig);
    await p.ev(`closeSession(${sid2}); true`);
    const ask = (list) => p.ev(`window.api.usageRead(${J(list)})`);
    let r = await ask([{ id: sid, key: 'kit-usage-claude', agentId: 'claude', conv: CL, title: 'Kit Claude', project: 'Sample Project', work: 65000 },
      { id: 9002, key: 'kit-usage-codex', agentId: 'codex', conv: CX, title: 'Kit Codex', project: '', work: 0 }, { id: 9003, key: 'kit-usage-agy', agentId: 'antigravity', conv: AG, title: 'Kit Agy', project: 'Sample Project', work: 1000 },
      { id: 9004, key: 'kit-usage-idle', agentId: 'opencode', conv: '', title: 'Kit idle', project: '', work: 0 }, { id: 9005, key: '../bad', agentId: 'claude', conv: CL, title: 'x', project: '', work: 0 }]);
    const mineU = r.sessions[sid];
    t.ok('a Claude Code tab: its record\'s numbers, with the window size, cost and model its status line gave', mineU && mineU.ctx.used === 6200 && mineU.ctx.size === 200000 && mineU.cost === 0.5 && mineU.model === 'Test model' && mineU.tokens.out === 175, J(mineU));
    t.ok('every limit each agent reported is kept, and a limit whose reset time has passed is dropped', r.limits.claude && r.limits.claude.list.map((l) => l.name + ' ' + l.pct).join() === '5-hour 38,7-day 61.4' && r.limits.codex && r.limits.codex.list.map((l) => l.name).join() === '5-hour', J(r.limits));
    t.ok('an agent with no reader, and a key that is not a plain id, get nothing', r.sessions[9004] && r.sessions[9004].ctx === null && r.sessions[9004].tokens === null && !(9005 in r.sessions), J(r.sessions));
    await t.sleep(3600);
    const saved = JSON.parse(fs.readFileSync(path.join(t.ROOT, 'usage.json'), 'utf8'));
    t.ok('records are kept in the workspace by the tab\'s key; a tab that has done nothing is not a record', saved.sessions['kit-usage-claude'] && saved.sessions['kit-usage-claude'].work === 65000 && saved.sessions['kit-usage-codex'] && !saved.sessions['kit-usage-idle'] && saved.limits.claude, J(Object.keys(saved.sessions)));

    // the ring on the tab and the line under the terminal (the kit's tab is PowerShell, dressed as a Claude Code tab)
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'claude'; s.conv = ${J(CL)}; s.key = 'kit-usage-claude'; s.title = 'Kit Claude'; s.work = 65000; state.drawer = 'agent'; renderDrawer(); })(); true`);
    await p.ev(`usagePoll().then(() => true)`); await t.sleep(300);
    const rowText = (await p.ev(`document.getElementById('usageRow').innerText`)).replace(/\s+/g, ' ');
    t.ok('the line under its terminal: model, fullness, tokens and each plan limit', /Model Test model/.test(rowText) && /Conversation 3%/.test(rowText) && /Tokens 26k in, 175 out/.test(rowText) && /5-hour limit 38%/.test(rowText) && /7-day limit 61%/.test(rowText), rowText);
    t.ok('the line shows, not hidden behind the terminal', await p.ev(`(() => { const b = document.getElementById('usageRow').getBoundingClientRect(); return b.height > 10 && b.bottom <= window.innerHeight + 1; })()`));
    t.ok('the tab itself carries no usage mark (the maintainer: the tab is too small for one)', await p.ev(`!document.querySelector('.atab .uring') && typeof usageRing === 'undefined'`));
    // one line that scrolls sideways when the drawer is narrow; its button unfolds it, and the choice is kept
    const shape = () => p.ev(`(() => { const r = document.getElementById('usageRow'), i = r.querySelector('.uitems'); return { h: r.offsetHeight, over: i.scrollWidth > i.clientWidth + 1, open: r.classList.contains('open'), page: document.documentElement.scrollWidth <= window.innerWidth + 1 }; })()`);
    const wasW = await p.ev(`(() => { const d = document.getElementById('usageRow').parentElement, w = d.style.width; d.style.width = '260px'; return w; })()`); await t.sleep(150);
    const narrow = await shape();
    t.ok('too narrow for it all: still one line, the rest reached by scrolling sideways', !narrow.open && narrow.h < 34 && narrow.over && narrow.page, J(narrow));
    const moved = await p.ev(`(() => { const i = document.querySelector('#usageRow .uitems'); i.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })); return i.scrollLeft; })()`);
    t.ok('the mouse wheel scrolls the line sideways', moved > 0, String(moved));
    await p.ev(`document.querySelector('#usageRow .utog').click(); true`); await t.sleep(200);
    const open = await shape();
    t.ok('its button unfolds the line over several rows, nothing cut off, and the choice is kept in settings', open.open && open.h > narrow.h + 10 && !open.over && (await p.ev(`state.settings.usageRowOpen`)) === true && (await p.ev(`document.querySelector('#usageRow .utog').getAttribute('aria-expanded')`)) === 'true', J(open));
    await p.ev(`document.querySelector('#usageRow .utog').click(); true`); await t.sleep(200);
    t.ok('pressed again it folds back to one line', (await shape()).h === narrow.h && (await p.ev(`state.settings.usageRowOpen`)) === false);
    await p.ev(`(() => { document.getElementById('usageRow').parentElement.style.width = ${J(wasW)}; })(); true`);

    // one switch for every agent's plan limits (the maintainer: a setting is about the app, not one agent)
    await p.ev(`(() => { state.settings.planLimits = false; persistSettings(); })(); true`); await t.sleep(1200);
    const localFile = path.join(t.ROOT, 'Agent files', '.claude', 'settings.local.json'), sync = () => t.main.ev(`process.mainModule.require(${J(path.resolve('main/rules.js'))}).syncRules(); 1`);
    await sync();
    const off =await ask([{ id: 9002, key: 'kit-usage-codex', agentId: 'codex', conv: CX, title: 'Kit Codex', project: '', work: 0 }]);
    await p.ev(`usagePoll().then(() => true)`); await t.sleep(300);
    const offRow = (await p.ev(`document.getElementById('usageRow').innerText`)).replace(/\s+/g, ' ');
    t.ok('"Read agents\' plan limits" off: no agent\'s limits are given or shown, the other numbers stay', J(off.limits) === '{}' && off.sessions[9002].ctx.used === 25000 && !/limit/.test(offRow) && /Conversation 3%/.test(offRow), J([off.limits, offRow]));
    const noLine = !('statusLine' in JSON.parse(fs.readFileSync(localFile, 'utf8')));
    await p.ev(`(() => { state.settings.planLimits = true; persistSettings(); })(); true`); await t.sleep(1200);
    await sync(); await p.ev(`usagePoll().then(() => true)`); await t.sleep(300);
    t.ok('off also takes the app\'s status line out of Claude Code\'s settings; on puts it back', noLine && /claude-status$/.test((JSON.parse(fs.readFileSync(localFile, 'utf8')).statusLine || {}).command || ''));

    // the Usage view
    await p.ev(`document.querySelector('.ahead .ib[aria-label="More"]').click(); [...document.querySelectorAll('#ctx button')].find((b) => b.textContent.startsWith('Usage')).click(); true`);   // Usage sits behind the drawer's … (stage 10b) await t.sleep(900);
    const view = (await p.ev(`$('#toolView').innerText`)).replace(/[ \t]+/g, ' ');
    t.ok('the Usage button opens the view: each agent\'s limits, or that it reports none', /Usage[\s\S]*PLAN LIMITS|Plan limits/i.test(view) && /Claude Code[\s\S]*5-hour[\s\S]*38%[\s\S]*7-day[\s\S]*61%/.test(view) && /Codex[\s\S]*5-hour \(free plan\)[\s\S]*13%/.test(view) && /Limit not reported/.test(view), view.slice(0, 900));
    t.ok('sessions: fullness, tokens, working time and cost, "not given" where the agent gives none, an estimate marked', /Kit Claude\s+Claude Code\s+Sample Project\s+3%\s+26k\s+175\s+1m \d+s\s+\$0\.50/.test(view) && /Kit Agy\s+Antigravity\s+Sample Project\s+30% est\.\s+not given\s+not given\s+1s\s+not given/.test(view) && /Kit Codex\s+Codex\s+No project\s+25%\s+60k\s+90\s+0s\s+not given/.test(view), view);
    t.ok('a total row, and where each number comes from', /Total, \d+ sessions\s+86k\s+265\s+1m \d+s\s+\$0\.50/.test(view) && /Working time is counted by the app/.test(view) && /not your bill/.test(view), view.slice(-400));
    await p.ev(`(() => { const s = [...document.querySelectorAll('#toolView select')][1]; s.value = 'codex'; s.dispatchEvent(new Event('change')); })(); true`); await t.sleep(300);
    const one = await p.ev(`$('#toolView .utable').innerText`);
    t.ok('the agent filter leaves one agent\'s sessions', /Kit Codex/.test(one) && !/Kit Claude/.test(one) && !/Total/.test(one), one);
    await p.ev(`document.querySelector('#toolView .uhead .tclose').click(); true`); await t.sleep(300);
    t.ok('its × leaves the view (one Close everywhere, stage 10e)', (await p.ev(`state.toolId`)) === null);
  } finally {
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); if (s) s.agentId = 'shell'; USAGE.view.agent = ''; USAGE.rows = null; if (state.toolId === 'usage') closeTool(); })(); true`).catch(() => {});
    if (sid) await p.ev(`closeSession(${sid}); true`).catch(() => {});
    await p.ev(`state.drawer = null; renderDrawer(); true`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
