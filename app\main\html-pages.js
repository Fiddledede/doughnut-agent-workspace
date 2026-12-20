// HTML showcase pages (to-do 9, stage 3): ".html" files in a project's pages folder, shown in a sealed box.
// The screen shows them in a sandboxed frame (scripts allowed, nothing else) loaded from the app's own "dwh:" address:
// dwh://<code>/pages/<file>.html, where <code> stands for one project, so the page's rules (a strict Content Security
// Policy sent with it) can allow that project's own files and nothing else: no internet, no other project, no app.
// Links out of the box open in the browser; nothing else may move the frame away (checked in tests on 2026-10-21).
const { ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { inside } = require('../backup');
const { assetsDir, htmlFile, listHtmlPages, pagesDir, pdir, projectList, writeText } = require('./util');

const HTML_MAX = 5 * 1048576;   // an HTML page over 5 MB is refused (agents read these, so big pages are costly too)
const codeOf = (pid) => 'p' + crypto.createHash('sha1').update(String(pid)).digest('hex').slice(0, 16);
const pidOf = (code) => { const e = projectList().find((x) => codeOf(x.name) === code); return e ? e.name : null; };
// The rules sent with every page: its own project's files only, scripts and styles written in the page, no network.
const pageRules = (code) => {
  const own = `dwh://${code}`;
  return [`default-src 'none'`, `script-src 'unsafe-inline' ${own}`, `style-src 'unsafe-inline' ${own}`, `img-src ${own} data: blob:`, `media-src ${own} data: blob:`,
    `font-src ${own} data:`, `connect-src ${own}`, `worker-src blob:`, `frame-src 'none'`, `object-src 'none'`, `form-action 'none'`, `base-uri 'none'`].join('; ');
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.m4a': 'audio/mp4',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8' };
function startHtmlProtocol(protocol) {
  const reply = (status, body, type, extra) => new Response(body, { status, headers: { 'Content-Type': type || 'text/plain', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(extra || {}) } });
  protocol.handle('dwh', async (req) => {
    try {
      const u = new URL(req.url), code = u.host, pid = pidOf(code);
      if (!pid) return reply(404, 'No such project');
      const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (parts.some((x) => x === '..' || x === '.')) return reply(400, 'Bad address');
      if (parts[0] === 'kit' && parts.length === 2 && parts[1] === 'doughnut.css') return reply(200, require('./style-kit').kitCss(pid), 'text/css; charset=utf-8');   // the style kit (main/style-kit.js)
      // offer_choices mock-ups (main/mcp-tools.js), waiting in the project's hidden .choices folder: sealed like a page, and
      // told to read their links as if they were in pages/ (so ../assets/<file> and /kit/doughnut.css work as on a page)
      if (parts[0] === 'choices' && parts.length === 3 && /^[a-z0-9]{4,30}$/.test(parts[1]) && /^[1-9]\d?\.html$/.test(parts[2])) {
        const f = path.join(pdir(pid), '.choices', parts[1], parts[2]); if (!fs.existsSync(f)) return reply(404, 'Not found');
        const html = withLinks(fs.readFileSync(f)).replace(/<head[^>]*>/i, (h) => h + `<base href="dwh://${code}/pages/">`);
        return reply(200, html, TYPES['.html'], { 'Content-Security-Policy': pageRules(code).replace("base-uri 'none'", `base-uri dwh://${code}`) });
      }
      let base, file;
      if (parts[0] === 'pages' && parts.length === 2 && /\.html$/i.test(parts[1])) { base = pagesDir(pid); file = path.join(base, parts[1]); }
      else if (parts[0] === 'assets' && parts.length >= 2) { base = assetsDir(pid); file = path.join(base, ...parts.slice(1)); }
      else return reply(404, 'Not found');
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return reply(404, 'Not found');
      const real = fs.realpathSync(file); if (!inside(real, fs.realpathSync(base))) return reply(403, 'Outside the project');
      const type = TYPES[path.extname(real).toLowerCase()]; if (!type) return reply(403, 'This kind of file is not served');
      if (parts[0] === 'pages') return reply(200, withLinks(fs.readFileSync(real)), type, { 'Content-Security-Policy': pageRules(code) });
      const r = await net.fetch(pathToFileURL(real).href, { headers: req.headers });   // passes a Range ask through, so videos can be skipped through
      // the box has no origin of its own, so its reads count as from elsewhere: allowed here, while its rules stop it asking any other project
      return new Response(r.body, { status: r.status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*', ...(r.headers.get('content-range') ? { 'Content-Range': r.headers.get('content-range'), 'Accept-Ranges': 'bytes' } : {}) } });
    } catch (err) { return reply(500, String(err && err.message || err)); }
  });
}
// The box can never show a web page: the app window's own rules allow frames from dwh: only (index.html, frame-src),
// so a page that sends its frame to the web gets a blank frame, and nothing is fetched (tested 2026-10-21). For links
// the person clicks, a small script added to each page as it is served hands web links to the app, which opens them in
// the browser (OPEN_LINKS, below; the screen checks the message comes from the box and opens only http and https).
const OPEN_LINKS = `<script>document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a||!/^https?:/i.test(a.href))return;e.preventDefault();parent.postMessage({doughnutOpen:a.href},'*');},true);</script>`;
const withLinks = (html) => { const s = html.toString('utf8'), m = /<head[^>]*>/i.exec(s); return m ? s.slice(0, m.index + m[0].length) + OPEN_LINKS + s.slice(m.index + m[0].length) : s.replace(/^(\s*<!doctype[^>]*>)?/i, (d) => d + OPEN_LINKS); };

// ----- The preview address (2026-10-22): the same pages for a browser outside the app, such as Playwright MCP -----
// Playwright refuses file:// addresses, and a plain web server shows pages without the theme (/kit/doughnut.css is made by
// the app). So while the app is open it serves HTML pages read-only, on this PC only (127.0.0.1), at
// http://127.0.0.1:<port>/<key>/<code>/pages/<file>.html: a random key for each run of the app (an address cannot be
// guessed), the same kit, and the same rules as the sealed box, scoped to that project's own path. Agents get the address
// from read_page and write_page. Started on first use.
let preview = null;   // { server, port, key, ready }
function startPreview() {
  if (preview) return preview.ready;
  const http = require('http'), key = crypto.randomBytes(16).toString('hex');
  preview = { key, port: 0 };
  const send = (res, status, body, type, extra) => { res.writeHead(status, { 'Content-Type': type || 'text/plain', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(extra || {}) }); res.end(body); };
  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Read only');
      if (req.headers.host !== `127.0.0.1:${preview.port}`) return send(res, 403, 'Wrong host');   // a web page posing as this PC (DNS rebinding) is turned away
      const parts = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const k = Buffer.from(String(parts[0] || '')), want = Buffer.from(key);
      if (k.length !== want.length || !crypto.timingSafeEqual(k, want)) return send(res, 404, 'Not found');
      const code = parts[1], pid = code && pidOf(code); if (!pid) return send(res, 404, 'No such project');
      if (require('./util').readJson(require('./state').S.settingsFile, {}).htmlPages === false) return send(res, 403, 'HTML pages are switched off in this workspace');
      const rest = parts.slice(2); if (rest.some((x) => x === '..' || x === '.')) return send(res, 400, 'Bad address');
      const own = `http://127.0.0.1:${preview.port}/${key}/${code}/`;
      if (rest[0] === 'kit' && rest.length === 2 && rest[1] === 'doughnut.css') return send(res, 200, require('./style-kit').kitCss(pid), 'text/css; charset=utf-8');
      let base, file;
      if (rest[0] === 'pages' && rest.length === 2 && /\.html$/i.test(rest[1])) { base = pagesDir(pid); file = path.join(base, rest[1]); }
      else if (rest[0] === 'assets' && rest.length >= 2) { base = assetsDir(pid); file = path.join(base, ...rest.slice(1)); }
      else return send(res, 404, 'Not found');
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found');
      const real = fs.realpathSync(file); if (!inside(real, fs.realpathSync(base))) return send(res, 403, 'Outside the project');
      const type = TYPES[path.extname(real).toLowerCase()]; if (!type) return send(res, 403, 'This kind of file is not served');
      if (rest[0] === 'pages') {
        // pages link the kit as "/kit/doughnut.css" (from the top of their own sealed address); here it sits beside pages/
        const html = withLinks(fs.readFileSync(real)).replace(/(["'(])\/kit\/doughnut\.css/g, '$1../kit/doughnut.css');
        return send(res, 200, req.method === 'HEAD' ? '' : html, type, { 'Content-Security-Policy': pageRules(code).split(`dwh://${code}`).join(own) });
      }
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': fs.statSync(real).size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(real).pipe(res);
    } catch (err) { send(res, 500, String(err && err.message || err)); }
  });
  preview.server = server;
  preview.ready = new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', () => { preview.port = server.address().port; ok(preview); }); });
  preview.ready.catch(() => { preview = null; });
  return preview.ready;
}
// the address of one HTML page, for agents; '' when it cannot be served
async function previewUrl(pid, fileName) {
  try { const p = await startPreview(); return `http://127.0.0.1:${p.port}/${p.key}/${codeOf(pid)}/pages/${encodeURIComponent(fileName)}`; } catch { return ''; }
}

ipcMain.handle('html-page-url', (e, pid, id) => {
  const f = htmlFile(pid, id); if (!fs.existsSync(f)) return { missing: true };
  return { url: `dwh://${codeOf(pid)}/pages/${encodeURIComponent(path.basename(f))}` };
});
ipcMain.handle('html-page-text', (e, pid, id) => {
  const f = htmlFile(pid, id); if (!fs.existsSync(f)) return { missing: true };
  if (fs.statSync(f).size > HTML_MAX) return { error: 'This HTML page is over 5 MB, too big to show as text here.' };
  return { text: fs.readFileSync(f, 'utf8'), mtime: fs.statSync(f).mtimeMs };
});
ipcMain.handle('html-page-save', (e, pid, id, text) => {
  const f = htmlFile(pid, id); text = String(text == null ? '' : text);
  if (!fs.existsSync(f)) return { error: 'The page was not found. It may have been renamed or deleted.' };
  if (Buffer.byteLength(text) > HTML_MAX) return { error: 'An HTML page can be at most 5 MB.' };
  writeText(f, text); return { ok: true };
});
ipcMain.handle('html-page-delete', async (e, pid, id) => {
  const f = htmlFile(pid, id); if (!fs.existsSync(f)) return { ok: true };
  const r = require('./deleted').hold([{ pid, kind: 'html', id }], null); return { ok: true, batch: r.batch };   // to Recently deleted
});
// Which of the app's own HTML pages an address points to, as { pid, id }, or null: the frame's dwh://<code>/pages/<file>,
// or the browser address http://127.0.0.1:<port>/<key>/<code>/pages/<file> (its port and key change each run, so only
// <code> is read: an old link still finds its page). Used to open such links in the app (main/window.js).
function ownPageLink(url) {
  let u; try { u = new URL(String(url)); } catch { return null; }
  let code = '', rest = '';
  if (u.protocol === 'dwh:') { code = u.hostname; rest = u.pathname; } else if (u.protocol === 'http:' && u.hostname === '127.0.0.1') { const m = /^\/[^/]+\/(p[0-9a-f]{16})(\/.*)$/.exec(u.pathname); if (!m) return null; code = m[1]; rest = m[2]; } else return null;
  const m = /^\/pages\/([^/]+\.html)$/i.exec(rest); if (!m) return null;
  const pid = pidOf(code); if (!pid) return null;
  let file; try { file = decodeURIComponent(m[1]); } catch { return null; }
  if (/[\\/]|\.\./.test(file) || !fs.existsSync(path.join(pagesDir(pid), file))) return null;
  return { pid, id: file.replace(/\.html$/i, '') };
}
// The address to link to a page from another HTML page: stays the same between runs (a regression test 2026-11-07)
const pageLink = (pid, fileName) => `dwh://${codeOf(pid)}/pages/${encodeURIComponent(fileName)}`;
Object.assign(module.exports, { listHtmlPages, startHtmlProtocol, htmlFile, codeOf, ownPageLink, pageLink, pageRules, previewUrl, HTML_MAX });
