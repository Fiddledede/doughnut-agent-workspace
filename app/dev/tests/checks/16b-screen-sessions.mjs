// The agent drawer on screen: the New session pop-up, real terminals drawn by the terminal library (typing, paste, copy,
// theme colours, the end of a program), tabs (rename, the right-click menu, moving project, closing), asleep tabs, History,
// and 3D models on a page and in the board's model pop-up. Agents are the stand-ins of group 15, called by full path.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Agent drawer and 3D models on screen';
export const needsApp = true;

// The smallest real 3D file: one triangle (glTF binary, version 2).
function triangleGlb() {
  const bin = Buffer.alloc(36); [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  let json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', max: [1, 1, 0], min: [0, 0, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }] });
  while (json.length % 4) json += ' ';
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8), jb = Buffer.from(json);
  jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4E4F534A, 4); bh.writeUInt32LE(36, 0); bh.writeUInt32LE(0x004E4942, 4);
  head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + 36, 8);
  return Buffer.concat([head, jh, jb, bh, bin]);
}

export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify, AF = path.join(t.ROOT, 'Agent files');
  const waitFor = async (fn, ms = 10000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  // what the open tab's terminal shows (the terminal library draws its rows as text)
  const screenText = () => p.ev(`(() => { const b = [...document.querySelectorAll('.termbox')].find((x) => x.style.display !== 'none'); return b ? b.innerText : ''; })()`);
  const key = async (k, code, vk, mods = 0, text) => {
    for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers: mods, ...(type === 'keyDown' && text ? { text } : {}) });
  };
  const type = async (s) => { await p.send('Input.insertText', { text: s }); await key('Enter', 'Enter', 13, 0, '\r'); };
  const tabs = () => p.ev(`[...document.querySelectorAll('.atab')].map((x) => x.innerText.trim() + (x.classList.contains('active') ? '*' : '') + (x.classList.contains('ended') ? ' (ended)' : '') + (x.classList.contains('sleeping') ? ' (asleep)' : ''))`);
  const sessionsFile = () => { try { return JSON.parse(fs.readFileSync(path.join(t.ROOT, 'sessions.json'), 'utf8')); } catch { return {}; } };
  await ui.drain(2000); await ui.closeAll();   // start-up notices left by earlier groups would block typing (a pop-up makes the rest untouchable)
  await p.ev(`openProject('sample-project'); state.drawer = 'agent'; renderDrawer(); true`); await t.sleep(600);
  t.ok('an empty drawer offers a new session', /No sessions yet/.test(await p.ev(`$('#drawer').innerText`)));

  // ----- a plain terminal from the New session pop-up -----
  await p.ev(`openChooser('shell'); true`);
  t.ok('the New session pop-up lists the agents, PowerShell and a custom command', await ui.waitDlg('New session') && /Terminal \(PowerShell\)[\s\S]*Custom command/.test(await ui.dlg()), await ui.dlg());
  t.ok('a plain terminal has no permissions line', await p.ev(`$('#dlg .ctrust').style.display === 'none'`));
  await ui.press('Start session');
  t.ok('a tab opens and the terminal library draws the terminal', await waitFor(async () => (await tabs()).length === 1 && await p.ev(`!!document.querySelector('.termbox .xterm')`)), J(await tabs()));
  t.ok('PowerShell starts in it', await waitFor(async () => /PS [A-Z]:\\/.test(await screenText()), 15000), (await screenText()).slice(-300));
  const typed0 = await ui.drain(500); await p.ev(`document.querySelector('.termbox .xterm textarea').focus(); true`);
  await type('echo ("kit-" + 77)');
  t.ok('typing goes to the program and its answer is drawn', await waitFor(async () => (await screenText()).includes('kit-77')), (await screenText()).slice(-300) + (typed0.length ? ' | pop-ups first: ' + typed0.join(' / ') : ''));
  await t.main.ev(`__kit.clip = 'echo ("paste-" + 5)'; true`);
  await key('v', 'KeyV', 86, 2); await t.sleep(300); await key('Enter', 'Enter', 13, 0, '\r');
  t.ok('Ctrl+V pastes the clipboard\'s text', await waitFor(async () => (await screenText()).includes('paste-5')), (await screenText()).slice(-300));
  // select the first row with the mouse, then Ctrl+C copies it (and does not stop the program)
  const r = await p.ev(`(() => { const b = document.querySelector('.termbox .xterm-screen').getBoundingClientRect(); return { x: b.left + 2, y: b.top + 6, w: b.width }; })()`);
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + r.w / 2, y: r.y + 30, button: 'left' });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + r.w / 2, y: r.y + 30, button: 'left', clickCount: 1 });
  await t.main.ev(`__kit.clip = ''; true`); await key('c', 'KeyC', 67, 2); await t.sleep(400);
  const clip = await t.main.ev('__kit.clip');
  t.ok('Ctrl+C with text selected copies it', clip.length > 3, J(clip));
  // the scroll wheel reaches a program that asked for the mouse (Claude Code does, in its full-screen view) as scrolling,
  // not as arrow keys stepping through earlier prompts (a regression test, 2026-10-21); dragging still selects text
  await p.ev(`(async () => { const box = document.createElement('div'); box.id = 'kitTerm'; box.style.cssText = 'position:fixed;left:20px;top:20px;width:500px;height:300px;z-index:9999;background:#000'; document.body.append(box);
    window.__kitTerm = await newTerminal(box, { theme: termTheme(), mouseSelect: true, readClipboard: async () => '', writeClipboard: () => {} }); window.__kitSent = []; __kitTerm.onData((d) => __kitSent.push(d));
    __kitTerm.write('\\x1b[?1049h\\x1b[?1000h\\x1b[?1002h\\x1b[?1006h' + 'a line\\r\\n'.repeat(5)); return true; })()`); await t.sleep(400);
  const sent = async () => { const s = JSON.parse(await p.ev('JSON.stringify(__kitSent)')).join(''); await p.ev('__kitSent.length = 0; true'); return s; };
  await sent();
  await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 200, y: 120, deltaX: 0, deltaY: 100 }); await t.sleep(250);
  const down = await sent();
  t.ok('the scroll wheel reaches a program that asked for the mouse as scrolling, not arrow keys', /\u001b\[<65;\d+;\d+M/.test(down) && !/\u001b(\[|O)[AB]/.test(down), J(down));
  await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 200, y: 120, deltaX: 0, deltaY: -100, modifiers: 8 }); await t.sleep(250);
  t.ok('Shift + wheel is kept for the terminal itself', !/\u001b\[</.test(await sent()));
  await p.ev(`__kitTerm.dispose(); $('#kitTerm').remove(); true`);
  // the terminal's colours follow the theme
  const theme0 = await p.ev('state.settings.theme || "midnight"'), bg = () => p.ev(`getComputedStyle(document.querySelector('.termbox .xterm-scrollable-element')).backgroundColor`);
  const other = theme0 === 'ember' ? 'arctic' : 'ember', before = await bg(); await p.ev(`state.settings.theme = ${J(other)}; applyTheme(${J(other)}); true`); await t.sleep(300); const after = await bg();
  t.ok('a theme change recolours open terminals', before !== after && after === await p.ev(`(() => { const d = document.createElement('div'); d.style.color = termTheme().background; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; })()`), `${before} -> ${after}`);
  await p.ev(`state.settings.theme = ${J(theme0)}; applyTheme(${J(theme0)}); true`);
  t.ok('the open tab is remembered in sessions.json', await waitFor(() => (sessionsFile().open || []).some((x) => x.agentId === 'shell')), J(sessionsFile()));

  // ----- the tab: rename, the right-click menu, moving project, closing -----
  await p.ev(`document.querySelector('.atab.active button').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); true`);
  t.ok('double-clicking the open tab asks for a new name', await ui.waitDlg('Rename session'));
  await p.ev(`(() => { const i = $('#dlg input'); i.value = 'Kit shell'; i.dispatchEvent(new Event('input')); })(); true`); await ui.press('Rename');
  t.ok('the tab shows the new name', (await tabs())[0].includes('Kit shell'), J(await tabs()));
  await p.ev(`(() => { const b = document.querySelector('.atab.active').getBoundingClientRect(); document.querySelector('.atab.active').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + 5, clientY: b.top + 5 })); })(); true`);
  const menu = await p.ev(`$('#ctx') ? $('#ctx').innerText.replace(/\\n+/g, ',') : ''`);
  t.ok('right-click offers Rename, Pin, Move to project and Close', /Rename…,Pin,Move to project…,Close session/.test(menu), menu);
  await p.ev(`[...$('#ctx').querySelectorAll('button')].find((b) => b.textContent === 'Pin').click(); true`);
  t.ok('Pin pins the tab (no close button then)', await p.ev(`document.querySelector('.atab.active').classList.contains('pinned') && !document.querySelector('.atab.active .aclose')`));
  await p.ev(`agentState.sessions[0].pinned = false; renderDrawer(); true`);
  await p.ev(`moveSessionTo(agentState.sessions[0], 'second-project'); true`); await t.sleep(600);
  const sid = await p.ev('agentState.sessions[0].id');
  t.ok('moving the tab to a project tells the session file', await p.ev('agentState.sessions[0].project') === 'Second Project' && fs.readFileSync(path.join(AF, 'Sessions', `session-${sid}.txt`), 'utf8').startsWith('Project: Second Project'));
  await p.ev(`document.querySelector('.atab.active .aclose').click(); true`); await t.sleep(700);
  t.ok('closing the tab ends its terminal', (await tabs()).length === 0 && !fs.existsSync(path.join(AF, 'Sessions', `session-${sid}.txt`)) && /No sessions yet/.test(await p.ev(`$('#drawer').innerText`)));

  // ----- a custom command, and a program that ends -----
  await p.ev(`openChooser('custom'); true`); await ui.waitDlg('New session');
  await p.ev(`(() => { const i = $('#dlg .ainfo input'); i.value = 'cmd /c echo kit-custom'; i.dispatchEvent(new Event('input')); })(); true`);
  await ui.press('Start session');
  t.ok('a custom command runs in its own tab', await waitFor(async () => (await screenText()).includes('kit-custom')), (await screenText()).slice(-300));
  await p.ev(`document.querySelector('.termbox[style*="block"] .xterm textarea').focus(); true`); await type('exit 3');   // its shell stays open afterwards; end it
  t.ok('when it ends, the tab says so with the code and its reason', await waitFor(async () => /\[process ended, code 3 \([^)]+\)\]/.test(await screenText()) && (await tabs())[0].includes('(ended)')), (await screenText()).slice(-200) + J(await tabs()));
  await p.ev(`closeSession(agentState.sessions[0].id); true`); await t.sleep(400);

  // ----- an agent (a stand-in) from the pop-up, with a permission level for this session only -----
  const bin = path.join(t.RUN, 'fakebin'); fs.mkdirSync(bin, { recursive: true });
  const fake = path.join(bin, 'claude.cmd'), out = path.join(bin, 'claude-screen.out');
  fs.writeFileSync(fake, ['@echo off', `> "${out}" echo ARGS=%*`, `>> "${out}" echo SESSION=%DOUGHNUT_SESSION%`, ''].join('\r\n'));
  const realCmd = await p.ev(`AGENTS.find((a) => a.id === 'claude').cmd`), realDet = await p.ev(`agentState.detected[${J(realCmd)}]`);
  try {
    await p.ev(`(() => { const a = AGENTS.find((x) => x.id === 'claude'); a.cmd = ${J('"' + fake + '"')}; agentState.detected[a.cmd] = true; agentState.detectDone = true; })(); true`);
    await p.ev(`openChooser('claude'); true`); await ui.waitDlg('New session');
    const line = () => p.ev(`$('#dlg .ctrust .tline').innerText.replace(/\\s+/g, ' ')`);
    t.ok('an agent shows its permission level, your default', /Permissions: Auto \(your default\)/.test(await line()), await line());
    await ui.press('Change…');
    t.ok('Change… shows the four levels', await p.ev(`[...document.querySelectorAll('#dlg .tseg button')].map((b) => b.textContent).join(',')`) === 'Ask,Accept edits,Auto,Full bypass');
    await ui.press('Full bypass');
    t.ok('Full bypass asks ARE YOU SURE first', await waitFor(() => p.ev(`[...document.querySelectorAll('dialog.ontop[open]')].some((d) => /ARE YOU SURE/.test(d.innerText))`), 3000));
    await p.ev(`[...document.querySelector('dialog.ontop[open]').querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click(); true`); await t.sleep(300);
    t.ok('and saying no leaves the level as it was', /Auto/.test(await line()) && !(await p.ev(`$('#dlg .cstart').classList.contains('danger')`)), await line());
    await ui.press('Ask');
    t.ok('picking Ask is for this session only', /Permissions: Ask \(this session only\)/.test(await line()), await line());
    await p.ev(`(() => { const d = $('#dlg'); d.querySelector('.cfields input').value = 'Kit chat'; const s = d.querySelector('.cfields select'); s.value = 'second-project'; s.dispatchEvent(new Event('change')); })(); true`);
    await ui.press('Start session');
    t.ok('the agent starts with the Ask flags and a new conversation ID', await waitFor(() => fs.existsSync(out) && /SESSION=/.test(fs.readFileSync(out, 'utf8'))), fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '(never ran)');
    const s = await p.ev(`(() => { const s = agentState.sessions[0]; return { title: s.title, trust: s.trust, conv: s.conv, project: s.project }; })()`);
    const args = fs.readFileSync(out, 'utf8');
    t.ok('its tab has the name, project and level', s.title === 'Kit chat' && s.trust === 'ask' && s.project === 'Second Project' && await p.ev(`!!document.querySelector('.atab.active .tdot.t-ask')`), J(s));
    t.ok('the conversation ID it was given is the one remembered', !!s.conv && args.includes('--session-id ' + s.conv) && args.includes('--permission-mode default'), args);
    await p.ev(`closeSession(agentState.sessions[0].id); true`); await t.sleep(900);
    t.ok('a closed agent tab with no saved conversation stays out of History', await p.ev('sessStore.history.length') === 0);
  } finally {
    await p.ev(`(() => { const a = AGENTS.find((x) => x.id === 'claude'); delete agentState.detected[a.cmd]; a.cmd = ${J(realCmd)}; ${realDet === undefined ? '' : `agentState.detected[a.cmd] = ${J(realDet)};`} })(); true`);
    await ui.closeAll();
  }

  // ----- an asleep tab, and History -----
  await p.ev(`(() => { const z = sleeper({ key: 'kit-sleepy', title: 'Sleepy', agentId: 'shell', pid: '', project: '' }); agentState.sessions.push(z); agentState.active = z.id; agentState.chooser = false; renderDrawer(); })(); true`);
  t.ok('an asleep tab shows its panel and runs nothing', /Sleepy[\s\S]*Start again/.test(await p.ev(`document.querySelector('.asleep') ? document.querySelector('.asleep').innerText : ''`)) && (await tabs())[0].includes('(asleep)'));
  await p.ev(`[...document.querySelectorAll('.asleep button')].find((b) => b.textContent === 'Start again').click(); true`);
  t.ok('Start again wakes it into a real terminal, keeping its name', await waitFor(async () => /PS /.test(await screenText())) && (await tabs())[0].includes('Sleepy') && !(await tabs())[0].includes('asleep'), J(await tabs()));
  await p.ev(`closeSession(agentState.sessions[0].id); true`); await t.sleep(400);
  await p.ev(`sessStore.history = [{ key: 'kit-old', title: 'Old chat', agentId: 'shell', pid: '', project: '', ended: Date.now() - 3600000 }]; openHistory(); true`);
  t.ok('History lists closed sessions', await ui.waitDlg('History') && /Old chat/.test(await ui.dlg()), await ui.dlg());
  await ui.press('Resume');
  t.ok('Resume opens it again as a tab and takes it off History', await waitFor(async () => (await tabs()).length === 1 && (await tabs())[0].includes('Old chat') && /PS /.test(await screenText())) && await p.ev('sessStore.history.length') === 0, J(await tabs()));
  await p.ev(`closeSession(agentState.sessions[0].id); state.drawer = null; renderDrawer(); true`); await t.sleep(400);

  // ----- 3D models: on a page, and in the board's model pop-up -----
  const proj = path.join(t.ROOT, 'Project files', 'sample-project');
  fs.writeFileSync(path.join(proj, 'assets', 'kit-cube.glb'), triangleGlb());
  fs.writeFileSync(path.join(proj, 'pages', 'kit-model.md'), '# Kit model\n\n![A triangle](../assets/kit-cube.glb)\n');
  await t.sleep(800); await p.ev(`refreshProjects().then(() => openPage('sample-project', 'kit-model')); true`);
  const shown = async (sel) => p.ev(`(() => { const b = document.querySelector(${J(sel)}); if (!b) return 'no box'; if (b.classList.contains('m3err')) return 'error: ' + b.innerText; const mv = b.querySelector('model-viewer'); return mv && !b.querySelector('.m3msg') ? 'loaded' : mv ? 'viewer, loading' : 'waiting'; })()`);
  let st = ''; await waitFor(async () => (st = await shown('#pageView .model3d')) === 'loaded', 15000);
  t.ok('a 3D model on a page is shown by the viewer library', st === 'loaded' && await p.ev(`!!customElements.get('model-viewer')`), st);
  await ui.closeAll();

  // ----- + Add > 3D model / Image: the chooser starts in the project's assets folder; files already there are used as they are -----
  const ideas = path.join(proj, 'boards', 'ideas.json'), ideasBefore = fs.readFileSync(ideas), assetsBefore = fs.readdirSync(path.join(proj, 'assets')).sort();
  await p.ev(`openProject('sample-project', 'ideas')`); await t.sleep(400);
  const pickAdd = async (btn, files) => { await t.main.ev(`__kit.opened.splice(0); __kit.picks.push(${J(files)}); true`); await p.ev(`document.getElementById(${J(btn)}).click(); true`); };
  const items = () => p.ev(`JSON.stringify(state.board.items.map((x) => [x.type, x.file]))`).then(JSON.parse);
  await pickAdd('addModel', [path.join(proj, 'assets', 'kit-cube.glb')]);
  t.ok('+ Add > 3D model: the chooser opens in the project\'s assets folder', await waitFor(async () => JSON.parse(await t.main.ev('JSON.stringify(__kit.opened)')).some((o) => o[0] === 'picker' && path.resolve(o[2]) === path.resolve(proj, 'assets'))), await t.main.ev('JSON.stringify(__kit.opened)'));
  t.ok('a model already in assets becomes a card as it is, with no copy made', await waitFor(async () => (await items()).some((x) => x[0] === 'model' && x[1] === 'kit-cube.glb')) && fs.readdirSync(path.join(proj, 'assets')).length === assetsBefore.length, J(await items()));
  await pickAdd('addImg', [path.join(proj, 'assets', 'sunrise.png')]);
  t.ok('+ Add > Image: a picture already in assets is used as it is', await waitFor(async () => (await items()).filter((x) => x[0] === 'image' && x[1] === 'sunrise.png').length === 2) && fs.readdirSync(path.join(proj, 'assets')).length === assetsBefore.length, J(await items()));
  const outside = path.join(t.RUN, 'kit-outside.png'); fs.writeFileSync(outside, Buffer.concat([fs.readFileSync(path.join(proj, 'assets', 'sunrise.png')), Buffer.from('kit')]));
  await pickAdd('addImg', [outside]);
  t.ok('and a picture from elsewhere is copied into assets first', await waitFor(async () => (await items()).some((x) => x[0] === 'image' && /^\d+-kit-outside\.png$/.test(x[1] || ''))), J(await items()));
  // a note holding only a web address becomes a link card when you click away
  await p.ev(`(() => { const it = addItem({ type: 'note', text: '', tags: [] }); window.__kitNote = it.id; })(); true`); await t.sleep(300);
  await p.ev(`(() => { const n = document.querySelector('.card[data-id="' + window.__kitNote + '"] .note'); n.innerText = ' https://kit.invalid/page '; n.dispatchEvent(new FocusEvent('blur')); })(); true`);
  const kitNote = () => p.ev(`JSON.stringify(state.board.items.find((x) => x.id === window.__kitNote) || null)`).then(JSON.parse);
  t.ok('a note with only a web address in it turns into a link card', await waitFor(async () => { const x = await kitNote(); return x && x.type === 'link' && x.url === 'https://kit.invalid/page' && !('text' in x); }), J(await kitNote()));
  await p.ev(`state.board.items = state.board.items.filter((x) => x.id.startsWith('card0')); save(); true`); await t.sleep(800);
  for (const f of fs.readdirSync(path.join(proj, 'assets'))) if (!assetsBefore.includes(f) && f !== 'kit-cube.glb') fs.rmSync(path.join(proj, 'assets', f), { force: true });
  fs.writeFileSync(ideas, ideasBefore);
  await p.ev(`goHome(); true`); await t.sleep(400);
  fs.rmSync(path.join(proj, 'pages', 'kit-model.md'), { force: true }); fs.rmSync(path.join(proj, 'assets', 'kit-cube.glb'), { force: true });
};
