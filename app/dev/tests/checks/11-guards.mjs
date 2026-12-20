// Plugin helpers cannot take the app down: tools that throw, hang (stopped after 30 s) and crash (a fresh helper
// next time; three crashes in a row switch its tools off), "needs" ordering, a missing need and a loop. Uses power add-ons,
// so nothing is ever copied into the app's own plugins folder.
export const title = 'Plugin helper guards';
export const needsApp = true;
const IDS = { 'guard-tools': 'Guard tools', 'needs-guard': 'Needs guard tools', 'needs-missing': 'Needs a missing add-on', 'loop-a': 'Loop A', 'loop-b': 'Loop B' };
export default async (t) => {
  const { page: p, ui } = t;
  const alive = () => p.ev(`typeof state === 'object'`).catch(() => false);
  for (const id of Object.keys(IDS)) t.putAddon(id);
  const left = new Set(Object.values(IDS));
  for (let i = 0; i < 12 && left.size; i++) {   // one review pop-up each, in whatever order they come
    if (!(await ui.waitDlg('', 8000))) break;
    const text = await ui.dlg(), name = [...left].find((n) => text.includes(n));
    if (!name) { await ui.closeAll(); continue; }
    await ui.press('Install'); left.delete(name); await t.sleep(500);
  }
  t.ok('all five test add-ons approved through the review pop-up', !left.size, [...left].join(', '));
  await t.sleep(1500);
  let pops = ''; for (let i = 0; i < 40 && !(/Loop B/.test(pops) && /not installed/.test(pops)); i++) { await t.sleep(200); pops = await p.ev(`[...document.querySelectorAll(".ptoast")].map((x) => x.textContent).join(" || ")`); }   // problems are toasts since stage 10f
  t.ok('add-ons that cannot start say so in a problem toast, with the reason', /Needs a missing add-on.*not installed/.test(pops) && /Loop B/.test(pops), pops.slice(0, 400));
  const st = await p.ev('window.api.pluginStatus()');
  const blocked = Object.fromEntries((await p.ev('window.api.listPlugins()')).plugins.map((x) => [x.id, x.blocked]));
  t.ok('a plugin that needs another starts after it', st['guard-tools']?.state === 'running' && st['needs-guard']?.state === 'running', JSON.stringify([st['guard-tools'], st['needs-guard']]));
  t.ok('a missing need: not started, with the reason', st['needs-missing']?.state !== 'running' && /not installed/.test(blocked['needs-missing'] || ''), blocked['needs-missing']);
  t.ok('a loop of needs: neither started, and the loop is named', ['loop-a', 'loop-b'].every((k) => st[k]?.state !== 'running' && blocked[k]) && /loop/.test(blocked['loop-a'] + blocked['loop-b']), JSON.stringify([blocked['loop-a'], blocked['loop-b']]));
  const a = t.agent();
  try {
    const tools = await a.tools();
    t.ok('a plugin tool named like an app tool is left out (one find, the real one)', tools.filter((x) => x === 'find').length === 1 && !(await a.call('find', { text: 'sunrise' })).text.includes('should be left out'));
    const ok1 = await a.call('test_ok', { say: 'hi' }), pid1 = (/helper (\d+)/.exec(ok1.text) || [])[1];
    t.ok('a plugin tool answers', !ok1.error && ok1.text.includes('you said hi'), ok1.text);
    const th = await a.call('test_throw');
    t.ok('a tool that throws: the agent gets a plain error, the app carries on', th.error && th.text.includes('broke on purpose') && await alive(), th.text);
    const t0 = Date.now(), hang = await a.call('test_hang'), took = (Date.now() - t0) / 1000;
    t.ok('a tool that hangs is stopped after about 30 s, the app carries on', hang.error && took > 25 && took < 45 && await alive(), `${took.toFixed(1)} s: ${hang.text.slice(0, 150)}`);
    const ok2 = await a.call('test_ok'), pid2 = (/helper (\d+)/.exec(ok2.text) || [])[1];
    t.ok('the next call gets a fresh helper', !ok2.error && pid2 && pid2 !== pid1, `${pid1} -> ${pid2}: ${ok2.text}`);
    const crashes = [];
    for (let k = 0; k < 3; k++) crashes.push(await a.call('test_crash'));
    t.ok('three crashes in a row: each answered plainly, the app carries on', crashes.every((c) => c.error) && await alive(), crashes.map((c) => c.text.slice(0, 80)).join(' | '));
    const after = await a.call('test_ok');
    t.ok('then its tools are switched off until restart', after.error && /kept failing|switched off|stopped/i.test(after.text), after.text.slice(0, 200));
    let told = ''; for (let i = 0; i < 25 && !/Guard tools/.test(told); i++) { await t.sleep(200); told = await p.ev(`[...document.querySelectorAll(".ptoast")].map((x) => x.textContent).join(" || ")`); }
    t.ok('the person is told in a problem toast', /Guard tools/.test(told), told);
    const other = await a.call('test_needs');
    t.ok('another plugin\'s helper is unaffected', !other.error && other.text.includes('needs-guard answered'), other.text);
  } finally { a.end(); }
};
