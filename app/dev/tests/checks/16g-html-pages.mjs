// HTML showcase pages (to-do 9, stage 3a): an .html page in a project's pages folder is listed, opens in a sealed box
// (its own scripts and its own project's files only: no app, no internet, no other project), shows its text to read or
// change, and the "HTML pages" setting turns them into text. The checks inside the box are run by the page itself.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const title = 'Pages: HTML pages in a sealed box';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const proj = path.join(t.ROOT, 'Project files', 'sample-project'), pages = path.join(proj, 'pages'), file = path.join(pages, 'kit-show.html');
  const other = 'p' + crypto.createHash('sha1').update('second-project').digest('hex').slice(0, 16);
  const html = `<!doctype html><html><head><title>Kit showcase</title><style>body{font:14px sans-serif}</style></head><body><h1>Showcase</h1><div id="out"></div>
<img id="own" src="../assets/sunrise.png"><img id="web" src="https://www.example.com/x.png">
<script>
const r = { script: 'ran' }; const done = () => { document.getElementById('out').textContent = JSON.stringify(r); };
try { r.parent = typeof parent.document; } catch (e) { r.parent = 'blocked'; }
try { r.storage = typeof localStorage.length; } catch (e) { r.storage = 'blocked'; }
Promise.all([
  fetch('https://www.example.com/').then(() => 'reached', () => 'blocked').then((x) => { r.web = x; }),
  fetch('dwh://${other}/assets/lighthouse.png').then(() => 'reached', () => 'blocked').then((x) => { r.otherProject = x; }),
  fetch('../assets/sunrise.png').then((x) => (x.ok ? 'reached' : 'failed ' + x.status), () => 'blocked').then((x) => { r.ownFetch = x; }),
]).then(() => setTimeout(() => { r.ownImg = document.getElementById('own').naturalWidth ? 'loaded' : 'not'; r.webImg = document.getElementById('web').naturalWidth ? 'loaded' : 'not'; done(); }, 600));
</script></body></html>`;
  const frameText = (sel) => t.main.ev(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'));
    const fr = w && w.webContents.mainFrame.frames.find((f) => f.url.startsWith('dwh:')); return fr ? await fr.executeJavaScript(${J(`(document.querySelector(${J(sel)}) || {}).textContent || ''`)}) : 'no frame'; })()`);
  try {
    fs.writeFileSync(file, html); await t.sleep(600);
    await p.ev(`refreshProjects().then(() => { state.open.add('sample-project'); renderLeft(); })`); await t.sleep(300);
    const listed = await p.ev(`JSON.stringify((state.projects.find((x) => x.id === 'sample-project') || {}).htmlPages || [])`);
    t.ok('an .html file in the pages folder is listed as an HTML page, titled from its <title>', /"id":"kit-show","title":"Kit showcase"/.test(listed), listed);
    t.ok('and shows in the Files tab under pages', /Kit showcase/.test(await p.ev(`$('#left').innerText`)));
    await p.ev(`openHtmlPage('sample-project', 'kit-show')`); await t.sleep(400);
    t.ok('opening it shows the sealed box, loaded from its own address', (await p.ev(`!$('#htmlView').classList.contains('hidden') && $('#hFrame').getAttribute('sandbox') === 'allow-scripts' && /^dwh:\\/\\/p[0-9a-f]{16}\\/pages\\/kit-show\\.html$/.test($('#hFrame').src)`)));
    let res = ''; for (let i = 0; i < 20 && !/ownImg/.test(res); i++) { await t.sleep(300); res = await frameText('#out'); }
    let r = {}; try { r = JSON.parse(res); } catch { /* shown below */ }
    t.ok('its own scripts run', r.script === 'ran', res);
    t.ok('it cannot reach the app (no access to the window around it, no storage)', r.parent === 'blocked' && r.storage === 'blocked', res);
    t.ok('it cannot reach the internet (no fetch, no web pictures)', r.web === 'blocked' && r.webImg === 'not', res);
    t.ok('it cannot read another project\'s files', r.otherProject === 'blocked', res);
    t.ok('it can show and read its own project\'s files', r.ownImg === 'loaded' && r.ownFetch === 'reached', res);
    await t.main.ev('__kit.opened.splice(0); 1');
    const inBox = (js) => t.main.ev(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'));
      const fr = w.webContents.mainFrame.frames[0]; return fr ? String(await fr.executeJavaScript(${J('(() => {' + js + '})()')})) : 'no frame'; })()`);
    await inBox(`const a = document.createElement('a'); a.href = 'https://www.example.com/page'; a.textContent = 'out'; document.body.append(a); a.click(); return 1;`); await t.sleep(600);
    t.ok('a web link clicked in the box opens in the browser, and the page stays', JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'openExternal' && /example\.com\/page/.test(o[1])) && /Showcase/.test(await inBox('return document.body.innerText;')));
    await inBox(`location.href = 'https://www.example.com/'; return 1;`); await t.sleep(800);
    t.ok('a page that sends its box to the web gets a blank box, never the web page', (await inBox('return document.body ? document.body.innerText : "";')).trim() === '');
    // a page out of sight is emptied, so a looping sound stops (the maintainer, 2026-10-27), and loads again on coming back
    const loaded = () => p.ev(`/kit-show\\.html$/.test($('#hFrame').src)`);
    await p.ev(`openBoard('ideas')`); await t.sleep(400);
    t.ok('leaving an HTML page empties its box, so nothing in it plays on', !(await loaded()) && (await p.ev(`$('#hFrame').src`)) === 'about:blank');
    await p.ev(`openHtmlPage('sample-project', 'kit-show')`); await t.sleep(400);
    t.ok('and coming back loads it again', await loaded());
    await p.ev(`$('#hModeSeg [data-mode=source]').click(); true`); await t.sleep(500);
    t.ok('"Show source" shows the page\'s HTML', (await p.ev(`!$('#hText').classList.contains('hidden') && $('#hText').value.includes('<title>Kit showcase</title>')`)));
    t.ok('and empties the box too', !(await loaded()));
    await p.ev(`(() => { const ta = $('#hText'); ta.value = ta.value.replace('<h1>Showcase</h1>', '<h1>Showcase, changed</h1>'); ta.dispatchEvent(new Event('input')); })(); true`); await t.sleep(1700);
    t.ok('changing the text saves it', fs.readFileSync(file, 'utf8').includes('<h1>Showcase, changed</h1>'));
    await p.ev(`state.settings.htmlPages = false; syncAgentRules(); renderHtmlPage(); true`); await t.sleep(800);
    t.ok('with HTML pages off, the page shows only as text, saying why', (await p.ev(`$('#hFrame').classList.contains('hidden') && !$('#hText').classList.contains('hidden') && !$('#hBanner').classList.contains('hidden') && $('#hModeSeg').classList.contains('hidden')`)));
    t.ok('and agents are told to write markdown pages only', /HTML pages are switched off here/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Pages.md'), 'utf8')));
    await p.ev(`state.settings.htmlPages = true; delete state.settings.htmlPages; syncAgentRules(); true`); await t.sleep(800);
    t.ok('switched on again, that line goes', !/HTML pages are switched off here/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Pages.md'), 'utf8')));
    t.ok('the page\'s address only serves .html pages and assets of a real project', (await t.main.ev(`(async () => { const { net } = process.mainModule.require('electron'); const code = 'p' + process.mainModule.require('crypto').createHash('sha1').update('sample-project').digest('hex').slice(0, 16);
      const s = async (u) => (await net.fetch(u)).status; return [await s('dwh://' + code + '/boards/ideas.json'), await s('dwh://' + code + '/pages/welcome.md'), await s('dwh://pnotarealproject00/pages/kit-show.html'), await s('dwh://' + code + '/pages/kit-show.html')].join(); })()`)) === '404,404,404,200');

    // ----- stage 3b: the agent side (write, read, edit, find, picture, the off setting, the clash banner) -----
    const doc = '<!doctype html><html><head><title>Kit agent page</title></head><body><h1>Made by an agent</h1><p>Sprinkles everywhere.</p></body></html>';
    const agentFile = path.join(pages, 'kit-agent-page.html');
    t.ok('the pages guide tells agents how to make an HTML page, and that markdown comes first', /unless I ask for an HTML page[\s\S]*ending in `\.html`[\s\S]*sealed box/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Pages.md'), 'utf8')));
    await p.ev(`window.__realAsk = askAgentChange; askAgentChange = (n, c, label) => { window.api.mcpAnswer(n, { ok: true, label }); return Promise.resolve(); }; true`);
    const ag = t.agent();
    try {
      let r = await ag.call('write_page', { project: 'Sample Project', page: 'Kit agent page.html', content: 'just some words' });
      t.ok('write_page with a name ending in .html wants a whole HTML document', r.error && /whole HTML document/.test(r.text), r.text);
      r = await ag.call('write_page', { project: 'Sample Project', page: 'Kit agent page.html', content: doc });
      t.ok('and makes an HTML page from one', !r.error && /Made the HTML page "Kit agent page"/.test(r.text) && fs.existsSync(agentFile), r.text);
      r = await ag.call('read_page', { project: 'Sample Project', page: 'Kit agent page.html' });
      const ver = (/Version: (\S+?)[ .]/.exec(r.text) || [])[1];
      t.ok('read_page reads it, saying it is an HTML page, with its version', /^HTML page "Kit agent page"/.test(r.text) && r.text.includes('<h1>Made by an agent</h1>') && !!ver, r.text.slice(0, 200));
      r = await ag.call('write_page', { project: 'Sample Project', page: 'Kit agent page.html', content: doc.replace('everywhere', 'nowhere') });
      t.ok('replacing it needs the version, like a markdown page', r.error && /already exists/.test(r.text), r.text);
      r = await ag.call('edit_page', { project: 'Sample Project', page: 'Kit agent page', old_text: 'Sprinkles everywhere.', new_text: 'Sprinkles on top.' });
      t.ok('edit_page changes one part of it (found by its title too)', !r.error && fs.readFileSync(agentFile, 'utf8').includes('Sprinkles on top.'), r.text);
      r = await ag.call('find', { text: 'sprinkles on top' });
      t.ok('find reads its words (not its tags)', /HTML page "Kit agent page": Sprinkles on top\./.test(r.text), r.text);
      r = await ag.call('find', { text: 'doctype' });
      t.ok('…and not its code', !/Kit agent page/.test(r.text), r.text);
      r = await ag.call('page_picture', { project: 'Sample Project', page: 'Kit agent page.html' });
      t.ok('page_picture draws it as the sealed box shows it', !r.error && (r.content || []).some((c) => c.type === 'image' && c.data.length > 1000), r.text || J(r).slice(0, 200));
      await p.ev(`state.settings.htmlPages = false; persistSettings(); true`); await t.sleep(400);
      r = await ag.call('write_page', { project: 'Sample Project', page: 'Kit second.html', content: doc });
      const r2 = await ag.call('edit_page', { project: 'Sample Project', page: 'Kit agent page.html', old_text: 'on top', new_text: 'below' });
      t.ok('with HTML pages off, agents cannot make or change them', r.error && /switched off/.test(r.text) && r2.error && /switched off/.test(r2.text), r.text + ' / ' + r2.text);
      await p.ev(`delete state.settings.htmlPages; persistSettings(); true`); await t.sleep(400);
      // with the cursor still in one page's source, opening another page's source shows that page's text (found when the kit failed once)
      await p.ev(`refreshProjects().then(() => openHtmlPage('sample-project', 'kit-show', { text: true }))`); await t.sleep(600);
      await p.ev(`$('#hText').focus(); true`);
      await p.ev(`openHtmlPage('sample-project', 'kit-agent-page', { text: true })`); await t.sleep(700);
      t.ok('opening another page\'s source never keeps the previous page\'s text in the box', (await p.ev(`$('#hText').value`)).includes('<title>Kit agent page</title>'));
      // the clash: you are changing the source while an agent changes the page
      await p.ev(`(() => { const ta = $('#hText'); ta.focus(); ta.value = ta.value.replace('<p>', '<p>Mine: '); ta.dispatchEvent(new Event('input')); clearTimeout(htmlTextTimer); })(); true`);
      r = await ag.call('edit_page', { project: 'Sample Project', page: 'Kit agent page.html', old_text: 'on top', new_text: 'on the side' });
      t.ok('if an agent changes it while you change its source, a banner asks whose to keep, and nothing is saved over theirs meanwhile', await (async () => { for (let i = 0; i < 20; i++) { if (await p.ev(`!$('#hClash').classList.contains('hidden')`)) return true; await t.sleep(200); } return false; })() && (await p.ev(`saveHtmlText().then(() => true)`)) && fs.readFileSync(agentFile, 'utf8').includes('on the side') && !fs.readFileSync(agentFile, 'utf8').includes('Mine:'), r.text);
      await p.ev(`$('#hMine').click(); true`); await t.sleep(500);
      t.ok('"Keep mine" saves yours', fs.readFileSync(agentFile, 'utf8').includes('Mine: '));
    } finally { ag.end(); fs.rmSync(agentFile, { force: true }); }
    // the tab's project (a regression test: a Codex tab on one project worked in another with a page of a similar name)
    const sess = path.join(t.RUN, 'session-931.txt'); fs.writeFileSync(sess, 'Project: Second Project\nFolder: ../Project files/second-project\n');
    const tabbed = t.agent(sess);
    try {
      let r = await tabbed.call('list_projects');
      t.ok('list_projects gives first-use project guidance, then puts the tab\'s project first', /^Second Project has no brief yet\. Work from its pages; do not ask the person to write one\./.test(r.text)
        && /\n\d+ projects?:\n- Second Project \(folder[^\n]*<- your tab is on this project/.test(r.text) && /Pages: [^\n]*Kit showcase \(HTML\)/.test(r.text), r.text.slice(0, 420));
      r = await tabbed.call('write_page', { project: 'Second Project', page: 'Kit wrong kind', content: '<!doctype html><html><head><title>x</title></head><body>x</body></html>' });
      t.ok('a whole HTML document under a markdown name is refused, saying to end the name with .html (the maintainer\'s test: Codex made one it could not delete)', r.error && /end the page name with \.html \("Kit wrong kind\.html"\)/.test(r.text), r.text);
      const link = await p.ev(`mdBlocks('[The showcase](pages/kit-show.html)', { pid: 'sample-project', assetsUrl: '' })`);
      t.ok('a markdown page can link to an HTML page', /class="rel" data-rel="html" data-name="kit-show"/.test(link), link);
      r = await tabbed.call('write_page', { project: 'Sample Project', page: 'Kit elsewhere', content: '# Kit elsewhere\n\nHello.' });
      t.ok('writing in another project than the tab\'s says so, so the agent can tell the person', !r.error && /your tab is on the project "Second Project", but this was in "Sample Project"/.test(r.text), r.text);
    } finally { tabbed.end(); fs.rmSync(sess, { force: true }); fs.rmSync(path.join(pages, 'kit-elsewhere.md'), { force: true }); await p.ev(`askAgentChange = window.__realAsk; true`); }
    // links between HTML pages open in the app (a regression test 2026-11-07: a crew's page linked with the browser address, so they opened outside, and would break on restart)
    const links = await t.main.ev(`(() => { const H = process.mainModule.require('./main/html-pages'), c = H.codeOf('sample-project'), own = (u) => JSON.stringify(H.ownPageLink(u));
      return [H.pageLink('sample-project', 'kit-show.html') === 'dwh://' + c + '/pages/kit-show.html', own('dwh://' + c + '/pages/kit-show.html'), own('http://127.0.0.1:1/oldkey/' + c + '/pages/kit-show.html'), own('dwh://' + c + '/pages/no-such.html'), own('https://example.com/' + c + '/pages/kit-show.html')]; })()`);
    t.ok('a link to an HTML page, in its lasting dwh: form or an old browser address (any port or key), is known as that page; others are not', J(links) === J([true, J({ pid: 'sample-project', id: 'kit-show' }), J({ pid: 'sample-project', id: 'kit-show' }), 'null', 'null']), J(links));
    await p.ev(`goHome(); true`); await t.sleep(200);
    await t.main.ev(`(() => { process.mainModule.require('./main/util').toWin('open-html-link', { pid: 'sample-project', id: 'kit-show' }); return 1; })()`); await t.sleep(500);
    t.ok('such a link opens the page in the app', await p.ev(`state.htmlId === 'kit-show' && state.pid === 'sample-project'`));
    // a real click on a link inside the box: caught as the page's own move, so the app opens the other page
    fs.writeFileSync(path.join(pages, 'kit-two.html'), '<!doctype html><html><head><title>Kit two</title></head><body><p>Two</p></body></html>');
    try {
      await p.ev(`refreshProjects().then(() => true)`); await t.sleep(900);
      const code = await t.main.ev(`process.mainModule.require('./main/html-pages').codeOf('sample-project')`);
      await inBox(`const a = document.createElement('a'); a.href = 'dwh://${code}/pages/kit-two.html'; a.textContent = 'two'; document.body.append(a); a.click(); return 1;`); await t.sleep(900);
      t.ok('clicking a link in a page to another HTML page opens that page in the app (not the browser)', await p.ev(`state.htmlId === 'kit-two'`) && !JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => /kit-two/.test(o[1])), await p.ev(`String(state.htmlId)`));
      // the old browser-address form, as in the maintainer's Meadow page (his test 2026-11-07: these still opened outside)
      await p.ev(`openHtmlPage('sample-project', 'kit-show').then(() => true)`); await t.sleep(900);
      await inBox(`const a = document.createElement('a'); a.href = 'http://127.0.0.1:50378/a1acf97a84fcc83834f61c4468b101cc/${code}/pages/kit-two.html'; a.textContent = 'two'; document.body.append(a); a.click(); return 1;`); await t.sleep(1200);
      const opened = JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).filter((o) => /kit-two/.test(o[1]));
      t.ok('an old browser-address link clicked in a page opens that page in the app too (not the browser)', await p.ev(`state.htmlId === 'kit-two'`) && !opened.length, await p.ev(`String(state.htmlId)`) + ' ' + JSON.stringify(opened));
    } finally { fs.rmSync(path.join(pages, 'kit-two.html'), { force: true }); }
    const reader = t.agent();
    try {
      const rp = await reader.call('read_page', { project: 'Sample Project', page: 'Kit showcase' });
      t.ok('agents are given the lasting link address, and told not to link with the browser one', /href="dwh:\/\/p[0-9a-f]{16}\/pages\/kit-show\.html"/.test(rp.text) && /Never use that address as a link/.test(rp.text), String(rp.text).slice(0, 400));
    } finally { reader.end(); }
  } finally {
    await p.ev(`goHome(); true`); await t.sleep(300);
    fs.rmSync(file, { force: true });
  }
};
