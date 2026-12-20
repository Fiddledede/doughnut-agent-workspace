// Choices as bundles (feature area, the maintainer 2026-11-06: "three styles AND an ambient track"): an option holds several items
// judged together (files, mock-ups, colours, short text, kinds plugins add), shared items go with every option and show
// once, and a second question can share the panel. Older one-file and one-mock-up options still work (16i-choices).
import path from 'node:path';
import fs from 'node:fs';
export const title = 'Choices as bundles';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const waitFor = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const dlgOpen = () => p.ev(`$('#dlg').open && $('#dlg').classList.contains('choicesdlg')`);
  const sendText = () => p.ev(`$('#dlg .row button.primary').textContent`);
  const A = path.join(t.ROOT, 'Project files', 'sample-project', 'assets');
  fs.copyFileSync(path.join(A, 'sunrise.png'), path.join(A, 'kit-style-b.png'));
  fs.writeFileSync(path.join(A, 'kit-cave.wav'), Buffer.alloc(64));
  const ag = t.agent();
  const style = (title, pic, cols, line) => ({ title, items: [{ file: 'assets/' + pic }, ...cols.map((c) => ({ colour: c })), { text: line }] });
  try {
    // refusals that teach
    let r = await ag.call('offer_choices', { project: 'Sample Project', question: 'Q', options: [style('A', 'sunrise.png', ['#123'], 'x'), style('B', 'sunrise.png', ['#123456'], 'y')] });
    t.ok('a colour not written #RRGGBB is refused, saying how', r.error && /#RRGGBB/.test(r.text) && /Option 1, item 2/.test(r.text), r.text);
    r = await ag.call('offer_choices', { project: 'Sample Project', question: 'Q', options: [{ title: 'A', items: Array.from({ length: 7 }, () => ({ text: 'x' })) }, { title: 'B', html: '<p>b</p>' }] });
    t.ok('more than six items in an option is refused', r.error && /keep it to 6/.test(r.text), r.text);
    r = await ag.call('offer_choices', { project: 'Sample Project', question: 'Q', options: [{ title: 'A', items: [{ name: 'nothing' }] }, { title: 'B', html: '<p>b</p>' }] });
    t.ok('an item with nothing to show is refused, naming the kinds', r.error && /file, html, colour, text/.test(r.text), r.text);

    // three styles, each a bundle, with one track shared by all
    let pending = ag.call('offer_choices', { project: 'Sample Project', question: 'Which style for the title screen?', options: [
      style('Misty forest', 'sunrise.png', ['#2f4a37', '#5b7a62', '#a9c1a1'], 'The dragon wakes'),
      style('Ember forge', 'kit-style-b.png', ['#3a120b', '#e08a3c'], 'Forged in fire'),
      { title: 'Night market', items: [{ html: '<h1>Neon</h1>' }, { colour: '#7b3fe4', name: 'Neon violet' }] }],
      shared: [{ file: 'assets/kit-cave.wav' }] });
    t.ok('bundles open as one panel: three options', await waitFor(dlgOpen) && (await p.ev(`$('#dlg').querySelectorAll('.chopt').length`)) === 3);
    t.ok('each option shows its main item large and its colours and text beneath', (await p.ev(`$('#dlg').querySelectorAll('.chopt')[0].querySelectorAll('.chsw').length`)) === 3 && (await p.ev(`$('#dlg').querySelectorAll('.chopt')[0].querySelector('.chshot img') !== null`)) && /The dragon wakes/.test(await p.ev(`$('#dlg').querySelectorAll('.chopt')[0].innerText`)));
    t.ok('a colour shows its name and hex when pointed at', (await p.ev(`$('#dlg').querySelectorAll('.chopt')[2].querySelector('.chsw').title`)) === 'Neon violet #7b3fe4');
    t.ok('a mock-up can be the main item of a bundle', await p.ev(`!!$('#dlg').querySelectorAll('.chopt')[2].querySelector('.chshot iframe')`));
    t.ok('the shared track shows once, labelled as going with every option', /Goes with every option/i.test(await p.ev(`($('#dlg .chshared') || {}).innerText || ''`)) && (await p.ev(`$('#dlg').querySelectorAll('.chshared').length`)) === 1);
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[1].click(); $('#dlg .row button.primary').click(); true`);
    r = await pending;
    t.ok('the pick goes back as before', !r.error && /picked option 2 \("Ember forge"\)/.test(r.text), r.text);

    // two questions in one panel
    pending = ag.call('offer_choices', { project: 'Sample Project', question: 'Which style?', options: [style('Misty', 'sunrise.png', ['#2f4a37'], 'a'), style('Ember', 'kit-style-b.png', ['#e08a3c'], 'b')],
      second: { question: 'Which track?', options: [{ title: 'Cave', file: 'assets/kit-cave.wav' }, { title: 'Quiet', items: [{ text: 'No music, only wind' }] }] } });
    t.ok('a second question shares the panel, each with its heading', await waitFor(dlgOpen) && J(await p.ev(`[...$('#dlg').querySelectorAll('.chq')].map((h) => h.textContent)`)) === J(['1. Which style?', '2. Which track?']));
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[0].click(); true`);
    t.ok('with one answered, send waits for both (or notes)', (await sendText()) === 'Pick in both, or write notes' && await p.ev(`$('#dlg .row button.primary').disabled`));
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[3].click(); true`);
    t.ok('with both answered, send names both', (await sendText()) === 'Send: 1. option 1, 2. option 2');
    await p.ev(`$('#dlg .row button.primary').click(); true`);
    r = await pending;
    t.ok('the agent hears both answers', /For "Which style\?", they picked option 1 \("Misty"\)\. For "Which track\?", they picked option 2 \("Quiet"\)\./.test(r.text), r.text);

    // one question left open: build what was picked, and offer new options for the other (code review 2026-11-06)
    pending = ag.call('offer_choices', { project: 'Sample Project', question: 'Which style?', options: [style('Misty', 'sunrise.png', ['#2f4a37'], 'a'), style('Ember', 'kit-style-b.png', ['#e08a3c'], 'b')],
      second: { question: 'Which track?', options: [{ title: 'Cave', file: 'assets/kit-cave.wav' }, { title: 'Quiet', items: [{ text: 'No music' }] }] } });
    await waitFor(dlgOpen);
    await p.ev(`$('#dlg').querySelectorAll('.chpick')[1].click(); (() => { const n = $('#dlg textarea'); n.value = 'something calmer for the track'; n.dispatchEvent(new Event('input')); })(); $('#dlg .row button.primary').click(); true`);
    r = await pending;
    t.ok('with one question left open, the agent builds the pick and offers new options for the other', /For "Which track\?", they picked none of the options/.test(r.text) && /Go ahead with what was picked\. For the question left open/.test(r.text) && !/Build those/.test(r.text), r.text);

    // more than four mock-ups in one panel all load (the address only allowed 1 to 4 before)
    const mk = (w) => ({ title: w, html: `<h1>${w}</h1>` });
    pending = ag.call('offer_choices', { project: 'Sample Project', question: 'Five mock-ups', options: [mk('One'), mk('Two'), mk('Three')], second: { question: 'And two more', options: [mk('Four'), mk('Five')] } });
    await waitFor(dlgOpen); await t.sleep(1200);
    const read = () => t.main.ev(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'));
      const out = []; for (const f of w.webContents.mainFrame.frames.filter((x) => x.url.includes('/choices/'))) { try { out.push(String(await f.executeJavaScript('document.body ? document.body.innerText : ""')).trim()); } catch { out.push('?'); } } return out.sort(); })()`);
    let seen = []; for (let k = 0; k < 15 && JSON.stringify(seen) !== JSON.stringify(['Five', 'Four', 'One', 'Three', 'Two']); k++) { await t.sleep(300); seen = await read(); }
    t.ok('all five mock-ups of one panel load', J(seen) === J(['Five', 'Four', 'One', 'Three', 'Two']), J(seen));
    await p.ev(`[...$('#dlg').querySelectorAll('.row button')].find((b) => b.textContent === 'Close').click(); true`); await pending;

    // kinds plugins add (the "panel-item" doorway)
    await p.ev(`addPanelItem({ id: 'kit-bar', name: 'Kit bar', render: (data, box) => { const b = document.createElement('div'); b.className = 'kitbar'; b.textContent = 'bar ' + data.value; box.append(b); } }, 'kit-plugin'); true`);
    pending = ag.call('offer_choices', { project: 'Sample Project', question: 'Which numbers?', options: [{ title: 'Low', items: [{ kind: 'kit-bar', data: { value: 3 }, text: 'a caption' }] }, { title: 'Gone', items: [{ kind: 'kit-missing', data: {} }] }] });
    await waitFor(dlgOpen);
    t.ok('a kind a plugin adds is drawn by that plugin, with its data (a caption beside it does not turn it into text)', (await p.ev(`($('#dlg .kitbar') || {}).textContent`)) === 'bar 3');
    t.ok('a kind nobody draws says a plugin is switched off or missing', /switched off or missing \(“kit-missing”\)/.test(await p.ev(`$('#dlg').querySelectorAll('.chopt')[1].innerText`)));
    await p.ev(`[...$('#dlg').querySelectorAll('.row button')].find((b) => b.textContent === 'Close').click(); removePanelItems('kit-plugin', ['kit-bar']); true`);
    await pending;
    t.ok('panel items cannot take the built-in names', /already there/.test(await p.ev(`(() => { try { addPanelItem({ id: 'colour', name: 'x', render() {} }, 'kit'); return 'added'; } catch (e) { return e.message; } })()`)));
    // a pop-up closing just as the next opens (found by these checks 2026-11-06): the late "closed" must not answer the new one
    const raced = await p.ev(`(async () => {
      const d = $('#dlg'); d.replaceChildren(document.createTextNode('before')); d.showModal(); d.close();   // its "closed" event comes a moment later
      askAgentChange(990001, { action: 'add_card', project: 'Sample Project', board: 'Ideas', kind: 'note', show: 'x', tags: [] }, 'A kit agent', null);
      await new Promise((r) => setTimeout(r, 300));
      return d.open && /Add a card to the board/.test(d.innerText);
    })()`);
    t.ok('an Ask pop-up opened as the one before closes stays open (it used to count as Deny)', raced);
    await t.ui.closeAll();
  } finally {
    ag.end(); await t.ui.closeAll();
    for (const f of ['kit-style-b.png', 'kit-cave.wav']) fs.rmSync(path.join(A, f), { force: true });
  }
};
