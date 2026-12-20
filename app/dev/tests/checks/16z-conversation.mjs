// The conversation view (feature area, the maintainer 2026-11-12): an agent tab shown as messages, read from the agent's own record
// of the conversation while its terminal keeps running. The readers run on sample records written here, never the person's own.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
export const title = 'Conversation view';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, dir = path.join(t.RUN, 'conv-kit');
  const CL = '44444444-4444-4444-8444-444444444444', CX = '55555555-5555-4555-8555-555555555555';
  const R = `process.mainModule.require(${J(path.resolve('main/conv-read.js'))})`, U = `process.mainModule.require(${J(path.resolve('main/usage.js'))})`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'claude'), { recursive: true });
  const kinds = (r) => r.items.map((i) => i.kind + (i.kind === 'tool' ? ':' + i.verb + ':' + i.status : i.kind === 'notice' ? ':' + i.what : '')).join(' ');

  // ----- Claude Code's record -----
  let n = 0; const line = (type, content, extra = {}) => J({ type, uuid: 'u' + (++n), timestamp: '2026-11-12T10:00:00.000Z', message: { role: type, id: 'msg' + n, model: 'claude-test-1', content }, ...extra });
  const cfile = path.join(dir, 'claude', CL + '.jsonl');
  const evil = 'Done. <img src=x onerror="window.__convHit=1"> and ![a picture](https://example.invalid/track.png)\n\n- one\n- two\n\n`code`';
  const first = [J({ type: 'mode', mode: 'normal' }), line('user', 'Make the menu match the board.'),
    line('user', '<local-command-stdout>noise</local-command-stdout>'), line('user', [{ type: 'text', text: 'written by the program' }], { isMeta: true }),
    line('assistant', [{ type: 'thinking', thinking: 'private thoughts' }]), line('assistant', [{ type: 'text', text: 'I will read the board first.' }]),
    line('assistant', [{ type: 'tool_use', id: 'tu1', name: 'Read', input: { file_path: 'C:\\x\\boards\\title.json' } }]), line('assistant', [{ type: 'tool_use', id: 'tu2', name: 'Bash', input: { command: 'ls   -la' } }]),
    line('assistant', [{ type: 'tool_use', id: 'tu3', name: 'mcp__doughnut__edit_page', input: {} }]), line('assistant', [{ type: 'tool_use', id: 'tu4', name: 'SomethingNew', input: {} }]),
    line('user', [{ type: 'tool_result', tool_use_id: 'tu1', content: 'x' }]), line('user', [{ type: 'tool_result', tool_use_id: 'tu2', content: 'x', is_error: true }]), line('user', [{ type: 'tool_result', tool_use_id: 'tu3', content: 'x' }]),
    line('assistant', [{ type: 'text', text: 'a helper talking' }], { isSidechain: true }), 'not json at all', J({ type: 'a-new-kind', x: 1 }),
    line('assistant', [{ type: 'text', text: evil }])];
  fs.writeFileSync(cfile, first.join('\n') + '\n');
  const claude = async (have = '') => JSON.parse(await t.main.ev(`JSON.stringify(${R}.claude(${J(path.join(dir, 'claude'))}, ${J(CL)}, ${J(have)}))`));
  let c = await claude();
  t.ok('Claude Code: what you typed, what it said and its steps, in order; thinking, a helper\'s talk, the program\'s own lines and unknown lines are left out',
    c && kinds(c) === 'user agent tool:read:completed tool:execute:failed tool:edit:completed tool:other:in_progress agent' && c.items[0].text === 'Make the menu match the board.' && !c.cut, c && kinds(c));
  t.ok('steps are named in plain words', c.items[2].title === 'Read title.json' && c.items[3].title === 'Ran ls -la' && c.items[4].title === 'App tool: edit page' && c.items[5].title === 'Used SomethingNew', J(c.items.slice(2, 6).map((i) => i.title)));
  t.ok('an unchanged conversation answers "same" instead of sending it all again', (await claude(c.rev)).same === true);
  fs.appendFileSync(cfile, [line('user', [{ type: 'tool_result', tool_use_id: 'tu4', content: 'x' }]), line('user', '<command-name>/compact</command-name><command-args>keep the plan</command-args>'),
    line('user', '\n\n<pasted_content id="c590">\nLine one\nLine two\n</pasted_content>'), J({ type: 'system', subtype: 'compact_boundary', uuid: 'cb1' }), line('user', 'the summary', { isCompactSummary: true }), line('user', '[Request interrupted by user]'),
    line('assistant', [{ type: 'text', text: 'API Error: overloaded' }]).replace('claude-test-1', '<synthetic>'), line('user', [{ type: 'text', text: 'Look at this' }, { type: 'image', source: {} }]), first[1]].join('\n') + '\n');
  c = await claude(c.rev);
  t.ok('what was added is read at the next look: a finished step, a slash command, a compaction, a stop, a problem, a picture; a line seen before is not repeated',
    kinds(c) === 'user agent tool:read:completed tool:execute:failed tool:edit:completed tool:other:completed agent user user notice:compaction notice:stopped notice:problem user' && c.items[7].text === '/compact keep the plan' && c.items[12].pictures === 1, kinds(c));
  t.ok('Claude Code\'s own mark around pasted text is not shown as if you had typed it (the maintainer\'s test)', c.items[8].text === 'Line one\nLine two', J(c.items[8].text));
  t.ok('a conversation with no record, or an id that is not one, gives nothing', (await t.main.ev(`${R}.claude(${J(path.join(dir, 'claude'))}, '99999999-9999-4999-8999-999999999999', '')`)) === null && (await t.main.ev(`${R}.claude(${J(path.join(dir, 'claude'))}, '../../x', '')`)) === null);

  // ----- Codex's record -----
  const cxdir = path.join(dir, 'codex', 'sessions', '2026', '11', '12'); fs.mkdirSync(cxdir, { recursive: true });
  const item = (it) => J({ timestamp: '2026-11-12T10:05:00.000Z', type: 'event_msg', payload: { type: 'item_completed', item: it } });
  fs.writeFileSync(path.join(cxdir, `rollout-2026-11-12T10-00-00-${CX}.jsonl`), [J({ type: 'session_meta', payload: {} }),
    J({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions that nobody typed' }] } }),
    item({ type: 'UserMessage', id: 'a1', content: [{ type: 'text', text: 'What projects do I have?' }] }), item({ type: 'Reasoning', id: 'a2', summary_text: [] }),
    item({ type: 'AgentMessage', id: 'a3', content: [{ type: 'Text', text: 'I will look.' }], phase: 'commentary' }),
    item({ type: 'CommandExecution', id: 'a4', command: ['pwsh.exe', '-Command', 'Get-ChildItem -Force'], status: 'completed' }),
    item({ type: 'McpToolCall', id: 'a5', server: 'doughnut', tool: 'list_projects', status: 'failed' }), item({ type: 'McpToolCall', id: 'a6', server: 'other_server', tool: 'do_thing', status: 'completed' }),
    item({ type: 'WebSearchCall', id: 'a7', status: 'completed' }), item({ type: 'AgentMessage', id: 'a3', content: [{ type: 'Text', text: 'I will look.' }] }),
    J({ type: 'event_msg', payload: { type: 'context_compacted' } }), item({ type: 'AgentMessage', id: 'a8', content: [{ type: 'Text', text: 'You have **3** projects.' }], phase: 'final_answer' }),
    J({ type: 'event_msg', payload: { type: 'turn_aborted', reason: 'interrupted' } })].join('\n') + '\n');
  const x = JSON.parse(await t.main.ev(`JSON.stringify(${R}.codex(${J(path.join(dir, 'codex'))}, ${J(CX)}, ''))`));
  t.ok('Codex: its finished items in order; instructions nobody typed, its reasoning and a repeated item are left out', x && kinds(x) === 'user agent tool:execute:completed tool:read:failed tool:other:completed tool:other:completed notice:compaction agent notice:stopped' && x.items[0].text === 'What projects do I have?', x && kinds(x));
  t.ok('the same happening reads the same whichever agent it is: a stop and a compaction in the same words (the maintainer\'s test)', x.items[8].text === 'Stopped by you' && c.items[10].text === 'Stopped by you' && x.items[6].text === c.items[9].text, J([x.items[8].text, c.items[10].text, x.items[6].text, c.items[9].text]));
  t.ok('Codex: steps in the same plain words, a kind it does not know by its own name', x.items[2].title === 'Ran Get-ChildItem -Force' && x.items[3].title === 'App tool: list projects' && x.items[4].title === 'Used do thing (other server)' && x.items[5].title === 'Web search call', J(x.items.slice(2, 6).map((i) => i.title)));

  // ----- Antigravity's record: a database with one protobuf row per step -----
  const AG = '66666666-6666-4666-8666-666666666666';
  const vint = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); };
  const pf = (f, v) => typeof v === 'number' ? Buffer.concat([vint(f * 8), vint(v)]) : (() => { const b = Buffer.isBuffer(v) ? v : Buffer.from(String(v), 'utf8'); return Buffer.concat([vint(f * 8 + 2), vint(b.length), b]); })();
  const cat = (...b) => Buffer.concat(b);
  fs.mkdirSync(path.join(dir, 'agy'), { recursive: true });
  const adb = new DatabaseSync(path.join(dir, 'agy', AG + '.db'));
  adb.exec('CREATE TABLE steps (idx integer, step_type integer NOT NULL DEFAULT 0, status integer NOT NULL DEFAULT 0, metadata blob, step_payload blob, PRIMARY KEY (idx))');
  const step = (idx, type, status, meta, payload) => adb.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(idx, type, status, meta, payload);
  const when = pf(1, pf(1, 1794500000));
  step(0, 14, 3, when, pf(19, pf(2, 'Hello agy, what is in my notes?')));
  step(1, 15, 3, when, pf(20, cat(pf(1, 'I will look.'), pf(3, 'secret thinking'))));
  step(2, 132, 3, cat(when, pf(4, cat(pf(2, 'read_file'), pf(3, '{"Path":"C:/x/notes.md"}')))), Buffer.from('x'));
  step(3, 132, 7, cat(when, pf(4, cat(pf(2, 'run_command'), pf(3, '{"CommandLine":"Get-Thing   -All"}')))), Buffer.from('x'));
  step(4, 99, 3, null, null);
  step(5, 15, 3, when, pf(20, pf(1, 'Your notes hold **two** lists.')));
  adb.close();
  const agy = async (have = '') => JSON.parse(await t.main.ev(`JSON.stringify(${R}.antigravity(${J(path.join(dir, 'agy'))}, ${J(AG)}, ${J(have)}))`));
  const g = await agy();
  t.ok('Antigravity: what you sent, what it said and its steps (done or failed), in order; its thinking and steps it does not know are left out',
    g && kinds(g) === 'user agent tool:read:completed tool:execute:failed agent' && g.items[0].text === 'Hello agy, what is in my notes?' && !J(g).includes('secret thinking'), g && kinds(g));
  t.ok('Antigravity: steps in the same plain words as the other agents, and an unchanged record answers "same"', g.items[2].title === 'Read notes.md' && g.items[3].title === 'Ran Get-Thing -All' && (await agy(g.rev)).same === true, J(g.items.slice(2, 4).map((i) => i.title)));
  // its use of an MCP server's tool, as 1.5.7 records it: the tool's description looked up, then call_mcp_tool
  const AG2 = '77777777-7777-4777-8777-777777777777', adb3 = new DatabaseSync(path.join(dir, 'agy', AG2 + '.db'));
  adb3.exec('CREATE TABLE steps (idx integer, step_type integer NOT NULL DEFAULT 0, status integer NOT NULL DEFAULT 0, metadata blob, step_payload blob, PRIMARY KEY (idx))');
  const tstep = (idx, name, args) => adb3.prepare('INSERT INTO steps VALUES (?, 132, 3, ?, ?)').run(idx, cat(when, pf(4, cat(pf(2, name), pf(3, args)))), Buffer.from('x'));
  tstep(0, 'read_file', J({ Path: 'C:\\Users\\Kit\\.gemini\\antigravity-cli\\mcp\\doughnut\\list_projects.json' }));
  tstep(1, 'call_mcp_tool', J({ Arguments: {}, ServerName: 'doughnut', ToolName: 'list_projects' }));
  tstep(2, 'call_mcp_tool', J({ Arguments: { q: 1 }, ServerName: 'other_server', ToolName: 'do_thing' }));
  adb3.close();
  const g2 = JSON.parse(await t.main.ev(`JSON.stringify(${R}.antigravity(${J(path.join(dir, 'agy'))}, ${J(AG2)}, ''))`));
  t.ok('Antigravity: the app\'s tools read "App tool: …" like the other agents, and looking one up first is named too', g2 && J(g2.items.map((i) => i.title)) === J(['Looked up the app tool "list projects"', 'App tool: list projects', 'Used do thing (other server)']), g2 && J(g2.items.map((i) => i.title)));
  t.ok('Antigravity: a conversation with no record gives nothing', (await t.main.ev(`${R}.antigravity(${J(path.join(dir, 'agy'))}, '99999999-9999-4999-8999-999999999999', '')`)) === null);

  // Antigravity's reminder (the maintainer's yes, 2026-11-14) is the app's own message: the view leaves it out, and the "Ready" after it
  const hid = await t.page.ev(`(() => { const l = [{ kind: 'user', text: "(Doughnut Workspace) Before you start: you have the app's own tools. Reply only: Ready." }, { kind: 'tool', title: 'x' }, { kind: 'agent', text: 'Ready.' }, { kind: 'user', text: 'Tidy the plan.' }]; return l.map((it, i) => hoSkip(l, i)); })()`);
  t.ok('the conversation view leaves out the app\'s reminder to Antigravity and its "Ready", but not what you wrote', J(hid) === J([true, false, true, false]), J(hid));

  // a message still being written grows under the same number, and is drawn again (a regression test 2026-11-14: Antigravity's summary stayed cut off)
  const grown = await t.page.ev(`(() => { const e = { nodes: new Map() }; const [, n1] = convNode(e, { kind: 'agent', n: 7, text: 'The summary so' }, 'Kit', false); const [, n2] = convNode(e, { kind: 'agent', n: 7, text: 'The summary so far, and the rest of it.' }, 'Kit', false); return { same: n1 === n2, text: n2.textContent }; })()`);
  t.ok('a message that grows under the same number is drawn again with its whole text', !grown.same && /and the rest of it/.test(grown.text), J(grown));

  // ----- OpenCode 2's record: one database, a row per message (stage 8f, shapes seen in OpenCode 2.2.7 on 2026-11-14) -----
  const OC = 'ses_kitkitkitkitkit', ocDir = path.join(dir, 'oc'); fs.mkdirSync(ocDir, { recursive: true });
  const odb = new DatabaseSync(path.join(ocDir, 'opencode.db'));
  odb.exec('CREATE TABLE session_message (id text PRIMARY KEY, session_id text NOT NULL, type text NOT NULL, seq integer NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL)');
  odb.exec('CREATE TABLE session_v2 (id text PRIMARY KEY, model text, cost real, tokens_input integer, tokens_output integer, tokens_cache_read integer, tokens_cache_write integer, time_updated integer)');
  let oseq = 0; const om = (type, data) => odb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run('m' + (++oseq), OC, type, oseq, 1794600000000 + oseq, 1794600000000 + oseq, J(data));
  om('user', { text: 'Tidy the plan page.', files: [] });
  om('synthetic', { text: 'Instructions from: AGENTS.md' });
  om('assistant', { content: [{ type: 'reasoning', text: 'hidden thoughts' }, { type: 'text', text: 'Looking at it now.' },
    { type: 'tool', id: 'c1', name: 'doughnut_read_page', state: { status: 'completed', input: { page: 'Plan' } } },
    { type: 'tool', id: 'c2', name: 'shell', state: { status: 'error', input: { command: 'echo hi' } } },
    { type: 'tool', id: 'c3', name: 'read', state: { status: 'running', input: { filePath: 'C:\\x\\notes.md' } } }], tokens: { input: 900, output: 40, cache: { read: 100, write: 0 } } });
  om('idle', { outcome: 'interrupted' });
  odb.prepare('INSERT INTO session_v2 VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(OC, J({ id: 'big-pickle', providerID: 'opencode' }), 0, 900, 40, 100, 0, 1794600000099);
  odb.close();
  const oc = JSON.parse(await t.main.ev(`JSON.stringify(${R}.opencode(${J(ocDir)}, ${J(OC)}, ''))`));
  t.ok('OpenCode: what you sent, its reply, its steps (the app\'s own tools named plainly) and "Stopped by you"; its instructions and thinking left out', kinds(oc) === 'user agent tool:read:completed tool:execute:failed tool:read:in_progress notice:stopped' && oc.items[2].title === 'App tool: read page' && oc.items[3].title === 'Ran echo hi' && oc.items[4].title === 'Read notes.md' && !J(oc).includes('hidden thoughts') && !J(oc).includes('Instructions from'), kinds(oc) + J(oc.items.map((i) => i.title || i.text)));
  t.ok('OpenCode: an unchanged conversation answers "same"', JSON.parse(await t.main.ev(`JSON.stringify(${R}.opencode(${J(ocDir)}, ${J(OC)}, ${J(oc.rev)}))`)).same === true);
  t.ok('OpenCode: a conversation with no record, or an id that is not its kind, gives nothing', (await t.main.ev(`${R}.opencode(${J(ocDir)}, 'ses_nothingnothingnothing', '')`)) === null && (await t.main.ev(`${R}.opencode(${J(ocDir)}, '../evil', '')`)) === null);
  const ou = JSON.parse(await t.main.ev(`JSON.stringify(process.mainModule.require(${J(path.resolve('main/usage-read.js'))}).opencode(${J(ocDir)}, ${J(OC)}))`));
  t.ok('OpenCode\'s usage: its model, cost, token totals and how full its last reply was', ou.model === 'big-pickle' && ou.cost === 0 && ou.tokens.in === 900 && ou.tokens.out === 40 && ou.tokens.cached === 100 && ou.ctx.used === 1000, J(ou));

  // ----- in the app -----
  let sid = 0;
  try {
    await t.main.ev(`(() => { const u = ${U}; u.homes.claude = () => ${J(path.join(dir, 'claude'))}; u.homes.codex = () => ${J(path.join(dir, 'codex'))}; u.homes.antigravity = () => ${J(path.join(dir, 'agy'))}; })(); 1`);
    sid = await p.ev(`startSession('Kit talk', null, 'shell', 'sample-project').then(() => agentState.active)`);
    await p.ev(`(() => { state.drawer = 'agent'; renderDrawer(); })(); true`); await t.sleep(200);
    t.ok('a PowerShell tab has no Conversation switch (nothing to read along with)', await p.ev(`!document.querySelector('.cvbar')`));
    t.ok('a new agent tab opens as a conversation unless "New agent tabs open as" says Terminal (the maintainer, 2026-11-13)', (await p.ev(`sessionRecord(agentState.sessions.find((x) => x.id === ${sid})).view`)) === 'conv');
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'claude'; s.conv = ${J(CL)}; s.view = 'term'; renderDrawer(); })(); true`); await t.sleep(200);
    const sw = () => p.ev(`[...document.querySelectorAll('.cvswitch button')].map((b) => (b.getAttribute('aria-label') || b.textContent) + '=' + b.getAttribute('aria-pressed')).join()`);
    t.ok('a Claude Code tab has the switch; on Terminal it shows its terminal', (await sw()) === 'Conversation=false,Terminal=true' && await p.ev(`!document.getElementById('convView') && document.querySelector('.agent-host').style.display === 'block'`), await sw());
    await p.ev(`document.querySelector('.cvswitch button').click(); true`); await t.sleep(700);
    // the first-time set-up, once, at the top of the first conversation opened
    const intro = await p.ev(`(() => { const b = document.querySelector('#convView .cvintro'); return b ? { text: b.innerText.replace(/\\s+/g, ' '), mark: b.querySelector('input[type=range]').value, min: b.querySelector('input[type=range]').min, max: b.querySelector('input[type=range]').max } : null; })()`);
    t.ok('the first conversation opened starts with the short set-up: the hand over mark (75% recommended, 50 to 90) and the default tab behaviour', intro && /Carry on in a fresh conversation at/.test(intro.text) && /recommended/.test(intro.text) && /New agent tabs open as/.test(intro.text) && /Settings > Agents > Conversations/.test(intro.text) && intro.mark === '75' && intro.min === '50' && intro.max === '90', J(intro));
    await p.ev(`(() => { const b = document.querySelector('#convView .cvintro'), r = b.querySelector('input[type=range]'); r.value = '70'; r.dispatchEvent(new Event('input')); [...b.querySelectorAll('button')].find((x) => x.textContent === 'Done').click(); })(); true`); await t.sleep(200);
    t.ok('Done keeps the choices as settings and the set-up does not come back', (await p.ev(`[state.settings.convIntroDone, state.settings.handoverAt, state.settings.tabView, !!document.querySelector('#convView .cvintro')].join()`)) === 'true,70,conv,false');
    const rows = await p.ev(`(() => { openSettings('agents'); const d = document.querySelector('dialog[open]'), txt = d ? d.textContent : ''; const r = d && [...d.querySelectorAll('input[type=range]')].find((x) => x.getAttribute('aria-label') === 'Carry on in a fresh conversation at'); const out = [/Conversations/.test(txt), !!r && r.value === '70', /New agent tabs open as/.test(txt), /Recommended: 75%/.test(d ? d.innerHTML : '')]; d && d.close(); return out; })()`);
    t.ok('both choices are in Settings > Agents, under Conversations, showing what was chosen', J(rows) === J([true, true, true, true]), J(rows));
    await p.ev(`(() => { state.settings.handoverAt = 75; persistSettings(); renderDrawer(); })(); true`); await t.sleep(300);
    const shown = await p.ev(`(() => { const v = document.getElementById('convView'); return { there: !!v, term: document.querySelector('.agent-host').style.display, kids: v ? [...v.children].map((k) => k.className.split(' ').slice(0, 2).join('.')).join(' ') : '', sw: document.querySelectorAll('.cvswitch button')[0].getAttribute('aria-pressed') }; })()`);
    t.ok('Conversation shows the messages in place of the terminal, which is only hidden', shown.there && shown.term === 'none' && shown.sw === 'true' && /^cvmsg\.you cvmsg\.agent cvsteps cvmsg\.agent cvmsg\.you cvmsg\.you cvnotice cvnotice cvnotice\.problem cvmsg\.you cvstate$/.test(shown.kids), J(shown));
    const steps = await p.ev(`(() => { const d = document.querySelector('#convView .cvsteps'); return { sum: d.querySelector('summary').textContent, open: d.open, li: [...d.querySelectorAll('li')].map((l) => l.textContent).join(' | ') }; })()`);
    t.ok('the steps are folded into one line that counts them, and unfold to plain words', steps.sum === '4 steps: read 1, ran 1, changed 1, other 1, 1 failed' && !steps.open && steps.li === 'Read title.json | Ran ls -la (failed) | App tool: edit page | Used SomethingNew', J(steps));
    const safe = await p.ev(`(() => { const d = [...document.querySelectorAll('#convView .cvdoc')].pop(); return { hit: window.__convHit || 0, img: d.querySelectorAll('img').length, li: d.querySelectorAll('li').length, code: !!d.querySelector('code'), text: d.textContent.includes('onerror'), who: [...document.querySelectorAll('#convView .cvwho .cvname')].map((w) => w.textContent).join() }; })()`);
    t.ok('the agent\'s words are drawn as markdown, code in them stays text, and pictures from the web are not loaded', safe.hit === 0 && safe.img === 0 && safe.li === 2 && safe.code && safe.text && safe.who === 'Claude Code,Claude Code', J(safe));
    await p.ev(`(() => { const d = document.querySelector('#convView .cvsteps'); d.open = true; d.dispatchEvent(new Event('toggle')); })(); true`);
    fs.appendFileSync(cfile, line('assistant', [{ type: 'text', text: 'One more thing.' }]) + '\n');
    await p.ev(`convPoll().then(() => true)`); await t.sleep(200);
    const more = await p.ev(`(() => { const v = document.getElementById('convView'); return { last: [...v.querySelectorAll('.cvmsg')].pop().textContent, open: v.querySelector('.cvsteps').open, end: v.scrollHeight - v.scrollTop - v.clientHeight < 40 }; })()`);
    t.ok('a new message appears by itself, an unfolded line stays unfolded, and the view stays at the newest message', /One more thing\./.test(more.last) && more.open && more.end, J(more));
    await p.ev(`setNotice(${sid}, 'waiting', 'may it run a command?'); true`); await t.sleep(100);
    const wait = await p.ev(`document.getElementById('convState').textContent`);
    // the message box (part 2): the kit's tab is really PowerShell, so a message sent is a command it runs
    const box = () => p.ev(`(() => { const b = document.querySelector('.cvbox'); return b ? { asks: b.querySelector('.cvasks').offsetHeight > 0, stop: b.querySelector('.cvstop').offsetHeight > 0, send: !b.querySelector('.primary').disabled, text: b.querySelector('textarea').value } : null; })()`);
    // (its screen is dressed too: a bare command prompt as the last line means "the agent is not running here")
    const dress = (text) => p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write(${J('\x1b[2J\x1b[H' + text)}); })(); true`).then(() => t.sleep(250));
    await dress('agent ready');
    const asked = await box();
    t.ok('when the agent is waiting for you, the view says so, the message box sends nothing and offers its terminal', /Waiting for you: may it run a command\?/.test(wait) && asked && asked.asks && !asked.send && /seems to be asking[\s\S]*Answer in the terminal/.test(await p.ev(`document.querySelector('.cvasks').textContent`)), J([wait, asked]));
    await p.ev(`(() => { const ta = document.querySelector('.cvbox textarea'); ta.value = 'half a thought'; ta.dispatchEvent(new Event('input')); })(); true`);
    t.ok('a message written meanwhile is not sent, even with Enter', (await p.ev(`(() => { const ta = document.querySelector('.cvbox textarea'); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return convSend(agentState.sessions.find((x) => x.id === ${sid}), 'x') + '|' + ta.value; })()`)) === 'false|half a thought');
    await p.ev(`setNotice(${sid}, 'working'); true`); await t.sleep(100);
    let b2 = await box();
    t.ok('while it works the box offers Stop, and a draft can be sent', b2.stop && b2.send && !b2.asks, J(b2));
    await p.ev(`(() => { showSession(${sid}); renderDrawer(); })(); true`); await t.sleep(200);
    t.ok('the draft survives the drawer being drawn again', (await box()).text === 'half a thought');
    await p.ev(`setNotice(${sid}, null); true`); await dress('  Do you want to proceed?\r\n  \u276f 1. Yes\r\n    2. No\r\n');
    await p.ev(`convPoll().then(() => true)`);
    b2 = await box();
    t.ok('a list of numbered answers on the terminal\'s screen also holds the box back (an Enter there would pick one)', b2.asks && !b2.send && !b2.stop && /seems to be asking/.test(await p.ev(`document.querySelector('.cvwhy').textContent`)), J(b2));
    await dress('Error adding directories: something went wrong\r\nPS C:\\Users\\Kit\\Agent files> ');
    await p.ev(`convPoll().then(() => true)`);
    b2 = await box();
    t.ok('a bare command prompt on its screen means the agent is not running: nothing is sent (it would run as a command), and the box says where to look', b2.asks && !b2.send && /is not running in this tab/.test(await p.ev(`document.querySelector('.cvwhy').textContent`)) && (await p.ev(`document.querySelector('.cvasks button').textContent`)) === 'Open the terminal', J(b2));
    await dress('agent ready');
    await p.ev(`(() => { const ta = document.querySelector('.cvbox textarea'); ta.value = 'Write-Output ("kit-" + "conv-" + (40 + 2))'; ta.dispatchEvent(new Event('input')); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })(); true`);
    await t.sleep(300);
    const sent = await p.ev(`(() => { const b = document.querySelector('.cvbox'), pend = document.querySelector('#convView .cvmsg.pending'); return { text: b.querySelector('textarea').value, pend: pend ? pend.textContent : '' }; })()`);
    t.ok('Enter sends: the box empties and the message shows as sent until the record has it', sent.text === '' && /Write-Output[\s\S]*Sent/.test(sent.pend), J(sent));
    let ran = ''; for (let i = 0; i < 20 && !/kit-conv-42/.test(ran); i++) { await t.sleep(300); ran = await p.ev(`agentState.sessions.find((x) => x.id === ${sid}).term.screenLines().join('\\n')`); }
    t.ok('and it reached the terminal as if typed, with its Enter', /kit-conv-42/.test(ran), ran.slice(-300));
    fs.appendFileSync(cfile, line('user', 'Write-Output ("kit-" + "conv-" + (40 + 2))') + '\n');
    await p.ev(`convPoll().then(() => true)`); await t.sleep(200);
    t.ok('once the record shows the message, the "Sent" copy goes', await p.ev(`!document.querySelector('#convView .cvmsg.pending') && /Write-Output/.test([...document.querySelectorAll('#convView .cvmsg.you')].pop().textContent)`));
    // "Go on" at a check-in (a regression test): offered when the agent's last reply waits for it and the box is empty
    const goon = (text) => p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}), e = convEntry(s.id), keep = e.items; e.items = [...(keep || []), { kind: 'agent', n: 999, text: ${JSON.stringify(text)} }]; convBoxPaint(s); const h = document.querySelector('.cvbox .cvgoon').hidden; e.items = keep; convBoxPaint(s); return h; })()`);
    t.ok('a reply that waits for "go on" offers a Go on button; another reply does not', (await goon('Fontshare is done. Pexels is next; say "go on" when you are ready.')) === false && (await goon('All done.')) === true, await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}), e = convEntry(s.id), n = NOTICE.get(s.id); return JSON.stringify({ st: n && n.state, pend: !!e.pending, held: convHeld(s), v: document.querySelector('.cvbox textarea').value, ex: !!s.exited }); })()`));
    // its own questions, answered here (part 3): the real hook script, run as Claude Code would run it for this tab
    const conn = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/mcp-server.js'))}).connectFile()`);
    const hook = (tool, input) => {
      const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('mcp/doughnut-notify.ps1'), 'claude-ask'], { env: { ...process.env, DOUGHNUT_CONNECT: conn, DOUGHNUT_SESSION: path.join(t.ROOT, 'Agent files', 'Sessions', `session-${sid}.txt`) } });
      let out = ''; ch.stdout.on('data', (d) => { out += d; });
      ch.stdin.end(J({ hook_event_name: 'PermissionRequest', tool_name: tool, tool_input: input }));
      return { done: new Promise((res) => ch.on('close', () => res(out))), kill: () => ch.kill() };
    };
    const card = async () => { for (let i = 0; i < 40; i++) { const c = await p.ev(`(() => { const c = document.querySelector('#convView .cvask'); return c ? { text: c.innerText.replace(/\\s+/g, ' '), bar: c.querySelector('.cvdrain i').getBoundingClientRect().width, expired: c.classList.contains('expired') } : null; })()`); if (c) return c; await t.sleep(250); } return null; };
    const gone = async () => { for (let i = 0; i < 20; i++) { if (await p.ev(`!document.querySelector('#convView .cvask')`)) return true; await t.sleep(200); } return false; };
    let h = hook('PowerShell', { command: 'Remove-Item "assets\\menu-old-*.png"', description: 'Tidy old pictures' });
    let cd = await card();
    t.ok('Claude Code\'s permission question appears in the conversation with what it wants to do, in full, and buttons', cd && /Claude Code wants to run a command/.test(cd.text) && /Remove-Item "assets\\menu-old-\*\.png"/.test(cd.text) && /Allow once/.test(cd.text) && /Don't allow/.test(cd.text) && /Answer in the terminal/.test(cd.text), J(cd));
    t.ok('a strip along its foot shows the time left to answer here, the tab shows the bell at once, and the message box waits', cd && cd.bar > 20 && (await p.ev(`(NOTICE.get(${sid}) || {}).state`)) === 'waiting' && /Answer the question above first/.test(await p.ev(`document.querySelector('.cvwhy').textContent`)), J(cd));
    await p.ev(`[...document.querySelectorAll('#convView .cvask button')].find((b) => b.textContent === 'Allow once').click(); true`);
    let said = await h.done;
    t.ok('"Allow once" gives Claude Code its answer in the words its hook expects, the card goes and the tab is working again', /"hookEventName":"PermissionRequest"/.test(said) && /"behavior":"allow"/.test(said) && (await gone()) && (await p.ev(`(NOTICE.get(${sid}) || {}).state`)) === 'working', said);
    h = hook('Write', { file_path: 'C:\\x\\pages\\menu.md', content: 'x' }); cd = await card();
    await p.ev(`[...document.querySelectorAll('#convView .cvask button')].find((b) => b.textContent === "Don't allow").click(); true`);
    said = await h.done;
    t.ok('"Don\'t allow" tells it no, and why', cd && /wants to create or replace a file/.test(cd.text) && /menu\.md/.test(cd.text) && /"behavior":"deny"/.test(said) && /chose \\"Don't allow\\" in the app/.test(said), said);
    h = hook('mcp__some_server__do_thing', { a: 1 }); cd = await card();
    await p.ev(`noticeTyped(${sid}); true`);   // keys typed into its terminal: the question was answered there
    said = await h.done;
    t.ok('answered in its terminal instead: the card goes and the app gives no decision of its own', cd && /wants to use the tool "do thing" \(some server\)/.test(cd.text) && said.trim() === '' && (await gone()), J([cd, said]));
    h = hook('WebFetch', { url: 'https://example.invalid/page' }); cd = await card();
    await p.ev(`(() => { const a = [...CONV_ASKS.values()][0]; convAskExpire(a); })(); true`); await t.sleep(150);
    const late = await p.ev(`(() => { const c = document.querySelector('#convView .cvask'); return { text: c.innerText.replace(/\\s+/g, ' '), live: [...c.querySelectorAll('.cvasklive')].filter((b) => b.offsetHeight > 0).length, expired: c.classList.contains('expired') }; })()`);
    t.ok('when the time runs out the card greys, says so, and only offers the terminal', late.expired && late.live === 0 && /Time expired\. Answer in the terminal\./.test(late.text) && /Answer in the terminal$/.test(late.text.trim()), J(late));
    await p.ev(`noticeTyped(${sid}); true`); h.kill(); await gone();
    h = hook('AskUserQuestion', { questions: [] }); said = await h.done;
    t.ok('a question the app cannot put (Claude Code\'s own multiple choice) is left to the terminal at once, with the bell', said.trim() === '' && (await p.ev(`!document.querySelector('#convView .cvask') && (NOTICE.get(${sid}) || {}).state === 'waiting'`)), said);
    const made = JSON.parse(fs.readFileSync(path.join(t.ROOT, 'Agent files', '.claude', 'settings.local.json'), 'utf8')).hooks.PermissionRequest;
    t.ok('Claude Code\'s settings carry the question hook, allowed to wait ten minutes', Array.isArray(made) && /doughnut-notify\.ps1/.test(J(made)) && /claude-ask/.test(J(made)) && made[0].hooks[0].timeout === 600, J(made));

    await p.ev(`setNotice(${sid}, 'waiting', 'may it run a command?'); true`); await t.sleep(100);
    await p.ev(`document.querySelector('.cvasks button').click(); true`); await t.sleep(400);
    t.ok('and the keys go to the terminal at once, no click needed (the maintainer\'s test)', await p.ev(`!!document.activeElement && !!document.activeElement.closest('.agent-host')`), await p.ev(`document.activeElement && document.activeElement.className`));
    t.ok('"Answer in the terminal" switches to the terminal, and the choice is kept with the tab', (await sw()) === 'Conversation=false,Terminal=true' && await p.ev(`!document.getElementById('convView') && document.querySelector('.agent-host').style.display === 'block' && sessionRecord(agentState.sessions.find((x) => x.id === ${sid})).view === 'term'`));
    // inside a crew tab: the crew's overview has no switch; a member's tab opened from it has one, like any tab
    await p.ev(`(() => { setNotice(${sid}, null); const s = agentState.sessions.find((x) => x.id === ${sid}); s.crew = 'kit-conv-crew'; s.view = 'conv'; agentState.crewTab = 'kit-conv-crew'; agentState.crewMember = null; renderDrawer(); })(); true`); await t.sleep(300);
    const overview = await p.ev(`!document.querySelector('.cvbar') && !document.getElementById('convView')`);
    await p.ev(`(() => { agentState.crewMember = ${sid}; agentState.active = ${sid}; renderDrawer(); })(); true`); await t.sleep(700);
    const member = await p.ev(`(() => { const v = document.getElementById('convView'); return { sw: [...document.querySelectorAll('.cvswitch button')].map((b) => (b.getAttribute('aria-label') || b.textContent) + '=' + b.getAttribute('aria-pressed')).join(), msgs: v ? v.querySelectorAll('.cvmsg').length : 0, box: !!document.querySelector('.cvbox textarea'), term: document.querySelector('.agent-host').style.display }; })()`);
    t.ok('in a crew tab, a member\'s tab has the switch and its conversation; the crew\'s overview has neither', overview && member.sw === 'Conversation=true,Terminal=false' && member.msgs > 3 && member.box && member.term === 'none', J([overview, member]));
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.crew = ''; agentState.crewTab = null; agentState.crewMember = null; agentState.active = ${sid}; renderDrawer(); })(); true`);
    await p.ev(`(() => { setNotice(${sid}, null); const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'codex'; s.conv = ${J(CX)}; s.view = 'conv'; renderDrawer(); })(); true`); await t.sleep(700);
    const cx = (await p.ev(`document.getElementById('convView').innerText`)).replace(/\s+/g, ' ');
    t.ok('a Codex tab reads along the same way', /What projects do I have\?/.test(cx) && /4 steps: ran 1, read 1, other 2, 1 failed/.test(cx) && /You have 3 projects\./.test(cx) && /The conversation was compacted/.test(cx) && await p.ev(`sessionRecord(agentState.sessions.find((x) => x.id === ${sid})).view === 'conv'`), cx);
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'antigravity'; s.conv = ${J(AG)}; s.view = 'conv'; renderDrawer(); })(); true`); await t.sleep(700);
    const ag = (await p.ev(`document.getElementById('convView') ? document.getElementById('convView').innerText : ''`)).replace(/\s+/g, ' ');
    t.ok('an Antigravity tab reads along the same way', /Hello agy, what is in my notes\?/.test(ag) && /2 steps: read 1, ran 1, 1 failed/.test(ag) && /Your notes hold two lists\./.test(ag) && /ANTIGRAVITY/i.test(ag), ag);
    await p.ev(`(() => { convStop(agentState.sessions.find((x) => x.id === ${sid})); })(); true`); await t.sleep(200);
    const agStop = (await p.ev(`document.getElementById('convView').innerText`)).replace(/\s+/g, ' ');
    t.ok('Antigravity\'s record keeps no trace of a stop, so Stop pressed here writes "Stopped by you" itself, after the last message (the maintainer\'s test)', /Your notes hold two lists\. Stopped by you/.test(agStop), agStop.slice(-200));
    // stopped with Esc in its own terminal: it prints a line there, and its record only gains your message
    const adb2 = new DatabaseSync(path.join(dir, 'agy', AG + '.db')); adb2.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(6, 14, 3, when, pf(19, pf(2, 'List every word for fish'))); adb2.close();
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[HInterrupted \\u00b7 What should Antigravity CLI do instead?\\r\\n'); })(); true`); await t.sleep(300);
    await p.ev(`convPoll().then(() => true)`); await t.sleep(200); await p.ev(`convPoll().then(() => true)`); await t.sleep(200);
    await p.ev(`(() => { convStop(agentState.sessions.find((x) => x.id === ${sid})); })(); true`); await t.sleep(200);
    const agEsc = (await p.ev(`document.getElementById('convView').innerText`)).replace(/\s+/g, ' ');
    t.ok('stopped in its terminal instead: its "Interrupted" line is seen, and "Stopped by you" is written once, after your message', /List every word for fish Stopped by you/.test(agEsc) && (agEsc.match(/Stopped by you/g) || []).length === 2, agEsc.slice(-200));
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[H'); })(); true`);
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'codex'; s.conv = ${J(CX)}; renderDrawer(); })(); true`); await t.sleep(600);
    const before = await p.ev(`(document.getElementById('convView').innerText.match(/Stopped by you/g) || []).length`);
    await p.ev(`(() => { convStop(agentState.sessions.find((x) => x.id === ${sid})); })(); true`); await t.sleep(200);
    t.ok('an agent whose record says it (Codex, Claude Code) gets no second line from the view', (await p.ev(`(document.getElementById('convView').innerText.match(/Stopped by you/g) || []).length`)) === before, String(before));
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'codex'; s.conv = '99999999-9999-4999-8999-999999999999'; renderDrawer(); })(); true`); await t.sleep(500);
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[H  KIT AGENT  v1.0  (its start-up screen)\\r\\n'); })(); true`); await t.sleep(300);
    await p.ev(`convPoll().then(() => true)`); await t.sleep(200);
    const splash = await p.ev(`document.getElementById('convView').innerText`);
    t.ok('while the agent runs, its start-up screen stays in the terminal, not here (the maintainer\'s test)', /Nothing to show yet/.test(splash) && !/KIT AGENT|The terminal says/.test(splash), splash);
    // a first-run question (as Antigravity shows on a fresh folder, checked 2026-11-17): unnumbered, with its hint line
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[HDo you trust the contents of this project?\\r\\n> Yes, I trust this folder\\r\\n  No, exit  \\u2191/\\u2193 Navigate \\u00b7 enter Confirm\\r\\n'); })(); true`); await t.sleep(300);
    await p.ev(`convPoll().then(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); convFill(convShown(s), s); convBoxPaint(s); return true; })`); await t.sleep(200);
    const first = await p.ev(`({ text: document.getElementById('convView').innerText, held: convAsking(agentState.sessions.find((x) => x.id === ${sid})), send: document.querySelector('.cvbox .primary').disabled })`);
    t.ok('a first-run question in the terminal (unnumbered, with its hint) shows here as a card with Answer in the terminal, and holds the box (the maintainer\'s test of step 12)', /needs you in its terminal first[\s\S]*trust the contents[\s\S]*Answer in the terminal/.test(first.text) && first.held && first.send, J(first));
    // OpenCode's "What's new in <version>" pop-up after an update (its program, 2.3.2, 2026-11-23): caught and held; a reply that only mentions it is not
    const news = async (screen) => { await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[H' + ${J(screen)}); })(); true`); await t.sleep(300);
      await p.ev(`convPoll().then(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); convFill(convShown(s), s); convBoxPaint(s); return true; })`); await t.sleep(200);
      return p.ev(`({ text: document.getElementById('convView').innerText, why: document.querySelector('.cvbox .cvwhy').textContent, held: convHeld(agentState.sessions.find((x) => x.id === ${sid})) })`); };
    const newsUp = await news('  │  What\'s new in 2.3.2                │\r\n  │  • Faster start                     │\r\n  │                        ok  enter   │\r\n');
    const newsSaid = await news('The changelog says what\'s new in 2.3 is mostly speed.\r\n> \r\n');
    t.ok('OpenCode\'s "What\'s new" pop-up after an update shows here as a card, holds the box and says to press Enter there; a reply that mentions it does not', newsUp.held === 'news' && /needs you in its terminal first[\s\S]*shows what's new[\s\S]*Answer in the terminal/.test(newsUp.text) && /Press Enter/.test(newsUp.why) && newsSaid.held !== 'news', J({ newsUp, newsSaid }));
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[HWhich build should I use?\\r\\n> Debug\\r\\n  Release\\r\\n'); setNotice(${sid}, 'waiting'); return true; })()`); await t.sleep(250);
    const terminalAsk = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); convFill(convShown(s), s); return { text: document.getElementById('convView').innerText, button: document.querySelector('#convView .cvterminalask button')?.textContent || '' }; })()`);
    t.ok('a question shown only in the terminal also appears in the conversation with a clear way to answer it', /asking in its terminal[\s\S]*Which build should I use[\s\S]*Debug[\s\S]*Release/.test(terminalAsk.text) && terminalAsk.button === 'Answer in the terminal', J(terminalAsk));
    await p.ev(`setNotice(${sid}, null); true`);
    const askInput = { questions: [{ question: 'Which build should I use?', header: 'Build', options: [{ label: 'Debug', description: 'Keep symbols.' }, { label: 'Release', description: 'Optimise the build.' }], multiSelect: false }] };
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'claude'; s.conv = ${J(CL)}; s.view = 'conv'; s.term.write('\\x1b[2J\\x1b[H'); setNotice(${sid}, null); renderDrawer(); return true; })()`);
    await t.main.ev(`(() => { globalThis.__questionHookResponse = null; const m = process.mainModule.require('./main/agent-asks'); m.fromQuestionHook({ payload: ${J(JSON.stringify({ tool_name: 'AskUserQuestion', tool_input: askInput }))} }, ${sid}, { writableEnded: false, on() {} }, (res, status, obj) => { globalThis.__questionHookResponse = obj; }); return true; })()`);
    for (let i = 0; i < 20 && !(await p.ev(`document.querySelector('#convView .cvquestion')`)); i++) await t.sleep(100);
    const askCard = await p.ev(`(() => { const c = document.querySelector('#convView .cvquestion'); return { text: c?.innerText || '', disabled: c?.querySelector('button.primary')?.disabled, boxDisabled: document.querySelector('.cvbox .primary')?.disabled }; })()`);
    t.ok('Claude Code AskUserQuestion is shown in Conversation with its question and choices, and holds the message box', askCard.text.includes('Which build should I use?') && askCard.text.includes('Debug') && askCard.text.includes('Release') && askCard.disabled && askCard.boxDisabled, J(askCard));
    await p.ev(`(() => { const c = document.querySelector('#convView .cvquestion'), opt = [...c.querySelectorAll('input')].find((x) => x.value === 'Release'); opt.click(); c.querySelector('button.primary').click(); return true; })()`);
    for (let i = 0; i < 20 && !(await t.main.ev(`!!globalThis.__questionHookResponse`)); i++) await t.sleep(100);
    const hookResponse = JSON.parse(await t.main.ev(`JSON.stringify(globalThis.__questionHookResponse)`));
    t.ok('choosing in Conversation returns the answer through Claude Code PreToolUse.updatedInput', hookResponse?.hookSpecificOutput?.hookEventName === 'PreToolUse' && hookResponse.hookSpecificOutput.permissionDecision === 'allow' && hookResponse.hookSpecificOutput.updatedInput.answers['Which build should I use?'] === 'Release' && askInput.questions[0].options[1].label === hookResponse.hookSpecificOutput.updatedInput.questions[0].options[1].label, J(hookResponse));
    const tooManyQuestions = Array.from({ length: 5 }, (_, i) => ({ question: `Question ${i + 1}`, header: 'Build', options: [{ label: 'A', description: '' }, { label: 'B', description: '' }] }));
    await t.main.ev(`(() => { globalThis.__invalidQuestionResponse = null; const m = process.mainModule.require('./main/agent-asks'); m.fromQuestionHook({ payload: ${J(JSON.stringify({ tool_name: 'AskUserQuestion', tool_input: { questions: tooManyQuestions } }))} }, ${sid}, { writableEnded: false, on() {} }, (res, status, obj) => { globalThis.__invalidQuestionResponse = obj; }); return true; })()`);
    t.ok('a Claude question the app cannot display completely falls back to Claude Code instead of dropping choices', J(await t.main.ev('globalThis.__invalidQuestionResponse')) === '{}', String(await t.main.ev('globalThis.__invalidQuestionResponse')));
    await t.main.ev(`delete globalThis.__questionHookResponse; true`);
    await t.main.ev(`delete globalThis.__invalidQuestionResponse; true`);
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.conv = '99999999-9999-4999-8999-999999999998'; s.term.write('\\x1b[2J\\x1b[H'); })(); true`); await t.sleep(200);
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.term.write('\\x1b[2J\\x1b[HError: kit start-up problem 77\\r\\nPS C:\\\\Users\\\\Kit\\\\Agent files> '); })(); true`); await t.sleep(300);
    await p.ev(`convPoll().then(() => true)`); await t.sleep(200);
    const none = await p.ev(`document.getElementById('convView').innerText`);
    t.ok('but when the agent stopped at the start (a bare command prompt), its last lines show, so a start-up error is not missed', /Nothing to show yet/.test(none) && /The terminal says:[\s\S]*kit start-up problem 77/.test(none), none);

    // ----- hand over (stage 8c) -----
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.agentId = 'claude'; s.conv = ${J(CL)}; s.view = 'conv'; s.term.write('\\x1b[2J\\x1b[Hready\\r\\n'); setNotice(${sid}, null); typedAt.set(${sid}, 0); renderDrawer(); })(); true`); await t.sleep(600);
    // when it starts by itself: hoStart is stood in for, to see only the decision
    const decide = (prep) => p.ev(`(() => { const real = hoStart, s = agentState.sessions.find((x) => x.id === ${sid}); let called = 0; hoStart = () => { called++; }; ${prep}; hoCheck(); hoStart = real; return called; })()`);
    const at = (pct) => `USAGE.by.set(${sid}, { ctx: { used: ${pct}, size: 100, by: 'agent' } }); setNotice(${sid}, null); typedAt.set(${sid}, 0); s.crew = ''`;
    const d = [await decide(at(74)), await decide(at(80)), await decide(at(80) + `; setNotice(${sid}, 'working')`), await decide(at(80) + `; typedAt.set(${sid}, Date.now())`), await decide(at(80) + `; s.crew = 'kit'`), await decide(at(80) + `; s.trust = 'bypass'`)];
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); s.crew = ''; s.trust = null; setNotice(${sid}, null); USAGE.by.delete(${sid}); })(); true`);
    const big = (used) => `USAGE.by.set(${sid}, { ctx: { used: ${used}, size: 1000000, by: 'agent' } }); setNotice(${sid}, null); typedAt.set(${sid}, 0); s.crew = ''`;
    const d2 = [await decide(big(250000)), await decide(big(320000))];
    await p.ev(`USAGE.by.delete(${sid}); true`);
    t.ok('a model with a very large window counts 400k tokens as full, so one mark suits every model: 250k of a million waits, 320k hands over (the maintainer)', J(d2) === J([0, 1]), J(d2));
    t.ok('it hands over by itself past the mark (75%), only between turns: not below it, not while working, not just after typing, not in a crew; Full bypass does not stop it (the maintainer)', J(d) === J([0, 1, 0, 0, 0, 1]), J(d));
    const prompts = JSON.parse(await p.ev(`JSON.stringify([hoRequestText(80), hoResumeText('Hand overs/kit.md')])`));
    t.ok('handover notes record running commands and the new conversation checks and continues them without saying Ready', /process or session id/.test(prompts[0]) && /inspect its output or logs/.test(prompts[0]) && /next unfinished step now/.test(prompts[1]) && /without duplicating, stopping, or overwriting/.test(prompts[1]) && !/reply only with: Ready/i.test(prompts[1]), J(prompts));
    // "Carry on fresh now" on the tab's menu: greyed until the agent has replied (a regression test 2026-11-13)
    const menuItem = (items) => p.ev(`(() => { const e = convEntry(${sid}), keep = e.items; e.items = ${items}; const t = document.querySelector('.atab[data-sid="${sid}"]'); t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 })); const b = [...document.querySelectorAll('#ctx button')].find((x) => x.textContent === 'Carry on fresh now'); const out = b ? [b.disabled, b.title] : null; closeCtx(); e.items = keep; return out; })()`);
    const empty = await menuItem('[{ kind: "user", text: "hello", n: 1 }]'), replied = await menuItem('[{ kind: "user", text: "hello", n: 1 }, { kind: "agent", text: "Hi", n: 2 }]');
    t.ok('"Carry on fresh now" is greyed until the agent has replied, and says why', empty && empty[0] === true && /not replied/.test(empty[1]) && replied && replied[0] === false, J([empty, replied]));
    // the whole hand over, with the agent's reply written into its record by the kit
    const tabKey = await p.ev(`agentState.sessions.find((x) => x.id === ${sid}).key`);
    await p.ev(`hoStart(agentState.sessions.find((x) => x.id === ${sid}), 80).then(() => true)`); await t.sleep(500);
    fs.appendFileSync(cfile, [line('user', '(Doughnut Workspace hand over) This conversation is 80% full…'), line('assistant', [{ type: 'text', text: '# Hand over\n\n**Goal:** finish the kit menu.\n\n**Next step:** tidy the kit pictures.' }])].join('\n') + '\n');
    let ns = null; for (let i = 0; i < 40 && !ns; i++) { await t.sleep(250); ns = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.key === ${J(tabKey)} && !x.asleep); return s && s.id !== ${sid} && s.handedFrom ? { id: s.id, pct: s.handedFrom.pct, note: s.handedFrom.note, conv: s.conv || '', trust: s.trust || '' } : null; })()`); }
    t.ok('then the same tab carries on in a fresh conversation, told to read the note', ns && ns.pct === 80 && ns.conv !== CL && /^Hand overs[\\/]/.test(ns.note), J(ns));
    const notes = fs.existsSync(path.join(t.ROOT, 'Agent files', 'Hand overs')) ? fs.readdirSync(path.join(t.ROOT, 'Agent files', 'Hand overs')) : [];
    const noteText = notes.length ? fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Hand overs', notes[0]), 'utf8') : '';
    t.ok('the note is a file in Agent files\\Hand overs: the agent\'s words, then what the tab changed, written by Doughnut Workspace', notes.length === 1 && /Kit Claude|Kit talk/.test(notes[0]) && /^# Hand over/.test(noteText) && /finish the kit menu/.test(noteText) && /## Changed in this session/.test(noteText) && /80% full/.test(noteText), J([notes, noteText.slice(0, 300)]));
    if (ns) {
      await p.ev(`(() => { agentState.active = ${ns.id}; renderDrawer(); })(); true`); await t.sleep(500);
      const after = (await p.ev(`document.getElementById('convView') ? document.getElementById('convView').innerText : ''`)).replace(/\s+/g, ' ');
      t.ok('the view: the earlier messages, one quiet line with Undo, and none of the hand over messages themselves', /Make the menu match the board/.test(after) && /Fresh conversation, carried on at 80% · Undo/.test(after) && !/finish the kit menu|Doughnut Workspace hand over|Read the hand over note/.test(after), after.slice(-400));
      const ready = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${ns.id}), e = convEntry(s.id), keep = e.items; e.items = [{ kind: 'user', text: HO_MARK + ' Read the hand over note…', n: 1 }, { kind: 'agent', text: 'Ready', n: 2 }, { kind: 'user', text: 'Next please', n: 3 }, { kind: 'agent', text: 'Ready', n: 4 }]; const v = document.getElementById('convView'); convFill(v, s); const txt = v.innerText.replace(/\\s+/g, ' '); e.items = keep; convFill(v, s); return txt; })()`);
      t.ok('the fresh conversation\'s first "Ready" (after reading the note) is not shown; a later one is (the maintainer\'s test: no summary after the quiet line)', /Undo Next please/.test(ready) && (ready.match(/Ready/g) || []).length === 1, ready.slice(-200));
      // resumed later (from History, so the tab no longer knows it was handed over), with the agent's steps reading the note in between
      const resumed = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${ns.id}), e = convEntry(s.id), keep = e.items, hf = s.handedFrom; s.handedFrom = null; e.items = [{ kind: 'user', text: HO_MARK + ' Read the hand over note…', n: 1 }, { kind: 'tool', name: 'Read', text: 'note.md', n: 2 }, { kind: 'agent', text: 'Ready.', n: 3 }, { kind: 'user', text: 'Next please', n: 4 }, { kind: 'agent', text: 'Ready', n: 5 }]; const v = document.getElementById('convView'); convFill(v, s); const txt = v.innerText.replace(/\\s+/g, ' '); e.items = keep; s.handedFrom = hf; convFill(v, s); return txt; })()`);
      t.ok('a resumed fresh conversation still hides its first "Ready" and the note message; a later "Ready" shows (the maintainer\'s test 2026-11-13)', /Next please/.test(resumed) && (resumed.match(/Ready/g) || []).length === 1 && !/Read the hand over/.test(resumed), resumed.slice(-200));
      await p.ev(`[...document.querySelectorAll('#convView .cvhand button')].find((b) => b.textContent === 'Undo').click(); true`);
      let back = null; for (let i = 0; i < 40 && !back; i++) { await t.sleep(250); back = await p.ev(`(() => { const s = agentState.sessions.find((x) => x.key === ${J(tabKey)} && !x.asleep); return s && s.id !== ${ns.id} ? { conv: s.conv, from: !!s.handedFrom } : null; })()`); }
      t.ok('Undo: the same tab goes back to the earlier conversation', back && back.conv === CL && !back.from, J(back));
      sid = await p.ev(`(agentState.sessions.find((x) => x.key === ${J(tabKey)} && !x.asleep) || {}).id || 0`);
    }
  } finally {
    await p.ev(`(() => { const s = agentState.sessions.find((x) => x.id === ${sid}); if (s) { s.agentId = 'shell'; s.view = 'term'; s.conv = null; } })(); true`).catch(() => {});
    if (sid) await p.ev(`closeSession(${sid}); true`).catch(() => {});
    fs.rmSync(path.join(t.ROOT, 'Agent files', 'Hand overs'), { recursive: true, force: true });
    await p.ev(`state.drawer = null; renderDrawer(); true`).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
