// The preview address (2026-10-22): HTML pages for browser tools outside the app, such as Playwright MCP (a regression test:
// Playwright refuses file:// addresses, and a plain web server showed pages without the theme). Read-only, this PC only,
// a random key per run, the same kit and rules as the sealed box, scoped to the page's own project.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
export const title = 'Pages: the preview address for browser tools';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const pages = path.join(t.ROOT, 'Project files', 'sample-project', 'pages'), file = path.join(pages, 'preview-check.html');
  const get = (url, opts = {}) => new Promise((ok) => {
    const u = new URL(url), req = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: opts.method || 'GET', headers: opts.headers || {} }, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: b })); });
    req.on('error', (e) => ok({ status: 0, body: e.message })); req.end();
  });
  const ag = t.agent();
  try {
    fs.writeFileSync(file, '<!doctype html><html><head><title>Preview check</title><link rel="stylesheet" href="/kit/doughnut.css"></head><body><main class="k-page"><h1>Here</h1><img id="pic" src="../assets/sunrise.png"></main><script>document.body.dataset.ran = "yes";</script></body></html>');
    await t.sleep(500); await p.ev(`refreshProjects().then(() => true)`);
    let r = await ag.call('read_page', { project: 'Sample Project', page: 'Preview check (HTML)' });
    const url = (/use (http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/p[0-9a-f]{16}\/pages\/preview-check\.html)/.exec(r.text) || [])[1];
    t.ok('read_page gives an HTML page\'s preview address: this PC only, with a key, for browser tools such as Playwright', !!url && /such as Playwright/.test(r.text), r.text.slice(0, 500));
    if (!url) return;
    t.ok('the pages guide tells agents to use that address, not the file (the maintainer test: Claude Code read the file and started its own server)', /browser tool \(such as Playwright\), use the address read_page gives you/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Pages.md'), 'utf8')));
    const pg = await get(url);
    t.ok('the page is served, with the sealed box\'s rules scoped to its own project', pg.status === 200 && /default-src 'none'/.test(pg.headers['content-security-policy']) && pg.headers['content-security-policy'].includes(url.replace(/pages\/.*$/, '')) && /Preview check/.test(pg.body), J({ status: pg.status, csp: pg.headers['content-security-policy'] }));
    t.ok('its kit link points beside it, and the kit carries the theme', /href="\.\.\/kit\/doughnut\.css"/.test(pg.body) && /--k-bg:/.test((await get(url.replace(/pages\/.*$/, 'kit/doughnut.css'))).body));
    t.ok('its pictures are served', (await get(url.replace(/pages\/.*$/, 'assets/sunrise.png'))).status === 200);
    // a real browser window (the kind of thing Playwright drives) shows it themed, with its script and picture working
    const seen = await t.main.ev(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const w = new BrowserWindow({ show: false, webPreferences: { partition: 'kit-preview' } });
      try { await w.loadURL(${J(url)}); for (let i = 0; i < 25; i++) { const s = await w.webContents.executeJavaScript("JSON.stringify({ bg: getComputedStyle(document.body).backgroundColor, ran: document.body.dataset.ran || '', pic: document.getElementById('pic').naturalWidth })"); const o = JSON.parse(s); if (o.pic && o.ran) return s; await new Promise((x) => setTimeout(x, 200)); } return await w.webContents.executeJavaScript("JSON.stringify({ bg: getComputedStyle(document.body).backgroundColor, ran: document.body.dataset.ran || '', pic: document.getElementById('pic').naturalWidth })"); } finally { w.destroy(); } })()`);
    const o = JSON.parse(seen), theme = await p.ev(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`);
    t.ok('a browser outside the app shows it as you see it: the theme\'s background, its script running, its picture loading', o.ran === 'yes' && o.pic > 0 && o.bg !== 'rgba(0, 0, 0, 0)' && o.bg !== 'rgb(255, 255, 255)', J({ o, theme }));
    // what it refuses
    const base = url.replace(/pages\/.*$/, '');
    t.ok('a wrong key gets nothing', (await get(url.replace(/\/[0-9a-f]{32}\//, '/' + '0'.repeat(32) + '/'))).status === 404);
    t.ok('nothing can be changed (read only)', (await get(url, { method: 'POST' })).status === 405);
    t.ok('a page posing as this PC under another name is turned away (DNS rebinding)', (await get(url, { headers: { Host: 'evil.example:80' } })).status === 403);
    t.ok('no way out of the project folder', [400, 404].includes((await get(base + 'assets/%2e%2e/%2e%2e/project.json')).status) && (await get(base + 'project.json')).status === 404);
    await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);   // the Ask pop-up, answered yes
    r = await ag.call('write_page', { project: 'Sample Project', page: 'Preview made.html', content: '<!doctype html><html><head><title>Preview made</title></head><body>x</body></html>' });
    t.ok('write_page gives the address of a new HTML page too', /use http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/p[0-9a-f]{16}\/pages\/preview-made\.html/.test(r.text), r.text);
  } finally {
    await p.ev(`if (window.__realAsk) askAgentChange = window.__realAsk; true`);
    ag.end(); fs.rmSync(file, { force: true }); fs.rmSync(path.join(pages, 'preview-made.html'), { force: true });
  }
};
