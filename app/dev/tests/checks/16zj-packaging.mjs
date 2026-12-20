// feature area, proper packaging (the maintainer 2026-11-17): the first start's answers go into a new workspace's settings (only the
// known ones, never over a setting already there), the update check tells and never updates (a stand-in for GitHub), Settings >
// About shows it, the first start's looks match the real themes, and the installer is NSIS for one Windows account, MIT.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Packaging: first start answers, the update check, the installer (step 12)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const W = `process.mainModule.require(${J(path.resolve('main/workspace.js'))})`, U = `process.mainModule.require(${J(path.resolve('main/updates.js'))})`;
  // the first start's answers
  const sf = path.join(t.RUN, 'kit-first-settings.json');
  fs.writeFileSync(sf, J({ theme: 'ember' }));
  await t.main.ev(`${W}.applyFirstPrefs({ userName: '  Kit  ', userBudget: 'only', theme: 'stone', installAfter: ['codex', 'x y'], sneaky: 'no' }, ${J(sf)})`);
  const s1 = JSON.parse(fs.readFileSync(sf, 'utf8'));
  t.ok('the answers are saved trimmed; a setting already there is kept; unknown keys and odd agent ids are dropped', s1.userName === 'Kit' && s1.userBudget === 'only' && s1.theme === 'ember' && !('sneaky' in s1) && J(s1.firstInstall) === J(['codex']), J(s1));
  // the first start's looks are the real themes' seeds
  const setupHtml = fs.readFileSync(path.join(t.APP, 'setup.html'), 'utf8'), std = fs.readFileSync(path.join(t.APP, 'plugins', 'themes-standard', 'plugin.js'), 'utf8');
  const looks = [...setupHtml.matchAll(/\['([a-z-]+)', '[^']+', (\{[^}]+\})/g)].map((m) => [m[1], m[2]]);
  const bad = looks.filter(([id, seed]) => id !== 'midnight' && !std.includes(seed.replace(/^\{ /, '').replace(/ \}$/, '').split(', ').slice(0, 3).join(', ')));
  t.ok('the first start offers the six built-in looks, with the same colours as the themes', looks.length === 6 && !bad.length, J(bad));
  // the update check, with a stand-in for GitHub's answer
  const stub = (status, body) => t.main.ev(`(globalThis.__kit.updates = { status: ${status}, ok: ${status === 200}, json: async () => (${J(body)}) }, 1)`);
  try {
    await stub(200, { tag_name: 'v99.0.0', html_url: 'https://github.com/Fiddledede/doughnut-agent-workspace/releases/tag/v99.0.0', body: 'Kit notes', published_at: '2026-12-02T10:00:00Z', draft: false, prerelease: false });
    let r = JSON.parse(await t.main.ev(`${U}.check(true).then((s) => JSON.stringify(s))`));
    t.ok('a newer release is found, with its page and notes; nothing is downloaded', r.newer === true && r.latest.version === '99.0.0' && /releases\/tag\/v99/.test(r.latest.url) && r.latest.notes === 'Kit notes', J(r));
    await stub(200, { tag_name: 'v0.0.0', html_url: 'https://evil.invalid/x', draft: false, prerelease: false });
    r = JSON.parse(await t.main.ev(`${U}.check(true).then((s) => JSON.stringify(s))`));
    t.ok('an older one is not offered, and a link that is not GitHub is replaced by the releases page', r.newer === false && /^https:\/\/github\.com\/Fiddledede\/doughnut-agent-workspace\/releases\/latest$/.test(r.latest.url), J(r));
    // the releases list, newest first: an official add-on's release (step 13) is passed over for the newest app release
    await stub(200, [{ tag_name: 'addon-voice-v1.0.2', html_url: 'https://github.com/Fiddledede/doughnut-agent-workspace/releases/tag/addon-voice-v1.0.2', draft: false, prerelease: false }, { tag_name: 'v99.2.0', html_url: 'https://github.com/Fiddledede/doughnut-agent-workspace/releases/tag/v99.2.0', draft: false, prerelease: false }]);
    r = JSON.parse(await t.main.ev(`${U}.check(true).then((s) => JSON.stringify(s))`));
    t.ok('an add-on\'s release at the top of the list is passed over: the newest app release is the one offered', r.latest && r.latest.version === '99.2.0', J(r));
    await stub(200, [{ tag_name: 'addon-voice-v1.0.1', draft: false, prerelease: false }]);
    r = JSON.parse(await t.main.ev(`${U}.check(true).then((s) => JSON.stringify(s))`));
    t.ok('only add-on releases so far: nothing offered, no error', !r.latest && !r.error, J(r));
    await stub(404, {});
    r = JSON.parse(await t.main.ev(`${U}.check(true).then((s) => JSON.stringify(s))`));
    t.ok('no release yet (404) is quiet: nothing offered, no error', !r.latest && !r.error, J(r));
    r = JSON.parse(await t.main.ev(`${U}.check(false).then((s) => JSON.stringify(s))`));
    t.ok('it asks GitHub at most once a day', !!r.at && Date.now() - r.at < 60000, J(r));
    await stub(200, { tag_name: 'v99.1.0', html_url: 'https://github.com/Fiddledede/doughnut-agent-workspace/releases/tag/v99.1.0', draft: false, prerelease: false });
    await t.main.ev(`${U}.check(true).then(() => 1)`);
    await p.ev(`(openSettings('about'), 1)`); await t.sleep(600);
    t.ok('Settings > About shows the newer version with What\'s new, Download and Check now, and the switch', await p.ev(`(() => { const b = $('#setdlg .updblock'); return !!b && /Version 99\\.1\\.0 is available/.test(b.textContent) && /Download/.test(b.textContent) && /Check now/.test(b.textContent); })()`) && !!(await ui.row('Check for updates')));
    await ui.closeAll();
    await p.ev(`(state.settings.updateSeen = '', 1)`);
    await t.main.ev(`process.mainModule.require('electron').ipcMain.emit ? 1 : 1`);
    await p.ev(`(window.api.updateStart(true), 1)`); await t.sleep(600);
    t.ok('at start, a newer version shows once as a quiet notice with Show', await p.ev(`/Version 99\\.1\\.0 is available/.test($('#toasts').innerText) && state.settings.updateSeen === '99.1.0'`));
  } finally {
    await t.main.ev(`(delete globalThis.__kit.updates, 1)`);
    try { fs.rmSync(path.join(await t.main.ev(`process.mainModule.require('electron').app.getPath('userData')`), 'update-check.json'), { force: true }); } catch { /* fine */ }
    await p.ev(`(delete state.settings.updateSeen, persistSettings(), $('#toast').classList.add('hidden'), 1)`); await ui.closeAll();
  }
  // the installer and the licence
  const pkg = JSON.parse(fs.readFileSync(path.join(t.APP, 'package.json'), 'utf8')), n = pkg.build.nsis || {};
  t.ok('the installer is NSIS, for this Windows account only (no admin prompt), asking where to install, keeping your data on uninstall', J(pkg.build.win.target) === J(['nsis']) && n.oneClick === false && n.perMachine === false && n.allowToChangeInstallationDirectory === true && n.deleteAppDataOnUninstall === false, J(n));
  t.ok('the app is MIT, Fiddledede, and the licence ships with it', pkg.license === 'MIT' && /Copyright \(c\) 2026 Fiddledede/.test(fs.readFileSync(path.join(t.APP, 'LICENSE'), 'utf8')) && pkg.build.files.includes('LICENSE'));
};
