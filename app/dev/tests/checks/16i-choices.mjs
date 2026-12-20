// offer_choices (to-do 9, stage 4c): an agent shows 2 to 4 options side by side (HTML mock-ups in sealed boxes, or any file shown as its card shows it),
// the person picks one, writes notes, or closes it, and the answer goes back to the agent. Busy people get a notice first.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Agents: choices to pick from';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const proj = path.join(t.ROOT, 'Project files', 'sample-project'), held = path.join(proj, '.choices');
  const waitFor = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const dlgOpen = () => p.ev(`$('#dlg').open && $('#dlg').classList.contains('choicesdlg')`);
  const sendText = () => p.ev(`$('#dlg .row button.primary').textContent`);
  const ag = t.agent();
  const mock = (word) => `<!doctype html><html><head><title>${word}</title><link rel="stylesheet" href="/kit/doughnut.css"></head><body><main class="k-page"><h1 id="h">${word}</h1><img id="pic" src="../assets/sunrise.png"><script>document.getElementById('h').dataset.ran = 'yes';</script></main></body></html>`;
  try {
    let r = await ag.call('offer_choices', { project: 'Sample Project', question: 'Which?', options: [{ title: 'Only one', html: '<p>x</p>' }] });
    t.ok('fewer than two options is refused', r.error && /2 to 4 options/.test(r.text), r.text);
    r = await ag.call('offer_choices', { project: 'Sample Project', question: 'Which?', options: [{ title: 'A', html: '<p>a</p>' }, { title: 'B', picture: 'assets/not-there.png' }] });
    t.ok('a file that is not in assets is refused', r.error && /no file/.test(r.text), r.text);

    // a real offer: two mock-ups and a picture
    const pending = ag.call('offer_choices', { project: 'Sample Project', question: 'Which direction for the style?', options: [
      { title: 'Amber den', about: 'Warm and calm', html: mock('Amber') }, { title: 'Neon arcade', html: mock('Neon') }, { title: 'The sunrise', picture: 'assets/sunrise.png' }] });
    t.ok('the choices open in the app: the question and three options side by side', await waitFor(dlgOpen) && (await p.ev(`$('#dlg').querySelectorAll('.chopt').length`)) === 3 && /Which direction for the style\?/.test(await p.ev(`$('#dlg h2').textContent`)));
    t.ok('mock-ups are in sealed boxes (scripts only) at their own address, and wait in the hidden .choices folder', (await p.ev(`[...$('#dlg').querySelectorAll('.chopt iframe')].every((f) => f.getAttribute('sandbox') === 'allow-scripts' && /^dwh:\\/\\/p[0-9a-f]{16}\\/choices\\//.test(f.src))`)) && fs.existsSync(held) && fs.readdirSync(held).length === 1);
    let inside = ''; for (let i = 0; i < 20 && !/yes loaded/.test(inside); i++) { await t.sleep(300); inside = await t.main.ev(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'));
      const fr = w.webContents.mainFrame.frames.find((f) => /\\/choices\\//.test(f.url)); return fr ? String(await fr.executeJavaScript("document.getElementById('h').dataset.ran + ' ' + (document.getElementById('pic').naturalWidth ? 'loaded' : 'not')")) : 'no frame'; })()`); }
    t.ok('inside a mock-up its script runs and ../assets/ pictures load, as on a page', /yes loaded/.test(inside), inside);
    t.ok('the send button waits until you pick or write something', (await sendText()) === 'Pick an option or write notes' && await p.ev(`$('#dlg .row button.primary').disabled`));
    await p.ev(`(() => { const n = $('#dlg textarea'); n.value = 'calmer colours'; n.dispatchEvent(new Event('input')); })(); true`);
    t.ok('notes alone are enough (something different altogether)', (await sendText()) === 'Send my notes');
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[1].click(); true`);
    t.ok('picking says which option goes with the notes', (await sendText()) === 'Send: option 2 and notes' && (await p.ev(`$('#dlg').querySelectorAll('.chopt.picked').length`)) === 1);
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[1].click(); true`);
    t.ok('picking it again un-picks it', (await sendText()) === 'Send my notes');
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[0].click(); $('#dlg .row button.primary').click(); true`);
    r = await pending;
    t.ok('the agent gets the pick and the notes', !r.error && /picked option 1 \("Amber den"\)\. Their notes: calmer colours/.test(r.text), r.text);
    t.ok('the mock-ups are tidied away', !fs.existsSync(held) || !fs.readdirSync(held).length);

    // plain answers, and no "notes" when there are none (a regression test 2026-11-07: a yes/no question needed an item on each answer,
    // and "Build that one, with my notes" came back for a "don't make anything" pick with no notes)
    const yn = ag.call('offer_choices', { project: 'Sample Project', question: 'Make a summary page?', options: [{ title: 'Yes' }, { title: 'No, don\'t make anything', about: 'The terminal summary is enough' }] });
    t.ok('a yes / no question needs no items: plain answers show as cards without a picture or "Open big"', await waitFor(dlgOpen) && (await p.ev(`$('#dlg').querySelectorAll('.chopt').length === 2 && !$('#dlg').querySelector('.chopt .chshot') && ![...$('#dlg').querySelectorAll('.chopt button')].some((b) => b.textContent === 'Open big')`)));
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[1].click(); $('#dlg .row button.primary').click(); true`);
    r = await yn;
    t.ok('a plain answer is passed on as it is, with no "build" and no notes mentioned', /picked option 2 \("No, don't make anything"\)\.$/.test(r.text) && !/Build|Go ahead|notes/i.test(r.text), r.text);
    const one = ag.call('offer_choices', { project: 'Sample Project', question: 'Pick a look', options: [{ title: 'A', html: mock('A') }, { title: 'B', html: mock('B') }] });
    await waitFor(dlgOpen); await p.ev(`$('#dlg').querySelectorAll('.chpick')[0].click(); $('#dlg .row button.primary').click(); true`);
    r = await one;
    t.ok('a picked mock-up with no notes says go ahead, without "with my notes"', /picked option 1 \("A"\)\. Go ahead with that one\. \(The mock-ups have been tidied away\.\)$/.test(r.text) && !/notes/.test(r.text), r.text);

    // Close, and a busy person
    const two = [{ title: 'A', html: mock('A') }, { title: 'B', html: mock('B') }];
    const closing = ag.call('offer_choices', { project: 'Sample Project', question: 'Close me', options: two });
    await waitFor(dlgOpen); await p.ev(`[...$('#dlg').querySelectorAll('.row button')].find((b) => b.textContent === 'Close').click(); true`);
    r = await closing;
    t.ok('Close tells the agent the person did not choose', /closed the choices without choosing/.test(r.text), r.text);
    await p.ev(`state.editing = true; true`);
    const busy = ag.call('offer_choices', { project: 'Sample Project', question: 'While busy', options: two });
    t.ok('someone busy gets a notice to look when ready, not a window', await waitFor(() => p.ev(`!$('#doneRibbon').classList.contains('hidden') && /has 2 options for you to look at/.test($('#doneRibbon').textContent)`)) && !(await dlgOpen()));
    await p.ev(`state.editing = false; [...$('#doneRibbon').querySelectorAll('button')].find((b) => b.textContent === 'Look').click(); true`);
    t.ok('"Look" opens them', await waitFor(dlgOpen));
    await p.ev(`(() => { const n = $('#dlg textarea'); n.value = 'something else'; n.dispatchEvent(new Event('input')); $('#dlg .row button.primary').click(); })(); true`);
    r = await busy;
    t.ok('notes without a pick reach the agent as "none of the options"', /picked none of the options\. Their notes: something else/.test(r.text), r.text);
    t.ok('and it is told to offer new choices from the notes before building (the maintainer\'s test: Codex built at once)', /show new options built from their notes with offer_choices before you build/.test(r.text), r.text);
    t.ok('and to find free textures or pictures first when the notes ask for them (the maintainer\'s test: Codex drew everything in CSS)', /textures or pictures, find free ones first \(Guides\/Catalogue\.md\)/.test(r.text), r.text);

    // any file, shown as its card shows it (the maintainer 2026-10-27: Codex could only put its three sounds on a board; then every file type)
    const wav = (hz) => { const n = 8000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
      for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * hz * i / 8000)), 44 + i * 2); return b; };
    const made = { 'kit-beep-a.wav': wav(440), 'kit-beep-b.wav': wav(660), 'kit-move.gd': 'extends Node\n\nfunc _ready():\n\tprint("hello")\n', 'kit-cube.glb': Buffer.from('glTF-test') };
    for (const [f, b] of Object.entries(made)) fs.writeFileSync(path.join(proj, 'assets', f), b);
    r = await ag.call('offer_choices', { project: 'Sample Project', question: 'Which?', options: [{ title: 'A', file: 'assets/kit-beep-a.wav' }, { title: 'B', file: 'assets' }] });
    t.ok('a folder is not a file', r.error && /no file/.test(r.text), r.text);
    const files = ag.call('offer_choices', { project: 'Sample Project', question: 'Which one?', options: [{ title: 'Low', file: 'assets/kit-beep-a.wav' }, { title: 'High', sound: 'kit-beep-b.wav' },
      { title: 'Script', file: 'assets/kit-move.gd' }, { title: 'Cube', file: 'assets/kit-cube.glb' }] });
    const opt = (i, js) => p.ev(`(() => { const o = $('#dlg').querySelectorAll('.chopt')[${i}]; return ${js}; })()`);
    const soundOk = async () => (await opt(0, `!!o.querySelector('.cardwave') && o.querySelector('audio').duration > 0.9`)) && (await opt(1, `!!o.querySelector('audio')`));
    t.ok('sounds show as their card does (player and waveform), with no "Open big" ("sound" still works as an older name)', await waitFor(dlgOpen) && await waitFor(soundOk, 15000) &&
      !(await opt(0, `[...o.querySelectorAll('button')].some((b) => b.textContent === 'Open big')`)), await opt(0, `o.innerHTML.slice(0, 400) + ' dur=' + (o.querySelector('audio') || {}).duration`));
    t.ok('a code file shows its lines, and clicking them opens it big inside the pop-up', await waitFor(() => opt(2, `/print/.test((o.querySelector('.codebox') || {}).textContent || '')`)) &&
      await p.ev(`(() => { $('#dlg').querySelectorAll('.chopt')[2].querySelector('.codebox').click(); return !$('#dlg .chbig').classList.contains('hidden') && !!$('#dlg .chbig .codebox.big') && $('#lightbox').classList.contains('hidden'); })()`));
    await p.ev(`[...$('#dlg .chbig').querySelectorAll('button')].find((b) => /Back/.test(b.textContent)).click(); true`);
    t.ok('a 3D model goes to the model viewer', await waitFor(() => opt(3, `!!o.querySelector('.model3d[data-done]')`)));
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[1].click(); $('#dlg .row button.primary').click(); true`);
    r = await files;
    t.ok('the pick comes back, with a reminder to delete the files not picked', /picked option 2 \("High"\).*delete them/.test(r.text), r.text);
    for (const f of Object.keys(made)) fs.rmSync(path.join(proj, 'assets', f), { force: true });

    // an agent in one of the app's tabs is not kept waiting: the answer is typed into its tab (a regression test: Codex gave up
    // waiting after a minute and ended its turn, so the notes reached nobody). A stand-in tab notes what is typed.
    await t.main.ev(`(() => { const T = process.mainModule.require(${J(path.join(t.APP || process.cwd(), 'main', 'terminals.js'))}); globalThis.__typed = ''; T.ptys.set(977, { agentName: 'Stand-in', write: (d) => { globalThis.__typed += d; } }); return true; })()`);
    const tab = t.agent(path.join(t.RUN, 'session-977.txt'));
    try {
      const t0 = Date.now(); r = await tab.call('offer_choices', { project: 'Sample Project', question: 'From a tab', options: two });
      t.ok('an agent in a tab gets an answer at once, telling it to end its turn and wait', Date.now() - t0 < 5000 && /End your turn and wait/.test(r.text) && await waitFor(dlgOpen), r.text);
      await p.ev(`(() => { const n = $('#dlg textarea'); n.value = 'more\\ncracks'; n.dispatchEvent(new Event('input')); $('#dlg .row button.primary').click(); })(); true`);
      let typed = ''; await waitFor(async () => /\r$/.test(typed = await t.main.ev('globalThis.__typed')));
      t.ok('the pick or notes are typed into its tab as one line, then sent', /^\(My answer to your choices "From a tab"\) I picked none of them\. My notes: more cracks .*offer_choices.*\r$/.test(typed) && !/\n/.test(typed), J(typed));
      t.ok('and the mock-ups are tidied away', !fs.existsSync(held) || !fs.readdirSync(held).length);
    } finally { tab.end(); await t.main.ev(`(() => { process.mainModule.require(${J(path.join(t.APP || process.cwd(), 'main', 'terminals.js'))}).ptys.delete(977); return true; })()`); }

    // an HTML page named as list_projects shows it ("… (HTML)"), and show_in_app taking you to one (a regression test: both failed)
    fs.writeFileSync(path.join(proj, 'pages', 'kit-choice-page.html'), '<!doctype html><html><head><title>Kit choice page</title></head><body><h1>Here</h1></body></html>'); await t.sleep(500);
    r = await ag.call('read_page', { project: 'Sample Project', page: 'Kit choice page (HTML)' });
    t.ok('a page name copied with " (HTML)" from list_projects is found', !r.error && /^HTML page "Kit choice page"/.test(r.text), r.text.slice(0, 160));
    await p.ev(`refreshProjects().then(() => goHome())`); await t.sleep(400);
    r = await ag.call('show_in_app', { project: 'Sample Project', page: 'Kit choice page (HTML)' });
    t.ok('show_in_app takes the person to an HTML page', !r.error && /the HTML page "Kit choice page"/.test(r.text) && await waitFor(() => p.ev(`state.htmlId === 'kit-choice-page' && !$('#htmlView').classList.contains('hidden')`)), r.text);
    fs.rmSync(path.join(proj, 'pages', 'kit-choice-page.html'), { force: true });
  } finally { ag.end(); fs.rmSync(held, { recursive: true, force: true }); await p.ev(`state.editing = false; if ($('#dlg').open) $('#dlg').close(); true`); }
};
