// Connected accounts and the key store (feature area, the maintainer 2026-11-14): secrets kept encrypted outside the
// workspace and never handed to agents; Freesound signed in with the person's own credential (PKCE, the code pasted back);
// agents search and download through the freesound tool, a download following the trust level, with a notes file of its
// creator and licence. Freesound itself is a stand-in server here: the kit never reaches the internet.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
export const title = 'Connected accounts';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify, M = (f) => `process.mainModule.require(${J(path.resolve(f))})`;
  // ----- the key store -----
  const k = JSON.parse(await t.main.ev(`(async () => { const K = ${M('main/keys.js')}; await K.set('kit.secret', 'hunter2-kit', 'Kit secret'); const v = await K.get('kit.secret'); return JSON.stringify({ v, list: K.list(), file: K.FILE() }); })()`));
  const raw = fs.readFileSync(k.file, 'utf8');
  t.ok('a secret is kept encrypted (not as text) in the app\'s own data folder, outside the workspace, and read back by the app', k.v === 'hunter2-kit' && !raw.includes('hunter2') && !path.resolve(k.file).startsWith(path.resolve(t.ROOT)), k.file);
  t.ok('the list gives names, what each is for and dates, never a value', k.list.some((x) => x.name === 'kit.secret' && x.about === 'Kit secret') && !J(k.list).includes('hunter2') && !J(k.list).includes('enc'), J(k.list));
  t.ok('the screen can list and remove them, but has no way to read one', !(await p.ev(`typeof window.api.keysGet`)).includes('function') && (await p.ev(`window.api.keysRemove('kit.secret')`)) === true && !(await p.ev(`window.api.keysList()`)).some((x) => x.name === 'kit.secret'));

  // ----- Freesound's sign-in -----
  const cf = JSON.parse(await t.main.ev(`(() => { const A = ${M('main/accounts.js')}; const p = { state: 'S1' }; const r = []; for (const s of ['abc123', 'https://example.org/cb?code=xyz789&state=S1']) r.push(A.codeFrom(s, p)); for (const s of ['https://example.org/cb?code=x&state=OTHER', 'https://example.org/cb?error=access_denied']) { try { A.codeFrom(s, p); r.push('no error'); } catch (e) { r.push(e.message); } } return JSON.stringify(r); })()`));
  t.ok('the pasted code, or the whole address the browser landed on, is read; another sign-in\'s address or a refusal is not', cf[0] === 'abc123' && cf[1] === 'xyz789' && /different sign-in/.test(cf[2]) && /turned down/.test(cf[3]), J(cf));
  // a regression test 2026-11-14: "no code was found" (a browser can copy the address without its http://)
  const cf2 = JSON.parse(await t.main.ev(`(() => { const A = ${M('main/accounts.js')}, p = { state: 'S1' }, r = []; for (const s of ['localhost/doughnut-freesound?code=k1&state=S1', ' http://localhost/doughnut-freesound?state=S1&code=k2 \\n', 'https://freesound.org/apiv2/oauth2/authorize/?client_id=x&code_challenge=abc&state=S1']) { try { r.push(A.codeFrom(s, p)); } catch (e) { r.push(e.message); } } return JSON.stringify(r); })()`));
  t.ok('an address copied without http://, or with spaces round it, still gives its code; Freesound\'s own sign-in address says there is no code in it', cf2[0] === 'k1' && cf2[1] === 'k2' && /has no code in it/.test(cf2[2]), J(cf2));
  const err = (s) => s.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  let r = await p.ev(`window.api.accountsConnect('freesound').then(() => 'no error', (e) => e.message)`);
  t.ok('Connect needs your own client id first', /client id first/.test(r), r);
  r = await p.ev(`window.api.accountsSet('freesound', { clientId: 'bad id!', redirect: '' }).then(() => 'no error', (e) => e.message)`);
  t.ok('a client id that is not one is refused', /client id/.test(r), r);
  await p.ev(`window.api.accountsSet('freesound', { clientId: 'kitclient123', redirect: 'https://freesound.org/home/app_permissions/permission_granted/' })`);
  const url = (await p.ev(`window.api.accountsConnect('freesound')`)).url;
  const u = new URL(url);
  t.ok('Connect opens Freesound\'s own sign-in with PKCE (S256), your client id, a state and your redirect address', u.origin === 'https://freesound.org' && u.searchParams.get('client_id') === 'kitclient123' && u.searchParams.get('code_challenge_method') === 'S256' && u.searchParams.get('code_challenge').length > 40 && u.searchParams.get('state') && u.searchParams.get('redirect_uri') === 'https://freesound.org/home/app_permissions/permission_granted/', url);

  // a stand-in Freesound: the token exchange, who you are, search, a sound and its file
  let tokenAsk = '';
  const srv = http.createServer((q, res) => {
    let body = ''; q.on('data', (d) => { body += d; }); q.on('end', () => {
      const send = (code, obj, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? J(obj) : obj); };
      if (q.url === '/oauth2/access_token/' && /code=badcode/.test(body)) return send(401, { error: 'invalid_client', error_description: 'Client authentication failed' });
      if (q.url === '/oauth2/access_token/') { tokenAsk = body; return send(200, { access_token: 'acc-kit', refresh_token: 'ref-kit', expires_in: 86400, scope: 'read write' }); }
      if (q.headers.authorization !== 'Bearer acc-kit') return send(401, { detail: 'Invalid token' });
      if (q.url === '/me/') return send(200, { username: 'kit_user' });
      if (q.url.startsWith('/search/text/')) return send(200, { count: 1, results: [{ id: 4242, name: 'Rain on leaves.wav', duration: 12.4, license: 'http://creativecommons.org/licenses/by/4.0/', username: 'kit_recorder', type: 'wav' }] });
      if (q.url.startsWith('/sounds/4242/download/')) return send(200, Buffer.from('RIFFkitwav'), 'audio/wav');
      if (q.url.startsWith('/sounds/4242/')) return send(200, { id: 4242, name: 'Rain on leaves.wav', type: 'wav', license: 'http://creativecommons.org/licenses/by/4.0/', username: 'kit_recorder', url: 'https://freesound.org/people/kit_recorder/sounds/4242/', filesize: 10 });
      send(404, {});
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const a = t.agent();
  try {
    await t.main.ev(`globalThis.__kitFreesound = ${J(base)}; 1`);
    r = await a.call('freesound', { action: 'search', query: 'rain' });
    t.ok('before you connect, the tool says to ask you to connect in Settings > Accounts, and never to sign in itself', r.error && /not connected/.test(r.text) && /Settings > Accounts/.test(r.text) && /Never sign in/.test(r.text), r.text);
    r = await p.ev(`window.api.accountsFinish('freesound', 'https://freesound.org/home/app_permissions/permission_granted/?code=kitcode&state=' + new URL(${J(url)}).searchParams.get('state')).then((x) => JSON.stringify(x), (e) => e.message)`);
    t.ok('Finish trades the code for a pass with the PKCE verifier and no client secret, and says who you are', /kit_user/.test(r) && /code=kitcode/.test(tokenAsk) && /code_verifier=/.test(tokenAsk) && !/client_secret/.test(tokenAsk), r + ' ' + tokenAsk);
    // the maintainer's idea (2026-11-14): no copying. With the app's own callback address, the app listens (this PC only) and finishes by itself
    await p.ev(`window.api.accountsDisconnect('freesound')`);
    await p.ev(`window.api.accountsSet('freesound', { clientId: 'kitclient123', redirect: '', clientSecret: 'kitsecret12345' })`);
    const c2 = await p.ev(`window.api.accountsConnect('freesound')`);
    const st2 = new URL(c2.url).searchParams.get('state');
    t.ok('Connect with the app\'s own callback address listens for the return', c2.catching === true && new URL(c2.url).searchParams.get('redirect_uri') === 'http://localhost:47823/doughnut-freesound', J(c2));
    const pageBack = await new Promise((ok) => http.get(`http://127.0.0.1:47823/doughnut-freesound/?code=kitcode2&state=${encodeURIComponent(st2)}`, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => ok(b)); }).on('error', (e) => ok('ERR ' + e.message)));
    t.ok('the browser\'s return finishes the sign-in by itself, and the page says it is connected', /Connected to Freesound as kit_user/.test(pageBack) && (await p.ev(`window.api.accountsList()`))[0].connected, pageBack.slice(0, 300));
    t.ok('a client secret, when given, is sent with the code and kept in the key store, never in the accounts file', /client_secret=kitsecret12345/.test(tokenAsk) && /code=kitcode2/.test(tokenAsk) && (await p.ev(`window.api.keysList()`)).some((k) => k.name === 'secret.freesound') && !fs.readFileSync(path.join(path.dirname(k.file), 'accounts.json'), 'utf8').includes('kitsecret'), tokenAsk);
    // Freesound's own words when it says no (a regression test 2026-11-14: "Freesound said no", with nothing to go on)
    await p.ev(`window.api.accountsDisconnect('freesound')`);
    const c3 = await p.ev(`window.api.accountsConnect('freesound')`);
    r = await p.ev(`window.api.accountsFinish('freesound', '?code=badcode&state=' + ${J(new URL(c3.url).searchParams.get('state'))}).then(() => 'no error', (e) => e.message)`);
    t.ok('a refusal shows Freesound\'s own reason, with what to try', /401: Client authentication failed/.test(r) && /client secret/.test(r), r);
    await p.ev(`window.api.accountsCancel()`);
    await p.ev(`window.api.accountsSet('freesound', { clientId: 'kitclient123', redirect: 'https://freesound.org/home/app_permissions/permission_granted/' })`);
    const c4 = await p.ev(`window.api.accountsConnect('freesound')`);
    await p.ev(`window.api.accountsFinish('freesound', 'https://freesound.org/home/app_permissions/permission_granted/?code=kitcode&state=' + ${J(new URL(c4.url).searchParams.get('state'))})`);
    const list = await p.ev(`window.api.accountsList()`);
    t.ok('the account shows as connected, and its pass is in the key store, not in the accounts file', list[0].connected && list[0].user === 'kit_user' && !fs.readFileSync(path.join(path.dirname(k.file), 'accounts.json'), 'utf8').includes('acc-kit'), J(list));
    r = await a.call('freesound', { action: 'search', query: 'rain' });
    t.ok('an agent searches Freesound through the app: number, name, length, creator and licence', !r.error && /4242: Rain on leaves\.wav \(wav, 12 s\) by kit_recorder, licence by\/4\.0/.test(r.text), r.text);
    await p.ev(`window.__realAsk = askAgentChange; window.__kitAsk = null; askAgentChange = (n, c, label) => { window.__kitAsk = c; window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
    r = await a.call('freesound', { action: 'download', sound: 4242, project: 'Sample Project' });
    const asked = await p.ev('window.__kitAsk');
    const assets = path.join(t.ROOT, 'Project files', 'sample-project', 'assets'), file = path.join(assets, 'rain-on-leaves.wav');
    t.ok('a download asks like any change (you see what, from whom and its licence) and lands in the project\'s assets', asked && asked.action === 'download' && /Rain on leaves/.test(asked.what) && /kit_recorder/.test(asked.show) && !r.error && fs.existsSync(file) && fs.readFileSync(file, 'utf8') === 'RIFFkitwav', r.text + J(asked));
    const notes = fs.existsSync(file + '.md') ? fs.readFileSync(file + '.md', 'utf8') : '';
    t.ok('…with a notes file: where it came from (for versions), its creator, licence and the credit to give', /^made from: https:\/\/freesound\.org\/s\/4242\/\n/.test(notes) && /kit_recorder/.test(notes) && /credit: "Rain on leaves\.wav" by kit_recorder/.test(notes), notes);
    const acts = await p.ev('window.api.activityList()');
    t.ok('searching and downloading are in the activity log, the download as a change', acts.some((x) => x.tool === 'freesound' && /searched Freesound/.test(x.what)) && acts.some((x) => x.tool === 'freesound' && x.change && /downloaded Freesound sound 4242/.test(x.what)));
    fs.rmSync(file, { force: true }); fs.rmSync(file + '.md', { force: true });
    // ----- the Catalogue's account check (F8): what an account gives there, and which route -----
    r = await a.call('catalogue_report', { id: 'freesound', account_route: 'sign-in for apps', account_gives: 'the original files', account_cost: 'free' });
    t.ok('an agent reports what an account gives at a source and which route the site offers', !r.error && /an account there is sign-in for apps \(the original files\)/.test(r.text), r.text);
    r = await a.call('catalogue_report', { id: 'freesound', account_route: 'log in for me' });
    t.ok('a route the app does not know is refused (only official routes)', r.error && /account_route/.test(r.text), r.text);
    await t.sleep(600);
    const guide = path.join(t.ROOT, 'Agent files', 'Guides', 'Catalogue - Asset sources.md');
    t.ok('the agents\' Catalogue guide says the account can be connected in Settings > Accounts, then the freesound tool', fs.existsSync(guide) && /Freesound[\s\S]*?Account: the original files; the app can connect one \(Settings > Accounts\), then use the freesound tool/.test(fs.readFileSync(guide, 'utf8')), fs.existsSync(guide) ? fs.readFileSync(guide, 'utf8').split('\n').filter((l) => /Freesound/.test(l)).join('\n').slice(0, 600) : 'no guide');
    // ----- Settings > Accounts -----
    await p.ev(`openSettings('accounts'); true`); await t.sleep(800);
    const txt = await p.ev(`document.querySelector('#setdlg .accttab') ? document.querySelector('#setdlg .accttab').textContent : ''`);
    t.ok('Settings > Accounts shows Freesound connected as you, with Disconnect, and what is kept for you by name', /Freesound/.test(txt) && /Connected as kit_user/.test(txt) && /Disconnect/.test(txt) && /Freesound: your connected account/.test(txt) && !/acc-kit/.test(txt), txt);
    // a regression test 2026-11-14: the caution first, in the caution colour; every entry folded; a search of its own
    const look = await p.ev(`(() => { const w = document.querySelector('#setdlg .accttab'), first = w.firstElementChild; return { first: first.className, text: first.textContent, warn: getComputedStyle(first).color === getComputedStyle(document.documentElement).getPropertyValue('--warn').trim() || first.className === 'acctwarn', folded: [...w.querySelectorAll('details.acct')].every((d) => !d.open), n: w.querySelectorAll('details.acct').length }; })()`);
    t.ok('it starts with the caution that keys stay on this PC and are never given to agents, and every entry starts folded', look.first === 'acctwarn' && /never given to agents/.test(look.text) && look.folded && look.n >= 2, J(look));
    const found = await p.ev(`(() => { const f = document.querySelector('#setdlg .acctfind'); f.value = 'freesound account'; f.dispatchEvent(new Event('input')); const shown = [...document.querySelectorAll('#setdlg details.acct')].filter((d) => !d.hidden).map((d) => d.querySelector('summary b').textContent); f.value = 'zzz'; f.dispatchEvent(new Event('input')); const none = [...document.querySelectorAll('#setdlg details.acct')].filter((d) => !d.hidden).length; return { shown, none }; })()`);
    t.ok('its own search finds an entry by name and hides the rest', found.shown.includes('Freesound') && found.none === 0, J(found) + J(await p.ev(`[...document.querySelectorAll('#setdlg .acctfind')].length + ' ' + [...document.querySelectorAll('#setdlg details.acct')].map((d) => d.dataset.find + '=' + d.hidden).join(' ; ')`)));
    await p.ev(`window.api.accountsDisconnect('freesound')`);
    t.ok('Disconnect removes the pass', !(await p.ev(`window.api.keysList()`)).some((x) => x.name === 'account.freesound') && !(await p.ev(`window.api.accountsList()`))[0].connected);
  } finally {
    a.end(); srv.close();
    await p.ev(`if (window.__realAsk) askAgentChange = window.__realAsk; if ($('#setdlg').open) $('#setdlg').close(); true`);
    await t.main.ev(`globalThis.__kitFreesound = ''; 1`);
  }
  void err;
};
