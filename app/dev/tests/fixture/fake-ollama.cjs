// The test kit's stand-in for Ollama (Local AI, feature area). "serve" answers the parts of Ollama's API the add-on uses,
// as docs/api.md describes them (v0.40.16): /api/version, /api/tags, /api/ps, /api/pull (a stream of lines with total and
// completed), /api/delete, /api/generate with keep_alive 0. "create <name> -f <Modelfile>" asks the stand-in server to add it.
// The server writes the settings it was started with to engine-env.json next to DOUGHNUT_LOCALAI_TEST_LOG, for the checks.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const [cmd, ...rest] = process.argv.slice(2);
const host = String(process.env.OLLAMA_HOST || '127.0.0.1:11434'), port = Number(host.split(':').pop());
const SIZES = { 'qwen3.5:4b': 3324173757, 'qwen3.5:2b': 2683396637, 'qwen3.5:9b': 6550825373, 'gemma4:12b': 8021618699, 'embeddinggemma-2:440m': 671047851, 'kit-extra:1': 1500000000 };

if (cmd === 'serve') {
  const log = process.env.DOUGHNUT_LOCALAI_TEST_LOG;
  if (log) fs.writeFileSync(path.join(path.dirname(log), 'engine-env.json'), JSON.stringify({ OLLAMA_HOST: process.env.OLLAMA_HOST, OLLAMA_NO_CLOUD: process.env.OLLAMA_NO_CLOUD, OLLAMA_MODELS: process.env.OLLAMA_MODELS || '', OLLAMA_KEEP_ALIVE: process.env.OLLAMA_KEEP_ALIVE, OLLAMA_CONTEXT_LENGTH: process.env.OLLAMA_CONTEXT_LENGTH }));
  const models = new Map(), loaded = new Set();
  const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j = {}; try { j = JSON.parse(body || '{}'); } catch { /* none */ }
      const u = req.url;
      if (u === '/api/version') return send(res, 200, { version: '0.0.0-kit' });
      if (u === '/api/tags') return send(res, 200, { models: [...models.values()] });
      if (u === '/api/ps') return send(res, 200, { models: [...loaded].map((n) => ({ name: n, model: n, size: models.get(n).size, size_vram: models.get(n).size })) });
      if (u === '/api/delete') { if (!models.delete(j.model)) return send(res, 404, { error: `model '${j.model}' not found` }); loaded.delete(j.model); return send(res, 200, {}); }
      if (u === '/api/generate' && j.keep_alive === 0) { loaded.delete(j.model); return send(res, 200, { done: true }); }
      // Describe (stage 4): what a model can do, and an answer about a picture; the request is written down for the checks
      // meaning search (stage 5b): a stand-in fingerprint, the words of each item (a picture's: words written in its bytes)
      // spread over the asked-for numbers, so things sharing words come out close; the model's own wording is taken off first
      if (u === '/api/embed') {
        const dims = j.dimensions || 768, items = Array.isArray(j.input) ? j.input : [j.input];
        const vec = (it) => {
          const text = typeof it === 'string' ? it : it && it.image ? Buffer.from(it.image, 'base64').toString('latin1') : String((it && it.text) || '');
          const words = text.replace(/^task: search result \| query: /, '').replace(/^title: [^|]*\| text: /, '').toLowerCase().match(/[a-z]{3,}/g) || [];
          const v = new Array(dims).fill(0); for (const w of new Set(words)) { let h = 7; for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0; v[h % dims] += 1; }
          return v;
        };
        return send(res, 200, { model: j.model, embeddings: items.map(vec) });
      }
      if (u === '/api/show') return send(res, 200, { capabilities: /^kit-/.test(j.model) ? ['completion'] : ['completion', 'vision', 'thinking'] });
      if (u === '/api/generate') {
        const log = process.env.DOUGHNUT_LOCALAI_TEST_LOG;
        if (log) fs.writeFileSync(path.join(path.dirname(log), 'generate.json'), JSON.stringify({ ...j, images: (j.images || []).map((x) => x.length) }));
        if (!models.has(j.model)) return send(res, 404, { error: `model '${j.model}' not found` });
        loaded.add(j.model); return send(res, 200, { model: j.model, response: 'A stand-in picture: a pink doughnut on a blue plate, with the words "KIT TEST" along the top.', done: true });
      }
      if (u === '/kit/create') { models.set(j.model, { name: j.model, model: j.model, size: 2000000000, details: { parameter_size: '3B', quantization_level: 'Q4_K_M' } }); return send(res, 200, {}); }
      if (u === '/api/pull') {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        if (!SIZES[j.model]) { res.end(JSON.stringify({ error: 'pull model manifest: file does not exist' }) + '\n'); return; }
        const total = SIZES[j.model], steps = [0, 0.3, 0.7, 1];
        res.write(JSON.stringify({ status: 'pulling manifest' }) + '\n');
        let i = 0; const t = setInterval(() => {
          if (i < steps.length) { res.write(JSON.stringify({ status: 'pulling kit', digest: 'sha256:kit', total, completed: Math.round(total * steps[i]) }) + '\n'); i++; return; }
          clearInterval(t); res.write(JSON.stringify({ status: 'verifying sha256 digest' }) + '\n'); res.end(JSON.stringify({ status: 'success' }) + '\n');
          models.set(j.model, { name: j.model, model: j.model, size: total, details: { parameter_size: '4B', quantization_level: 'Q4_K_M' } }); loaded.add(j.model);
          if (process.env.OLLAMA_MODELS) {   // the small file Ollama keeps per model, as it lays it out (manifests\registry.ollama.ai\library\<name>\<tag>)
            const [n, tag] = j.model.split(':'), d = path.join(process.env.OLLAMA_MODELS, 'manifests', 'registry.ollama.ai', 'library', n);
            fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, tag || 'latest'), JSON.stringify({ schemaVersion: 2, layers: [{ size: total }] }));
          }
        }, 120);
        return;
      }
      send(res, 404, { error: 'not found' });
    });
  }).listen(port, '127.0.0.1');
} else if (cmd === 'create') {
  const name = rest[0], mf = rest[rest.indexOf('-f') + 1];
  const from = /^FROM "(.*)"$/m.exec(fs.readFileSync(mf, 'utf8'));
  if (!from || !fs.existsSync(from[1])) { process.stderr.write('Error: no such file\n'); process.exit(1); }
  const data = JSON.stringify({ model: name });
  const req = http.request({ host: '127.0.0.1', port, path: '/kit/create', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, (res) => { res.resume(); res.on('end', () => process.exit(res.statusCode === 200 ? 0 : 1)); });
  req.on('error', () => process.exit(1)); req.end(data);
}
