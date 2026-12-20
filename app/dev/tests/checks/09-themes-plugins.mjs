// The theme doorway (themes come from plugins, bad ones are refused) and switching plugins on and off in Settings > Add-ons:
// a screen plugin switches at once, a background one too (agents see it in new sessions). Also the web-chat
// doorway (the Web chats plugin). Helper agents were retired after feature area.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Themes and plugin switches';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const until = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  // stage 10f: six in the main list; Obsidian, Violet, Canopy and Matcha in the More themes add-on, which starts off
  t.ok('six themes, in order; More themes starts switched off', (await p.ev('THEME_ORDER.join(",")')) === 'midnight,ink,ember,high-contrast,stone,arctic' && (await p.ev('state.settings.pluginsOff')).includes('themes-more'), await p.ev('THEME_ORDER.join(",")'));
  await p.ev("setPluginOn('themes-more', true).then(() => true)");
  t.ok('switched on, More themes adds its four', await until(async () => (await p.ev('["obsidian","violet","canopy","matcha"].every((x) => THEME_ORDER.includes(x))'))));
  // stage 10a: every built-in theme is built from a few colours and must pass contrast on its backgrounds, cards and panels:
  // text, quiet text, accent text and the three status colours at 4.5:1 (WCAG 2) and, for the generated ones, APCA Lc 60
  const contrast = JSON.parse(await p.ev(`JSON.stringify(THEME_ORDER.map((id) => {
    const v = THEMES[id].vars, c = (k) => COLOUR.parse(v[k]), low = [];
    for (const f of ['--text', '--muted', '--accent-ink', '--ok', '--warn', '--bad']) for (const b of ['--bg', '--panel', '--card']) {
      const r = COLOUR.wcag(c(f), c(b)), lc = Math.abs(COLOUR.apca(c(f), c(b)));
      if (r < 4.5 || (THEMES[id].seeded && lc < 58)) low.push(f + ' on ' + b + ' ' + r.toFixed(1) + ':1 Lc ' + lc.toFixed(0));
    }
    if (COLOUR.wcag(c('--accent'), c('--accent-dark')) < 4.5) low.push('text on the accent fill');
    return [id, low];
  }))`));
  const failing = contrast.filter(([, low]) => low.length);
  t.ok(`every built-in theme passes contrast (${contrast.length} themes)`, contrast.length === 10 && !failing.length, failing.map(([id, low]) => id + ': ' + low.join(', ')).join(' | '));
  t.ok('a theme from a few colours gets the full set and its 12-step scales', await p.ev(`['--field', '--card', '--line', '--accent-ink', '--termbg', '--n1', '--n12', '--a9', '--ok11', '--g-glow', '--code-bg'].every((k) => typeof THEMES.ember.vars[k] === 'string') && THEMES.ember.mode === 'dark' && THEMES.arctic.mode === 'light'`));
  const tryAdd = (x) => p.ev(`(() => { try { DOORWAYS.theme.make('test').add(${x}); return 'ADDED'; } catch (e) { return e.message; } })()`);
  t.ok('a seeded theme needs a background, text and accent', /missing colours: accent/.test(await tryAdd(`{ id: 'x2', name: 'X', seed: { bg: '#111111', text: '#eeeeee' } }`)));
  t.ok('a seeded theme with a colour that is not a colour is refused plainly', /not a colour/.test(await tryAdd(`{ id: 'x3', name: 'X', seed: { bg: 'blue', text: '#eeeeee', accent: '#ff0000' } }`)));
  t.ok('a theme missing its colours is refused with a reason', (await tryAdd(`{ id: 'x', name: 'X', mode: 'dark', vars: {} }`)) !== 'ADDED');
  t.ok('a theme with an id already taken is refused', (await tryAdd(`{ id: 'midnight', name: 'M', mode: 'dark', vars: THEMES.midnight.vars }`)) !== 'ADDED');
  const evil = await tryAdd(`{ id: 'evil', name: 'E', mode: 'dark', vars: { ...THEMES.midnight.vars, '--bg': 'red"><img src=x onerror=alert(1)>' } }`);
  t.ok('a colour with HTML in it is refused', evil !== 'ADDED' && !(await p.ev(`'evil' in THEMES`)), evil);
  const unlisted = await p.ev(`(() => { plugins.set('nolabel-test', { label: { id: 'nolabel-test', name: 'T', adds: [] }, done: false, error: '', added: {} }); doughnut.register('nolabel-test', (d) => d.themes.add({})); const e = plugins.get('nolabel-test').error; plugins.delete('nolabel-test'); return e; })()`);
  t.ok('a plugin using a doorway its label does not list fails plainly', !!unlisted, unlisted);
  const bgs = [];
  for (const id of await p.ev('THEME_ORDER')) { await p.ev(`applyTheme('${id}')`); await t.sleep(150); bgs.push(await p.ev(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`)); }
  t.ok('every theme applies its own background', new Set(bgs).size === bgs.length && bgs.every(Boolean), bgs.join(' | '));
  await p.ev(`applyTheme('obsidian'); state.settings.theme = 'obsidian'; persistSettings(); openSettings('addons')`); await t.sleep(800);
  t.ok('Settings > Add-ons lists the core and the built-in plugins', !!(await ui.row('Doughnut Workspace core')) && !!(await ui.row('Standard themes')) && !!(await ui.row('Search')));
  await ui.toggle('More themes');
  t.ok('switching off the add-on whose theme is in use: back to Midnight at once, its themes gone', (await p.ev('state.settings.theme')) === 'midnight' && !(await p.ev(`THEME_ORDER.includes('obsidian')`)), await p.ev('state.settings.theme + " " + THEME_ORDER'));
  await ui.toggle('More themes');
  t.ok('switching it on again brings them back', await p.ev(`THEME_ORDER.includes('obsidian')`));
  await ui.toggle('Search');
  let a = t.agent(); const offTools = await a.tools(); const offFind = await a.call('find', { text: 'sunrise' }); a.end();
  t.ok('Search off: a new agent session has no find tool', !offTools.includes('find'), offTools.join(', '));
  t.ok('Search off: calling find anyway gets a plain answer', offFind.error && !/ENOENT|undefined/.test(offFind.text), offFind.text.slice(0, 200));
  await ui.toggle('Search');
  a = t.agent(); const onTools = await a.tools(); const onFind = await a.call('find', { text: 'sunrise' }); a.end();
  t.ok('Search on again: find is back and works', onTools.includes('find') && !onFind.error, onFind.text.slice(0, 120));
  // web chats come from the Web chats plugin (the "web-chat" doorway)
  const menuChats = async () => JSON.parse(await t.main.ev(`JSON.stringify(process.mainModule.require('electron').Menu.getApplicationMenu().items.find((m) => m.label === 'Context').submenu.items.map((x) => x.label).filter((l) => /web chat/.test(l)))`));
  t.ok('Web chats adds Claude, ChatGPT and Gemini, also to the Context menu', (await p.ev(`WEB_CHATS.map((w) => w.id).join(',')`)) === 'claude,chatgpt,gemini' && (await menuChats()).length === 3, J(await menuChats()));
  const menuAgents = JSON.parse(await t.main.ev(`JSON.stringify(process.mainModule.require('electron').Menu.getApplicationMenu().items.find((m) => m.label === 'Agent').submenu.items.map((x) => x.label).filter((l) => /^New .* Session/.test(l)))`));
  t.ok('the Agent menu lists every agent profile, OpenCode too', ['Claude Code', 'Codex', 'Antigravity', 'OpenCode'].every((n) => menuAgents.some((l) => l.startsWith(`New ${n} Session`))), J(menuAgents));
  const tryChat = (x) => p.ev(`(() => { try { DOORWAYS['web-chat'].make('test').add(${x}); return 'ADDED'; } catch (e) { return e.message; } })()`);
  t.ok('a web chat that is not https is refused', (await tryChat(`{ id: 'plain', name: 'Plain', url: 'http://example.com/' }`)) !== 'ADDED' && (await tryChat(`{ id: 'js', name: 'JS', url: 'javascript:alert(1)' }`)) !== 'ADDED');
  await ui.toggle('Web chats');
  t.ok('Web chats off: gone from the list and the menu at once', !(await p.ev('WEB_CHATS.length')) && await until(async () => !(await menuChats()).length), J(await menuChats()));
  await p.ev(`setTab = 'context'; renderSettings(); true`); await t.sleep(300);
  t.ok('and Settings > Context has no "Open a web chat" row', !(await ui.row('Open a web chat')) && !!(await ui.row('Copy context pack')));
  await p.ev(`setTab = 'addons'; renderSettings(); true`); await t.sleep(300);
  await ui.toggle('Web chats');
  t.ok('Web chats on again: back', (await p.ev('WEB_CHATS.length')) === 3 && await until(async () => (await menuChats()).length === 3));

  // Helper agents (the text-only helpers of the "helper" doorway) were retired after feature area (the maintainer, 2026-11-24): whole
  // jobs go to other agents as hand-overs through the crew tool. Nothing of them is left.
  const rules = () => fs.readFileSync(path.join(t.ROOT, 'Agent files', 'CLAUDE.md'), 'utf8');
  t.ok('Helper agents are gone: no plugin, no doorway, no rules section, no guide, no Settings row', !(await p.ev(`plugins.has('helper-agents')`)) && !(await p.ev(`'helper' in DOORWAYS`)) && !/Helper agents/.test(rules()) && !fs.existsSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Helper agents.md')) && await p.ev(`settingRows().every((r) => r.label !== 'Helper agents')`));
  t.ok('a system error code in a message gets its plain reason, once', (await p.ev(`plainCodes(plainCodes('EBUSY: resource busy or locked, open x; EXYZZY stays'))`)) === 'EBUSY (the file is open in another program): resource busy or locked, open x; EXYZZY stays');
  // the rules file's budget, with everything that adds text switched on (a Blender MCP server stood in for)
  const size = await p.ev(`(() => { const t = state.tools.tools; state.tools.tools = [...(t || []), { name: 'blender', on: true }]; const r = buildAgentRules(), g = programsGuide(); state.tools.tools = t; return { app: r.length - (r.indexOf('## How the workspace') - r.indexOf('## About me')), budget: RULES_BUDGET, blender: g.includes('get_screenshot_of_window_as_image') && g.includes('search_manual_docs') && !r.includes('search_manual_docs') }; })()`);
  t.ok(`the rules file the app writes stays within its budget (${size.app} of ${size.budget} characters, brief left out); Blender MCP's advice is in Guides/Programs.md, not the rules`, size.blender && size.app <= size.budget, J(size));
  t.ok('no built-in plugin is left switched off (code-projects: an add-on until 2026-11-24, so an old settings file may still name it)', ((await p.ev('state.settings.pluginsOff')) || []).filter((x) => !['helper-agents', 'code-projects'].includes(x)).length === 0, J(await p.ev('state.settings.pluginsOff')));
  // toasts and the green ribbon sit inside the top pop-up; Settings redrawing itself must not take them out of the page
  await p.ev(`hint('Test kit hint'); renderSettings(); true`); await t.sleep(300);
  t.ok('a hint shown over Settings survives Settings redrawing', await p.ev(`!!document.querySelector('#setdlg #toasts') && $('#toasts').innerText.includes('Test kit hint') && !!document.getElementById('doneRibbon')`));
  await p.ev(`$('#setdlg').close(); true`);
};
