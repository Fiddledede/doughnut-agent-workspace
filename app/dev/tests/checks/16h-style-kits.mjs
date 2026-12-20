// Style kits (to-do 9, stage 4a): HTML pages link /kit/doughnut.css, built fresh from the current theme each time, plus
// a project's own kit.css; the same kit.css tints that project's markdown pages; agents get "Page kit.md".
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const title = 'Pages: style kits';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const proj = path.join(t.ROOT, 'Project files', 'sample-project'), pages = path.join(proj, 'pages'), kit = path.join(proj, 'kit.css'), html = path.join(pages, 'kit-styled.html');
  const code = 'p' + crypto.createHash('sha1').update('sample-project').digest('hex').slice(0, 16);
  const kitText = () => t.main.ev(`(async () => { const { net } = process.mainModule.require('electron'); return await (await net.fetch('dwh://${code}/kit/doughnut.css')).text(); })()`);
  const inBox = (js) => t.main.ev(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'));
    const fr = w.webContents.mainFrame.frames[0]; return fr ? String(await fr.executeJavaScript(${J('(() => {' + js + '})()')})) : 'no frame'; })()`);
  const theme0 = await p.ev('state.settings.theme || "midnight"');
  try {
    // Claude Code's own settings, kept by the app (main/rules.js): notes above the workspace left out, the projects allowed
    const cl = JSON.parse(fs.readFileSync(path.join(t.ROOT, 'Agent files', '.claude', 'settings.local.json'), 'utf8'));
    const above = path.dirname(t.ROOT).split(/[\\/]/).filter(Boolean).join('/') + '/CLAUDE.md';
    t.ok('Claude Code is told to skip the CLAUDE.md files above the workspace (so agents never read the builder\'s notes)', (cl.claudeMdExcludes || []).includes(above) && !(cl.claudeMdExcludes || []).some((x) => /Agent files/.test(x)), J(cl.claudeMdExcludes || []).slice(0, 300));
    t.ok('and may work in the projects without asking about "outside" folders (the maintainer\'s test: editing kit.css)', ((cl.permissions || {}).additionalDirectories || []).some((d) => path.resolve(d) === path.resolve(t.ROOT, 'Project files')), J(cl.permissions));
    const guide = path.join(t.ROOT, 'Agent files', 'Guides', 'Page kit.md');
    t.ok('agents get "Page kit.md": the line to add, the colours and the parts', fs.existsSync(guide) && /href="\/kit\/doughnut\.css"/.test(fs.readFileSync(guide, 'utf8')) && /k-stats/.test(fs.readFileSync(guide, 'utf8')));
    t.ok('and the rules tell them to read it before writing an HTML page', /`Guides\/Page kit\.md`: read it before writing an HTML page/.test(fs.readFileSync(path.join(t.ROOT, 'Agent files', 'CLAUDE.md'), 'utf8')));
    await p.ev(`applyTheme('midnight'); true`); await t.sleep(300);
    let css = await kitText();
    t.ok('the kit carries the current theme\'s colours (Midnight)', css.includes('--k-bg:#101216') && /\.k-stat\{/.test(css), css.slice(0, 200));
    await p.ev(`applyTheme('stone'); true`); await t.sleep(300);
    css = await kitText();
    t.ok('switch the theme, and the kit follows (Stone)', css.includes('--k-bg:#d3cdc0') && css.includes('--k-scheme:light'), css.slice(0, 200));
    await p.ev(`window.api.setKitTheme({ mode: 'dark', vars: { '--bg': 'red;}body{display:none', '--card': 'url(x)' } })`);
    css = await kitText();
    t.ok('colours that could break out of the stylesheet are refused', !css.includes('display:none') && !css.includes('url(x)'));
    // an HTML page using the kit, in its sealed box
    fs.writeFileSync(html, '<!doctype html><html><head><title>Kit styled</title><link rel="stylesheet" href="/kit/doughnut.css"></head><body><main class="k-page"><h1>Styled</h1><div class="k-stats"><div class="k-stat"><b>3</b><span>parts</span></div></div></main></body></html>');
    await t.sleep(500); await p.ev(`refreshProjects().then(() => openHtmlPage('sample-project', 'kit-styled'))`);
    let bg = ''; for (let i = 0; i < 15 && !/rgb\(211, 205, 192\)/.test(bg); i++) { await t.sleep(300); bg = await inBox('return getComputedStyle(document.body).backgroundColor;'); }
    t.ok('an HTML page that links the kit is drawn in the theme\'s colours', /rgb\(211, 205, 192\)/.test(bg), bg);
    await p.ev(`applyTheme('midnight'); true`);
    bg = ''; for (let i = 0; i < 15 && !/rgb\(16, 18, 22\)/.test(bg); i++) { await t.sleep(300); bg = await inBox('return getComputedStyle(document.body).backgroundColor;'); }
    t.ok('and is drawn again when the theme changes', /rgb\(16, 18, 22\)/.test(bg), bg);
    // the project's own look
    fs.writeFileSync(kit, ':root { --k-accent: #8fe3b0; --k-head: Georgia, serif; }\n.k-stat b { letter-spacing: .02em; }\n');
    await t.sleep(900);
    t.ok('a project\'s kit.css is added after the standard kit', (await kitText()).includes('--k-accent: #8fe3b0'));
    fs.writeFileSync(kit, '﻿:root { --k-accent: #8fe3b0; --k-head: Georgia, serif; }\n');   // saved by PowerShell: a byte-order mark first
    t.ok('a kit.css with a byte-order mark keeps its first rule (the maintainer\'s test: PowerShell saved one)', !(await kitText()).includes('﻿'));
    t.ok('Page kit.md tells agents to use real textures from the Catalogue, with a notes file each (the maintainer\'s test: Codex drew grime in CSS only)', /## Textures and pictures[\s\S]*Catalogue\.md[\s\S]*notes file[\s\S]*url\(\.\.\/assets\//.test(fs.readFileSync(guide, 'utf8')));
    fs.writeFileSync(kit, ':root { --k-accent: #8fe3b0; --k-head: Georgia, serif; }\nbody { background-image: url(../assets/sunrise.png); }\n');
    let tex = ''; for (let i = 0; i < 15 && !/loaded/.test(tex); i++) { await t.sleep(300); tex = await inBox(`const m = /url\\("?([^")]+)/.exec(getComputedStyle(document.body).backgroundImage); if (!m) return 'none'; return new Promise((ok) => { const im = new Image(); im.onload = () => ok('loaded ' + m[1]); im.onerror = () => ok('failed ' + m[1]); im.src = m[1]; });`); }
    t.ok('a texture in the project\'s assets, used from kit.css as url(../assets/…), loads in the page', /^loaded dwh:\/\/p[0-9a-f]{16}\/assets\/sunrise\.png/.test(tex), tex);
    let head = ''; for (let i = 0; i < 15 && !/Georgia/.test(head); i++) { await t.sleep(300); head = await inBox('return getComputedStyle(document.querySelector("h1")).fontFamily;'); }
    t.ok('the open HTML page picks it up when kit.css changes', /Georgia/.test(head), head);
    await p.ev(`refreshProjects().then(() => openPage('sample-project', 'welcome'))`); await t.sleep(600);
    t.ok('the project\'s markdown pages take its accent and heading font', (await p.ev(`$('#pDoc').style.getPropertyValue('--accent')`)) === '#8fe3b0' && /Georgia/.test(await p.ev(`getComputedStyle(document.querySelector('#pDoc h1')).fontFamily`)));
    fs.writeFileSync(kit, ':root { --k-accent: red; background: url(x); --k-head: "x"; } body { --k-head: url(evil) }');
    await t.sleep(900); await p.ev(`refreshProjects().then(() => renderPage())`); await t.sleep(300);
    t.ok('markdown pages take only a plain colour and a plain font name from it', !(await p.ev(`$('#pDoc').style.getPropertyValue('--accent')`)) || /^#|^rgb|^hsl/.test(await p.ev(`$('#pDoc').style.getPropertyValue('--accent')`)));
    t.ok('a project without kit.css follows the theme', (fs.rmSync(kit, { force: true }), await t.sleep(900), await p.ev(`refreshProjects().then(() => { renderPage(); return $('#pDoc').style.getPropertyValue('--accent'); })`)) === '');

    // ----- stage 4b: a unique project style is designed with an agent; people find it in the new project window and the menu -----
    await p.ev(`newProject(); true`); await t.ui.waitDlg('New project');
    t.ok('the new project window offers Standard (chosen) or Custom, saying it can change later (stage 10f)', await p.ev(`(() => { const o = [...document.querySelectorAll('#dlg [aria-label="Style"] .npopt')]; return o.length === 2 && o[0].getAttribute('aria-checked') === 'true' && /Standard/.test(o[0].textContent) && /Custom[\\s\\S]*after Create/.test(o[1].textContent) && /change this later/.test($('#dlg .nplater').textContent); })()`));
    await p.ev(`(() => { $('#dlg input').value = 'Kit styled project'; $('#dlg .npopt[data-style=custom]').click(); })(); true`);
    t.ok('choosing Custom marks it chosen', await p.ev(`$('#dlg .npopt[data-style=custom]').getAttribute('aria-checked') === 'true'`));
    await t.ui.press('Create'); await t.sleep(900);
    const ch = await p.ev(`(() => { const d = $('#dlg'); return d.open && d.classList.contains('chooser') ? { first: (d.querySelector('.cfirst textarea') || {}).value || '', proj: d.querySelector('select') ? d.querySelector('select').selectedOptions[0].textContent : '', name: d.querySelector('.cfields input').value } : null; })()`);
    t.ok('after Create, the agent chooser opens on that project with the request written, ready to change', !!ch && ch.proj === 'Kit styled project' && /design a unique style for the project Kit styled project[\s\S]*Page kit\.md/.test(ch.first) && ch.name === 'Style: Kit styled project', J(ch));
    await p.ev(`$('#dlg').close(); true`);
    const newPid = await p.ev(`(state.projects.find((x) => x.title === 'Kit styled project') || {}).id || ''`);
    // in Edit details since the project menu was slimmed (the maintainer, 2026-11-14)
    await p.ev(`editProject(${J(newPid)}).then(() => true)`); await t.sleep(300);
    t.ok('Edit details offers it too, for later: Standard (on) or Custom, as tiles since stage 10e', await p.ev(`(() => { const t = [...document.querySelectorAll('#dlg .pdstyle')]; return t.length === 2 && /Standard/.test(t[0].textContent) && t[0].getAttribute('aria-pressed') === 'true' && /Custom/.test(t[1].textContent); })()`), await p.ev(`$('#dlg').innerText`));
    await p.ev(`$('#dlg').close(); true`);
    if (newPid) fs.rmSync(path.join(t.ROOT, 'Project files', newPid), { recursive: true, force: true });
  } finally {
    await p.ev(`applyTheme(${J(theme0)}); goHome(); true`); await t.sleep(300);
    fs.rmSync(kit, { force: true }); fs.rmSync(html, { force: true });
  }
};
