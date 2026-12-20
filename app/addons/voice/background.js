// Voice, the background part (feature area, agreed with the maintainer 2026-11-17): downloads the speech program and models, turns
// recorded sound into text, and reads text aloud with Windows' own voices. Runs in its own helper (plugin-host.js), so a stuck
// speech program can never freeze the app. Its screen part (plugin.js) asks for each job through the "screen" doorway.
//
// Speech to text: sherpa-onnx (k2-fsa, Apache-2.0), its Windows build without speech output ("no-tts", which leaves out the
// GPL espeak-ng), run as a separate program like FFmpeg: sherpa-onnx-offline.exe takes .wav files and prints one line of
// JSON per file, with its "text" (checked in its source, sherpa-onnx/csrc/sherpa-onnx-offline.cc and offline-stream.cc, v2.0.1).
// Each download's SHA-256 fingerprint is fixed below, so a changed file is thrown away. Where each was checked (2026-11-18):
// the engine and the Moonshine and Parakeet models against GitHub's own fingerprints; Whisper small (GitHub gives none) from
// a download made that day. The models' file names and command-line options were checked in sherpa-onnx's own example scripts.
// Reading aloud: Windows' System.Speech, through PowerShell (Electron's own speech found no voices on the test machine).
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const GH = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/';
const ENGINE = { version: '2.0.1', url: GH + 'v2.0.1/sherpa-onnx-v2.0.1-win-x64-shared-MT-MinSizeRel-no-tts.tar.bz2', size: 22421313,
  sha256: '4f9f5816692ca3317dfd7e14fb22eddbccc0de7fc5f273184d1e5b6d9e12acf0', keep: ['sherpa-onnx-offline.exe', 'onnxruntime.dll', 'onnxruntime_providers_shared.dll'] };
// kind: how the program is told about the model; files: what it needs from the archive (the rest is removed after unpacking)
const MODELS = {
  moonshine: { url: GH + 'asr-models/sherpa-onnx-moonshine-base-en-quantized-2026-02-27.tar.bz2', size: 111266225, sha256: '43232c1d13013d37317163baec3135bd771a186a4356f28c889bab453bb0e891',
    kind: 'moonshine2', files: { encoder: 'encoder_model.ort', decoder: 'decoder_model_merged.ort', tokens: 'tokens.txt' }, extra: ['LICENSE'] },
  parakeet: { url: GH + 'asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2', size: 487211443, sha256: '1495e91b59d7fc53ddca91f3431758ec99f8fa253fdb0e1e851be0f72b14b0f9',
    kind: 'transducer', files: { encoder: 'encoder.int8.onnx', decoder: 'decoder.int8.onnx', joiner: 'joiner.int8.onnx', tokens: 'tokens.txt' }, extra: ['README.md'] },
  whisper: { url: GH + 'asr-models/sherpa-onnx-whisper-small.tar.bz2', size: 639387718, sha256: '486a46afbb7ba798507190ffe02fea2dd726049af212e774537efac6afb210a6',
    kind: 'whisper', files: { encoder: 'small-encoder.int8.onnx', decoder: 'small-decoder.int8.onnx', tokens: 'small-tokens.txt' }, extra: [] }
};
// The test kit stands in for the downloads and the speech program (it never reaches the internet, and has no real model):
// DOUGHNUT_VOICE_TEST_SOURCES names a JSON file with file: addresses and their fingerprints; DOUGHNUT_VOICE_TEST_ENGINE a
// script run in place of sherpa-onnx-offline.exe.
const TEST_SOURCES = process.env.DOUGHNUT_VOICE_TEST_SOURCES, TEST_ENGINE = process.env.DOUGHNUT_VOICE_TEST_ENGINE;
if (TEST_SOURCES) { try { const t = JSON.parse(fs.readFileSync(TEST_SOURCES, 'utf8')); if (t.engine) Object.assign(ENGINE, t.engine); for (const [k, v] of Object.entries(t.models || {})) if (MODELS[k]) Object.assign(MODELS[k], v); } catch { /* no stand-ins */ } }

const RATE = 16000, MAX_CLIP_S = 300, MAX_FILE_S = 3 * 3600, BATCH = 20;
const plain = (msg) => new Error(msg);
const running = { ctl: null, what: '', procs: new Set() };   // the download in progress (one at a time), and programs running

const engineDir = (job) => path.join(job.tools, 'engine');
const modelDir = (job, id) => path.join(job.tools, 'models', id);
const engineExe = (job) => path.join(engineDir(job), 'sherpa-onnx-offline.exe');
const has = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const dirSize = (d) => { let n = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); n += e.isDirectory() ? dirSize(f) : fs.statSync(f).size; } } catch { /* gone */ } return n; };
const engineReady = (job) => ENGINE.keep.every((f) => has(path.join(engineDir(job), f))) && readMark(engineDir(job)) === ENGINE.sha256;
const modelReady = (job, id) => { const m = MODELS[id]; return !!m && Object.values(m.files).every((f) => has(path.join(modelDir(job, id), f))) && readMark(modelDir(job, id)) === m.sha256; };
// a small file saying which download a folder came from, so a newer pinned version is fetched again
const markFile = (d) => path.join(d, 'doughnut-source.txt');
const readMark = (d) => { try { return fs.readFileSync(markFile(d), 'utf8').trim().split('\n')[0]; } catch { return ''; } };

function status(job) {
  const models = {};
  for (const id of Object.keys(MODELS)) models[id] = { ready: modelReady(job, id), size: MODELS[id].size, onDisk: modelReady(job, id) ? dirSize(modelDir(job, id)) : 0 };
  return { engine: { ready: engineReady(job), version: ENGINE.version, size: ENGINE.size }, models, ffmpeg: !!job.ffmpeg, busy: running.what, tools: job.tools };
}

// ----- downloads -----
async function fetchInto(d, src, dest, keep, label, job, optional = []) {
  if (running.ctl) throw plain(`it is already downloading ${running.what}; wait for it, or cancel it`);
  const ctl = new AbortController(); running.ctl = ctl; running.what = label;
  const archive = path.join(job.cache, 'downloads', path.basename(dest) + '.tar.bz2'), tmp = dest + '.unpacking';
  try {
    await d.downloads.download(src.url, archive, { sha256: src.sha256, size: src.size, signal: ctl.signal, allowFile: !!TEST_SOURCES, onProgress: (p) => job.progress({ stage: 'download', what: label, ...p }) });
    job.progress({ stage: 'unpack', what: label });
    const files = await d.downloads.unpack(archive, tmp, ctl.signal);
    fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
    const find = (name) => files.find((x) => path.basename(x) === name && /[\\/]bin[\\/]/.test(x)) || files.find((x) => path.basename(x) === name);   // the program's own folder first
    for (const name of [...keep, ...optional]) {   // only what is needed, wherever the archive keeps it
      const f = find(name);
      if (!f) { if (optional.includes(name)) continue; throw plain(`the download did not hold ${name}, so it cannot be used`); }
      fs.renameSync(f, path.join(dest, name));
    }
    fs.writeFileSync(markFile(dest), src.sha256 + '\n' + src.url + '\n');
    return true;
  } catch (err) {
    if (err.message !== 'cancelled') fs.rmSync(dest, { recursive: true, force: true });
    throw err;
  } finally {
    running.ctl = null; running.what = '';
    fs.rmSync(archive, { force: true }); fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ----- turning sound into text -----
// 16-bit mono PCM at 16 kHz -> pieces of at most 20 seconds, cut where it is quiet, so long recordings work with every model
// and a transcript gets a time every few sentences. Nothing is dropped except pieces that are silent all through.
function pieces(pcm) {
  const n = Math.floor(pcm.length / 2), FR = 480, frames = Math.floor(n / FR), rms = new Float32Array(frames);
  for (let i = 0; i < frames; i++) { let s = 0; for (let j = 0; j < FR; j++) { const v = pcm.readInt16LE((i * FR + j) * 2) / 32768; s += v * v; } rms[i] = Math.sqrt(s / FR); }
  const sorted = [...rms].sort((a, b) => a - b), floor = sorted[Math.floor(sorted.length * 0.1)] || 0, quiet = Math.max(0.006, floor * 2.5);
  const out = []; let start = 0, run = 0;
  const cut = (end) => { if (end > start) out.push([start, end]); start = end; run = 0; };
  for (let i = 0; i < frames; i++) {
    run = rms[i] < quiet ? run + 1 : 0;
    const len = (i - start) * FR / RATE;
    if (len >= 8 && run >= 13) cut(i - 6);   // a pause of 0.4 s after 8 s or more: cut in its middle
    else if (len >= 20) { let best = i, low = Infinity; for (let k = Math.max(start + 1, i - 133); k <= i; k++) if (rms[k] < low) { low = rms[k]; best = k; } cut(best); }   // 20 s: at the quietest moment of the last 4 s
  }
  cut(frames); if (n > frames * FR && out.length) out[out.length - 1][1] = Math.ceil(n / FR);
  // quiet at either end is trimmed to 0.3 s (less to write down, and a recording's silent tail gives some models made-up words)
  const loud = (i) => i < frames && rms[i] >= quiet, PAD = 10;
  return out.map(([a, b]) => { let x = a, y = Math.min(b, frames); while (x < y && !loud(x)) x++; while (y > x && !loud(y - 1)) y--; return x >= y ? null : [Math.max(a, x - PAD), Math.min(b, y + PAD)]; })
    .filter(Boolean).map(([a, b]) => ({ start: (a * FR) / RATE, pcm: pcm.subarray(a * FR * 2, Math.min(n, b * FR) * 2) }));
}
function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
function modelArgs(job, id) {
  const m = MODELS[id], f = (k) => path.join(modelDir(job, id), m.files[k]), threads = Math.max(1, Math.min(4, os.cpus().length - 1));
  const own = m.kind === 'moonshine2' ? [`--moonshine-encoder=${f('encoder')}`, `--moonshine-merged-decoder=${f('decoder')}`]
    : m.kind === 'transducer' ? [`--encoder=${f('encoder')}`, `--decoder=${f('decoder')}`, `--joiner=${f('joiner')}`]
      : [`--whisper-encoder=${f('encoder')}`, `--whisper-decoder=${f('decoder')}`];
  return [...own, `--tokens=${f('tokens')}`, `--num-threads=${threads}`];
}
// Runs the speech program on some .wav files; gives back one text per file, in order.
function runEngine(job, id, files) {
  return new Promise((resolve, reject) => {
    const args = [...modelArgs(job, id), ...files];
    const p = TEST_ENGINE ? spawn(process.execPath, [TEST_ENGINE, ...args], { windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
      : spawn(engineExe(job), args, { windowsHide: true, cwd: engineDir(job) });
    running.procs.add(p);
    let out = '', err = '';
    p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { err = (err + b).slice(-2000); });
    p.on('error', (e) => { running.procs.delete(p); reject(plain('the speech program could not start: ' + e.message)); });
    p.on('close', (code) => {
      running.procs.delete(p);
      if (p.killedByUs) return reject(plain('cancelled'));
      const texts = out.split(/\r?\n/).filter((l) => l.trim().startsWith('{')).map((l) => { try { return String(JSON.parse(l).text || '').trim(); } catch { return ''; } });
      if (code !== 0 || texts.length !== files.length) {
        const last = err.trim().split(/\r?\n/).filter((l) => !/^\s*$/.test(l)).slice(-2).join(' ');
        return reject(plain(`the speech program ended with code ${code}${code === 0 ? ' (it said it finished, but gave fewer answers than it was given recordings)' : ' (ended with a problem)'}${last ? ': ' + last.slice(0, 300) : ''}`));
      }
      resolve(texts);
    });
  });
}
async function transcribe(job, id, pcm, onPart) {
  if (!engineReady(job)) throw plain('the speech program is not downloaded yet (Settings > Voice)');
  if (!modelReady(job, id)) throw plain('that speech model is not downloaded yet (Settings > Voice)');
  const parts = pieces(pcm); if (!parts.length) return [];
  const work = path.join(job.cache, 'work-' + process.pid + '-' + Date.now()); fs.mkdirSync(work, { recursive: true });
  try {
    const out = [];
    for (let i = 0; i < parts.length; i += BATCH) {
      const batch = parts.slice(i, i + BATCH), files = batch.map((b, k) => { const f = path.join(work, `part-${i + k}.wav`); fs.writeFileSync(f, wav(b.pcm)); return f; });
      const texts = await runEngine(job, id, files);
      batch.forEach((b, k) => { if (texts[k]) out.push({ start: b.start, text: texts[k] }); });
      if (onPart) onPart(Math.min(parts.length, i + BATCH), parts.length);
    }
    return out;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
// A sound or video file -> 16 kHz mono PCM, with FFmpeg (the app's own copy in Doughnut Tools)
function decodeFile(job, file, onTime) {
  return new Promise((resolve, reject) => {
    if (!job.ffmpeg) return reject(plain('transcribing a file needs FFmpeg, which the app keeps in Doughnut Tools (it offers to get it when you first convert a video to MP4)'));
    const p = spawn(job.ffmpeg, ['-hide_banner', '-nostdin', '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-t', String(MAX_FILE_S), '-f', 's16le', '-acodec', 'pcm_s16le', 'pipe:1'], { windowsHide: true });
    running.procs.add(p);
    const bufs = []; let err = '', total = 0;
    p.stdout.on('data', (b) => bufs.push(b));
    p.stderr.on('data', (b) => {
      err = (err + b).slice(-4000);
      const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err); if (d && !total) total = +d[1] * 3600 + +d[2] * 60 + +d[3];
      const t = /time=(\d+):(\d+):([\d.]+)/g; let m, last = null; while ((m = t.exec(err))) last = m; if (last && onTime) onTime(+last[1] * 3600 + +last[2] * 60 + +last[3], total);
    });
    p.on('error', (e) => { running.procs.delete(p); reject(plain('FFmpeg could not start: ' + e.message)); });
    p.on('close', (code) => {
      running.procs.delete(p);
      if (p.killedByUs) return reject(plain('cancelled'));
      const pcm = Buffer.concat(bufs);
      if (code !== 0 && !pcm.length) return reject(plain(`FFmpeg could not read it (code ${code}: ${(/does not contain any stream|Invalid data|matches no streams/i.exec(err) || ['it ended with a problem'])[0]})`));
      if (!pcm.length) return reject(plain('it has no sound to transcribe'));
      resolve(pcm);
    });
  });
}

// ----- reading aloud: Windows' own voices (System.Speech) -----
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
let voicesCache = null, speaking = null;
function voices() {
  if (voicesCache) return Promise.resolve(voicesCache);
  return new Promise((resolve) => {
    execFile(PS, ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + "|" + $_.VoiceInfo.Culture }; $s.Dispose()'],
      { windowsHide: true, timeout: 20000 }, (e, out) => {
        const list = String(out || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [name, culture] = l.split('|'); return { name, culture: culture || '' }; });
        if (list.length) voicesCache = list;
        resolve(list);
      });
  });
}
function stopSpeaking() { if (speaking) { try { speaking.killedByUs = true; spawn('taskkill', ['/pid', String(speaking.pid), '/t', '/f'], { windowsHide: true }); } catch { /* gone */ } speaking = null; } }
function speak(job, text, voice, rate) {
  stopSpeaking();
  const t = String(text || '').slice(0, 30000).trim(); if (!t) return Promise.resolve('nothing to read');
  fs.mkdirSync(job.cache, { recursive: true });
  const f = path.join(job.cache, 'say-' + Date.now() + '.txt'); fs.writeFileSync(f, t, 'utf8');
  const script = 'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; if ($env:DW_VOICE) { try { $s.SelectVoice($env:DW_VOICE) } catch {} }; $s.Rate = [int]$env:DW_RATE; $s.Speak([IO.File]::ReadAllText($env:DW_FILE, [Text.Encoding]::UTF8)); $s.Dispose()';
  return new Promise((resolve) => {
    const p = spawn(PS, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, env: { ...process.env, DW_VOICE: String(voice || ''), DW_RATE: String(Math.max(-5, Math.min(5, Math.round(+rate || 0)))), DW_FILE: f } });
    speaking = p;
    const done = (how) => { if (speaking === p) speaking = null; fs.rm(f, { force: true }, () => {}); resolve(how); };
    p.on('error', () => done('failed')); p.on('close', (code) => done(p.killedByUs ? 'stopped' : code === 0 ? 'done' : 'failed'));
  });
}

doughnut.register('voice', (d) => {
  d.screen.handle('status', async (args, job) => status(job));
  d.screen.handle('voices', async () => voices());
  d.screen.handle('get-engine', async (args, job) => { if (engineReady(job)) return true; return fetchInto(d, ENGINE, engineDir(job), ENGINE.keep, 'the speech program', job); });
  d.screen.handle('get-model', async (args, job) => {
    const id = String((args && args.id) || ''), m = MODELS[id]; if (!m) throw plain('there is no model called ' + id);
    if (modelReady(job, id)) return true;
    return fetchInto(d, m, modelDir(job, id), Object.values(m.files), 'the model', job, m.extra);   // its licence or read-me, when there
  });
  d.screen.handle('remove-model', async (args, job) => { const id = String((args && args.id) || ''); if (!MODELS[id]) throw plain('there is no model called ' + id); fs.rmSync(modelDir(job, id), { recursive: true, force: true }); return status(job); });
  d.screen.handle('cancel', async () => {
    if (running.ctl) running.ctl.abort();
    for (const p of running.procs) { p.killedByUs = true; try { spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }); } catch { /* gone */ } }
    return true;
  });
  // what you said, from the microphone: 16-bit PCM at 16 kHz, as base64
  d.screen.handle('transcribe-clip', async (args, job) => {
    const pcm = Buffer.from(String((args && args.pcm) || ''), 'base64');
    if (pcm.length > MAX_CLIP_S * RATE * 2) throw plain(`a recording can be at most ${MAX_CLIP_S / 60} minutes`);
    const parts = await transcribe(job, String(args.model || 'moonshine'), pcm);
    return parts.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
  });
  // a sound or video file in a project: a timed transcript
  d.screen.handle('transcribe-file', async (args, job) => {
    const file = String((args && args.path) || ''), model = String(args.model || 'moonshine'), began = Date.now();
    if (!has(file)) throw plain('the file could not be found');
    if (!engineReady(job)) throw plain('the speech program is not downloaded yet (Settings > Voice)');
    if (!modelReady(job, model)) throw plain('that speech model is not downloaded yet (Settings > Voice)');
    const pcm = await decodeFile(job, file, (t, total) => job.progress({ stage: 'read', done: t, total }));
    const parts = await transcribe(job, model, pcm, (done, total) => job.progress({ stage: 'write', done, total }));
    return { parts, seconds: pcm.length / 2 / RATE, took: (Date.now() - began) / 1000 };
  });
  d.screen.handle('speak', async (args, job) => speak(job, args && args.text, args && args.voice, args && args.rate));
  d.screen.handle('stop-speaking', async () => { stopSpeaking(); return true; });
});
