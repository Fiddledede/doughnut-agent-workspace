// Official add-on list and release notices: installed add-ons leave Get add-ons, updates are easy to find,
// and each release notice opens the right Settings page or can be hidden.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Add-on updates and release notices';
export const needsApp = true;
export default async (t) => {
  const { page: p, main } = t, J = JSON.stringify, folder = path.join(t.ADDONS, 'kit-official-installed');
  const priorList = await main.ev(`JSON.stringify(globalThis.__kit.officialAddons || null)`);
  const priorSettings = await p.ev(`JSON.stringify({ known: state.settings.releaseAddonsKnown, dismissed: state.settings.releaseNoticeDismissed })`);
  const priorCodex = await p.ev(`JSON.stringify(AGENT_UPDATES.codex || null)`);
  const official = [
    { id: 'kit-official-installed', name: 'Installed add-on', version: '2.0.0', tier: 'power', icon: 'plug', tags: [], description: 'A test add-on.', size: 10, url: 'file:///unused.zip', sha256: 'a'.repeat(64) },
    { id: 'kit-official-matched', name: 'Current add-on', version: '1.0.0', tier: 'content', icon: 'plug', tags: [], description: 'A current test add-on.', size: 10, url: 'file:///unused.zip', sha256: 'b'.repeat(64) },
    { id: 'kit-official-new', name: 'New add-on', version: '1.0.0', tier: 'power', icon: 'plug', tags: [], description: 'A new test add-on.', size: 10, url: 'file:///unused.zip', sha256: 'c'.repeat(64) },
    { id: 'kit-official-new-two', name: 'Another new add-on', version: '1.0.0', tier: 'content', icon: 'plug', tags: [], description: 'Another test add-on.', size: 10, url: 'file:///unused.zip', sha256: 'd'.repeat(64) }
  ];
  try {
    await main.ev(`process.mainModule.require('./main/plugins').quietAddons(10000); true`);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'plugin.json'), J({ id: 'kit-official-installed', name: 'Installed add-on', version: '1.0.0', adds: ['theme'] }));
    fs.writeFileSync(path.join(folder, 'plugin.js'), '');
    await main.ev(`globalThis.__kit.officialAddons = ${J({ addons: official })}; true`);
    await p.ev(`(() => { state.settings.releaseAddonsKnown = ['kit-official-installed', 'kit-official-matched']; state.settings.releaseNoticeDismissed = {}; AGENT_UPDATES.codex = { id: 'codex', name: 'Codex', installed: true, newer: true, latest: '9.9.9', version: '1.0.0', update: 'codex update' }; persistSettings(); releaseRefresh = null; })(); true`);
    await p.ev(`openSettings('addons'); true`); await t.sleep(900);
    const lists = await p.ev(`(() => ({ get: document.querySelector('#setdlg .getlist')?.innerText || '', updates: document.querySelector('#setdlg .addonupdates')?.innerText || '', groups: [...document.querySelectorAll('#setdlg .setgroup')].map((x) => x.textContent) }))()`);
    t.ok('Get add-ons shows only official add-ons not installed; installed add-ons with a newer release move to Updates', /New add-on/.test(lists.get) && /Another new add-on/.test(lists.get) && !/Installed add-on/.test(lists.get) && /Installed add-on/.test(lists.updates) && /Update 1/.test(lists.updates), J(lists));

    await main.ev(`globalThis.__kit.officialAddons = ${J({ addons: official.slice(0, 1).map((x) => ({ ...x, version: '1.0.0' })) })}; true`);
    await p.ev(`releaseRefresh = null; renderSettings(); true`); await t.sleep(700);
    const noGet = await p.ev(`(() => { const h = [...document.querySelectorAll('#setdlg .setgroup')].find((x) => x.textContent.trim() === 'Get add-ons'); return { groups: [...document.querySelectorAll('#setdlg .setgroup')].map((x) => x.textContent), get: !!document.querySelector('#setdlg .getlist'), update: !!document.querySelector('#setdlg .addonupdates'), next: h && h.nextElementSibling && h.nextElementSibling.outerHTML.slice(0, 350) }; })()`);
    t.ok('when every official add-on is already installed and current, the Get add-ons and Updates groups disappear', !noGet.groups.includes('Get add-ons') && !noGet.get && !noGet.groups.includes('Updates') && !noGet.update, J(noGet));

    await main.ev(`globalThis.__kit.officialAddons = ${J({ addons: official })}; true`);
    await p.ev(`releaseRefresh = null; refreshReleaseNotices()`); await t.sleep(700);
    const initial = await p.ev(`({ n: releaseNoticeItems.length, titles: releaseNoticeItems.map((x) => x.title), dot: !$('#releaseBtn .release-dot').classList.contains('hidden') })`);
    t.ok('a new add-on, an add-on update and an agent update put a dot on the main window', initial.n === 4 && initial.dot && initial.titles.some((x) => /New add-on/.test(x)) && initial.titles.some((x) => /Installed add-on/.test(x)) && initial.titles.some((x) => /Codex/.test(x)), J(initial));
    await p.ev(`$('#releaseBtn').click(); true`); await t.sleep(250);
    const rows = await p.ev(`(() => [...document.querySelectorAll('#dlg .release-item')].map((x) => ({ text: x.innerText, buttons: [...x.querySelectorAll('button')].map((b) => b.textContent) })))()`);
    t.ok('the release list names each item and gives it Open and Hide actions', rows.length === 4 && rows.every((x) => x.buttons.join('|') === 'Open|Hide'), J(rows));

    const clickOpen = async (match, tab, agent = '') => {
      await p.ev(`(() => { const r = [...document.querySelectorAll('#dlg .release-item')].find((x) => x.innerText.includes(${J(match)})); if (!r) return false; r.querySelector('button').click(); return true; })()`); await t.sleep(250);
      return await p.ev(`$('#setdlg').open && setTab === ${J(tab)} && setAgent === ${J(agent)}`);
    };
    t.ok('opening a new add-on notice takes you to Add-ons', await clickOpen('New official add-on: New add-on', 'addons'));
    await p.ev(`$('#releaseBtn').click(); true`); await t.sleep(250);
    t.ok('opening an add-on update notice takes you to Add-ons', await clickOpen('Update Installed add-on', 'addons'));
    await p.ev(`$('#releaseBtn').click(); true`); await t.sleep(250);
    t.ok('opening an agent update takes you to its profile in Agents', await clickOpen('Update Codex', 'agents', 'codex'));
    await p.ev(`$('#releaseBtn').click(); true`); await t.sleep(250);
    const hideResult = await p.ev(`(() => { const r = [...document.querySelectorAll('#dlg .release-item')].find((x) => x.innerText.includes('Another new add-on')); if (!r) return false; r.querySelectorAll('button')[1].click(); return !releaseNoticeItems.some((x) => x.title.includes('Another new add-on')) && state.settings.releaseNoticeDismissed['addon-new:kit-official-new-two:1.0.0'] === true; })()`);
    t.ok('Hide dismisses that release notice and remembers it', hideResult && await p.ev(`$('#releaseBtn .release-dot').classList.contains('hidden')`), String(hideResult));
  } finally {
    await p.ev(`$('#dlg').open && $('#dlg').close(); true`).catch(() => {});
    fs.rmSync(folder, { recursive: true, force: true });
    await main.ev(`process.mainModule.require('./main/plugins').quietAddons(3000); ${priorList === 'null' ? 'delete globalThis.__kit.officialAddons;' : `globalThis.__kit.officialAddons = ${priorList};`} true`);
    await p.ev(`(() => { const k = ${priorSettings}, a = ${priorCodex}; if (k.known === undefined) delete state.settings.releaseAddonsKnown; else state.settings.releaseAddonsKnown = k.known; if (k.dismissed === undefined) delete state.settings.releaseNoticeDismissed; else state.settings.releaseNoticeDismissed = k.dismissed; if (a) AGENT_UPDATES.codex = a; else delete AGENT_UPDATES.codex; persistSettings(); releaseRefresh = null; return 1; })()`);
    await p.ev(`refreshReleaseNotices()`); await t.sleep(300);
  }
};
