// Voice, the screen part (feature area, agreed with the maintainer 2026-11-17; mock-up [design reference removed]):
//   Settings > Voice: the speech model (three to pick from, downloaded only when you press Download), microphone, the
//     hold-to-talk key, "Send what I say straight away" (off by default, with a warning: the maintainer's one change), reading aloud.
//   The conversation view: hold the microphone button (or Ctrl+Space in the message box), speak, let go: the words land in the
//     message box to check before Send. A speaker on each reply reads it aloud (code blocks and links left out).
//   Sound and video files: "Transcribe" writes a timed transcript into the file's notes, only when asked.
// The heavy work happens in the background part (background.js), through the "screen" doorway.
doughnut.register('voice', (d) => {
  const MODELS = [
    { id: 'moonshine', name: 'Moonshine base', size: '106 MB', langs: 'English', speed: 'Fast; made for live dictation', lic: 'MIT', best: 'Fastest', credit: 'Moonshine by Useful Sensors (MIT).' },
    { id: 'parakeet', name: 'Parakeet v3', size: '465 MB', langs: '25 European languages', speed: 'Most accurate; a little slower', lic: 'CC BY 4.0', best: 'Most accurate', credit: 'Parakeet TDT 0.6B v3 by NVIDIA, CC BY 4.0, converted by the sherpa-onnx project.' },
    { id: 'whisper', name: 'Whisper small', size: '610 MB', langs: 'About 99 languages', speed: 'Slowest; widest choice of languages', lic: 'Apache-2.0', best: 'Most languages', credit: 'Whisper by OpenAI (MIT code, Apache-2.0 weights as published by sherpa-onnx).' }];
  const DEF = { model: 'moonshine', mic: '', autoSend: false, readNew: false, voice: '', rev: 0 };
  let prefs = { ...DEF }, st = null, dl = null, voices = [], mics = [];   // dl: { what, got, total, stage } while downloading
  const bg = (name, args, onProgress) => d.background.call(name, args, onProgress);
  const save = async (patch) => { prefs = { ...prefs, ...patch }; try { prefs.rev = await d.data.save(prefs); } catch { try { prefs = { ...DEF, ...((await d.data.load()) || {}) }; } catch { /* keep */ } } };
  const refresh = () => d.settings.refresh('voice');
  const mb = (n) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const modelOf = (id) => MODELS.find((m) => m.id === id) || MODELS[0];
  const loadStatus = async () => { try { st = await bg('status'); } catch { st = null; } };
  (async () => { try { prefs = { ...DEF, ...((await d.data.load()) || {}) }; } catch { /* first time */ } await loadStatus(); })();
  d.data.onChange(async () => { try { prefs = { ...DEF, ...((await d.data.load()) || {}) }; } catch { /* keep */ } });
  const ready = () => !!(st && st.engine.ready && st.models[prefs.model] && st.models[prefs.model].ready);

  // ----- downloads -----
  // One bar for the whole download, the speech program and the model together, so it never changes size or starts again
  // (a regression test). Built like the app's other progress bars (Convert to MP4, stage 10c): what it is doing and a stop
  // button, the bar, then the percentage and the time left once it has run 10 seconds.
  async function download(id) {
    if (dl) return;
    const m = modelOf(id), engine = st && !st.engine.ready ? st.engine.size : 0, model = (st && st.models[id] && st.models[id].size) || 0;
    dl = { name: m.name, total: engine + model, got: 0, stage: 'download', at: Date.now() }; refresh();
    const part = (base) => (p) => { if (!dl) return; dl.stage = p.stage; if (p.stage === 'download') dl.got = base + (p.got || 0); paintBar(); };
    try {
      if (engine) await bg('get-engine', null, part(0));
      await bg('get-model', { id }, part(engine));
      await save({ model: id });
    } catch (err) { if (err.message !== 'cancelled') problemLine = `${m.name} could not be downloaded: ${err.message}.`; }
    dl = null; await loadStatus(); refresh();
  }
  let problemLine = '';
  const paintBar = () => {
    const p = document.querySelector('.vc-prog'); if (!p || !dl) return;
    const pct = dl.total ? Math.min(100, Math.round(dl.got / dl.total * 100)) : 0, ran = Date.now() - dl.at;
    const left = pct > 0 && pct < 100 && ran > 10000 ? Math.round(ran / pct * (100 - pct) / 1000) : null;
    p.querySelector('.cplabel').textContent = dl.stage === 'unpack' ? `Unpacking ${dl.name}…` : `Downloading ${dl.name}…`;
    p.querySelector('.cpbar i').style.width = pct + '%'; p.setAttribute('aria-valuenow', String(pct));
    p.querySelector('.cpnums').replaceChildren(document.createTextNode(`${pct}% · ${mb(dl.got)} of ${mb(dl.total)}`), Object.assign(document.createElement('span'), { textContent: left == null ? '' : left < 60 ? `about ${left} s left` : `about ${Math.round(left / 60)} min left` }));
  };

  // ----- Settings > Voice -----
  d.settings.addTab({ id: 'voice', name: 'Voice', icon: 'mic', intro: 'Talk to your agents and hear their replies. Free and offline: what you say never leaves this PC.',
    rows(ui) {
      if (!st) loadStatus().then(refresh);
      ui.row('Speech to text', () => {
        const w = ui.el('div', 'vc');
        const cards = ui.el('div', 'choicecards');
        for (const m of MODELS) {
          const s = st && st.models[m.id], b = ui.el('button', 'choicecard'); b.type = 'button'; b.setAttribute('aria-pressed', String(prefs.model === m.id));
          b.append(ui.el('span', 'permtag', m.best));   // what each is best at (a regression test: one "Recommended" read as chosen for his PC)
          b.append(ui.el('b', '', m.name), ui.el('span', '', `${m.size} · ${m.langs}`), ui.el('span', 'ssub', m.speed), ui.el('span', 'ssub', m.lic + (s && s.ready ? ' · Downloaded' : '')));
          b.addEventListener('click', async () => { await save({ model: m.id }); refresh(); });
          cards.append(b);
        }
        w.append(cards);
        const m = modelOf(prefs.model), s = st && st.models[m.id], act = ui.el('div', 'vc-act');
        if (dl) {
          const p = ui.el('div', 'convprog vc-prog'), top = ui.el('div', 'cprow'), stop = ui.el('button', 'ib'), bar = ui.el('div', 'cpbar');
          stop.type = 'button'; stop.innerHTML = ui.icon('x', 14); stop.title = 'Stop downloading'; stop.setAttribute('aria-label', 'Stop downloading'); stop.addEventListener('click', () => bg('cancel'));
          top.append(ui.el('span', 'cplabel', `Downloading ${dl.name}…`), stop); bar.append(ui.el('i'));
          p.append(top, bar, ui.el('div', 'cprow cpnums')); p.setAttribute('role', 'progressbar'); p.setAttribute('aria-label', `Downloading ${dl.name}`);
          act.append(p); setTimeout(paintBar, 0);
        } else if (!st) act.append(ui.el('span', 'sval', 'Checking…'));
        else if (s && s.ready && st.engine.ready) act.append(ui.el('span', 'sval', `Ready · ${mb(s.onDisk)} on disk`), ui.button('Remove', async () => {
          if (!await ui.confirm(`Remove ${m.name}?`, 'Its files are deleted from Doughnut Tools. You can download it again at any time.', 'Remove', true)) return;
          try { st = await bg('remove-model', { id: m.id }); } catch (err) { ui.problem('It could not be removed', err.message); } refresh();
        }));
        else {
          const extra = st.engine.ready ? '' : ` + the speech program, ${mb(st.engine.size)}`;
          act.append(ui.button(`Download ${m.name} (${m.size}${extra})`, () => download(m.id), 'primary'));
        }
        w.append(act);
        if (problemLine) { w.append(ui.el('p', 'tnote warnline', problemLine)); problemLine = ''; }
        w.append(ui.el('p', 'tnote', m.credit + ' Speech program: sherpa-onnx ' + (st ? st.engine.version : '') + ' (Apache-2.0).'));
        return w;
      }, { wide: true, groupHead: 'Speech to text', descShow: true, keys: 'model moonshine parakeet whisper download speech text dictation',
        desc: 'The model that turns what you say into text. Pick one; you can change it later. It downloads only when you press Download.' });
      ui.row('Microphone', () => {
        const opts = [['', 'Windows\' default'], ...mics.map((x) => [x.deviceId, x.label || 'Microphone'])];
        if (prefs.mic && !mics.some((x) => x.deviceId === prefs.mic)) opts.push([prefs.mic, 'The one you picked (not connected)']);
        const sel = ui.select(opts, () => prefs.mic, (v) => save({ mic: v }));
        if (!mics.length) navigator.mediaDevices.enumerateDevices().then((list) => { const a = list.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications'); if (a.length && !mics.length) { mics = a; refresh(); } }).catch(() => {});
        return sel;
      }, { groupHead: 'Talking', desc: 'Windows\' default unless you pick one. Names show once the app has used the microphone.', keys: 'microphone input device headset' });
      ui.row('Hold to talk', () => ui.el('span', 'permtag', 'Ctrl+Space'), { desc: 'Hold the microphone button beside Send, or Ctrl+Space while the message box has the focus. Let go to stop.', keys: 'key shortcut push to talk hold' });
      ui.row('Send what I say straight away', () => ui.toggle(() => prefs.autoSend, async (v) => {
        if (v && !await ui.confirm('Send what you say straight away?', 'Your words go to the agent as soon as you let go, without a chance to check them.\n\nA misheard word could change what the agent does. Off, your words wait in the message box for you to press Send.', 'Send straight away', true)) { refresh(); return; }
        await save({ autoSend: v }); refresh();
      }), { critical: true, desc: 'Off: your words wait in the message box until you press Send. On: they are sent as soon as you let go, misheard words and all.', keys: 'send automatic straight away auto' });
      ui.row('Read new replies aloud', () => ui.toggle(() => prefs.readNew, (v) => save({ readNew: v })), { groupHead: 'Listening', desc: 'Reads each new reply in the conversation you have open. Otherwise only when you press a reply\'s speaker.', keys: 'read aloud speak reply automatic' });
      ui.row('Voice', () => {
        const w = ui.el('span', 'vc-voice');
        if (!voices.length) bg('voices').then((v) => { if (v && v.length) { voices = v; refresh(); } }).catch(() => {});
        const opts = [['', 'Windows\' default'], ...voices.map((v) => [v.name, v.name.replace(/^Microsoft /, '') + (v.culture ? ` (${v.culture})` : '')])];
        w.append(ui.select(opts, () => prefs.voice, (v) => save({ voice: v })), ui.button('Try', () => bg('speak', { text: 'Hello. This is how your agents\' replies will sound.', voice: prefs.voice })));
        return w;
      }, { desc: 'Windows\' own voices, already on this PC. Add more in Windows Settings > Time and language > Speech.', keys: 'voice speaker windows hazel george' });
    } });

  // ----- the microphone in the message box -----
  const REC = { on: false, stream: null, ctx: null, node: null, bufs: [], began: 0, timer: 0, box: null, btn: null };
  async function startRec(box, btn) {
    if (REC.on) return;
    REC.began = 0;
    if (!ready()) { await loadStatus(); if (!ready()) { box.line('Voice needs a speech model first: Settings > Voice.'); d.settings.open('voice'); setTimeout(() => box.line(''), 6000); return; } }
    REC.on = true; REC.box = box; REC.btn = btn; REC.bufs = []; btn.setAttribute('aria-pressed', 'true');
    try {
      REC.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: prefs.mic ? { exact: prefs.mic } : undefined, channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      REC.on = false; btn.setAttribute('aria-pressed', 'false');
      box.line(/NotAllowed|Permission/i.test(err.name) ? 'The microphone was not allowed. Windows Settings > Privacy and security > Microphone must allow desktop apps.' : /NotFound|Overconstrained/i.test(err.name) ? 'No microphone was found. Check it is plugged in, or pick another in Settings > Voice.' : 'The microphone could not start: ' + err.message);
      setTimeout(() => box.line(''), 8000); return;
    }
    if (!REC.on) { REC.stream.getTracks().forEach((t) => t.stop()); return; }   // let go before it started
    if (!mics.length) navigator.mediaDevices.enumerateDevices().then((l) => { mics = l.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications'); }).catch(() => {});
    REC.ctx = new AudioContext({ sampleRate: 16000 });
    const src = REC.ctx.createMediaStreamSource(REC.stream); REC.node = REC.ctx.createScriptProcessor(4096, 1, 1);
    REC.node.onaudioprocess = (e) => { if (REC.on) REC.bufs.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    src.connect(REC.node); REC.node.connect(REC.ctx.destination);
    REC.began = Date.now();
    const tick = () => { const s = Math.floor((Date.now() - REC.began) / 1000); box.line(`● Listening ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · let go to stop`); if (s >= 300) stopRec(); };
    tick(); REC.timer = setInterval(tick, 500);
  }
  async function stopRec() {
    if (!REC.on) return;
    REC.on = false; clearInterval(REC.timer);
    const box = REC.box, btn = REC.btn, held = Date.now() - REC.began; btn.setAttribute('aria-pressed', 'false');
    try { REC.node && REC.node.disconnect(); } catch { /* gone */ }
    if (REC.stream) REC.stream.getTracks().forEach((t) => t.stop());
    const rate = REC.ctx ? REC.ctx.sampleRate : 16000; if (REC.ctx) REC.ctx.close().catch(() => {});
    REC.stream = null; REC.ctx = null; REC.node = null;
    if (!REC.began || held < 400) { box.line('Hold it down while you speak, then let go.'); setTimeout(() => box.line(''), 4000); return; }
    const n = REC.bufs.reduce((a, b) => a + b.length, 0), pcm = new Int16Array(n); let o = 0;
    for (const b of REC.bufs) for (let i = 0; i < b.length; i++) { const v = Math.max(-1, Math.min(1, b[i])); pcm[o++] = v < 0 ? v * 32768 : v * 32767; }
    REC.bufs = []; REC.began = 0;
    if (rate !== 16000) { box.line('The microphone could not be read at the speed speech models need.'); return; }
    box.line('Writing it down…');
    let bin = ''; const bytes = new Uint8Array(pcm.buffer); for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    try {
      const text = await bg('transcribe-clip', { pcm: btoa(bin), model: prefs.model });
      if (!text) { box.line('Nothing was heard. Try again, a little closer to the microphone.'); setTimeout(() => box.line(''), 5000); return; }
      box.line('');
      if (prefs.autoSend) { if (!box.send(text)) { box.insert(text); box.line('Not sent: the agent seems to be asking something. Your words are in the box.'); } }
      else { box.insert(text); box.textarea.focus(); }
    } catch (err) { box.line('It could not be written down: ' + err.message + '.'); setTimeout(() => box.line(''), 8000); }
  }
  d.messageBox.add({ id: 'mic', make(box) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ib cvmic'; b.innerHTML = d.icon('mic', 16); b.title = 'Hold to talk (or Ctrl+Space)'; b.setAttribute('aria-label', 'Hold to talk'); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); b.setPointerCapture(e.pointerId); startRec(box, b); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => stopRec());
    b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); startRec(box, b); } });
    b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stopRec(); });
    box.textarea.addEventListener('keydown', (e) => { if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); if (!e.repeat) startRec(box, b); } });
    box.textarea.addEventListener('keyup', (e) => { if (REC.on && REC.btn === b && (e.code === 'Space' || e.key === 'Control')) stopRec(); });
    box.textarea.addEventListener('blur', () => { if (REC.on && REC.btn === b && !b.matches(':active')) stopRec(); });
    return b;
  } });

  // ----- reading replies aloud -----
  const sayable = (md) => String(md || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`([^`]*)`/g, '$1')                       // code blocks left out; short code read as words
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')         // pictures left out; a link reads as its words
    .replace(/<?https?:\/\/[^\s>)]+>?/g, ' ')                                                 // bare links left out
    .replace(/^\s{0,3}#{1,6}\s*/gm, '').replace(/^\s*([-*+]|\d+[.)])\s+/gm, '').replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ', ').replace(/[*_~]+/g, '').replace(/\s+/g, ' ').trim();
  // What is being read is a reply, not a button (a regression test). Every speaker of the reply being read shows
  // Stop, including one drawn after reading began, and pressing any of them stops it.
  let speaking = null;   // { text } while a reply is read
  const spk = new Map();   // reply text -> its speaker buttons on screen
  const setSpk = (b, on) => { if (!b) return; b.innerHTML = d.icon(on ? 'square' : 'volume-2', 14); b.title = on ? 'Stop reading' : 'Read aloud'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(on)); };
  const paintSpk = (text, on) => { const set = spk.get(text); if (!set) return; for (const b of set) { if (b.isConnected) setSpk(b, on); else set.delete(b); } };
  async function say(text) {
    if (speaking) { const was = speaking.text; speaking = null; paintSpk(was, false); await bg('stop-speaking').catch(() => {}); if (was === text) return; }
    const me = { text }; speaking = me; paintSpk(text, true);
    try { await bg('speak', { text: sayable(text), voice: prefs.voice }); } catch { /* the voice could not start */ }
    if (speaking === me) { speaking = null; paintSpk(text, false); }
  }
  d.replies.add({ id: 'speaker', make(reply) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ib cvspk';
    const set = spk.get(reply.text) || new Set(); for (const x of set) if (!x.isConnected) set.delete(x); set.add(b); spk.set(reply.text, set);
    setSpk(b, !!(speaking && speaking.text === reply.text));
    b.addEventListener('click', (e) => { e.stopPropagation(); say(reply.text); });
    return b;
  } });
  d.replies.onNew((r) => { if (prefs.readNew) say(r.text); });

  // ----- transcribing a sound or video file -----
  const clock = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  let transcribing = false;
  d.files.addAction({ id: 'transcribe', label: 'Transcribe', icon: 'captions', kinds: ['sound', 'video'], async run(file) {
    if (transcribing) { file.show('Voice is already transcribing a file; wait for it to finish'); return; }
    await loadStatus();
    if (!ready()) { file.show('Transcribing needs a speech model first: Settings > Voice'); d.settings.open('voice'); return; }
    const old = await file.notes.read();
    if (old && /^## Transcript\s*$/m.test(old) && !await file.ask('Replace its transcript?', `${file.title} already has a transcript in its notes. A new one takes its place; the rest of the notes stay as they are.`, 'Replace')) return;
    transcribing = true; file.show(`Transcribing ${file.title}…`);
    try {
      const r = await bg('transcribe-file', { path: file.path, model: prefs.model }, (p) => {
        if (p.stage === 'read' && p.total) file.show(`Transcribing ${file.title}: reading the sound, ${Math.min(100, Math.round(p.done / p.total * 100))}%`);
        if (p.stage === 'write') file.show(`Transcribing ${file.title}: writing it down, ${Math.round(p.done / p.total * 100)}%`);
      });
      const when = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      const head = `## Transcript\n\nMade by Voice (${modelOf(prefs.model).name}) on ${when} · ${clock(r.seconds)} long · took ${Math.max(1, Math.round(r.took))} seconds\n\n`;
      const body = r.parts.length ? r.parts.map((p) => `[${clock(p.start)}] ${p.text}`).join('\n\n') : '(No speech was heard.)';
      const kept = old ? old.replace(/^## Transcript\s*$[\s\S]*?(?=^## |(?![\s\S]))/m, '').trimEnd() : `# ${file.title}`;
      await file.notes.write(`${kept}\n\n${head}${body}\n`);
      file.show(`Transcript written into the notes of ${file.title}`);
    } catch (err) {
      file.show(err.message === 'cancelled' ? 'Transcribing cancelled' : `${file.title} could not be transcribed: ${err.message}`);
    } finally { transcribing = false; }
  } });
});
