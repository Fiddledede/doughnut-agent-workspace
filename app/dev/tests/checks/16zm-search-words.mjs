// feature area: words inside things. Jump to finds words inside pages, cards and the notes beside files, with
// the line each was found in, and opens the page at that line; the agents' find uses the same search and now reads notes too.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Search: words inside pages, cards and notes (step 14, stage 5a)';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  // notes beside a picture (as Describe writes them), in the sample project
  const assets = path.join(t.ROOT, 'Project files', 'sample-project', 'assets'), notes = path.join(assets, 'sunrise.png.md');
  const had = fs.existsSync(notes) ? fs.readFileSync(notes, 'utf8') : null;
  fs.writeFileSync(notes, '# sunrise.png\n\n## Description\n\nA pale orange sun over a calm harbour, with a kit marker buoy in the water.\n');
  try {
    // the shared search, as Jump to asks for it
    const hits = await p.ev(`window.api.searchWords('marker buoy')`);
    t.ok('the search finds words in the notes beside a file, with the file and line', hits.length === 1 && hits[0].kind === 'notes' && hits[0].id === 'sunrise.png' && hits[0].line === 5 && /kit marker buoy/.test(hits[0].text), J(hits));
    const any = await p.ev(`window.api.searchWords('second lighthouse')`);
    t.ok('every word counts, in any order: a page line with "second … lighthouse" is found', any.some((h) => h.kind === 'page' && h.title === 'Welcome' && h.line === 14), J(any));
    t.ok('one letter finds nothing (too many to be useful)', (await p.ev(`window.api.searchWords('s')`)).length === 0);
    // Jump to: names first, then what is inside, each with its line
    await p.ev(`goHome().then(() => openJump())`); await t.sleep(300);
    await p.ev(`(() => { const q = document.querySelector('#dlg.jump input'); q.value = 'look at the sunrise'; q.dispatchEvent(new Event('input')); return 1; })()`);
    let list = ''; for (let i = 0; i < 20 && !/Inside pages, cards and notes/.test(list); i++) { await t.sleep(150); list = await p.ev(`document.querySelector('#dlg.jump .jlist').innerText`); }
    t.ok('Jump to shows a group "Inside pages, cards and notes", with where each was found and the line itself', /Inside pages, cards and notes/.test(list) && /Sample Project\s+\/\s+Welcome/.test(list) && /Look at the sunrise/.test(list), list.slice(0, 500));
    // choosing it opens the page at that line, lit up for a moment
    await p.ev(`[...document.querySelectorAll('#dlg.jump .jrow')].find((r) => /Look at the sunrise/.test(r.innerText)).click()`);
    let lit = ''; for (let i = 0; i < 20 && !lit; i++) { await t.sleep(150); lit = await p.ev(`(document.querySelector('#pageView .flashtext') || {}).textContent || ''`); }
    t.ok('choosing it opens the page and lights up the line it was found in', /Look at the sunrise/.test(lit) && await p.ev(`!$('#pageView').classList.contains('hidden')`), lit);
    // a search for nothing says so, mentioning both names and contents
    await p.ev(`goHome().then(() => openJump())`); await t.sleep(300);
    await p.ev(`(() => { const q = document.querySelector('#dlg.jump input'); q.value = 'zzqx nothing here'; q.dispatchEvent(new Event('input')); return 1; })()`);
    let none = ''; for (let i = 0; i < 20 && !/Nothing matches/.test(none); i++) { await t.sleep(150); none = await p.ev(`document.querySelector('#dlg.jump .jlist').innerText`); }
    t.ok('nothing found: it says it looked in names and inside pages, cards and notes, and what to try', /Nothing matches "zzqx nothing here" in names or inside pages, cards and notes. Try/.test(none), none);
    await p.ev(`$('#dlg').close(), 1`);
    // a click in the dim area around it closes it (a regression test); a drag that starts in its field and ends outside does not
    const outside = (startIn) => p.ev(`(async () => { await goHome(); openJump(); await new Promise((r) => setTimeout(r, 200)); const d = $('#dlg'), q = d.querySelector('input');
      (${startIn} ? q : d).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 })); d.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
      const open = d.open; if (d.open) d.close(); return open; })()`);
    t.ok('Jump to closes with a click outside it; selecting text in its field and letting go outside does not close it', (await outside(false)) === false && (await outside(true)) === true);
    const helpOut = await p.ev(`(async () => { helpAsk(); await new Promise((r) => setTimeout(r, 200)); const d = $('#dlg'); d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 })); d.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 })); const open = d.open; if (d.open) d.close(); return open; })()`);
    t.ok('the Help boxes close the same way', helpOut === false);
    // the agents' find: the same search, notes included
    const a = t.agent();
    try {
      const r = await a.call('find', { text: 'marker buoy' });
      t.ok('find (agents) reads the notes beside files too, naming the file and line', !r.error && /the notes of sunrise\.png, line 5: .*kit marker buoy/.test(r.text), r.text.slice(0, 400));
    } finally { a.end(); }
  } finally { if (had == null) fs.rmSync(notes, { force: true }); else fs.writeFileSync(notes, had); }
};
