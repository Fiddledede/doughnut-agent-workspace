// Local AI, stage 1 (feature area): the add-on installs through the review pop-up, downloads its engine (a stand-in zip),
// starts it with the cloud off and its models in Doughnut Tools, marks the shelf by what fits a stand-in PC (12 GB card, 32 GB
// RAM), downloads a model with the app's progress bar, takes Other model… by name and from a file, lets go of the graphics
// card, removes a model, and the engine stops when the add-on is switched off. The engine is fixture/fake-ollama.cjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
export const title = 'Local AI (stages 1 and 2)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify, TAR = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe');
  const kit = path.join(t.RUN, 'localai-kit'); fs.rmSync(kit, { recursive: true, force: true }); fs.mkdirSync(path.join(kit, 'engine', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(kit, 'engine', 'ollama.exe'), 'stand-in'); fs.writeFileSync(path.join(kit, 'engine', 'lib', 'part.dll'), 'stand-in');
  const zip = path.join(kit, 'ollama.zip'); execFileSync(TAR, ['-a', '-c', '-f', zip, '-C', path.join(kit, 'engine'), 'ollama.exe', 'lib']);
  fs.writeFileSync(path.join(t.RUN, 'localai-sources.json'), J({ engine: { url: pathToFileURL(zip).href, sha256: crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex'), size: fs.statSync(zip).size, version: '0.0.0-kit' } }));
  const answers = (n) => fetch('http://127.0.0.1:11534/api/version').then((r) => r.ok).catch(() => false);
  const tab = () => p.ev(`$('#setdlg .setmain') ? $('#setdlg .setmain').innerText : ''`);
  const press = (label) => p.ev(`(() => { const b = [...document.querySelectorAll('#setdlg button')].find((x) => x.textContent.trim() === ${J(label)}); if (!b) return false; b.click(); return true; })()`);
  const waitTab = async (re, ms = 8000) => { let s = ''; for (let i = 0; i < ms / 250 && !re.test(s); i++) { await t.sleep(250); s = await tab(); } return s; };
  const card = (name) => p.ev(`(() => { const c = [...document.querySelectorAll('#setdlg .pk-card')].find((x) => x.querySelector('b')?.textContent === ${J(name)}); return c ? c.innerText.replace(/\\s*\\n+\\s*/g, ' | ') : ''; })()`);
  const cardPress = (name, label) => p.ev(`(() => { const c = [...document.querySelectorAll('#setdlg .pk-card')].find((x) => x.querySelector('b')?.textContent === ${J(name)}); const b = c && [...c.querySelectorAll('button')].find((x) => x.textContent.trim() === ${J(label)}); if (!b) return false; b.click(); return true; })()`);

  // ----- installed like any add-on: the review pop-up first -----
  fs.cpSync(path.join(t.APP, 'addons', 'local-ai'), path.join(t.ADDONS, 'local-ai'), { recursive: true });
  t.ok('a new Local AI add-on brings up the review pop-up, as a power add-on', await ui.waitDlg('Local AI', 10000) && /Power add-on/.test(await ui.dlg()), (await ui.dlg()).slice(0, 300));
  await ui.press('Install'); await t.sleep(2500);
  t.ok('Install: Settings has a Local AI tab', await p.ev(`setTabs().some((x) => x[0] === 'p-local-ai-local-ai')`));

  // ----- the engine: nothing on this PC, so Download -----
  await p.ev(`openSettings('p-local-ai-local-ai')`);
  let s = await waitTab(/Download Ollama[\s\S]*graphics memory/);
  t.ok('no engine on the PC: it offers to download Ollama, saying where it installs', /Not on this PC/.test(s) && /Download Ollama/.test(s) && /Installs into the Doughnut Tools folder/.test(s), s.slice(0, 500));
  t.ok('This PC: the graphics card and its memory', /Kit Graphics 12 GB · 12 GB graphics memory/.test(s), J(s.slice(0, 1600)));
  const groups = await p.ev(`[...document.querySelectorAll('#setdlg .pk-sub')].map((x) => x.textContent).join('|')`), firsts = await p.ev(`[...document.querySelectorAll('#setdlg .pk-card .pk-tags')].map((x) => x.firstChild.textContent)`);
  t.ok('Main models and the Search model are apart, each explained; every card\'s first tag says what fits (the maintainer, step 14)', groups === 'Main models|Search model' && firsts.every((x) => /graphics card|on this PC/.test(x)) && /find things by what they mean/.test(s), groups + J(firsts));
  t.ok('the shelf marks each model by what fits: Gemma 4 12B fits a 12 GB card, Qwen 3.5 27B is slower here', /Fits your graphics card/.test(await card('Gemma 4 12B')) && /Slower on this PC/.test(await card('Qwen 3.5 27B')) && /Basic/.test(await card('Qwen 3.5 4B')), J([await card('Gemma 4 12B'), await card('Qwen 3.5 27B')]));
  await press('Download Ollama (' + (await p.ev(`[...document.querySelectorAll('#setdlg button')].find((x) => /^Download Ollama/.test(x.textContent)).textContent`)).replace(/^Download Ollama \(|\)$/g, '') + ')');
  t.ok('Download Ollama starts at once, with no "Download?" question (the maintainer, step 14): the button gives the size, the line under it what and where', !(await ui.waitDlg('Download Ollama', 800)), await ui.dlg());
  s = await waitTab(/In Doughnut Tools/);
  const eng = path.join(t.RUN, 'Doughnut Tools', 'local-ai', 'engine');
  t.ok('the engine lands in Doughnut Tools\\local-ai\\engine, checked by its fingerprint', /In Doughnut Tools/.test(s) && fs.existsSync(path.join(eng, 'ollama.exe')) && fs.existsSync(path.join(eng, 'lib', 'part.dll')), s.slice(0, 300));

  // ----- a model: Download starts the engine, shows the progress bar, then In use -----
  await cardPress('Qwen 3.5 4B', 'Download');
  let sawBar = false; for (let i = 0; i < 40 && !sawBar; i++) { await t.sleep(100); sawBar = await p.ev(`!!document.querySelector('#setdlg .pk-prog .cpbar')`); }
  t.ok('downloading a model shows the app\'s progress bar', sawBar);
  s = await waitTab(/In use[\s\S]*loaded, using/);
  const env = JSON.parse(fs.readFileSync(path.join(t.RUN, 'engine-env.json'), 'utf8'));
  t.ok('the model is downloaded and becomes the one in use', /Downloaded/.test(await card('Qwen 3.5 4B')) && /In use/.test(await card('Qwen 3.5 4B')), await card('Qwen 3.5 4B'));
  t.ok('the app started the engine with Ollama\'s cloud features off and its models in Doughnut Tools', env.OLLAMA_NO_CLOUD === '1' && /Doughnut Tools[\\/]local-ai[\\/]models$/.test(env.OLLAMA_MODELS) && env.OLLAMA_KEEP_ALIVE === '5m' && env.OLLAMA_HOST === '127.0.0.1:11534', J(env));
  t.ok('while it runs: what is loaded and how much of the card it uses, with Let go now', /qwen3\.5:4b loaded, using 3\.3 GB of 12 GB/.test(s) && /Let go now/.test(s), s.slice(-700));
  await press('Let go now'); s = await waitTab(/Nothing loaded/);
  t.ok('Let go now unloads the model from the graphics card', /Nothing loaded/.test(s));

  // ----- Other model…: by name (a bad name is refused), and from a file -----
  await press('Other model…'); await ui.waitDlg('Other model'); await ui.press('By name…');
  await ui.waitDlg('library'); await p.ev(`$('#dlg input').value = 'kit-extra:1', 1`); await ui.press('Download');
  s = await waitTab(/kit-extra:1/);
  t.ok('Other model by name: it downloads and joins the shelf as Your own, marked by fit', /Your own/.test(await card('kit-extra:1')) && /Fits your graphics card/.test(await card('kit-extra:1')), await card('kit-extra:1'));
  const gguf = path.join(kit, 'My Model Q4.gguf'); fs.writeFileSync(gguf, 'stand-in model');
  await t.main.ev(`__kit.picks.push(${J(gguf)}); 1`);
  await press('Other model…'); await ui.waitDlg('Other model'); await ui.press('From file…');
  t.ok('From a file: it suggests a name from the file', await ui.waitDlg('Bring in a model file') && (await p.ev(`$('#dlg input').value`)) === 'my-model-q4', await p.ev(`$('#dlg input') ? $('#dlg input').value : ''`));
  await ui.press('Bring it in');
  s = await waitTab(/my-model-q4/);
  t.ok('the model file is brought in through Ollama\'s own create', /Your own/.test(await card('my-model-q4')), s.slice(-500));
  // a misspelt name: "Model not found", said in the app's own problem message (a regression test: it seemed to be ignored)
  const toasts = () => p.ev(`[...document.querySelectorAll('.ptoast')].map((x) => x.textContent).join(' || ')`);
  const askName = async (name) => { await press('Other model…'); await ui.waitDlg('Other model'); await ui.press('By name…'); await ui.waitDlg('library'); await p.ev(`$('#dlg input').value = ${J(name)}, 1`); await ui.press('Download'); };
  await askName('qwen3.5:nope');
  let tt = ''; for (let i = 0; i < 30 && !/Model not found/.test(tt); i++) { await t.sleep(200); tt = await toasts(); }
  t.ok('a name its library does not have: "Model not found", with the name and where to check the spelling', /Model not found/.test(tt) && /qwen3\.5:nope/.test(tt) && /ollama\.com\/library/.test(tt), tt.slice(0, 400));
  await p.ev(`document.querySelectorAll('.ptoast').forEach((x) => x.remove()), 1`);
  await askName('no such model');
  tt = ''; for (let i = 0; i < 30 && !/Model not found/.test(tt); i++) { await t.sleep(200); tt = await toasts(); }
  t.ok('a name with spaces: "Model not found", saying what names look like', /Model not found/.test(tt) && /look like qwen3\.5:4b/.test(tt), tt.slice(0, 400));

  // ----- Remove -----
  await cardPress('kit-extra:1', 'Remove'); await ui.waitDlg('Remove kit-extra:1'); await ui.press('Remove');
  for (let i = 0; i < 30 && await card('kit-extra:1'); i++) await t.sleep(200);
  t.ok('Remove asks, then the model is gone from the shelf', !(await card('kit-extra:1')));
  await ui.closeAll();

  // ----- stage 2: a local agent. New session offers "Brain: On this PC" for OpenCode and Codex; the engine starts with room
  // for an agent (64K on a 12 GB card); Codex gets its local options on its start line, OpenCode the model in its settings -----
  await p.ev(`openChooser('opencode'); true`); await ui.waitDlg('New session');
  const localBtn = `[...document.querySelectorAll('#dlg .cbrain button')].find((b) => b.textContent === 'On this PC')`;
  for (let i = 0; i < 30 && !(await p.ev(`!!(${localBtn}) && !(${localBtn}).disabled`)); i++) await t.sleep(200);
  let br = await p.ev(`$('#dlg .cbrain').innerText`);
  t.ok('New session: OpenCode gets "Brain: On this PC · Online", Online naming its own free models', /Brain/.test(br) && /On this PC/.test(br) && /Online/.test(br) && /OpenCode's free models/.test(br), br);
  await p.ev(`(${localBtn}).click(), 1`); br = await p.ev(`$('#dlg .cbrain').innerText`);
  t.ok('picking On this PC names the model and says what it means', /Qwen 3\.5 4B · free and private/.test(br) && /no account and no limits/.test(br), br);
  await ui.closeAll(); await p.ev(`openChooser('claude'); true`); await ui.waitDlg('New session'); await t.sleep(600);
  t.ok('Claude Code gets the choice too, beside Anthropic\'s models', /On this PC/.test(await p.ev(`$('#dlg .cbrain').innerText`)) && /Anthropic's models/.test(await p.ev(`$('#dlg .cbrain').innerText`)));
  await ui.closeAll(); await p.ev(`openChooser('antigravity'); true`); await ui.waitDlg('New session'); await t.sleep(600);
  t.ok('Antigravity, which has no documented way to use a local model, gets no Brain choice', await p.ev(`!$('#dlg .cbrain') || $('#dlg .cbrain').style.display === 'none'`));
  await ui.closeAll();
  const onPC = await p.ev(`localPrepare()`);
  const env2 = JSON.parse(fs.readFileSync(path.join(t.RUN, 'engine-env.json'), 'utf8'));
  t.ok('starting a local agent starts the engine with room for an agent (64K on a 12 GB card) and gives the model, its address and that room', onPC.model === 'qwen3.5:4b' && onPC.host === '127.0.0.1:11534' && onPC.context === 65536 && env2.OLLAMA_CONTEXT_LENGTH === '65536', J({ onPC, env2 }));
  const codexLine = await p.ev(`(() => { const a = AGENTS.find((x) => x.id === 'codex'); return agentCommand(a, pickLevel('codex', 'auto'), { local: ${J(onPC)} }); })()`);
  t.ok('Codex on this PC: its local options come after its trust level\'s, with the model', /-c check_for_update_on_startup=false --oss --local-provider ollama -m qwen3\.5:4b$/.test(codexLine), codexLine);
  t.ok('a model name that is not a plain name is never put on a start line', !/--oss/.test(await p.ev(`agentCommand(AGENTS.find((x) => x.id === 'codex'), 'auto', { local: { model: 'x & del *' } })`)));
  // what OpenCode and Claude Code get in their settings, through stand-ins that write it down
  const bin = path.join(t.RUN, 'fakebin-local'); fs.mkdirSync(bin, { recursive: true });
  const standIn = async (aid, vars) => {
    const f = path.join(bin, aid + '.cmd'), out = path.join(bin, aid + '.out'); fs.rmSync(out, { force: true });
    fs.writeFileSync(f, ['@echo off', `> "%~dp0${aid}.out" echo ARGS=%*`, ...vars.map((v) => `>> "%~dp0${aid}.out" echo ${v}=%${v}%`), ''].join('\r\n'));
    const line = await p.ev(`agentCommand(AGENTS.find((x) => x.id === ${J(aid)}), 'auto', { local: ${J(onPC)} })`);
    const r = await p.ev(`window.api.ptyCreate(${J({ cols: 100, rows: 30, command: `"${f}"` + line.slice(line.indexOf(' ')), agentId: aid, trust: 'auto', local: onPC })})`);
    let s2 = ''; for (let i = 0; i < 40 && !/ARGS/.test(s2); i++) { await t.sleep(200); try { s2 = fs.readFileSync(out, 'utf8'); } catch { /* not yet */ } }
    await p.ev(`window.api.ptyKill(${r.id}); true`); return s2;
  };
  const ocOut = await standIn('opencode', ['OPENCODE_CONFIG_CONTENT']);
  t.ok('OpenCode on this PC: its settings name the model as ollama/<name>', /"model":"ollama\/qwen3\.5:4b"/.test(ocOut), ocOut.slice(0, 300));
  const ccOut = await standIn('claude', ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CODE_MAX_CONTEXT_TOKENS']);
  t.ok('Claude Code on this PC: --model, the engine\'s address, its working memory, and its helper jobs on the same model', /--model qwen3\.5:4b/.test(ccOut) && /ANTHROPIC_BASE_URL=http:\/\/127\.0\.0\.1:11534/.test(ccOut) && /ANTHROPIC_AUTH_TOKEN=ollama/.test(ccOut) && /ANTHROPIC_DEFAULT_HAIKU_MODEL=qwen3\.5:4b/.test(ccOut) && /CLAUDE_CODE_SUBAGENT_MODEL=qwen3\.5:4b/.test(ccOut) && /CLAUDE_CODE_MAX_CONTEXT_TOKENS=65536/.test(ccOut), ccOut.slice(0, 500));
  const plainCc = await p.ev(`agentCommand(AGENTS.find((x) => x.id === 'claude'), 'auto', {})`);
  t.ok('Claude Code started as usual gets none of it', !/--model/.test(plainCc), plainCc);

  // ----- with the engine stopped (after a restart, say), the downloaded models are still found, from the files Ollama keeps
  // per model, so "On this PC" stays available (a regression test) -----
  await p.ev(`window.api.pluginScreenCall('local-ai', 'stop', null, 'kit').then(() => 1)`);
  for (let i = 0; i < 20 && await answers(); i++) await t.sleep(250);
  const off = await p.ev(`LOCAL.provider.status()`);
  t.ok('the engine stopped, the downloaded main model is still found and offered', !(await answers()) && off.ready === true && off.model === 'qwen3.5:4b', J(off));
  // a local tab: "(local)" beside its name, never in it, so your own name stays whole (the maintainer)
  await p.ev(`(() => { agentState.sessions.push({ id: 987602, key: 'kitlocal', title: 'Doughnut UVs', agentId: 'opencode', asleep: true, exited: false, local: { model: 'qwen3.5:4b', host: '127.0.0.1:11534', context: 65536 } }); renderDrawer(); return 1; })()`); await t.sleep(300);
  const tabText = await p.ev(`(() => { const x = [...document.querySelectorAll('.atab')].find((b) => b.textContent.includes('Doughnut UVs')); return x ? x.textContent + ' | ' + ((x.querySelector('[title*="Doughnut UVs"]') || {}).title || '') : ''; })()`);
  t.ok('a tab on this PC shows "(local)" beside the name you gave it, and its tip names the model', /Doughnut UVs\(local\)/.test(tabText) && /on this PC: qwen3\.5:4b/.test(tabText), tabText);
  await p.ev(`(() => { agentState.sessions = agentState.sessions.filter((x) => x.key !== 'kitlocal'); renderDrawer(); return 1; })()`);
  await p.ev(`localPrepare().then(() => 1)`);   // started again for the last checks

  // ----- stage 3: the first start's local agent -----
  const W = `process.mainModule.require(${J(path.resolve('main/workspace.js'))})`;
  const offer = await t.main.ev(`${W}.localOffer()`);
  t.ok('the first start offers OpenCode on this PC on a 12 GB card, with the biggest main model that fits it and everything it downloads', offer && offer.gpu === 'Kit Graphics 12 GB' && offer.model === 'gemma4:12b' && offer.title === 'Gemma 4 12B' && offer.bytes === 8021618699 + 1618244995 && offer.engineFound === false, J(offer));
  // the app mirrors the add-on (not part of the app): its list's sizes, its fit rule, its hardware check and its engine's size
  const list = JSON.parse(fs.readFileSync(path.join(t.APP, 'addons', 'local-ai', 'models.json'), 'utf8')).models, bgJs = fs.readFileSync(path.join(t.APP, 'addons', 'local-ai', 'background.js'), 'utf8'), wsJs = fs.readFileSync(path.resolve('main/workspace.js'), 'utf8');
  const picks = await t.main.ev(`${W}.LOCAL_PICKS`), engBytes = await t.main.ev(`${W}.OLLAMA_BYTES`);
  const hwLine = (s) => (s.match(/\$g = @\(Get-ChildItem[^\r\n]*/) || [''])[0];   // either line ending (git may give the files either)
  t.ok('the first start\'s model picks, fit rule, card check and engine size match the Local AI add-on\'s', picks.every(([n, , b]) => list.some((m) => m.name === n && m.bytes === b && m.use === 'helper')) && bgJs.includes(`size: ${engBytes},`) && bgJs.includes('need = bytes * 1.15 + 0.8e9') && wsJs.includes('bytes * 1.15 + 0.8e9') && hwLine(bgJs) && hwLine(bgJs) === hwLine(wsJs), J({ picks, engBytes }));
  const sf = path.join(t.RUN, 'kit-first-local.json'); fs.writeFileSync(sf, '{}');
  await t.main.ev(`${W}.applyFirstPrefs({ installAfter: ['opencode', 'local-ai'], localModel: 'gemma4:12b' }, ${J(sf)})`);
  const fs1 = JSON.parse(fs.readFileSync(sf, 'utf8')); fs.writeFileSync(sf, '{}');
  await t.main.ev(`${W}.applyFirstPrefs({ installAfter: ['local-ai'], localModel: 'x & del *' }, ${J(sf)})`);
  const fs2 = JSON.parse(fs.readFileSync(sf, 'utf8'));
  t.ok('its answer is saved for when the app opens: OpenCode first, then Local AI and the model; a model name that is not a plain name is dropped', J(fs1.firstInstall) === J(['opencode', 'local-ai']) && fs1.firstLocalModel === 'gemma4:12b' && !('firstLocalModel' in fs2), J([fs1, fs2]));
  // once the app opens (the add-on is already here): it gets the model, makes it the one in use, and New session starts OpenCode on this PC
  const brainWas = await p.ev(`JSON.stringify(state.settings.agentBrain || null)`);
  await p.ev(`($('#setdlg').open && $('#setdlg').close(), 1)`);
  await p.ev(`(state.settings.firstLocalModel = 'qwen3.5:9b', firstLocal(state.settings.firstLocalModel)).then(() => 1)`);
  const after = await p.ev(`LOCAL.provider.status().then((s) => ({ s, brain: (state.settings.agentBrain || {}).opencode, left: 'firstLocalModel' in state.settings, settings: $('#setdlg').open, dlg: $('#dlg').open }))`);
  await p.ev(`openSettings('p-local-ai-local-ai')`); await waitTab(/Qwen 3\.5 9B/);
  t.ok('then Local AI downloads the picked model in the background (no pop-up, Settings stays shut: the maintainer\'s test), it is the one in use, and New session\'s Brain for OpenCode is On this PC', after.s.ready && after.s.model === 'qwen3.5:9b' && after.brain === 'local' && !after.left && !after.settings && !after.dlg && /Downloaded/.test(await card('Qwen 3.5 9B')), J(after));
  const fallback = await p.ev(`LOCAL.provider.setUp({ model: 'not-on-the-list:1' })`);
  t.ok('a model it does not know: the biggest main model that fits this card instead', fallback.model === 'gemma4:12b', J(fallback));
  await p.ev(`(state.settings.agentBrain = ${brainWas}, persistSettings(), $('#setdlg').close(), 1)`);
  // chosen in the first start: fetched from the official list and approved before the app opens, so no review pop-up (a regression test)
  const fsRoot = path.join(t.RUN, 'first-start-local', 'Doughnut Workspace'); fs.rmSync(path.dirname(fsRoot), { recursive: true, force: true }); fs.mkdirSync(fsRoot, { recursive: true });
  const azip = path.join(kit, 'local-ai.zip'); execFileSync(TAR, ['-a', '-c', '-f', azip, '-C', path.join(t.APP, 'addons'), 'local-ai']);
  const aver = JSON.parse(fs.readFileSync(path.join(t.APP, 'addons', 'local-ai', 'plugin.json'), 'utf8')).version;
  await t.main.ev(`(globalThis.__kit.officialAddons = ${J({ addons: [{ id: 'local-ai', name: 'Local AI', version: aver, url: pathToFileURL(azip).href, sha256: crypto.createHash('sha256').update(fs.readFileSync(azip)).digest('hex'), size: fs.statSync(azip).size }] })}, 1)`);
  const got = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/addon-get.js'))}).firstStartAddon('local-ai', ${J(fsRoot)})`);
  const placed = path.join(path.dirname(fsRoot), 'Doughnut Add-ons', 'local-ai');
  const rec = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/plugins.js'))}).loadApproved()['local-ai']`), hashNow = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/plugins.js'))}).addonHash(${J(placed)})`);
  t.ok('the first start fetches Local AI next to the new workspace, checked by its fingerprint, and approves it, so the app opens with it ready', got.ok && fs.existsSync(path.join(placed, 'plugin.json')) && rec && rec.hash === hashNow && rec.version === aver && fs.existsSync(path.join(path.dirname(fsRoot), 'Doughnut Add-ons', '.approved-copies', 'local-ai', 'plugin.json')), J({ got, rec }));
  await t.main.ev(`(globalThis.__kit.officialAddons = { addons: [{ id: 'local-ai', name: 'Local AI', version: '9', url: 'file:///nowhere/x.zip', sha256: '${'b'.repeat(64)}', size: 10 }] }, 1)`);
  const gone = await t.main.ev(`process.mainModule.require(${J(path.resolve('main/addon-get.js'))}).firstStartAddon('local-ai', ${J(path.join(t.RUN, 'first-start-local', 'Other'))})`);
  t.ok('when it cannot be fetched, the first start carries on and says why (the app then tells you once it opens)', !!gone.error && !gone.ok, J(gone));
  await t.main.ev(`(delete globalThis.__kit.officialAddons, 1)`);

  // ----- stage 4: Describe a picture into its notes -----
  const dpid = 'sample-project', dassets = path.join(t.ROOT, 'Project files', dpid, 'assets'); fs.mkdirSync(dassets, { recursive: true });
  const png = path.join(dassets, 'kit-picture.png'); fs.writeFileSync(png, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]));
  const gif = path.join(dassets, 'kit-moving.gif'); fs.writeFileSync(gif, 'GIF89a stand-in');
  t.ok('pictures get Describe in their menus; sound files do not', await p.ev(`fileActionsFor(${J(dpid)}, 'kit-picture.png').some((x) => x[0] === 'Describe') && !fileActionsFor(${J(dpid)}, 'kit.wav').some((x) => x[0] === 'Describe')`));
  // a long wait shows a moving bar, what it does and the seconds so far in the status bar (a regression test), gone once done
  const busy = await p.ev(`(async () => { const done = statusBusy('Describing kit'); await new Promise((r) => setTimeout(r, 1200)); const on = { shown: !$('#busy').hidden, text: $('#busy').innerText, bar: !!$('#busy .bbar i') }; done(); return { ...on, after: $('#busy').hidden }; })()`);
  t.ok('a long job shows a moving bar, what it is doing and the seconds so far in the status bar, and it goes when done', busy.shown && busy.bar && /Describing kit\s*· 1 s/.test(busy.text) && busy.after, J(busy));
  const sawBusy = p.ev(`new Promise((r) => { const o = new MutationObserver(() => { if (!$('#busy').hidden && /Describing kit-picture/.test($('#busy').innerText)) { o.disconnect(); r(true); } }); o.observe($('#busy'), { attributes: true, childList: true, subtree: true, characterData: true }); setTimeout(() => { o.disconnect(); r(false); }, 8000); })`);
  const describeNow = async (file, re) => { await p.ev(`fileActionsFor(${J(dpid)}, ${J(file)}).find((x) => x[0] === 'Describe')[1]()`); let s = ''; for (let i = 0; i < 40 && !re.test(s); i++) { await t.sleep(250); s = await p.ev(`document.body.innerText`); } return s; };
  await describeNow('kit-picture.png', /Description written/);
  let dnotes = ''; for (let i = 0; i < 20 && !/## Description/.test(dnotes); i++) { await t.sleep(200); try { dnotes = fs.readFileSync(png + '.md', 'utf8'); } catch { /* not yet */ } }
  const gen = JSON.parse(fs.readFileSync(path.join(t.RUN, 'generate.json'), 'utf8'));
  t.ok('Describe writes what the model sees into the picture\'s notes, saying which model, and that nothing left the PC', /^# kit-picture\.png/.test(dnotes) && /## Description\n\nMade by Local AI \(Gemma 4 12B\) on .* · on this PC, nothing sent anywhere/.test(dnotes) && /pink doughnut/.test(dnotes), dnotes);
  t.ok('while it describes, the status bar shows the moving bar, and it goes when the description is written', (await sawBusy) && await p.ev(`$('#busy').hidden`));
  t.ok('it sends the picture once, as Ollama documents it, with no thinking and a short answer asked for', gen.images.length === 1 && gen.images[0] > 0 && gen.think === false && gen.stream === false && gen.options.num_predict === 400 && /cannot see it/.test(gen.prompt) && gen.model === 'gemma4:12b', J(gen));
  fs.writeFileSync(png + '.md', dnotes.replace('## Description', 'Kept line.\n\n## Description'));
  await p.ev(`fileActionsFor(${J(dpid)}, 'kit-picture.png').find((x) => x[0] === 'Describe')[1]()`);
  t.ok('a second Describe asks before replacing the description', await ui.waitDlg('Replace its description?'));
  await ui.press('Replace'); let dagain = ''; for (let i = 0; i < 40; i++) { await t.sleep(250); dagain = fs.readFileSync(png + '.md', 'utf8'); if (/Kept line\./.test(dagain) && (dagain.match(/## Description/g) || []).length === 1 && dagain !== dnotes.replace('## Description', 'Kept line.\n\n## Description')) break; }
  t.ok('and the new one takes its place, the rest of the notes kept', (dagain.match(/## Description/g) || []).length === 1 && dagain.includes('Kept line.'), dagain);
  const notPic = await describeNow('kit-moving.gif', /could not be described/);
  t.ok('a picture type the model cannot take is refused in plain words, naming the ones it can', /PNG, JPEG and WebP/.test(notPic) && !fs.existsSync(gif + '.md'), notPic.slice(-300));
  const blind = await p.ev(`window.api.pluginScreenCall('local-ai', 'describe', { path: ${J(png)}, model: 'kit-extra:1' }, 'kit').then((r) => (r && r.error) || 'described', (e) => e.message)`);   // a call's failure comes back as { error }
  t.ok('a model that cannot see pictures is refused before anything is sent, saying what to pick', /cannot see pictures/.test(blind) && /Text and pictures/.test(blind), blind);

  // ----- stage 5b: search by meaning -----
  // a picture whose bytes hold the words "golden puppy" (the stand-in engine "sees" those), and a page whose words match too
  fs.writeFileSync(path.join(dassets, 'kit-pet.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(' golden puppy ')]));
  const kitPage = path.join(t.ROOT, 'Project files', dpid, 'pages', 'kit-harbour.md'); fs.writeFileSync(kitPage, '# Harbour\n\nThe harbour lantern needs repair.\n');
  await p.ev(`openSettings('p-local-ai-local-ai')`); await waitTab(/EmbeddingGemma 2/);
  t.ok('the shelf\'s search model is the smaller one that sees pictures (440m, 671 MB, checked on the maintainer\'s PC)', /671 MB · Search by meaning · text and pictures/.test(await card('EmbeddingGemma 2')), await card('EmbeddingGemma 2'));
  await cardPress('EmbeddingGemma 2', 'Download');
  const ixArgs = J({ searchModel: 'embeddinggemma-2:440m', engine: 'own' });
  let ist = {}; for (let i = 0; i < 80 && !(ist.pieces > 0 && !ist.busy); i++) { await t.sleep(250); ist = await p.ev(`window.api.pluginScreenCall('local-ai', 'index-status', ${ixArgs}, 'kit').then((r) => r.value || {})`); }
  const ixFile = path.join(t.RUN, 'Doughnut Cache', 'local-ai', 'meaning-index.json'), ix = fs.existsSync(ixFile) ? JSON.parse(fs.readFileSync(ixFile, 'utf8')) : { pieces: {} };
  const keys = Object.keys(ix.pieces), one = ix.pieces[`picture|${dpid}|kit-pet.png`];
  t.ok('once downloaded, the index is built at once: pages split at headings, cards, notes and pictures, 256 numbers each, in Doughnut Cache', ist.pieces > 0 && one && Buffer.from(one.v, 'base64').length === 256 * 4 && keys.some((k) => k.startsWith(`page|${dpid}|kit-harbour|`)) && keys.some((k) => k.startsWith('notes|')) && ix.model === 'embeddinggemma-2:440m', J({ ist, n: keys.length, sample: keys.slice(0, 6) }));
  // a regression test; now centred on the same line as its buttons, with room
  await p.ev(`openSettings('p-local-ai-local-ai')`); await waitTab(/pieces · updated/);
  const idxLook = await p.ev(`(() => { const s = document.querySelector('#setdlg .pk-idx'), b = s && s.parentElement.querySelector('button'); if (!s || !b) return null; const a = s.getBoundingClientRect(), c = b.getBoundingClientRect(); return { mid: Math.abs((a.top + a.bottom) / 2 - (c.top + c.bottom) / 2), gap: c.left - a.right, text: s.textContent }; })()`);
  t.ok('the Search index line sits centred with its buttons, with room before Update now (the maintainer\'s test)', idxLook && idxLook.mid <= 2 && idxLook.gap >= 10 && /pieces · updated/.test(idxLook.text), J(idxLook));
  const again = await p.ev(`window.api.pluginScreenCall('local-ai', 'index', ${ixArgs}, 'kit').then((r) => r.value || r)`);
  t.ok('updating again with nothing changed redoes nothing', again.added === 0, J(again));
  fs.appendFileSync(kitPage, '\nAlso the jetty.\n');
  const after1 = await p.ev(`window.api.pluginScreenCall('local-ai', 'index', ${ixArgs}, 'kit').then((r) => r.value || r)`);
  t.ok('a changed page: only its changed piece is redone', after1.added === 1, J(after1));
  await p.ev(`$('#setdlg').close(), 1`);
  // Jump to: Meaning after the words, never repeating them, with the All · Words · Meaning filter
  const jump = async (text) => {
    await p.ev(`goHome().then(() => openJump())`); await t.sleep(300);
    await p.ev(`(() => { const q = document.querySelector('#dlg.jump input'); q.value = ${J(text)}; q.dispatchEvent(new Event('input')); return 1; })()`);
    let s = ''; for (let i = 0; i < 40; i++) { await t.sleep(200); s = await p.ev(`document.querySelector('#dlg.jump .jlist').innerText`); if (!/Searching by meaning|Looking inside/.test(s) && (/Meaning ·|Nothing/.test(s) || i > 15)) break; }
    return { list: s, filter: await p.ev(`!document.querySelector('#dlg.jump .jfilter').hidden`) };
  };
  const pet = await jump('golden puppy');
  t.ok('a typed search finds a picture by what it shows, under Meaning, with the filter shown', /Meaning · about the same idea, in other words/.test(pet.list) && /kit-pet\.png/.test(pet.list) && /Picture/.test(pet.list) && pet.filter, J(pet));
  const harb = await jump('harbour lantern');
  t.ok('something found by its words is not listed again under Meaning', /Inside pages, cards and notes/.test(harb.list) && (harb.list.match(/Harbour/g) || []).length === 1, harb.list);
  await p.ev(`[...document.querySelectorAll('#dlg.jump .jfilter button')].find((b) => b.textContent === 'Meaning').click()`); await t.sleep(200);
  const onlyMeaning = await p.ev(`document.querySelector('#dlg.jump .jlist').innerText`);
  t.ok('the Meaning filter shows only meaning results (here: none, since the page was found by its words), and says so', /Nothing close enough to "harbour lantern" by meaning/.test(onlyMeaning) && !/Inside pages/.test(onlyMeaning), onlyMeaning);
  await p.ev(`$('#dlg').close(), 1`);
  // the agents' side
  const ag = t.agent();
  try {
    const tools = await ag.tools();
    const r = await ag.call('find_by_meaning', { text: 'golden puppy' });
    t.ok('agents get find_by_meaning, which finds the picture by what it shows', tools.includes('find_by_meaning') && !r.error && /the picture kit-pet\.png/.test(r.text), (r.text || r.error || '').slice(0, 300));
  } finally { ag.end(); }
  fs.rmSync(kitPage, { force: true }); fs.rmSync(path.join(dassets, 'kit-pet.png'), { force: true });

  // ----- switched off: the engine the app started stops with it -----
  t.ok('the engine answers while Local AI is on', await answers());
  await p.ev(`setPluginOn('local-ai', false)`);
  let up = true; for (let i = 0; i < 40 && up; i++) { await t.sleep(250); up = await answers(); }
  t.ok('switching Local AI off stops the engine it started', !up);
  await p.ev(`setPluginOn('local-ai', true)`); await t.sleep(1500);
};
