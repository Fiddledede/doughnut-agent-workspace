// Local AI, the background part (feature area; design: design notes). It finds or downloads
// the engine, starts and stops it, works out what fits this PC, and fetches, removes or imports models. Runs in its own helper
// (plugin-host.js), so a stuck engine can never freeze the app; the screen part (plugin.js) asks through the "screen" doorway.
//
// The engine is Ollama (MIT): the one already on this PC when there is one (the maintainer, 2026-11-18: the savvy keep their own setup),
// or its own copy downloaded on request into Doughnut Tools\local-ai, its models there too. Everything below about Ollama was
// checked in its own source and docs, v0.40.16 (2026-11-18): the settings (envconfig/config.go: OLLAMA_HOST, OLLAMA_MODELS,
// OLLAMA_KEEP_ALIVE, OLLAMA_NO_CLOUD "Disable Ollama cloud features (remote inference and web search)"); its server asks
// ollama.com for "model recommendations" every 4 hours unless OLLAMA_NO_CLOUD is set (server/model_recommendations.go), so it
// is always set when the app starts the engine; its updater is only in the desktop app (app/updater), not in "ollama serve";
// the API (docs/api.md): GET /api/version, /api/tags, /api/ps; POST /api/pull (a stream of lines with total and completed per
// part; Ollama checks each part's SHA-256 itself), /api/generate with keep_alive 0 to let go of a model; DELETE /api/delete;
// importing a model file: a Modelfile "FROM <path>" (a quoted path keeps its spaces, parser/parser.go) and "ollama create".
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn, execFile } = require('child_process');

const ENGINE = { version: '0.40.16', url: 'https://github.com/ollama/ollama/releases/download/v0.40.16/ollama-windows-amd64.zip', size: 1618244995,
  sha256: '50fcf5ad54277f2fa5d173ebfc93bcb017adbc0c9ef2314daabc96ca9e6aa64e' };
const LIST_URL = 'https://raw.githubusercontent.com/Fiddledede/doughnut-agent-workspace/main/local-ai/models.json';
// The test kit stands in for the engine and the internet: a stand-in Ollama (a script), its own port, its own "PC".
const T = { sources: process.env.DOUGHNUT_LOCALAI_TEST_SOURCES, engine: process.env.DOUGHNUT_LOCALAI_TEST_ENGINE, hardware: process.env.DOUGHNUT_LOCALAI_TEST_HARDWARE, theirs: process.env.DOUGHNUT_LOCALAI_TEST_THEIRS };
if (T.sources) { try { Object.assign(ENGINE, JSON.parse(fs.readFileSync(T.sources, 'utf8')).engine || {}); } catch { /* none */ } }
const PORT = Number(process.env.DOUGHNUT_LOCALAI_TEST_PORT) || 11434, HOST = '127.0.0.1:' + PORT;
const plain = (msg) => new Error(msg);
const has = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const engineDir = (job) => path.join(job.tools, 'engine');
const modelsDir = (job) => path.join(job.tools, 'models');
const ownExe = (job) => path.join(engineDir(job), 'ollama.exe');
const markFile = (d) => path.join(d, 'doughnut-source.txt');
const ownReady = (job) => has(ownExe(job)) && (() => { try { return fs.readFileSync(markFile(engineDir(job)), 'utf8').startsWith(ENGINE.sha256); } catch { return false; } })();
const running = { ctl: null, what: '', server: null, ours: '' };   // the download in progress; the engine the app started ('own' or 'theirs')

// ----- talking to the engine -----
function api(method, route, body, { timeout = 10000, onLine, signal } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port: PORT, path: route, method, signal, timeout, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, (res) => {
      let buf = '', all = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { if (onLine) { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) { try { onLine(JSON.parse(l)); } catch { /* not a line of JSON */ } } } } else all += c; });
      res.on('end', () => {
        if (onLine && buf.trim()) { try { onLine(JSON.parse(buf.trim())); } catch { /* fine */ } }
        if (res.statusCode >= 400) { let m = ''; try { m = JSON.parse(all).error || ''; } catch { m = all.slice(0, 200); } return reject(plain(`the engine said ${res.statusCode}${m ? ': ' + m : ''}`)); }
        try { resolve(onLine ? null : all ? JSON.parse(all) : null); } catch { resolve(null); }
      });
    });
    req.on('timeout', () => req.destroy(plain('the engine did not answer in time')));
    req.on('error', (e) => reject(e.name === 'AbortError' ? plain('cancelled') : e.plain ? e : plain(e.code === 'ECONNREFUSED' ? 'the engine is not running' : e.message)));
    if (data) req.write(data);
    req.end();
  });
}
const version = () => api('GET', '/api/version', undefined, { timeout: 1500 }).then((j) => (j && j.version) || '?').catch(() => '');

// ----- this PC: graphics cards and their memory, from Windows' own records (any make of card), and the RAM -----
let hwCache = null;
const HW_SCRIPT = String.raw`$k = 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
$g = @(Get-ChildItem $k -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\d{4}$' } | ForEach-Object { $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue; if ($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize') { @{ name = [string]$p.DriverDesc; vram = [int64]$p.'HardwareInformation.qwMemorySize' } } })
@{ gpus = $g; ram = [int64](Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory } | ConvertTo-Json -Compress -Depth 3`;
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function hardware() {
  if (hwCache) return Promise.resolve(hwCache);
  if (T.hardware) { try { hwCache = JSON.parse(T.hardware); return Promise.resolve(hwCache); } catch { /* below */ } }
  return new Promise((resolve) => execFile(PS, ['-NoProfile', '-NonInteractive', '-Command', HW_SCRIPT], { windowsHide: true, timeout: 20000 }, (e, out) => {
    let j = null; try { j = JSON.parse(String(out || '').trim()); } catch { /* unknown */ }
    const gpus = j && j.gpus ? [].concat(j.gpus).filter((x) => x && x.vram > 0) : [];
    hwCache = { gpus, ram: (j && j.ram) || 0 };
    resolve(hwCache);
  }));
}
// What fits: a model needs about its size plus room for what it is working on. "fits" runs on the graphics card alone; "slow"
// spills onto the processor and RAM; "big" does not run here.
function fit(bytes, hw) {
  const vram = Math.max(0, ...hw.gpus.map((g) => g.vram)), need = bytes * 1.15 + 0.8e9;
  if (vram && need <= vram) return 'fits';
  if (bytes <= vram + hw.ram * 0.4) return 'slow';
  return 'big';
}

// ----- the engine: found on this PC, or our own copy -----
function theirsPath() {
  if (T.sources) return T.theirs || '';   // the kit never looks at the real PC
  const dirs = String(process.env.PATH || '').split(';').filter(Boolean);
  for (const d of dirs) { const f = path.join(d, 'ollama.exe'); if (has(f)) return f; }
  const def = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe');
  return has(def) ? def : '';
}
// Starts the engine if nothing answers on its address. A copy of Ollama that someone else started (their own tray app) is used
// as it is. The app's start: no cloud features, models let go after keepAlive, our copy keeps its models in Doughnut Tools.
async function ensureEngine(job, prefs) {
  if (await version()) return true;
  const which = prefs.engine === 'theirs' ? 'theirs' : 'own', exe = which === 'own' ? ownExe(job) : theirsPath();
  if (which === 'own' && !ownReady(job)) throw plain('the engine is not downloaded yet (Settings > Local AI)');
  if (!exe) throw plain('Ollama was not found on this PC any more');
  // OLLAMA_CONTEXT_LENGTH: how much an agent can hold at once. Ollama's default for a 12 GB card is 4K, far too little for an
  // agent's own instructions and tools (OpenCode made answers up at 4K and read files at 32K; Codex sends 33K with a full
  // setup), so 64K on cards with 10 GB or more, 32K below (checked 2026-11-18 on the test GPU: 4.2 GB at 32K, 5.4 GB at 64K
  // with Qwen 3.5 4B)
  const hw = await hardware(), vram = Math.max(0, ...hw.gpus.map((g) => g.vram));
  const env = { ...process.env, OLLAMA_HOST: HOST, OLLAMA_NO_CLOUD: '1', OLLAMA_KEEP_ALIVE: /^\d+m$/.test(prefs.keepAlive || '') ? prefs.keepAlive : '5m', OLLAMA_CONTEXT_LENGTH: String(vram >= 10 * 2 ** 30 ? 65536 : 32768) };
  if (which === 'own') env.OLLAMA_MODELS = modelsDir(job);
  fs.mkdirSync(job.cache, { recursive: true });
  const log = fs.openSync(path.join(job.cache, 'engine.log'), 'w');
  running.context = Number(env.OLLAMA_CONTEXT_LENGTH);
  const p = T.engine ? spawn(process.execPath, [T.engine, 'serve'], { windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', log, log] })
    : spawn(exe, ['serve'], { windowsHide: true, env, stdio: ['ignore', log, log] });
  running.server = p; running.ours = which;
  p.on('exit', () => { if (running.server === p) { running.server = null; running.ours = ''; } });
  // a watchdog: when this helper ends (the app closes, or the add-on is switched off), the engine it started ends too
  spawn(PS, ['-NoProfile', '-NonInteractive', '-Command', `Wait-Process -Id ${Number(process.pid)}; Stop-Process -Id ${Number(p.pid)} -Force -ErrorAction SilentlyContinue`], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 500)); if (await version()) return true; if (p.exitCode !== null) break; }
  let tail = ''; try { tail = fs.readFileSync(path.join(job.cache, 'engine.log'), 'utf8').trim().split(/\r?\n/).slice(-2).join(' '); } catch { /* none */ }
  throw plain('the engine did not start' + (tail ? ': ' + tail.slice(0, 300) : ''));
}
function stopEngine() { const p = running.server; if (!p) return false; try { spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }); } catch { /* gone */ } running.server = null; running.ours = ''; return true; }
process.on('exit', stopEngine);

// ----- the model list: the add-on's own copy, or a newer one from the public releases repository -----
const LIST_OK = /^[a-z0-9][a-z0-9._-]{0,60}(:[a-z0-9._-]{1,40})?$/;
function cleanList(j) {
  if (!j || !Array.isArray(j.models) || !/^\d{4}-\d{2}-\d{2}$/.test(String(j.updated || ''))) return null;
  const models = j.models.filter((m) => m && LIST_OK.test(m.name) && typeof m.title === 'string' && m.bytes > 0).slice(0, 40)
    .map((m) => ({ name: m.name, title: m.title.slice(0, 40), bytes: Number(m.bytes), what: String(m.what || '').slice(0, 80), use: m.use === 'search' ? 'search' : 'helper', basic: m.basic === true, licence: String(m.licence || '').slice(0, 30) }));
  return models.length ? { updated: j.updated, models } : null;
}
function getText(url) {
  return new Promise((resolve, reject) => https.get(url, { headers: { 'User-Agent': 'Doughnut-Workspace' }, timeout: 8000 }, (res) => {
    if (res.statusCode !== 200) { res.resume(); return reject(plain('answered ' + res.statusCode)); }
    let s = ''; res.setEncoding('utf8'); res.on('data', (c) => { s += c; if (s.length > 200000) res.destroy(); }); res.on('end', () => resolve(s));
  }).on('error', reject).on('timeout', function () { this.destroy(plain('timed out')); }));
}
async function modelList(job, allowFetch) {
  const own = cleanList(JSON.parse(fs.readFileSync(path.join(__dirname, 'models.json'), 'utf8')));
  const saved = path.join(job.cache, 'models.json');
  let got = null; try { got = JSON.parse(fs.readFileSync(saved, 'utf8')); } catch { /* none yet */ }
  if (allowFetch && !T.sources && (!got || Date.now() - (got.at || 0) > 24 * 3600 * 1000)) {
    try { const j = cleanList(JSON.parse(await getText(LIST_URL))); fs.mkdirSync(job.cache, { recursive: true }); got = { at: Date.now(), list: j }; fs.writeFileSync(saved, JSON.stringify(got)); }
    catch { got = { ...(got || {}), at: Date.now() }; try { fs.writeFileSync(saved, JSON.stringify(got)); } catch { /* fine */ } }   // not published yet, or offline: try again tomorrow
  }
  const fetched = got && cleanList(got.list);
  return fetched && fetched.updated > own.updated ? fetched : own;
}

// The models on disk, for when the engine is not running (a regression test). Ollama keeps one small file per model, manifests\registry.ollama.ai\<namespace>\<name>\<tag>,
// listing its parts and their sizes (seen in its models folder, 0.40.16). Our copy's folder, or a user's own Ollama's
// (OLLAMA_MODELS, or .ollama\models in the user's folder).
function modelsOnDisk(job, engine) {
  const base = engine === 'theirs' ? (process.env.OLLAMA_MODELS || path.join(process.env.USERPROFILE || '', '.ollama', 'models')) : modelsDir(job);
  const root = path.join(base, 'manifests', 'registry.ollama.ai'), out = [];
  const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
  for (const ns of ls(root)) for (const name of ls(path.join(root, ns.name))) for (const tag of ls(path.join(root, ns.name, name.name))) {
    if (!tag.isFile()) continue;
    let m = null; try { m = JSON.parse(fs.readFileSync(path.join(root, ns.name, name.name, tag.name), 'utf8')); } catch { continue; }
    const size = ((m && m.layers) || []).reduce((a, l) => a + (Number(l.size) || 0), 0);
    out.push({ name: (ns.name === 'library' ? '' : ns.name + '/') + name.name + ':' + tag.name, size, details: {} });
  }
  return out;
}

// ----- what the screen asks -----
async function status(job, args) {
  const hw = await hardware(), v = await version(), list = await modelList(job, !!(args && args.checks));
  let installed = [], loaded = [];
  if (v) {
    try { installed = ((await api('GET', '/api/tags')) || {}).models || []; } catch { /* below */ }
    try { loaded = ((await api('GET', '/api/ps')) || {}).models || []; } catch { /* below */ }
  } else installed = modelsOnDisk(job, args && args.engine);
  const have = new Map(installed.map((m) => [m.name, m]));
  const shelf = list.models.map((m) => ({ ...m, fit: fit(m.bytes, hw), have: have.has(m.name) }));
  const others = installed.filter((m) => !list.models.some((x) => x.name === m.name)).map((m) => ({ name: m.name, title: m.name, bytes: m.size, what: [m.details && m.details.parameter_size, m.details && m.details.quantization_level].filter(Boolean).join(' · '), use: 'helper', other: true, fit: fit(m.size, hw), have: true }));
  return { hardware: hw, engine: { running: v, startedByApp: running.ours, own: { ready: ownReady(job), version: ENGINE.version, size: ENGINE.size }, theirs: theirsPath() },
    listUpdated: list.updated, models: [...shelf, ...others], loaded: loaded.map((m) => ({ name: m.name, vram: m.size_vram || 0, size: m.size || 0 })), busy: running.what };
}
async function pull(job, name) {
  if (running.ctl) throw plain(`it is already downloading ${running.what}; wait for it, or stop it`);
  const ctl = new AbortController(); running.ctl = ctl; running.what = name;
  const parts = new Map(); let failed = '';
  try {
    await api('POST', '/api/pull', { model: name, stream: true }, { timeout: 0, signal: ctl.signal, onLine: (l) => {
      if (l.error) failed = l.error;
      if (l.digest && l.total) parts.set(l.digest, { total: l.total, got: l.completed || 0 });
      const total = [...parts.values()].reduce((a, p) => a + p.total, 0), got = [...parts.values()].reduce((a, p) => a + p.got, 0);
      job.progress({ stage: /verifying|writing|removing/.test(l.status || '') ? 'check' : 'download', got, total });
    } });
    // Ollama says "pull model manifest: file does not exist" for a name its library does not have (a regression test: a misspelt name)
    if (failed) throw plain(/file does not exist|not found/i.test(failed) ? `Model not found: Ollama's library has no "${name}". Check the spelling at ollama.com/library` : failed);
    return true;
  } finally { running.ctl = null; running.what = ''; }
}

// ----- Describe (stage 4): a picture's description, written into its notes by the screen part, only when asked -----
// Checked in Ollama 0.40.16 (2026-11-23): /api/generate takes "images", a list of plain base64 strings (docs/api.md); its own
// program takes JPEG, PNG and WebP (cmd/interactive.go allowedTypes; the server turns WebP into PNG, llm/llama_server.go);
// /api/show gives "capabilities", "vision" for models that see (types/model/capability.go); "think": false is accepted by
// every model (only true is refused by models that do not think, server/routes.go), so thinking models answer at once.
const PICTURE_MAX = 20 * 1024 * 1024;
function pictureType(buf) {
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return '';
}
const DESCRIBE_PROMPT = 'Describe this picture for someone who cannot see it, so they can work with it. Say what it shows, how it is laid out, '
  + 'its colours and style, and copy any words in it exactly. Plain British English, no heading, under 150 words.';
async function describe(job, args) {
  const file = String((args && args.path) || ''), model = String((args && args.model) || '');
  if (!LIST_OK.test(model)) throw plain('no main model is in use: pick one in Settings > Local AI');
  let st; try { st = fs.statSync(file); } catch { throw plain('the picture could not be found on this PC'); }
  if (st.size > PICTURE_MAX) throw plain('the picture is over 20 MB; a smaller copy would describe the same');
  const buf = fs.readFileSync(file), type = pictureType(buf);
  if (!type) throw plain('Describe works on PNG, JPEG and WebP pictures; save a copy as one of those');
  await ensureEngine(job, args);
  const info = await api('POST', '/api/show', { model }).catch(() => null);
  if (info && Array.isArray(info.capabilities) && !info.capabilities.includes('vision')) throw plain(`${model} cannot see pictures; pick a main model marked "Text and pictures" in Settings > Local AI`);
  const began = Date.now();
  job.progress({ stage: 'describe' });
  // the first request loads the model onto the card, which can take a minute; the answer itself takes seconds
  const r = await api('POST', '/api/generate', { model, prompt: DESCRIBE_PROMPT, images: [buf.toString('base64')], stream: false, think: false, options: { num_predict: 400 } }, { timeout: 300000 });
  const text = String((r && r.response) || '').trim();
  if (!text) throw plain('the model gave no description');
  return { text, took: (Date.now() - began) / 1000, type };
}

// ----- meaning search (stage 5b; research and the maintainer's real check: design notes) -----
// Every page (split at its headings), card, HTML page, the notes beside files and every picture get a "meaning fingerprint"
// from the search model: 256 numbers, so things about the same idea sit close together, pictures included. They live in one
// plain file in Doughnut Cache (meaning-index.json), only changed pieces are redone, and deleting it rebuilds it.
// EmbeddingGemma 2's own wording (its model card): what is indexed "title: {title} | text: {content}", a search
// "task: search result | query: {text}", pictures with no words added. Ollama 0.40.16's /api/embed takes strings or
// { image } items and "dimensions" (api/types.go). 256 numbers lose little; 128 lose a lot with pictures (the card).
const DIMS = 256, PIECE_MAX = 1200, PICTURE_EXT = /\.(png|jpe?g|webp)$/i;
// The cut-off, from the maintainer's pictures (2026-11-23): right answers scored 0.66 to 0.78, unrelated ones 0.60 to 0.65. So a hit must
// reach FLOOR and come within NEAR of the best one; at most 8.
const FLOOR = 0.64, NEAR = 0.08, MOST = 8;
const indexFile = (job) => path.join(job.cache, 'meaning-index.json');
const meaning = { index: null, busy: null, done: 0, todo: 0, at: 0 };
function loadIndex(job, model) {
  if (meaning.index && meaning.index.model === model && meaning.index.file === indexFile(job)) return meaning.index;
  let j = null; try { j = JSON.parse(fs.readFileSync(indexFile(job), 'utf8')); } catch { /* none yet */ }
  meaning.index = j && j.model === model && j.dims === DIMS && j.pieces ? { ...j, file: indexFile(job) } : { model, dims: DIMS, pieces: {}, at: 0, file: indexFile(job) };
  // copied out byte by byte: a small Buffer is a slice of a shared block, so its .buffer is not just these numbers
  const asFloats = (s) => { const b = Buffer.from(s, 'base64'), f = new Float32Array(b.length / 4); new Uint8Array(f.buffer).set(b); return f; };
  meaning.index.vec = new Map(Object.entries(meaning.index.pieces).map(([k, p]) => [k, asFloats(p.v)]));
  return meaning.index;
}
function saveIndex(ix) {
  fs.mkdirSync(path.dirname(ix.file), { recursive: true });
  const tmp = ix.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ model: ix.model, dims: ix.dims, at: ix.at, pieces: ix.pieces })); fs.renameSync(tmp, ix.file);
}
const unit = (v) => { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return Float32Array.from(v, (x) => x / n); };
const sig = (s) => require('crypto').createHash('sha1').update(s).digest('hex').slice(0, 16);
const tidy = (s) => String(s).replace(/\s+/g, ' ').trim();
// What there is to find: { key, sig, text | image (a path), meta }
function piecesOf(w) {
  const out = [];
  for (const p of w.projects()) {
    const base = { pid: p.id, ptitle: p.title };
    for (const b of w.boards(p)) for (const it of w.board(p, b.id).items || []) {
      const words = tidy([it.title, it.text, it.url, ...(it.tags || [])].filter(Boolean).join(' ')); if (words.length < 3) continue;
      const text = `title: ${b.title} | text: ${words}`.slice(0, 4000);
      out.push({ key: `card|${p.id}|${b.id}|${it.id}`, sig: sig(text), text, meta: { ...base, kind: 'card', id: b.id, title: b.title, card: it.id, text: words.slice(0, 200) } });
    }
    const chunks = (kind, id, title, body) => {   // split at headings, and long stretches at blank lines
      let cur = [], start = 1, head = '';
      const flush = () => { const t = tidy(cur.join('\n')); if (t.length >= 3) { const text = `title: ${head ? title + ' › ' + head : title} | text: ${t}`.slice(0, 4000); out.push({ key: `${kind}|${p.id}|${id}|${start}`, sig: sig(text), text, meta: { ...base, kind, id, title, line: start, text: t.slice(0, 200) } }); } cur = []; };
      String(body).split('\n').forEach((l, i) => {
        const h = /^#{1,6}\s+(.+)$/.exec(l);
        if ((h || (!l.trim() && cur.join('\n').length > PIECE_MAX)) && cur.length) flush();
        if (!cur.length) start = i + 1;
        if (h) head = h[1].trim(); cur.push(l);
      });
      flush();
    };
    for (const pg of w.listPages(p.id)) { const t = w.pageText(p, pg.id); if (t != null) chunks('page', pg.id, pg.title, t); }
    for (const pg of w.listHtmlPages(p.id)) {
      const html = w.htmlText(p, pg.id); if (html == null) continue;
      chunks('html', pg.id, pg.title, html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'));
    }
    const files = w.assets(p), set = new Set(files), dir = w.assetsDir(p.id);
    for (const f of files) {
      if (/\.md$/i.test(f) && set.has(f.slice(0, -3))) { let t = ''; try { t = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; } chunks('notes', f.slice(0, -3), f.slice(0, -3).replace(/^\d+-/, ''), t.replace(/^#\s.*\n/, '')); }
      else if (PICTURE_EXT.test(f)) {
        let st; try { st = fs.statSync(path.join(dir, f)); } catch { continue; }
        if (st.size > PICTURE_MAX) continue;
        out.push({ key: `picture|${p.id}|${f}`, sig: `${st.size}:${Math.round(st.mtimeMs)}`, image: path.join(dir, f), meta: { ...base, kind: 'picture', id: f, title: f.replace(/^\d+-/, ''), text: '' } });
      }
    }
  }
  return out;
}
async function embed(model, input) {
  const r = await api('POST', '/api/embed', { model, input, dimensions: DIMS, truncate: true }, { timeout: 120000 });
  return ((r && r.embeddings) || []).map(unit);
}
// Brings the index up to date: new and changed pieces fingerprinted (texts 16 at a time, pictures one by one), gone ones
// dropped, saved as it goes. One at a time; a second call waits for the first.
async function refreshIndex(job, w, args) {
  if (meaning.busy) return meaning.busy;
  meaning.busy = (async () => {
    const model = String(args.searchModel || ''); if (!LIST_OK.test(model)) throw plain('no search model is downloaded: Settings > Local AI');
    const ix = loadIndex(job, model), now = piecesOf(w), keep = new Set(now.map((x) => x.key));
    for (const k of Object.keys(ix.pieces)) if (!keep.has(k)) { delete ix.pieces[k]; ix.vec.delete(k); }
    const todo = now.filter((x) => !ix.pieces[x.key] || ix.pieces[x.key].sig !== x.sig);
    meaning.todo = todo.length; meaning.done = 0;
    if (todo.length) await ensureEngine(job, args);
    const put = (x, v) => { ix.pieces[x.key] = { sig: x.sig, v: Buffer.from(v.buffer).toString('base64'), meta: x.meta }; ix.vec.set(x.key, v); meaning.done++; };
    let since = 0;
    const texts = todo.filter((x) => x.text);
    for (let i = 0; i < texts.length; i += 16) {
      const batch = texts.slice(i, i + 16), vs = await embed(model, batch.map((x) => x.text));
      batch.forEach((x, j) => { if (vs[j]) put(x, vs[j]); }); job.progress({ stage: 'index', done: meaning.done, total: meaning.todo });
      if ((since += batch.length) >= 200) { ix.at = Date.now(); saveIndex(ix); since = 0; }
    }
    for (const x of todo.filter((y) => y.image)) {
      let v; try { const buf = fs.readFileSync(x.image); if (!pictureType(buf)) { meaning.done++; continue; } [v] = await embed(model, [{ image: buf.toString('base64') }]); } catch { meaning.done++; continue; }   // one bad picture never stops the rest
      if (v) put(x, v); job.progress({ stage: 'index', done: meaning.done, total: meaning.todo });
      if (++since >= 20) { ix.at = Date.now(); saveIndex(ix); since = 0; }
    }
    ix.at = Date.now(); meaning.at = ix.at; saveIndex(ix);
    return { pieces: Object.keys(ix.pieces).length, added: todo.length };
  })();
  try { return await meaning.busy; } finally { meaning.busy = null; meaning.todo = 0; }
}
// The closest pieces to a search, after the cut-off; skip: keys already found by their words
async function searchMeaning(job, args) {
  const model = String(args.searchModel || ''), q = tidy(args.text || '').slice(0, 300);
  if (!LIST_OK.test(model) || q.length < 2) return [];
  const ix = loadIndex(job, model); if (!ix.vec.size) return [];
  await ensureEngine(job, args);
  const [qv] = await embed(model, ['task: search result | query: ' + q]); if (!qv) return [];
  const only = args.project ? String(args.project) : '', skip = new Set(Array.isArray(args.skip) ? args.skip : []);
  const scored = [];
  for (const [k, v] of ix.vec) {
    const m = ix.pieces[k].meta; if (only && m.pid !== only) continue;
    let s = 0; for (let i = 0; i < DIMS; i++) s += qv[i] * v[i];
    scored.push({ ...m, score: Math.round(s * 1000) / 1000, key: k });
  }
  scored.sort((a, b) => b.score - a.score);
  const best = scored.length ? scored[0].score : 0, seen = new Set(), out = [];
  for (const h of scored) {
    if (h.score < FLOOR || h.score < best - NEAR || out.length >= MOST) break;
    const where = `${h.kind === 'picture' || h.kind === 'notes' ? 'file' : h.kind}|${h.pid}|${h.id}|${h.card || ''}`;   // one row per page, card or file
    if (seen.has(where) || skip.has(where)) continue; seen.add(where); out.push(h);
  }
  return out;
}

doughnut.register('local-ai', (d) => {
  d.screen.handle('describe', async (args, job) => describe(job, args));
  // meaning search: the index (kept up to date by the screen part) and a search
  d.screen.handle('index', async (args, job) => refreshIndex(job, d.workspace, args || {}));
  d.screen.handle('index-status', async (args, job) => { const ix = args && LIST_OK.test(String(args.searchModel || '')) ? loadIndex(job, String(args.searchModel)) : null; return { pieces: ix ? Object.keys(ix.pieces).length : 0, at: ix ? ix.at : 0, busy: !!meaning.busy, done: meaning.done, todo: meaning.todo }; });
  d.screen.handle('index-reset', async (args, job) => { if (meaning.busy) throw plain('the search index is being updated; try again when it has finished'); fs.rmSync(indexFile(job), { force: true }); meaning.index = null; return true; });
  d.screen.handle('search', async (args, job) => searchMeaning(job, args || {}));
  // the agents' side: things about the same idea in other words, when find's exact words miss them
  d.tools.add({ name: 'find_by_meaning', description: 'Find things about the same idea in other words: pages, cards, notes and pictures, ranked by closeness. Use when find\'s exact words miss. Runs on this PC (Local AI), nothing sent anywhere.',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'What you are looking for, in plain words, e.g. "warm light on the glaze"' }, project: { type: 'string', description: 'Optional: only this project' } }, required: ['text'] },
    async run(a) {
      const w = d.workspace, prefs = (await d.data.load().catch(() => null)) || {}, root = w.root(), home = path.dirname(root);
      const job = { root, tools: path.join(home, 'Doughnut Tools', 'local-ai'), cache: path.join(home, 'Doughnut Cache', 'local-ai'), progress: () => {} };
      const searchModel = String(prefs.searchModel || ''); if (!searchModel) throw w.answer('Search by meaning needs Local AI\'s search model: the person can download it in Settings > Local AI. Use find for exact words meanwhile.');
      const only = a.project ? w.project(a.project) : null;
      const engine = prefs.engine || (!ownReady(job) && theirsPath() ? 'theirs' : 'own');   // as Settings > Local AI picks it
      const hits = await searchMeaning(job, { searchModel, text: a.text, project: only ? only.id : '', engine, keepAlive: prefs.keepAlive });
      if (!hits.length) return `Nothing close enough to "${a.text}"${only ? ' in ' + only.title : ''} by meaning. Try find for exact words, or other words.`;
      const where = (h) => h.kind === 'card' ? `card on the board "${h.title}" (card id ${h.card})` : h.kind === 'page' ? `page "${h.title}", from line ${h.line}` : h.kind === 'html' ? `HTML page "${h.title}"` : h.kind === 'notes' ? `the notes of ${h.id}, from line ${h.line}` : `the picture ${h.id} (in assets)`;
      return `About the same idea as "${a.text}", closest first:\n` + hits.map((h) => `- ${h.ptitle}: ${where(h)}${h.text ? ': ' + h.text.slice(0, 120) : ''} (closeness ${h.score})`).join('\n');
    } });
  d.screen.handle('status', async (args, job) => status(job, args));
  d.screen.handle('get-engine', async (args, job) => {
    if (ownReady(job)) return true;
    if (running.ctl) throw plain(`it is already downloading ${running.what}`);
    const ctl = new AbortController(); running.ctl = ctl; running.what = 'the engine';
    const zip = path.join(job.cache, 'downloads', 'ollama-windows-amd64.zip'), tmp = engineDir(job) + '.unpacking';
    try {
      await d.downloads.download(ENGINE.url, zip, { sha256: ENGINE.sha256, size: ENGINE.size, signal: ctl.signal, allowFile: !!T.sources, onProgress: (p) => job.progress({ stage: 'download', ...p }) });
      job.progress({ stage: 'unpack' });
      await d.downloads.unpack(zip, tmp, ctl.signal);
      if (!has(path.join(tmp, 'ollama.exe'))) throw plain('the download did not hold ollama.exe, so it cannot be used');
      fs.rmSync(engineDir(job), { recursive: true, force: true }); fs.renameSync(tmp, engineDir(job));
      fs.writeFileSync(markFile(engineDir(job)), ENGINE.sha256 + '\n' + ENGINE.url + '\n');
      return true;
    } finally { running.ctl = null; running.what = ''; fs.rmSync(zip, { force: true }); fs.rmSync(tmp, { recursive: true, force: true }); }
  });
  // the engine's address and how much it can hold, for the agents started on it; an engine started outside the app keeps its
  // own setting, which the app cannot read, so it is taken as 32K (Settings > Local AI asks for at least that)
  d.screen.handle('start', async (args, job) => { await ensureEngine(job, args || {}); return { host: HOST, context: running.server && running.context ? running.context : 32768 }; });
  d.screen.handle('stop', async () => stopEngine());
  d.screen.handle('pull', async (args, job) => {
    const name = String((args && args.name) || '').trim().toLowerCase();
    if (!LIST_OK.test(name)) throw plain(`Model not found: "${name}" is not a name Ollama uses. Names look like qwen3.5:4b (no spaces)`);
    await ensureEngine(job, args);
    return pull(job, name);
  });
  d.screen.handle('cancel', async () => { if (running.ctl) running.ctl.abort(); return true; });
  d.screen.handle('remove', async (args, job) => { await ensureEngine(job, args || {}); await api('DELETE', '/api/delete', { model: String(args.name) }); return true; });
  d.screen.handle('unload', async (args) => { for (const m of [].concat((args && args.names) || [])) await api('POST', '/api/generate', { model: String(m), keep_alive: 0 }).catch(() => {}); return true; });
  // a model file on this PC (.gguf): a Modelfile pointing at it, and Ollama's own "create"
  d.screen.handle('import', async (args, job) => {
    const file = String((args && args.file) || ''), name = String((args && args.name) || '').trim().toLowerCase();
    if (!has(file) || !/\.gguf$/i.test(file)) throw plain('pick a .gguf model file');
    if (!LIST_OK.test(name)) throw plain('give it a short name: small letters, numbers, dots and dashes');
    await ensureEngine(job, args);
    const exe = T.engine ? '' : running.ours === 'theirs' || args.engine === 'theirs' ? theirsPath() : ownExe(job);
    if (!T.engine && !has(exe)) throw plain('importing needs the engine program itself, which was not found');
    fs.mkdirSync(job.cache, { recursive: true });
    const mf = path.join(job.cache, 'Modelfile'); fs.writeFileSync(mf, `FROM "${file.replace(/"/g, '')}"\n`);
    running.what = name;
    try {
      await new Promise((resolve, reject) => {
        const env = { ...process.env, OLLAMA_HOST: HOST };
        const p = T.engine ? spawn(process.execPath, [T.engine, 'create', name, '-f', mf], { windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }) : spawn(exe, ['create', name, '-f', mf], { windowsHide: true, env });
        let err = ''; p.stderr.on('data', (b) => { err = (err + b).slice(-600); });
        p.on('error', (e) => reject(plain('the engine program could not start: ' + e.message)));
        p.on('close', (code) => (code === 0 ? resolve() : reject(plain(`it could not be imported (code ${code}${err.trim() ? ': ' + err.trim().split(/\r?\n/).pop().slice(0, 200) : ''})`))));
      });
    } finally { running.what = ''; fs.rmSync(mf, { force: true }); }
    return true;
  });
});
