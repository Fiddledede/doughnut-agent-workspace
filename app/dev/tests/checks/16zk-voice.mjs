// Voice and Get add-ons (feature area). Get add-ons downloads an official add-on from a stand-in list (a file: address),
// refuses one whose fingerprint does not match, and hands a good one to the usual review pop-up. Then Voice itself, with
// stand-ins for its downloads and its speech program (fixture/voice-engine.cjs): Settings > Voice, downloading a model,
// writing down a recording, the microphone permission, transcribing a sound file into its notes, and switching it off.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
export const title = 'Voice and Get add-ons';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui, main } = t, J = JSON.stringify, TAR = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const kit = path.join(t.RUN, 'voice-kit'); fs.rmSync(kit, { recursive: true, force: true }); fs.mkdirSync(kit, { recursive: true });
  // stand-in downloads for Voice: the engine and a model, as .tar.bz2 archives of dummy files, named as the real ones are
  const pack = (name, files) => { const d = path.join(kit, name); fs.mkdirSync(path.join(d, 'bin'), { recursive: true }); for (const f of files) fs.writeFileSync(path.join(d, f.includes('.exe') || f.includes('.dll') ? 'bin' : '', f), 'stand-in ' + f); const a = path.join(kit, name + '.tar.bz2'); execFileSync(TAR, ['-c', '-j', '-f', a, '-C', kit, name]); return { url: pathToFileURL(a).href, sha256: sha(a), size: fs.statSync(a).size }; };
  const sources = { engine: pack('engine', ['sherpa-onnx-offline.exe', 'onnxruntime.dll', 'onnxruntime_providers_shared.dll']), models: { moonshine: pack('moonshine', ['encoder_model.ort', 'decoder_model_merged.ort', 'tokens.txt', 'LICENSE']) } };
  fs.writeFileSync(path.join(t.RUN, 'voice-sources.json'), J(sources));
  // the add-on itself, packed as dev/pack-addon.mjs packs it, offered by a stand-in official list
  const zip = path.join(kit, 'voice.zip'); execFileSync(TAR, ['-a', '-c', '-f', zip, '-C', path.join(t.APP, 'addons'), 'voice']);
  const entry = { id: 'voice', name: 'Voice', icon: 'mic', tags: ['Free', 'Offline'], description: 'Talk to agents.', sizeNote: 'Later, in Settings > Voice: its speech program and a model.', version: JSON.parse(fs.readFileSync(path.join(t.APP, 'addons', 'voice', 'plugin.json'), 'utf8')).version, tier: 'power', url: pathToFileURL(zip).href, sha256: sha(zip), size: fs.statSync(zip).size };
  const setList = (addons) => main.ev(`(globalThis.__kit.officialAddons = ${J({ addons, coming: [{ name: 'Local AI', icon: 'cpu', note: 'Later.' }] })}, 1)`);
  await setList([entry, { ...entry, id: 'bad-print', name: 'Bad print', sha256: 'a'.repeat(64) }]);

  // ----- Get add-ons -----
  await p.ev(`openSettings('addons')`); await t.sleep(900);
  const list = await p.ev(`document.querySelector('#setdlg .getlist') ? document.querySelector('#setdlg .getlist').innerText : ''`);
  t.ok('Settings > Add-ons lists the official add-ons, with Install… and what is coming', /Voice/.test(list) && /Install…/.test(list) && /Local AI/.test(list) && /Test list/.test(list), list.slice(0, 300));
  const bad = await p.ev(`window.api.addonGet('bad-print')`);
  t.ok('a download whose fingerprint does not match is thrown away, and nothing is installed', /fingerprint did not match/.test(bad.error || '') && !fs.existsSync(path.join(t.ADDONS, 'bad-print')), J(bad));
  t.ok('an add-on not on the official list cannot be fetched', /not on the list/.test((await p.ev(`window.api.addonGet('nope')`)).error || ''));
  const tile = await p.ev(`(() => { const x = [...document.querySelectorAll('#setdlg .getitem')].find((y) => y.innerText.includes('Voice')); return x.innerText + ' | tip: ' + x.querySelector('.sinfo').dataset.tip; })()`);
  t.ok('its tile shows its size, and the "i" says what comes later and that it is checked (no question first: the maintainer, step 14)', /<1 MB/.test(tile) && /fingerprint/.test(tile) && /Settings > Voice/.test(tile), tile);
  await p.ev(`[...document.querySelectorAll('#setdlg .getitem')].find((x) => x.innerText.includes('Voice')).querySelector('button.primary').click()`);
  t.ok('then the usual review pop-up, saying it came from Get add-ons with a matching fingerprint', await ui.waitDlg('A new add-on wants to be installed: Voice', 10000) && /Get add-ons/.test(await ui.dlg()) && /Power add-on/.test(await ui.dlg()), (await ui.dlg()).slice(0, 400));
  t.ok('and it waits in the add-ons folder, not running', fs.existsSync(path.join(t.ADDONS, 'voice', 'plugin.json')) && !(await p.ev(`plugins.has('voice') && plugins.get('voice').running`)));
  await ui.press('Install'); await t.sleep(2500);
  t.ok('Install: Voice runs, with its Settings tab, microphone button, reply speaker and Transcribe', await p.ev(`plugins.get('voice').running && setTabs().some((x) => x[0] === 'p-voice-voice') && MSG_CONTROLS.some((c) => c.key === 'voice.mic') && REPLY_ACTIONS.some((r) => r.pid === 'voice') && FILE_ACTIONS.some((a) => a.id === 'transcribe')`));
  await ui.closeAll();
  await p.ev(`openSettings('addons')`); await t.sleep(900);
  const voiceMove = await p.ev(`(() => {
    const inGet = [...document.querySelectorAll('#setdlg .getlist .getitem')].some((x) => x.innerText.includes('Voice'));
    const row = [...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === 'Voice');
    const group = row?.closest('.scard')?.previousElementSibling?.textContent.trim();
    return { ok: !inGet && !!row && (group || '').startsWith('Cards and tools'), inGet, row: row?.innerText, group, names: [...document.querySelectorAll('#setdlg .srow .sname')].map((x) => x.textContent) };
  })()`);
  t.ok('an installed official add-on leaves Get add-ons and appears in its Add-ons category', voiceMove.ok, JSON.stringify(voiceMove));

  // ----- the microphone permission: only while Voice (an approved add-on asking for it) is on, and sound only -----
  const mic = (types) => main.ev(`process.mainModule.require('./main/window').micAllowed({ mediaTypes: ${J(types)} })`);
  t.ok('the microphone is allowed for sound while Voice is on, never the camera', (await mic(['audio'])) === true && (await mic(['audio', 'video'])) === false && (await mic(['video'])) === false);

  // ----- Settings > Voice: download a model (stand-ins), with the speech program -----
  await p.ev(`openSettings('p-voice-voice')`); await t.sleep(1500);
  const tab = await p.ev(`$('#setdlg .setmain').innerText`);
  t.ok('Settings > Voice: three models, Moonshine picked, Download with the speech program\'s size', /Moonshine base/.test(tab) && /Parakeet v3/.test(tab) && /Whisper small/.test(tab) && /Download Moonshine base \(106 MB \+ the speech program/.test(tab) && /Send what I say straight away/.test(tab), tab.slice(0, 600));
  await p.ev(`[...document.querySelectorAll('#setdlg .vc-act button')].find((b) => b.textContent.startsWith('Download')).click()`);
  let ready = ''; for (let i = 0; i < 40 && !/Ready ·/.test(ready); i++) { await t.sleep(250); ready = await p.ev(`$('#setdlg .vc-act') ? $('#setdlg .vc-act').innerText : ''`); }
  const tools = path.join(t.RUN, 'Doughnut Tools', 'voice');
  t.ok('Download: the speech program and the model land in Doughnut Tools\\voice, only the files needed', /Ready ·/.test(ready) && fs.existsSync(path.join(tools, 'engine', 'sherpa-onnx-offline.exe')) && fs.existsSync(path.join(tools, 'models', 'moonshine', 'encoder_model.ort')) && fs.existsSync(path.join(tools, 'models', 'moonshine', 'LICENSE')) && !fs.existsSync(path.join(tools, 'engine', 'bin')), ready);
  t.ok('and the download folder is tidied away', !fs.readdirSync(path.join(t.RUN, 'Doughnut Cache', 'voice', 'downloads')).length);
  // the switch that sends straight away asks first; Cancel leaves it off
  await p.ev(`[...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === 'Send what I say straight away').querySelector('.stoggle').click()`);
  t.ok('"Send what I say straight away" warns before it goes on; Cancel leaves it off', await ui.waitDlg('misheard') && (await ui.press('Cancel'), true) && !(await p.ev(`[...document.querySelectorAll('#setdlg .srow')].find((x) => x.querySelector('.sname')?.textContent === 'Send what I say straight away').querySelector('.stoggle').checked`)));
  await ui.closeAll();

  // ----- writing down a recording: two seconds of sound and a second of quiet, as 16 kHz PCM -----
  const pcm = Buffer.alloc(16000 * 2 * 3); for (let i = 0; i < 32000; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 8) * 9000), i * 2);
  const said = await p.ev(`plugins.get('voice') && window.api.pluginScreenCall('voice', 'transcribe-clip', { pcm: ${J(pcm.toString('base64'))}, model: 'moonshine' }, 'kit')`);
  const log = fs.readFileSync(path.join(t.RUN, 'voice-engine.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const args = log[log.length - 1];
  t.ok('a recording is written down by the speech program, its quiet end left out', said && /stand-in heard 2\.\d seconds/.test(said.value || ''), J(said));
  t.ok('the speech program is told the Moonshine files', args.some((a) => /^--moonshine-encoder=.*encoder_model\.ort$/.test(a)) && args.some((a) => /^--moonshine-merged-decoder=.*decoder_model_merged\.ort$/.test(a)) && args.some((a) => /^--tokens=.*tokens\.txt$/.test(a)), J(args));
  // the message box: words land in the box (never sent while sending is off)
  const box = await p.ev(`(() => { const s = { id: 987654, agentId: 'claude' }; const b = convBox(s); document.body.append(b); const ctl = b.querySelector('[data-ctl="voice.mic"]'); return !!ctl && ctl.getAttribute('aria-label'); })()`);
  t.ok('the message box has a hold-to-talk button beside Send', box === 'Hold to talk', box);
  await p.ev(`(() => { const e = CONV.by.get(987654); e.box.remove(); CONV.by.delete(987654); return 1; })()`);
  // "a new reply": a new tab's very first reply counts (a regression test: Codex's first reply), a reply from before the tab was watched never does
  const told = await p.ev(`(() => { const got = []; REPLY_NEW.push({ pid: 'kit', fn: (r) => got.push(r.text) }); const s = { id: 987656, agentId: 'codex', conv: 'kitc' }, e = convEntry(987656);
    e.items = [{ kind: 'user', n: 0, text: 'hi', at: Date.now() }, { kind: 'agent', n: 1, text: 'first reply', at: Date.now() + 5 }]; convNewReply(s, e); convNewReply(s, e);
    const o = convEntry(987657); o.watchedFrom = Date.now(); o.items = [{ kind: 'agent', n: 1, text: 'old reply', at: Date.now() - 60000 }]; convNewReply({ id: 987657, agentId: 'codex', conv: 'kito' }, o);
    REPLY_NEW.splice(REPLY_NEW.findIndex((x) => x.pid === 'kit'), 1); CONV.by.delete(987656); CONV.by.delete(987657); return got; })()`);
  t.ok('a new tab\'s first reply is read aloud once; an old reply never is', J(told) === J(['first reply']), J(told));
  // a regression test)
  const spkState = await p.ev(`(async () => { const r = REPLY_ACTIONS.find((x) => x.pid === 'voice'), mk = () => { const b = r.make(Object.freeze({ text: '.', agent: 'Kit' })); document.body.append(b); return b; };
    const a = mk(); a.click(); await new Promise((res) => setTimeout(res, 50)); const b = mk();
    const during = [a.getAttribute('aria-pressed'), b.getAttribute('aria-pressed'), b.title];
    b.click(); await new Promise((res) => setTimeout(res, 300)); const after = [a.getAttribute('aria-pressed'), b.getAttribute('aria-pressed'), a.title];
    a.remove(); b.remove(); return { during, after }; })()`);
  t.ok('a reply being read shows Stop on every speaker it has, even one drawn after, and pressing any of them stops it', J(spkState.during) === J(['true', 'true', 'Stop reading']) && J(spkState.after) === J(['false', 'false', 'Read aloud']), J(spkState));

  // ----- Transcribe a sound file into its notes -----
  // the kit's workspace has no FFmpeg: the real one beside the app, as 16w-file-info.mjs does (the test machine has it)
  const ff = path.join(t.APP, 'Doughnut Tools', 'ffmpeg', 'bin', 'ffmpeg.exe');
  if (fs.existsSync(ff)) {
    await main.ev(`(() => { process.mainModule.require('./main/file-info').tools.ffmpeg = () => ${J(ff)}; return 1; })()`);
    const pid = 'sample-project', assets = path.join(t.ROOT, 'Project files', pid, 'assets'); fs.mkdirSync(assets, { recursive: true });
    const wavFile = path.join(assets, 'kit-voice.wav'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    fs.writeFileSync(wavFile, Buffer.concat([h, pcm]));
    await p.ev(`fileActionsFor(${J(pid)}, 'kit-voice.wav').find((x) => x[0] === 'Transcribe')[1]()`);
    let notes = ''; for (let i = 0; i < 40 && !/## Transcript/.test(notes); i++) { await t.sleep(300); try { notes = fs.readFileSync(wavFile + '.md', 'utf8'); } catch { /* not yet */ } }
    t.ok('Transcribe writes a timed transcript into the file\'s notes', /## Transcript/.test(notes) && /Made by Voice \(Moonshine base\)/.test(notes) && /\[0:00\] stand-in heard/.test(notes), notes.slice(0, 400));
    // again: it asks before replacing, and keeps the rest of the notes
    fs.writeFileSync(wavFile + '.md', notes.replace('## Transcript', 'Kept line.\n\n## Transcript'));
    await p.ev(`fileActionsFor(${J(pid)}, 'kit-voice.wav').find((x) => x[0] === 'Transcribe')[1]()`);
    t.ok('a second Transcribe asks before replacing the transcript', await ui.waitDlg('Replace its transcript?'));
    await ui.press('Replace'); let again = ''; for (let i = 0; i < 40; i++) { await t.sleep(300); again = fs.readFileSync(wavFile + '.md', 'utf8'); if ((again.match(/## Transcript/g) || []).length === 1 && again !== notes.replace('## Transcript', 'Kept line.\n\n## Transcript')) break; }
    t.ok('and the new one takes its place, the rest of the notes kept', (again.match(/## Transcript/g) || []).length === 1 && again.includes('Kept line.'), again.slice(0, 400));
    await main.ev(`(() => { process.mainModule.require('./main/file-info').tools.ffmpeg = () => process.mainModule.require('./main/convert').findFfmpeg(); return 1; })()`);
  } else t.ok('Transcribe (skipped: no FFmpeg in this copy)', true);

  // ----- switched off: its parts go at once, and the microphone with them -----
  await p.ev(`setPluginOn('voice', false)`); await t.sleep(1200);
  t.ok('switched off: its tab, buttons and file action go at once', await p.ev(`!setTabs().some((x) => x[0] === 'p-voice-voice') && !MSG_CONTROLS.length && !REPLY_ACTIONS.length && !FILE_ACTIONS.some((a) => a.id === 'transcribe')`));
  t.ok('and the microphone is no longer allowed', (await mic(['audio'])) === false);
  await p.ev(`setPluginOn('voice', true)`); await t.sleep(1500);
  await ui.closeAll();

  // ----- the whole microphone path, with Chromium's stand-in microphone (a beep): the app's permission, recording at
  // 16 kHz, writing it down, the words landing in the box. Ctrl+Space held in the message box, as a person would.
  await t.restart(['--use-fake-device-for-media-stream']);
  const q = t.page; await t.sleep(2500);
  await q.ev(`(() => { const s = { id: 987655, agentId: 'claude' }; const b = convBox(s); b.id = 'kitbox'; document.body.append(b); b.querySelector('textarea').value = 'Before'; b.querySelector('textarea').focus(); return 1; })()`);
  await q.ev(`$('#kitbox textarea').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', ctrlKey: true, bubbles: true })), 1`);
  let line = ''; for (let i = 0; i < 20 && !/Listening/.test(line); i++) { await t.sleep(200); line = await q.ev(`$('#kitbox .cvline') ? $('#kitbox .cvline').textContent : ''`); }
  t.ok('Ctrl+Space in the message box starts listening (the microphone is allowed)', /Listening/.test(line), line);
  await t.sleep(1800);
  await q.ev(`$('#kitbox textarea').dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true })), 1`);
  let text = ''; for (let i = 0; i < 40 && !/stand-in heard/.test(text); i++) { await t.sleep(250); text = await q.ev(`$('#kitbox textarea').value`); }
  t.ok('letting go writes it down into the box, after what was there, not sent', /^Before stand-in heard \d\.\d seconds/.test(text) && !(await q.ev(`$('#kitbox .cvline').hidden === false && /Not sent/.test($('#kitbox .cvline').textContent)`)), text + ' | ' + await q.ev(`$('#kitbox .cvline').textContent`));
  await q.ev(`(() => { const e = CONV.by.get(987655); e.box.remove(); CONV.by.delete(987655); return 1; })()`);
  await t.restart();
};
