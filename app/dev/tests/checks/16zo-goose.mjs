// feature area: Goose, level with the other agents. Its profile (trust levels as GOOSE_MODE, its own home, no usage data),
// its start line ("goose session"; "goose run --interactive -t …" with a first message), the app's tools on its start line,
// its state codes on the terminal (OSC 7501: working, done, blocked), and its sessions database read for finding, listing,
// the conversation view and the usage line. Everything as checked with Goose 1.60.2 on the test machine (docs/agents.md); the
// database here is a sample in its real layout, so no real Goose ever runs.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
export const title = 'Goose (step 16)';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const T = `process.mainModule.require(${J(path.resolve('main/terminals.js'))})`, P = `process.mainModule.require(${J(path.resolve('main/plugins.js'))})`;

  // ----- the profile and its start line -----
  const prof = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === 'goose'); return a && { name: a.name, cost: a.cost, args: a.args, levels: Object.keys(TRUST_FLAGS.goose || {}), finds: !!FINDS_CONV.goose, resumable: !!RESUMABLE.goose, local: !!a.local }; })()`);
  t.ok('Goose is in the agent list: free, three trust levels (no Full bypass of its own), resumable, its conversation found after it starts, a model on this PC', prof && prof.cost === 'free' && J(prof.levels) === J(['ask', 'edits', 'auto']) && prof.finds && prof.resumable && prof.local, J(prof));
  const line = (o) => p.ev(`agentCommand(AGENTS.find((x) => x.id === 'goose'), pickLevel('goose', 'auto'), ${J(o)})`);
  t.ok('its start line is "goose session"; resuming names the conversation; "the latest" is --resume', (await line({})) === 'goose session' && (await line({ resume: true, conv: '20261124_3' })) === 'goose session --resume --session-id 20261124_3' && (await line({ continueLast: true })) === 'goose session --resume', J([await line({}), await line({ resume: true, conv: '20261124_3' })]));
  t.ok('Full bypass, which Goose lacks, gives its nearest safer level (Auto)', (await p.ev(`pickLevel('goose', 'bypass')`)) === 'auto');
  const sc = await t.main.ev(`(() => { const g = ${P}.agentById('goose'), T = ${T}; return { first: T.startCommand(g, 'goose session', 'Check in now'), plain: T.startCommand(g, 'goose session', ''), resumed: T.startCommand(g, 'goose session --resume --session-id 20261124_3', 'Check in now') }; })()`);
  t.ok('a tab that starts with a message uses "goose run --interactive -t …" (it then stays open); a resumed one starts with none', sc.first.command === 'goose run --interactive' && sc.first.firstArg === ' -t "Check in now"' && sc.plain.command === 'goose session' && sc.plain.firstArg === '' && sc.resumed.firstArg === '' && /--resume/.test(sc.resumed.command), J(sc));

  // ----- its settings: trust level, its own home, no usage data, a model on this PC -----
  const env = await t.main.ev(`(() => { const g = ${P}.agentById('goose'), T = ${T}; return { ask: T.agentEnv(g, 'ask', 1, null).GOOSE_MODE, edits: T.agentEnv(g, 'edits', 1, null).GOOSE_MODE, auto: T.agentEnv(g, 'auto', 1, null), local: T.agentEnv(g, 'auto', 1, null, { model: 'gemma4:12b', host: '127.0.0.1:11534', context: 65536 }) }; })()`);
  t.ok('trust levels set GOOSE_MODE: Ask approve, Accept edits smart_approve, Auto auto', env.ask === 'approve' && env.edits === 'smart_approve' && env.auto.GOOSE_MODE === 'auto', J({ ask: env.ask, edits: env.edits, auto: env.auto.GOOSE_MODE }));
  t.ok('its data lives in Agent homes\\goose, and it shares no usage data', /Agent homes[\\/]goose$/.test(env.auto.GOOSE_PATH_ROOT) && env.auto.GOOSE_TELEMETRY_ENABLED === 'false' && !env.auto.GOOSE_PROVIDER, J(env.auto));
  t.ok('on this PC: Ollama at the Local AI engine, the model, and the room it has', env.local.GOOSE_PROVIDER === 'ollama' && env.local.GOOSE_MODEL === 'gemma4:12b' && env.local.OLLAMA_HOST === 'http://127.0.0.1:11534' && env.local.GOOSE_INPUT_LIMIT === '65536', J(env.local));

  // ----- the app's tools, on its start line -----
  const flags = await t.main.ev(`${T}.gooseMcpFlags(987, null)`);
  t.ok('the app\'s own tools go on its start line as --with-extension, quoted paths and its session file included', /--with-extension "doughnut:/.test(flags) && /DOUGHNUT_SESSION=\\"[^"]*session-987\.txt\\"/.test(flags) && /ELECTRON_RUN_AS_NODE=1/.test(flags) && /doughnut-mcp\.js/.test(flags), flags.slice(0, 400));

  // ----- its state on the terminal (OSC 7501), heard as working, waiting with the tool's name, and finished -----
  const heard = await p.ev(`(async () => { const got = []; window.__kitGoose = got; if (!window.__kitGooseOn) { window.__kitGooseOn = 1; window.api.onAgentState((id, sig) => { if (id === 98765 && window.__kitGoose) window.__kitGoose.push(sig.state + (sig.message ? ':' + sig.message : '')); }); } return true; })()`);
  const N = `process.mainModule.require(${J(path.resolve('main/notices.js'))})`;
  await t.main.ev(`(() => { const N = ${N}; N.gooseSignal(98765, '\\x1b]7501;state=idle:app=goose\\x1b\\\\x'); N.gooseSignal(98765, 'text \\x1b]7501;state=working:app=goose\\x1b\\\\ more'); N.gooseSignal(98765, '\\x1b]7501;state=blocked:kind=permission:app=goose:msg=d3JpdGU='); N.gooseSignal(98765, '\\x1b\\\\ the rest'); N.gooseSignal(98765, '\\x1b]7501;state=working:app=goose\\x1b\\\\'); N.gooseSignal(98765, '\\x1b]7501;state=done:app=goose\\x1b\\\\'); return 1; })()`);
  await t.sleep(300);
  const states = await p.ev(`window.__kitGoose`);
  t.ok('its terminal codes become working, waiting (with the tool it asks about, even when the code arrives in two pieces) and finished; the start\'s "idle" is left out', heard && J(states) === J(['working', 'waiting:It asks before using write', 'working', 'finished']), J(states));

  // ----- its sessions database: finding, listing, the conversation view, the usage line -----
  const dir = path.join(t.RUN, 'Agent homes', 'goose', 'data', 'sessions'); fs.mkdirSync(dir, { recursive: true });
  const dbFile = path.join(dir, 'sessions.db'); fs.rmSync(dbFile, { force: true });
  const db = new DatabaseSync(dbFile);
  db.exec(`CREATE TABLE sessions (id TEXT PRIMARY KEY, name TEXT, working_dir TEXT, created_at TIMESTAMP, updated_at TIMESTAMP, archived_at TIMESTAMP, input_tokens INTEGER, accumulated_input_tokens INTEGER, accumulated_output_tokens INTEGER, accumulated_cache_read_tokens INTEGER, accumulated_cost REAL, model_config_json TEXT);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, message_id TEXT, session_id TEXT, role TEXT, content_json TEXT, created_timestamp INTEGER, metadata_json TEXT);
    CREATE TABLE provider_inventory_models (inventory_key TEXT, model_id TEXT, name TEXT, context_limit INTEGER);`);
  const AF = path.join(t.ROOT, 'Agent files'), now = new Date(), stamp = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
  const addS = db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?)');
  addS.run('20261124_1', 'Kit doughnut job', AF, stamp(now - 60000), stamp(now - 30000), 6000, 9000, 120, 5000, J({ model_name: 'gemma4:12b' }));
  addS.run('20261124_2', 'Elsewhere', 'C:\\Somewhere else', stamp(now - 50000), stamp(now - 20000), 0, 0, 0, 0, '{}');
  db.prepare('INSERT INTO provider_inventory_models VALUES (?, ?, ?, ?)').run('ollama', 'gemma4:12b', 'gemma4:12b', 131072);
  const addM = db.prepare('INSERT INTO messages (session_id, role, content_json, created_timestamp, metadata_json) VALUES (?, ?, ?, ?, ?)');
  const vis = J({ userVisible: true, agentVisible: true }), t0 = Math.floor(now / 1000) - 50;
  addM.run('20261124_1', 'user', J([{ type: 'text', text: 'Make a page about glaze.' }]), t0, vis);
  addM.run('20261124_1', 'user', J([{ type: 'text', text: '<turn-context>time and folder</turn-context>' }]), t0, J({ userVisible: false, agentVisible: true }));
  addM.run('20261124_1', 'assistant', J([{ type: 'thinking', thinking: 'secret thoughts' }, { type: 'toolRequest', id: 'c1', toolCall: { status: 'success', value: { name: 'doughnut__write_page', arguments: { title: 'Glaze' } } } }, { type: 'toolRequest', id: 'c2', toolCall: { status: 'success', value: { name: 'shell', arguments: { command: 'dir' } } } }]), t0 + 1, vis);
  addM.run('20261124_1', 'user', J([{ type: 'toolResponse', id: 'c1', toolResult: { status: 'success', value: { isError: false } } }, { type: 'toolResponse', id: 'c2', toolResult: { status: 'success', value: { isError: true } } }]), t0 + 2, vis);
  addM.run('20261124_1', 'assistant', J([{ type: 'text', text: 'Done: the Glaze page is written.' }]), t0 + 3, vis);
  db.close();
  const list = await p.ev(`window.api.agentConvs('goose')`);
  t.ok('Resume lists its conversations that ran in Agent files, by their name', list.length === 1 && list[0].id === '20261124_1' && list[0].title === 'Kit doughnut job', J(list));
  t.ok('and knows one exists (and not one from another folder)', (await p.ev(`window.api.convExists('goose', '20261124_1')`)) === true && (await p.ev(`window.api.convExists('goose', '20261124_2')`)) === false);
  const conv = await p.ev(`window.api.convRead({ agentId: 'goose', conv: '20261124_1' })`);
  const kinds = conv && conv.items.map((i) => i.kind + ':' + (i.text || i.title) + (i.status ? ':' + i.status : ''));
  t.ok('the conversation view reads it: what you sent, its steps (the app\'s tool named plainly, a failed one marked), its reply; its own notes and thinking left out', kinds && J(kinds) === J(['user:Make a page about glaze.', 'tool:App tool: write page:completed', 'tool:Ran dir:failed', 'agent:Done: the Glaze page is written.']), J(kinds));
  const use = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/usage-read.js'))}).goose(${J(dir)}, '20261124_1')`);
  t.ok('the usage line reads its context now, the model and its size, and the totals', use && use.ctx.used === 6000 && use.ctx.size === 131072 && use.model === 'gemma4:12b' && use.tokens.in === 4000 && use.tokens.cached === 5000 && use.tokens.out === 120, J(use));
  fs.rmSync(path.join(t.RUN, 'Agent homes', 'goose'), { recursive: true, force: true });
};
