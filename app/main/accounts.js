// Connected accounts (feature area; agreed with the maintainer 2026-11-14, design notes F6
// and F8): sites with an official sign-in for apps, so agents can fetch what an account gives (original files) without
// ever seeing the pass. Freesound first. Only official routes, never a faked login.
// Freesound (freesound.org/docs/api/authentication.html, read 2026-11-14): OAuth2 with PKCE (S256), a public client, so
// no secret ships in the app. Each person registers their own free API credential (its own allowance, under the terms
// they accepted) and enters its client id and the redirect address Freesound gave them. Sign-in happens in their own
// browser; Freesound then shows a code (or lands on their redirect address with ?code=), which they paste here. Access
// lasts 24 hours; a refresh gives a new pair, both saved at once. Tokens live in the key store (main/keys.js).
const { app, ipcMain, shell } = require('electron');
const crypto = require('crypto');
const path = require('path');
const { readJson, toWin, writeJson } = require('./util');
const Keys = require('./keys');

const FS0 = 'https://freesound.org/apiv2', FS = () => (globalThis.__kit && globalThis.__kitFreesound) || FS0;   // the test kit points it at a stand-in server
const SITES = { freesound: { name: 'Freesound', apply: 'https://freesound.org/apiv2/apply', about: 'Sound effects and recordings. Signed in, agents can fetch the original files (without it, only previews).' } };
const FILE = () => path.join(app.getPath('userData'), 'accounts.json');
const cfg = () => { const j = readJson(FILE(), null); return j && typeof j.accounts === 'object' && j.accounts ? j.accounts : {}; };
const saveCfg = (a) => writeJson(FILE(), { note: 'Connected accounts of Doughnut Workspace: which site and whose. The passes themselves are in keys.json, encrypted.', accounts: a });
const pending = new Map();   // site -> { verifier, state, at }
// The address Freesound sends your browser back to (the maintainer's idea, 2026-11-14: no copying): while you connect, the app listens
// there, on this PC only, takes the code itself and finishes. A fixed port, because the address you register must match
// exactly; if something else holds it, pasting the address still works.
const CATCH_PORT = 47823, CALLBACK = `http://localhost:${CATCH_PORT}/doughnut-freesound`;
let catcher = null;   // { servers, site, timer } while a sign-in waits
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function post(url, form) {
  const { net } = require('electron');
  const r = await net.fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(form).toString() });
  let j = null, text = ''; try { text = await r.text(); j = JSON.parse(text); } catch { j = null; }
  if (!r.ok || !j || !j.access_token) {
    // its own words, so the reason shows (a regression test 2026-11-14: "Freesound said no", with nothing to go on)
    const why = (j && (j.error_description || j.error || j.detail)) || String(text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) || r.statusText;
    require('./util').logProblem('Freesound', `Signing in was refused (${r.status}): ${why}`);
    throw new Error(`Freesound said no (${r.status}: ${why}).` + (/client|secret|credential/i.test(why) ? ' Your credential may need its client secret: add it under Freesound, then Connect again.' : /grant|code|expired|redirect/i.test(why) ? ' Press Connect again: a code works once, for 10 minutes, and the callback address must match the one you registered exactly.' : ''));
  }
  return j;
}
const secretFor = async (site) => (await Keys.get('secret.' + site)) || '';
const saveTokens = (site, j) => Keys.set('account.' + site, JSON.stringify({ access: j.access_token, refresh: j.refresh_token || '', expires: Date.now() + (Number(j.expires_in) || 86400) * 1000 }), `${SITES[site].name}: your connected account`);

// The person's sign-in: their own browser, then the code they paste
function start(site) {
  const c = cfg()[site] || {};
  if (!SITES[site]) throw new Error('not a site the app knows');
  if (!c.clientId) throw new Error('Enter your client id first.');
  const verifier = b64url(crypto.randomBytes(48)), state = b64url(crypto.randomBytes(16));
  pending.set(site, { verifier, state, at: Date.now() });
  const redirect = c.redirect || CALLBACK;
  const q = new URLSearchParams({ client_id: c.clientId, response_type: 'code', state, code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', redirect_uri: redirect });
  const url = `${FS()}/oauth2/authorize/?${q}`;
  const catching = redirect === CALLBACK ? listen(site) : Promise.resolve(false);
  return catching.then((ok) => { if (!globalThis.__kit) shell.openExternal(url); return { url, catching: ok }; });
}
// What the person pasted: the code, or the whole address the browser landed on (whose state must match)
function codeFrom(text, p) {
  // a regression test 2026-11-14: "no code was found". A browser can copy the address without its "http://" (or with spaces or a
  // line end round it), so "code=" is looked for anywhere in what was pasted, in the part after ? or #.
  const s = String(text || '').trim().replace(/\s+/g, '');
  const param = (k) => { const m = new RegExp('(?:^|[?&#])' + k + '=([^&#]*)').exec(s); if (!m) return null; try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch { return m[1]; } };
  const err = param('error'), code = param('code'), state = param('state');
  if (err) throw new Error('Freesound says the sign-in was turned down (' + err + ').');
  if (code !== null) {
    if (state && p && state !== p.state) throw new Error('That address is from a different sign-in. Press Connect again.');
    if (!code) throw new Error('That address has an empty code. Press Connect again.');
    return code;
  }
  if (/^[A-Za-z0-9._~-]{4,200}$/.test(s)) return s;   // just the code
  if (/[/?.]/.test(s)) throw new Error('That address has no code in it. After you press Allow, copy the address of the page Freesound sends you to: it ends with ?code=… (the page itself will not load).');
  return '';
}
async function finish(site, text) {
  const p = pending.get(site), c = cfg()[site] || {};
  if (!p || Date.now() - p.at > 10 * 60000) throw new Error('The sign-in has run out of time (10 minutes). Press Connect again.');
  const code = codeFrom(text, p); if (!code) throw new Error('No code found. Paste the code Freesound shows, or the whole address the browser landed on.');
  const secret = await secretFor(site);
  const j = await post(`${FS()}/oauth2/access_token/`, { client_id: c.clientId, grant_type: 'authorization_code', code, code_verifier: p.verifier, redirect_uri: c.redirect || CALLBACK, ...(secret ? { client_secret: secret } : {}) });
  pending.delete(site); await saveTokens(site, j);
  let user = ''; try { user = String((await api(site, '/me/')).username || ''); } catch { user = ''; }
  const all = cfg(); all[site] = { ...(all[site] || {}), user, connected: Date.now() }; saveCfg(all);
  if (catcher && catcher.site === site) setTimeout(stopCatching, 500);   // connected (by the return, or a pasted code): stop listening
  return { user };
}
// A fresh access token: refreshed when it has under a minute left (the new pair saved at once, since the old refresh is spent)
async function token(site) {
  const raw = await Keys.get('account.' + site); if (!raw) return null;
  let t; try { t = JSON.parse(raw); } catch { return null; }
  if (t.expires - Date.now() > 60000) return t.access;
  if (!t.refresh) return null;
  const secret = await secretFor(site);
  const j = await post(`${FS()}/oauth2/access_token/`, { client_id: (cfg()[site] || {}).clientId || '', grant_type: 'refresh_token', refresh_token: t.refresh, ...(secret ? { client_secret: secret } : {}) });
  await saveTokens(site, j); return j.access_token;
}
class NotConnected extends Error {}
async function api(site, pathname, raw) {
  const tk = await token(site); if (!tk) throw new NotConnected('not connected');
  const { net } = require('electron');
  const r = await net.fetch(FS() + pathname, { headers: { authorization: 'Bearer ' + tk } });
  if (r.status === 401) { forget(site); throw new NotConnected('the connection was withdrawn on the site'); }
  if (r.status === 429) throw new Error('Freesound\'s limit for today is reached (it allows about 2,000 requests a day). Try again tomorrow.');
  if (!r.ok) throw new Error(`Freesound answered ${r.status}.`);
  return raw ? r : r.json();
}
function forget(site) { Keys.remove('account.' + site); forgotten(site); }
function forgotten(site) { const all = cfg(); if (all[site]) { delete all[site].user; delete all[site].connected; saveCfg(all); } }
// The local listener for the sign-in's return: 127.0.0.1 and ::1 only (never the network), one path, for 10 minutes at most
function stopCatching() { if (!catcher) return; clearTimeout(catcher.timer); for (const sv of catcher.servers) { try { sv.close(); } catch { /* closed */ } } catcher = null; }
const pageHtml = (ok, text) => `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Doughnut Workspace</title><style>body{font:16px/1.5 "Segoe UI",system-ui,sans-serif;background:#14151a;color:#e8e6ea;display:grid;place-items:center;min-height:90vh;margin:0}main{max-width:460px;padding:28px 32px;border:1px solid #2e3034;border-radius:12px;background:#1c1e23;text-align:center}h1{font-size:20px;margin:10px 0 6px}p{color:#b9b7c0;margin:6px 0}.mark{font-size:34px;color:${ok ? '#7fc8a0' : '#f08c7c'}}</style></head><body><main><div class="mark">${ok ? '&#10003;' : '&#10007;'}</div><h1>Doughnut Workspace</h1><p>${text}</p><p>You can close this tab and go back to the app.</p></main></body></html>`;
function listen(site) {
  stopCatching();
  const http = require('http'), servers = [];
  const handle = async (req, res) => {
    const u = new URL(req.url, CALLBACK);
    // the path as registered, with or without a closing "/" (a regression test 2026-11-14: the browser came back to it and got "not found")
    if (!/^\/doughnut-freesound\/?$/.test(u.pathname) || (!u.searchParams.has('code') && !u.searchParams.has('error'))) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Doughnut Workspace: nothing here.'); return; }
    let out;
    try { const r = await finish(site, u.search); out = { ok: true, user: r.user }; } catch (err) { out = { ok: false, error: String(err.message || err) }; }
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(pageHtml(out.ok, out.ok ? `Connected to ${SITES[site].name}${out.user ? ' as ' + esc(out.user) : ''}.` : esc(out.error)));
    toWin('account-done', { site, ...out });
    if (out.ok) setTimeout(stopCatching, 500);
  };
  const one = (host) => new Promise((resolve) => { const sv = http.createServer(handle); sv.once('error', () => resolve(null)); sv.listen(CATCH_PORT, host, () => resolve(sv)); });
  return Promise.all([one('127.0.0.1'), one('::1')]).then((list) => {
    for (const sv of list) if (sv) servers.push(sv);
    if (!servers.length) return false;   // the port is taken: the person pastes the address instead
    catcher = { servers, site, timer: setTimeout(stopCatching, 10 * 60000) };
    return true;
  });
}
function listAccounts() {
  const keys = new Set(Keys.list().map((k) => k.name)), all = cfg();
  return Object.entries(SITES).map(([id, s]) => ({ id, name: s.name, about: s.about, apply: s.apply, callback: CALLBACK, clientId: (all[id] || {}).clientId || '', redirect: (all[id] || {}).redirect || '', user: (all[id] || {}).user || '', connected: keys.has('account.' + id), secret: keys.has('secret.' + id) }));
}

ipcMain.handle('accounts-list', () => listAccounts());
ipcMain.handle('accounts-set', async (e, site, o) => {
  if (!SITES[site]) return false;
  const secret = String((o && o.clientSecret) || '').trim();
  if (secret) { if (!/^[A-Za-z0-9._-]{8,200}$/.test(secret)) throw new Error('That does not look like a client secret (letters and numbers).'); await Keys.set('secret.' + site, secret, `${SITES[site].name}: your client secret`); }
  const clientId = String((o && o.clientId) || '').trim(), redirect = String((o && o.redirect) || '').trim();
  if (clientId && !/^[A-Za-z0-9._-]{4,100}$/.test(clientId)) throw new Error('That does not look like a client id (letters and numbers).');
  if (redirect && !/^https?:\/\/[^\s"'<>]{3,300}$/i.test(redirect)) throw new Error('The redirect address should start with https://.');
  const all = cfg(); all[site] = { ...(all[site] || {}), clientId, redirect }; saveCfg(all); return true;
});
ipcMain.handle('accounts-connect', (e, site) => start(String(site)));
ipcMain.handle('accounts-finish', (e, site, text) => finish(String(site), text));
ipcMain.handle('accounts-disconnect', (e, site) => { forget(String(site)); return true; });
ipcMain.handle('accounts-cancel', () => { stopCatching(); return true; });

module.exports = { api, forgotten, codeFrom, NotConnected };
