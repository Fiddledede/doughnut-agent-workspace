// Page comments (feature area, the maintainer 2026-11-13): comments sit beside a page in "<file>.comments.json", on words found
// again after edits (or listed as "on text that has changed"); agents use the comments tool with no approval, and
// read_page says when there are open ones; on screen, right-click selected words for Comment…, the Comments panel, marks
// drawn without changing the page, and HTML pages marked from the background through their sealed frame.
import fs from 'node:fs';
import path from 'node:path';
export const title = 'Page comments';
export const needsApp = true;
export default async (t) => {
  const { page: p } = t, J = JSON.stringify;
  const dir = path.join(t.ROOT, 'Project files', 'cmts'), D = (...a) => path.join(dir, ...a);
  ['boards', 'pages', 'assets'].forEach((x) => fs.mkdirSync(D(x), { recursive: true }));
  fs.writeFileSync(D('project.json'), J({ title: 'Cmts', created: Date.now() }));
  const md = '# Lighting plan\n\n## Key light\n\nThe **key light** sits high on the left and warms the face with a 3200 K bulb.\n\n## Fill light\n\nA reflector lifts the shadows. A reflector is cheap.\n';
  fs.writeFileSync(D('pages', 'lighting.md'), md);
  fs.writeFileSync(D('pages', 'show.html'), '<!doctype html><html><head><title>Show</title></head><body><h1>Show</h1><p>The rim light separates the edge from the backdrop.</p>' +
    '<div style="position:relative;height:120px"><video src="../assets/bg.webm" style="position:absolute;inset:0;width:100%;height:100%;z-index:-1"></video><p id="over" style="position:relative">Over the video</p></div>' +
    '<audio id="tune" src="../assets/tune.mp3" loop></audio><button onclick="document.getElementById(\'tune\').play()">Play</button></body></html>');
  const cfile = D('pages', 'lighting.md.comments.json'), read = () => JSON.parse(fs.readFileSync(cfile, 'utf8'));
  await p.ev(`refreshProjects().then(() => true)`);
  const a = t.agent();

  // ----- agents: the comments tool -----
  let r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan' });
  t.ok('listing a page with no comments says so', !r.error && /has no comments/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'add', quote: 'a 5600 K bulb', text: 'x' });
  t.ok('words that are not in the page are refused', r.error && /not in the page/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'add', quote: 'A reflector', text: 'x' });
  t.ok('words found twice are refused, asking for a few more', r.error && /appear 2 times/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'add', quote: '**key light** sits high', text: 'Higher still?' });
  t.ok('an agent adds a comment without being asked for approval, quoting the page source with its markdown marks', !r.error && /Added comment #1 on "key light sits high"/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'add', quote: 'warms the face', text: 'Too warm? Try 4300 K.' });
  t.ok('the page itself is not changed by comments', fs.readFileSync(D('pages', 'lighting.md'), 'utf8') === md);
  t.ok('comments are kept beside the page in "<file>.comments.json", each with its words and a little before and after', fs.existsSync(cfile) && read().threads.length === 2 && read().threads[1].quote === 'warms the face' && /left and $/.test(read().threads[1].prefix) && /^ with a 3200/.test(read().threads[1].suffix), J(read().threads[1]));
  r = await a.call('read_page', { project: 'Cmts', page: 'Lighting plan' });
  t.ok('read_page says there are open comments and how to read them', /2 open comments \(from An agent outside the app\)\. Read them with comments \(page: "Lighting plan"\)/.test(r.text), r.text.slice(0, 400));
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'complete', comment: 2 });
  t.ok('completing without saying what was changed is refused', r.error && /what you changed/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'reply', comment: 2, text: 'Agreed, changing it.' });
  // a regression test 2026-11-13: Codex, asked to "resolve" the comments, closed ones asking for changes without making them
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'resolve', comment: 1, text: 'Checked it.' });
  t.ok('completing ("resolve" still understood) when nothing in the page or its files changed since is refused: reply instead, or say it needed no change', r.error && /not done yet/.test(r.text) && /reply saying why/.test(r.text) && /nochange: true/.test(r.text) && read().threads[0].open, r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'complete', comment: 1, nochange: true, text: 'Left as it is: the board shows it at this height.' });
  t.ok('with nochange it is completed, marked as closed without changes', !r.error && /completed \(without changes/.test(r.text) && !read().threads[0].open && read().threads[0].resolved.nochange === true, r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'add', quote: 'lifts the shadows', text: 'Use a bigger reflector.' });
  await t.sleep(30); fs.writeFileSync(D('assets', 'reflector.txt'), 'bigger');
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'complete', comment: 3, text: 'Swapped in the bigger reflector.' });
  t.ok('once the page or a file in its project has changed since the comment, completing it works', !r.error && /Marked comment #3 completed;/.test(r.text) && read().threads[2].resolved.nochange === false, r.text);
  fs.writeFileSync(cfile, J({ ...read(), threads: read().threads.filter((x) => x.n !== 3) })); fs.unlinkSync(D('assets', 'reflector.txt'));
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan' });
  t.ok('list shows the open ones with their replies, and counts the completed', !r.error && /1 open, 1 completed/.test(r.text) && /#2 \(open\) on "warms the face"/.test(r.text) && /Agreed, changing it\./.test(r.text) && !/Higher still/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'reply', comment: 9, text: 'x' });
  t.ok('a comment number that does not exist is refused, with the list', r.error && /no comment #9/.test(r.text), r.text);
  const acts = await p.ev('window.api.activityList()');
  t.ok('reading comments is logged as a read; adding, replying and completing as changes', acts.some((x) => x.tool === 'comments' && !x.change) && acts.filter((x) => x.tool === 'comments' && x.change).length >= 4);

  // ----- the screen -----
  await p.ev(`state.settings.commentsOpen = false; openPage('cmts', 'lighting').then(() => true)`); await t.sleep(900);
  t.ok('the Comments button shows the open count', (await p.ev(`$('#pCmt .cmtcount').textContent`)) === '1' && !(await p.ev(`$('#pCmt .cmtcount').classList.contains('hidden')`)));
  t.ok('while the comments are hidden, their words are not marked', (await p.ev(`(CSS.highlights.get('dwc') || { size: 0 }).size`)) === 0);
  await p.ev(`$('#pCmt').click(); true`); await t.sleep(500);
  t.ok('with the comments open, their words are marked, without changing the page\'s HTML', (await p.ev(`CSS.highlights.get('dwc').size`)) === 1 && !(await p.ev(`$('#pDoc').innerHTML.includes('<mark')`)));
  let panel = await p.ev(`$('#cmtPanel').innerText`);
  t.ok('the button opens the panel in place of the contents and links: the open comment, with Completed folded away', /Comments/.test(panel) && /warms the face/.test(panel) && /Completed \(1\)/.test(panel) && (await p.ev(`$('#pTocBox').offsetParent === null && $('#pSide').classList.contains('wide')`)), panel);
  t.ok('a comment an agent closed without changes says so', /Closed without changes by An agent outside the app/.test(await p.ev(`$('#cmtPanel').textContent`)));
  // right-click on selected words: Copy and Comment…
  const select = (word, len) => `(() => { const w = document.createTreeWalker($('#pDoc'), NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(${J(word)}); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${len}); getSelection().removeAllRanges(); getSelection().addRange(r); const b = r.getBoundingClientRect(); return [b.left + 2, b.top + 2]; } } return null; })()`;
  const at = await p.ev(select('reflector lifts', 'reflector lifts'.length));
  await p.ev(`$('#pDoc').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${at[0]}, clientY: ${at[1]} })); true`); await t.sleep(200);
  const menu = await p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`);
  t.ok('right-clicking selected words offers Copy and Comment…', J(menu) === J(['Copy', 'Comment…']), J(menu));
  await p.ev(`[...document.querySelectorAll('#ctx button')].find((b) => b.textContent === 'Comment…').click(); true`); await t.sleep(300);
  await p.ev(`(() => { const ta = $('#cmtPanel .cmt.on textarea'); ta.value = 'Which reflector?'; [...$('#cmtPanel .cmt.on').querySelectorAll('button')].find((b) => b.textContent === 'Comment').click(); return true; })()`); await t.sleep(700);
  const mine = read().threads.find((x) => x.quote === 'reflector lifts');
  t.ok('Comment… adds your comment on those words, with the words before and after', mine && mine.msgs[0].by.kind === 'person' && mine.msgs[0].text === 'Which reflector?' && /A $/.test(mine.prefix), J(mine));
  t.ok('the new comment is marked more strongly, and counted', (await p.ev(`CSS.highlights.get('dwc-on').size`)) === 1 && (await p.ev(`$('#pCmt .cmtcount').textContent`)) === '2');
  // the page changes: words still there are found again; words gone are listed apart
  fs.writeFileSync(D('pages', 'lighting.md'), md.replace('## Key light\n\n', '## Key light\n\nA new first line.\n\n').replace('warms the face', 'lights the face'));
  await t.sleep(1800);
  panel = await p.ev(`$('#cmtPanel').innerText`);
  t.ok('after an edit, a comment whose words are gone is "on text that has changed"; the other is found again', /ON TEXT THAT HAS CHANGED[\s\S]*warms the face/.test(panel) && (await p.ev(`CSS.highlights.get('dwc').size + CSS.highlights.get('dwc-on').size`)) === 1, panel);
  // resolve from the screen
  await p.ev(`(() => { const c = [...document.querySelectorAll('#cmtPanel .cmt')].find((x) => /reflector lifts/.test(x.textContent)); [...c.querySelectorAll('button')].find((b) => b.textContent === 'Mark completed').click(); return true; })()`); await t.sleep(600);
  t.ok('Mark completed folds it away under Completed', read().threads.find((x) => x.quote === 'reflector lifts').open === false && /Completed \(2\)/.test(await p.ev(`$('#cmtPanel').innerText`)));
  // an agent's comment while the page is open shows at once
  await a.call('comments', { project: 'Cmts', page: 'Lighting plan', action: 'add', quote: 'new first line', text: 'Needed?' }); await t.sleep(800);
  t.ok('an agent\'s new comment appears in the open panel straight away', /Needed\?/.test(await p.ev(`$('#cmtPanel').innerText`)));

  // ----- comments on a thing (a picture) or a part (a table), not only words (a regression test 2026-11-13) -----
  fs.writeFileSync(D('assets', 'cake.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  fs.writeFileSync(D('pages', 'gallery.md'), '# Gallery\n\nThe finished cake.\n\n![The cake](assets/cake.png)\n\n| Layer | Colour |\n|---|---|\n| Base | Brown |\n| Icing | Pink |\n');
  await p.ev(`refreshProjects().then(() => true)`);
  r = await a.call('comments', { project: 'Cmts', page: 'Gallery', action: 'add', file: 'assets/other.png', text: 'x' });
  t.ok('an agent\'s comment on a file the page does not show is refused', r.error && /does not show a file called "other\.png"/.test(r.text), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Gallery', action: 'add', file: 'assets/cake.png', text: 'Crop it tighter.' });
  const lr = await a.call('comments', { project: 'Cmts', page: 'Gallery' });
  t.ok('agents comment on a picture by its file, and list says what it is on', !r.error && /on the picture assets\/cake\.png/.test(r.text) && /#1 \(open\) on the picture assets\/cake\.png/.test(lr.text), r.text + ' | ' + lr.text);
  await p.ev(`openPage('cmts', 'gallery').then(() => true)`); await t.sleep(900);
  t.ok('a comment on a picture outlines the picture itself, and its card says "Picture: cake.png"', (await p.ev(`$('#pDoc img[data-file="cake.png"]').getAttribute('data-dwc')`)) === '1' && /Picture: cake\.png/.test(await p.ev(`$('#cmtPanel').innerText`)));
  const rc = async (sel) => { await p.ev(`(() => { getSelection().removeAllRanges(); const el = $('#pDoc').querySelector(${J(sel)}), b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 3, clientY: b.top + 3 })); return true; })()`); await t.sleep(200); return p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`); };
  const save = async (text) => { await p.ev(`(() => { [...document.querySelectorAll('#ctx button')][0].click(); return true; })()`); await t.sleep(300); await p.ev(`(() => { const ta = $('#cmtPanel .cmt.on textarea'); ta.value = ${J(text)}; [...$('#cmtPanel .cmt.on').querySelectorAll('button')].find((b) => b.textContent === 'Comment').click(); return true; })()`); await t.sleep(700); };
  let m = await rc('img[data-file="cake.png"]');
  t.ok('right-clicking a picture offers that picture by name and the whole page, not "this part" as well (the maintainer\'s round 3)', J(m) === J(['Comment on this picture (cake.png)…', 'Comment on the whole page…']), J(m));
  t.ok('while the menu is open, what its first item is on is outlined (dashed) as a preview', (await p.ev(`$('#pDoc img[data-file="cake.png"]').hasAttribute('data-dwc-try')`)) === true);
  await save('Too dark.');
  const gfile = () => JSON.parse(fs.readFileSync(D('pages', 'gallery.md.comments.json'), 'utf8')).threads;
  t.ok('it is kept as a comment on that file', gfile().some((x) => x.on === 'file' && x.file === 'cake.png' && x.label === 'picture' && x.msgs[0].text === 'Too dark.'), J(gfile()));
  m = await rc('td');
  t.ok('right-clicking elsewhere names the part plainly ("Comment on this table…")', J(m) === J(['Comment on this table…', 'Comment on the whole page…']), J(m));
  await save('The columns are misaligned.');
  const part = gfile().find((x) => x.on === 'part');
  t.ok('a part is the whole table around the cell, kept by its opening words', part && part.label === 'table' && /^Layer Colour/.test(part.quote) && (await p.ev(`$('#pDoc table').getAttribute('data-dwc')`)) !== null, J(part));
  r = await a.call('comments', { project: 'Cmts', page: 'Gallery' });
  t.ok('agents read a part comment as the part, with a pointer to page_picture', /on the table starting "Layer Colour[^"]*" \(as a whole; page_picture shows it\)/.test(r.text), r.text);

  // ----- an HTML page: marks drawn from the background, inside the sealed frame -----
  r = await a.call('comments', { project: 'Cmts', page: 'Show (HTML)', action: 'add', quote: 'separates the edge', text: 'Nice.' });
  t.ok('agents comment on HTML pages too, on words as the page shows them', !r.error && fs.existsSync(D('pages', 'show.html.comments.json')), r.text);
  await p.ev(`openHtmlPage('cmts', 'show').then(() => true)`); await t.sleep(1500);
  const found = await p.ev(`window.api.commentsHtmlPaint($('#hFrame').src, cmt.data.threads, '')`);
  t.ok('the HTML page\'s words are found inside its sealed frame', found && Object.keys(found).length === 1, J(found));
  t.ok('the panel sits beside the HTML page too', (await p.ev(`!$('#hSide').classList.contains('hidden') && /separates the edge/.test($('#hSide').innerText)`)));
  // a right-click on selected words inside the frame: the kit there sends them, and the app shows its own menu
  await p.ev(`window.dispatchEvent(new MessageEvent('message', { source: $('#hFrame').contentWindow, data: { doughnutContext: { x: 20, y: 30, sel: { quote: 'rim light', prefix: 'The ', suffix: ' separates' } } } })); true`); await t.sleep(200);
  const hm = await p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`);
  t.ok('right-clicking selected words in an HTML page offers Copy and Comment…, from the app', J(hm) === J(['Copy', 'Comment…']), J(hm));
  await p.ev(`closeCtx(); true`);
  const notMine = await p.ev(`(() => { window.dispatchEvent(new MessageEvent('message', { source: window, data: { doughnutContext: { x: 1, y: 1, sel: { quote: 'x' } } } })); return !!document.getElementById('ctx'); })()`);
  t.ok('the same message from anywhere but the page frame is ignored', !notMine);
  await p.ev(`window.dispatchEvent(new MessageEvent('message', { source: $('#hFrame').contentWindow, data: { doughnutContext: { x: 20, y: 30, opts: [{ on: 'file', file: 'hero.png', nth: 0, label: 'picture', quote: 'hero.png' }, { on: 'file', file: 'bg.webm', nth: 0, label: 'video', quote: 'bg.webm', behind: true }] } } })); true`); await t.sleep(200);
  const hp = await p.ev(`[...document.querySelectorAll('#ctx button')].map((b) => b.textContent)`);
  t.ok('right-clicking a picture in an HTML page offers each thing under the pointer, one behind the text included, and the whole page', J(hp) === J(['Comment on this picture (hero.png)…', 'Comment on the video behind (bg.webm)…', 'Comment on the whole page…']), J(hp));
  await p.ev(`closeCtx(); true`);
  // the kit inside the frame really finds a part there (run through the background, as the screen cannot reach in)
  const fpick = await t.main.ev(`(async () => { const w = process.mainModule.require('electron').BrowserWindow.getAllWindows().find((x) => x.webContents.mainFrame.framesInSubtree.some((f) => /^dwh:/.test(f.url))); const f = w.webContents.mainFrame.framesInSubtree.find((x) => /^dwh:/.test(x.url)); return f.executeJavaScript('window.__doughnutComments.pick(document.body, document.querySelector("p"))'); })()`);
  t.ok('inside the sealed frame, the kit finds the part under the pointer by its opening words', fpick && fpick.on === 'part' && fpick.label === 'paragraph' && /^The rim light separates/.test(fpick.quote), J(fpick));
  // things that cannot be right-clicked on their own (a regression test 2026-11-13): a video behind the text, music with only a button
  const inFrame = (js) => t.main.ev(`(async () => { const w = process.mainModule.require('electron').BrowserWindow.getAllWindows().find((x) => x.webContents.mainFrame.framesInSubtree.some((f) => /^dwh:/.test(f.url))); const f = w.webContents.mainFrame.framesInSubtree.find((x) => /^dwh:/.test(x.url)); return f.executeJavaScript(${J(js)}); })()`);
  const behind = await inFrame('(() => { const o = document.getElementById("over"), b = o.getBoundingClientRect(); return window.__doughnutComments.options(document.body, o, b.left + 5, b.top + 5); })()');
  t.ok('right-clicking text over a video also offers the video behind it, then the part', Array.isArray(behind) && behind.some((o) => o.on === 'file' && o.file === 'bg.webm' && o.behind) && behind[behind.length - 1].on === 'part', J(behind));
  const onVideo = await inFrame('(() => { const v = document.querySelector("video"); return window.__doughnutComments.options(document.body, v, 5, 5); })()');
  t.ok('right-clicking the video itself offers only the video, no part around it', Array.isArray(onVideo) && onVideo.length >= 1 && onVideo.every((o) => o.on === 'file'), J(onVideo));
  t.ok('the preview outline works inside the sealed frame too', (await p.ev(`window.api.commentsHtmlPreview($('#hFrame').src, { on: 'file', file: 'bg.webm', nth: 0 })`)) === true && (await inFrame('!!document.querySelector("[data-dwc-try]")')) === true);
  await p.ev(`window.api.commentsHtmlPreview($('#hFrame').src, null)`);
  t.ok('…and goes when the menu closes', (await inFrame('!document.querySelector("[data-dwc-try]")')) === true);
  // "+" is a general comment on the page (the maintainer's round 3), straight into a box
  await p.ev(`(() => { [...$('#hSide').querySelectorAll('button')].find((b) => b.textContent === '+').click(); return true; })()`); await t.sleep(400);
  t.ok('"+" in the panel starts a general comment on the whole page at once, with no list', (await p.ev(`!document.getElementById('ctx') && /The whole page/.test($('#cmtPanel .cmt.on').innerText)`)) === true);
  await p.ev(`(() => { const ta = $('#cmtPanel .cmt.on textarea'); ta.value = 'The music does not loop cleanly.'; [...$('#cmtPanel .cmt.on').querySelectorAll('button')].find((b) => b.textContent === 'Comment').click(); return true; })()`); await t.sleep(800);
  t.ok('it is kept as a comment on the whole page', JSON.parse(fs.readFileSync(D('pages', 'show.html.comments.json'), 'utf8')).threads.some((x) => x.on === 'page' && x.msgs[0].text === 'The music does not loop cleanly.'));
  // an agent may still name a file the page uses but does not show (music with only a button): found, nothing to outline
  r = await a.call('comments', { project: 'Cmts', page: 'Show (HTML)', action: 'add', file: 'assets/tune.mp3', text: 'The loop has a gap.' }); await t.sleep(800);
  t.ok('a comment on music the page plays counts as found though it has nothing to outline', !r.error && /Sound: tune\.mp3/.test(await p.ev(`$('#hSide').innerText`)) && !/ON TEXT THAT HAS CHANGED/.test(await p.ev(`$('#hSide').innerText`)), r.text);
  r = await a.call('comments', { project: 'Cmts', page: 'Show (HTML)', action: 'add', text: 'The background flickers.' });
  t.ok('an agent comments on the whole page by giving neither words nor a file', !r.error && /on the page as a whole/.test(r.text), r.text);
  await t.sleep(600);
  t.ok('a whole-page comment shows as "The whole page"', /The whole page/.test(await p.ev(`$('#hSide').innerText`)));

  // ----- the comments go with their page -----
  await p.ev(`window.api.renamePage('cmts', 'lighting', 'Studio lighting').then(() => true)`); await t.sleep(300);
  t.ok('renaming a page moves its comments with it', !fs.existsSync(cfile) && fs.existsSync(D('pages', 'studio-lighting.md.comments.json')));
  await p.ev(`window.api.deletePage('cmts', 'studio-lighting').then(() => true)`); await t.sleep(300);
  t.ok('deleting a page takes its comments to Recently deleted with it', !fs.existsSync(D('pages', 'studio-lighting.md.comments.json')));
  await p.ev(`state.settings.commentsOpen = false; persistSettings(); openProject('cmts').then(() => true)`);
  a.end();
};
