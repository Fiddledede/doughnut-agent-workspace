// The tools agents see from the app's own MCP server (list_projects, read_board, write_page and the rest).
const { boardOrder, boardSortName } = require('../src/06b-board-order.js');   // the same order the screen shows
const { htmlTitle } = require('../workspace-read');
const electron = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { agentDir, assetsDir, boardFile, boardsDir, htmlFile, listHtmlPages, listPages, mcpAnswer, pdir, mcpBoards, mcpPick, mcpProject, mcpRel, noteSelf, pageFile, pagesDir, pageTitle, personName, projectList, readJson, toWin, slug, uniqueName } = require('./util');
const { inside } = require('../backup');
const Mcp = require('./mcp-server');
const Terms = require('./terminals');
const Deleted = require('./deleted');
const History = require('./history');
const SHOWABLE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|glb|mp4|webm|mov|mp3|wav|ogg|oga|opus|flac|m4a|pdf)$/i;   // what show_in_app copies in to show
const CHOICE_WAIT = 12 * 60 * 60 * 1000;
const CHOICE_ITEMS = 6;   // items in one option or shared: more than this stops a panel being readable (step 5b research)
// The context ladder (feature area): the next step is taught in the answer, where it costs nothing until a page is written
const PAGE_CHECK = ' Now look at it with page_picture (normal and narrow) and fix anything that looks wrong before saying you are done.';   // an agent in a tab is not waiting, so the choices may stay open (12 hours)

// Each tool: a name agents see, a short description (every description is loaded into every agent session, so keep them
// short), the shape of its arguments, and run(args, who) giving back text. Answers are tidy summaries, not raw files.
const MCP_TOOLS = [
  {
    name: 'list_projects',
    description: 'List the projects in Doughnut Workspace, with their boards and pages. Your tab\'s project comes first.',
    inputSchema: { type: 'object', properties: {} },
    run(a, who) {
      const lines = [], tab = tabProject(who).toLowerCase(); let active = null;
      for (const e of projectList()) {
        const meta = readJson(path.join(e.dir, 'project.json'), null); if (!meta) continue;
        const boards = mcpBoards(e).map((b) => b.title);
        const pages = [...listPages(e.name).map((p) => p.title), ...listHtmlPages(e.name).map((p) => p.title + ' (HTML)')], mine = tab && String(meta.title || e.name).toLowerCase() === tab;
        if (mine) active = { id: e.name, title: meta.title || e.name };
        const line = `- ${meta.title || e.name} (folder: ${path.relative(agentDir(), e.dir).replace(/\\/g, '/')})` + (mine ? ' <- your tab is on this project: work here unless the person names another' : '') +
          `\n  Boards: ${boards.length ? boards.join(', ') : 'none'}\n  Pages: ${pages.length ? pages.join(', ') : 'none'}`;
        if (mine) lines.unshift(line); else lines.push(line);
      }
      const list = lines.length ? `${lines.length} project${lines.length === 1 ? '' : 's'}:\n` + lines.join('\n') : 'There are no projects yet.';
      // A new project has no board or page for an agent to read first. list_projects still carries its one-time project
      // context, so the first agent can learn about the project and suggest tools from the empty overview.
      const lead = active ? require('./brief').briefLead(active.id, active.title, who) : '';
      return lead + list;
    }
  },
  {
    name: 'read_board',
    description: 'Read a board: its cards (notes in full, links, images, 3D models and other files with their paths), in the order the board shows them.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, board: { type: 'string', description: 'Board title or file name' } }, required: ['project', 'board'] },
    run(a, who) {
      const p = mcpProject(a.project), b = mcpPick(mcpBoards(p), a.board, 'board', p.title);
      const board = readJson(boardFile(p.id, b.id), null);
      if (!board) throw new Error(`The board "${b.title}" could not be read (its file may be damaged).`);
      const items = boardOrder(board.items || [], board);   // as the person sees it (src/06b-board-order.js)
      const KIND = { note: 'Note', link: 'Link', image: 'Image', model: '3D model', file: 'File', versions: 'Version group' };
      const out = [`Board "${b.title}" in ${p.title}: ${items.length} card${items.length === 1 ? '' : 's'}, in the order shown (sorted: ${boardSortName(board)}). File: ${mcpRel(boardFile(p.id, b.id))}. Pictures and models are in ${mcpRel(assetsDir(p.id))}/.` + Mcp.recentOther(boardFile(p.id, b.id), who)];
      items.forEach((it, i) => {
        const tags = (it.tags || []).length ? ` [tags: ${it.tags.join(', ')}]` : '';
        let head = `${i + 1}. ${KIND[it.type] || it.type}${tags} (edited ${mcpWhen(it.edited || it.created)})`, body = '';
        if (it.type === 'note') body = String(it.text || '(empty)');
        else if (it.type === 'link') head += `: ${it.title && it.title !== it.url ? it.title + ' - ' : ''}${it.url}`;
        else if (it.type === 'versions') { const g = require('./versions').findGroup(p.id, it.group); head += g ? `: "${g.name}", ${g.list.length} versions, showing V${g.pick} (the pick): assets/${(g.list[g.pick - 1] || {}).file} (group file: assets/${g.id}.versions.md; the versions tool reads or changes it)` : `: "${it.group}" (its group file is missing)`; }
        else if (it.file) head += `: assets/${it.file}` + (it.w && it.h ? ` (${it.w}x${it.h})` : '') + (fs.existsSync(path.join(assetsDir(p.id), it.file + '.md')) ? ` (notes: assets/${it.file}.md)` : '');
        out.push(head + (body ? '\n' + body.replace(/^/gm, '   ') : ''));
      });
      return out.join('\n\n');
    }
  },
  {
    name: 'read_page',
    description: 'Read a page in full (markdown, or an HTML page).',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, page: { type: 'string', description: 'Page title or file name' } }, required: ['project', 'page'] },
    async run(a, who) {
      const p = mcpProject(a.project), pg = pickPage(p, a.page);
      const f = fileOfPage(p.id, pg), text = fs.readFileSync(f, 'utf8');
      return `${pg.html ? 'HTML page' : 'Page'} "${pg.title}" in ${p.title}. File: ${mcpRel(f)} (edited ${mcpWhen(pg.mtime)}). Its pictures are in ${mcpRel(assetsDir(p.id))}/. Version: ${Mcp.pageVersion(text)} (write_page needs it to replace this page).`
        + (pg.html ? await browserLine(p.id, f) : '') + Mcp.recentOther(f, who) + commentsLine(p, pg) + '\n\n' + text;
    }
  },
  {
    name: 'page_picture',
    description: 'See a page as it shows in the app (pictures of it, for you only: the person does not see them), to check a page you wrote. width: "normal" or "narrow" (phone-sized). Long pages come in parts.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, page: { type: 'string', description: 'Page title or file name' },
      width: { type: 'string', enum: ['normal', 'narrow'] }, part: { type: 'integer', description: 'First part to show (default 1); up to 4 parts per call' } }, required: ['project', 'page'] },
    async run(a) {
      const p = mcpProject(a.project), pg = pickPage(p, a.page);
      const narrow = a.width === 'narrow', r = await (pg.html ? Mcp.htmlPagePicture : Mcp.pagePicture)(p.id, pg.id, narrow ? 420 : 900, Math.max(1, Math.floor(Number(a.part) || 1)));
      if (!r.parts.length) throw mcpAnswer(`"${pg.title}" has only ${r.total} part${r.total === 1 ? '' : 's'}.`);
      const shown = `part${r.parts.length > 1 ? 's' : ''} ${r.first}${r.parts.length > 1 ? '-' + (r.first + r.parts.length - 1) : ''} of ${r.total}`;
      return { content: [{ type: 'text', text: `"${pg.title}" in ${p.title} as the app shows it, ${narrow ? 'narrow (420 px, like a phone)' : 'normal width (900 px)'}, ${pg.html ? 'drawn with its own styles (an HTML page does not follow the app\'s theme)' : 'in the current theme'}: ${shown}.` +
        (r.first + r.parts.length - 1 < r.total ? ` Call again with part ${r.first + r.parts.length} for the rest.` : '') +
        // a regression test 2026-11-07: asked for a screenshot to look at, Codex said the pictures were "shown above"; only the agent sees them
        ` Only you see these pictures, not the person. If they asked to see it, show them the page itself with show_in_app (page: "${pg.title}"), and say so.` }, ...r.parts.map((data) => ({ type: 'image', data, mimeType: 'image/png' }))] };
    }
  },
  {
    name: 'offer_choices',
    description: 'Show the person 2 to 4 options side by side and get their pick or notes. An option is a file from assets, a small HTML mock-up, a bundle of items judged together (files, colours, short text), or a plain answer (just a title, for yes / no); shared items go with every option; second asks a second question in the same panel. Use it when their taste decides and options are cheap to make; not for small or obvious steps.',
    inputSchema: (() => {
      const item = { type: 'object', description: 'One of: file (assets/<file>), html (a small mock-up; it may link /kit/doughnut.css and use ../assets/<file>), colour (#RRGGBB, with an optional name), text (a short line), or kind and data for a kind a plugin adds',
        properties: { file: { type: 'string' }, html: { type: 'string' }, colour: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' }, kind: { type: 'string' }, data: { type: 'object' } } };
      const option = { type: 'object', properties: { title: { type: 'string' }, about: { type: 'string', description: 'One line about it' }, html: { type: 'string', description: 'A small HTML mock-up' },
        file: { type: 'string', description: 'Or a file: assets/<file>, shown as its card shows it' }, items: { type: 'array', maxItems: CHOICE_ITEMS, items: item, description: 'Or several items judged together, the main one first' } }, required: ['title'] };
      const question = { question: { type: 'string', description: 'What they are choosing' }, options: { type: 'array', minItems: 2, maxItems: 4, items: option },
        shared: { type: 'array', maxItems: CHOICE_ITEMS, items: item, description: 'Items that go with every option, shown once (a track, a palette)' } };
      return { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, ...question,
        second: { type: 'object', description: 'A second question answered in the same panel (for example a style, then a track)', properties: question, required: ['question', 'options'] } },
      required: ['project', 'question', 'options'] };
    })(),
    async run(a, who) {
      const p = mcpProject(a.project);
      // the mock-ups wait in the project's hidden ".choices" folder while the person chooses, and are tidied away after
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dir = path.join(pdir(p.id), '.choices', id);
      let made = 0;
      // One item (feature area: options as bundles, the maintainer 2026-11-06): a file in assets, a mock-up, a colour, a short text,
      // or a kind a plugin adds (its data is passed to the plugin's drawing as it is)
      const toItem = (it, where) => {
        if (!it || typeof it !== 'object') throw mcpAnswer(`${where}: each item is an object with file, html, colour, text, or kind and data.`);
        if (it.kind && !['file', 'html', 'colour', 'text'].includes(it.kind)) {   // a plugin's kind first, so a caption beside its data does not turn it into plain text
          if (!/^[a-z0-9-]{1,30}$/.test(String(it.kind))) throw mcpAnswer(`${where}: a kind is small letters, numbers and dashes.`);
          const data = it.data && typeof it.data === 'object' ? it.data : {}; if (JSON.stringify(data).length > 50000) throw mcpAnswer(`${where}: its data is over 50 KB.`);
          return { kind: String(it.kind), data, ...(it.text ? { text: String(it.text).slice(0, 300) } : {}) };
        }
        if (it.html) {
          let h = String(it.html); if (Buffer.byteLength(h) > 300000) throw mcpAnswer(`${where} is over 300 KB: keep mock-ups small.`);
          if (!/<html|<!doctype/i.test(h)) h = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/kit/doughnut.css"></head><body>${h}</body></html>`;
          fs.mkdirSync(dir, { recursive: true }); const name = (++made) + '.html'; fs.writeFileSync(path.join(dir, name), h);
          return { kind: 'html', url: `dwh://${require('./html-pages').codeOf(p.id)}/choices/${id}/${name}` };
        }
        if (it.file || it.picture || it.sound) {   // "picture" and "sound" are older names for file
          const given = String(it.file || it.picture || it.sound), rel = given.trim().replace(/^(\.{0,2}\/)*assets\//, '').split(/[\\/]/).filter(Boolean), full = path.join(assetsDir(p.id), ...rel);
          if (!rel.length || rel.some((x) => x === '..') || !fs.existsSync(full) || !fs.statSync(full).isFile()) throw mcpAnswer(`${where}: there is no file "${given}" in ${mcpRel(assetsDir(p.id))}/.`);
          return { kind: 'file', file: rel.join('/') };
        }
        if (it.colour || it.color) {
          const hex = String(it.colour || it.color).trim(); if (!/^#[0-9a-f]{6}$/i.test(hex)) throw mcpAnswer(`${where}: a colour is written #RRGGBB, like #2f4a37.`);
          return { kind: 'colour', hex: hex.toLowerCase(), name: String(it.name || '').trim().slice(0, 40) };
        }
        if (it.text != null) { const t = String(it.text).trim(); if (!t) throw mcpAnswer(`${where}: the text is empty.`); if (t.length > 300) throw mcpAnswer(`${where}: keep text items under 300 characters (a name, a tagline, a line of lyrics).`); return { kind: 'text', text: t }; }
        throw mcpAnswer(`${where} needs file, html, colour, text, or kind and data.`);
      };
      const toItems = (list, where) => {
        if (list == null) return [];
        if (!Array.isArray(list)) throw mcpAnswer(`${where} must be a list of items.`);
        if (list.length > CHOICE_ITEMS) throw mcpAnswer(`${where} has ${list.length} items: keep it to ${CHOICE_ITEMS}, or the panel stops being readable.`);
        return list.map((it, k) => toItem(it, `${where}, item ${k + 1}`));
      };
      const toQuestion = (q, label) => {
        const text = String((q && q.question) || '').trim().slice(0, 300);
        if (!text) throw mcpAnswer(`Say what the person is choosing${label ? ' in ' + label : ''}, for example "Which direction should the style take?".`);
        const opts = Array.isArray(q.options) ? q.options : [];
        if (opts.length < 2 || opts.length > 4) throw mcpAnswer(`Give 2 to 4 options${label ? ' in ' + label : ''}.`);
        const options = opts.map((o, i) => {
          const where = `${label ? label + ', o' : 'O'}ption ${i + 1}`, title = String((o && o.title) || '').trim().slice(0, 80) || 'Option ' + (i + 1), about = String((o && o.about) || '').trim().slice(0, 200);
          const items = o && Array.isArray(o.items) && o.items.length ? toItems(o.items, where) : o && (o.html || o.file || o.picture || o.sound) ? [toItem(o, where)] : null;
          // a plain answer (yes / no, "don't make anything"): just a title and about, nothing to look at (a regression test 2026-11-07:
          // a yes/no question was refused until each answer had an item attached)
          if (!items) return { title, about, items: [], kind: 'plain' };
          return { title, about, items, kind: items[0].kind, file: items[0].file, url: items[0].url };   // kind, file and url: the main item, as before 5b
        });
        return { question: text, options, shared: toItems(q.shared, `${label ? label + ', s' : 'S'}hared items`) };
      };
      let questions;
      try { questions = [toQuestion(a, ''), ...(a.second ? [toQuestion(a.second, 'the second question')] : [])]; }
      catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
      const offer = { pid: p.id, project: p.title, question: questions[0].question, options: questions[0].options, shared: questions[0].shared, questions };
      // files fetched only to be offered should not pile up in assets, so the agent is reminded to delete the ones not picked
      const anyFile = questions.some((q) => [...q.shared, ...q.options.flatMap((o) => o.items)].some((x) => x.kind === 'file'));
      // the agent outside a tab is told its mock-ups are gone, only when there were some
      const mockGone = questions.some((q) => [...q.shared, ...q.options.flatMap((o) => o.items)].some((x) => x.kind === 'html')) ? ' (The mock-ups have been tidied away.)' : '';
      const tidy = anyFile ? ' If you downloaded the other options\' files only for this choice, delete them (the delete tool).' : '';
      const answer = (r, me) => {
        const gone = me ? '' : mockGone;
        const picks = (Array.isArray(r.picks) ? r.picks : [r.pick]).map((x, k) => (Number(x) >= 1 && questions[k] && Number(x) <= questions[k].options.length ? Number(x) : 0));
        const notes = String(r.notes || '').trim().slice(0, 2000), any = picks.every(Boolean), part = !any && picks.some(Boolean), they = me ? 'I' : 'They', their = me ? 'my' : 'their';
        const said = questions.map((q, k) => { const who = questions.length > 1 ? `For "${q.question}", ${me ? 'I' : 'they'}` : they; return picks[k] ? `${who} picked option ${picks[k]} ("${q.options[picks[k] - 1].title}").` : `${who} picked none of ${me ? 'them' : 'the options'}.`; }).join(' ');
        const head = me ? `(My answer to your choices "${questions[0].question}") ` : '';
        if (part) return head + said + (notes ? ` ${me ? 'My' : 'Their'} notes: ${notes}` : '') + ` Go ahead with what was picked. For the question left open, ${me ? 'show me' : 'show them'} new options${notes ? ` from ${their} notes` : ''} with offer_choices first.` + tidy + gone;
        // a pick among plain answers is passed on as it is; mock-ups and files are "go ahead", naming notes only when there are some
        // (a regression test 2026-11-07: "Build that one, with my notes" came back for a "don't make anything" pick with no notes)
        const plain = questions.every((q, k) => !picks[k] || q.options[picks[k] - 1].kind === 'plain');
        return head + said + (notes ? ` ${me ? 'My' : 'Their'} notes: ${notes}` : '') + (any ? (plain ? tidy : ` Go ahead with ${questions.length > 1 ? 'those' : 'that one'}${notes ? `, following ${their} notes` : ''}.` + tidy)
          : notes ? ` ${me ? 'Unless my notes say to go ahead, show me' : 'They want something different: unless their notes say to go ahead, show'} new options built from ${their} notes with offer_choices before you build anything. If ${their} notes ask for textures or pictures, find free ones first (Guides/Catalogue.md) and use them in the options.`
            : ` ${me ? 'Ask me what I would' : 'Ask them what they would'} like instead before you build anything.`) + gone;
      };
      // An agent in one of the app's tabs is not kept waiting: the answer is typed into its tab as the person's next message.
      // (a regression test: Codex stopped waiting after a minute and ended its turn, so the answer reached nobody.) Agents started
      // outside the app have no tab to type into, so they wait for it, up to 10 minutes.
      if (!S.win || S.win.isDestroyed()) { fs.rmSync(dir, { recursive: true, force: true }); return 'The app window is not open, so the choices could not be shown. Ask in the chat instead.'; }
      if (who.pty) {
        Mcp.mcpChoose(who, offer, CHOICE_WAIT).then((r) => {
          fs.rmSync(dir, { recursive: true, force: true });
          if (r.gone || r.timeout) return;
          Terms.typeInto(who.pty, r.closed ? `(I closed your choices "${questions[0].question}" without choosing; ask me what I would like.)` : answer(r, true));
        });
        return 'The options are on screen now. End your turn and wait: their pick or notes will arrive as their next message in this chat. Do not build anything until then.';
      }
      try {
        const r = await Mcp.mcpChoose(who, offer);
        if (r.gone) return 'The app window is not open, so the choices could not be shown. Ask in the chat instead.';
        if (r.timeout) return 'Nobody answered within 10 minutes; the person may be away. Ask in the chat instead.';
        if (r.closed) return 'The person closed the choices without choosing. Ask them in the chat what they would like.';
        return answer(r);
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    }
  },
  {
    name: 'show_in_app',
    description: 'Show the person a board, page, card or file on their screen (your finished work; for a picture or other result, give its path as file: the app copies it into the project), or a Catalogue entry (catalogue: its id or name) when you suggest an MCP server or source. If they are busy in the app, it offers them a "Take me there" button instead.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, board: { type: 'string', description: 'Board title or file name (or give page)' },
      page: { type: 'string', description: 'Page title or file name (or give board)' }, catalogue: { type: 'string', description: 'Or a Catalogue entry: its id or name (no project needed)' }, file: { type: 'string', description: 'Or a file: its path, or assets/<file>; opened in the app\'s viewer' }, card: { type: 'string', description: 'Optional, with board: part of the card\'s text, title, web address or file name' } }, required: ['project'] },
    async run(a, who) {
      // a Catalogue entry (stage 10e): read from the Resources plugin's own data, by id or name; no project needed
      if (a.catalogue) {
        if (a.board || a.page || a.file) throw mcpAnswer('Give one of board, page, file or catalogue to show.');
        const data = readJson(path.join(S.root, 'Plugin data', 'resources.json'), null), q = String(a.catalogue).trim().toLowerCase();
        if (!data || !Array.isArray(data.entries)) throw mcpAnswer('The Catalogue is not there (the Resources add-on may be off).');
        const e = data.entries.find((x) => x.id === q) || data.entries.find((x) => String(x.name).toLowerCase() === q) || data.entries.find((x) => String(x.name).toLowerCase().includes(q));
        if (!e) throw mcpAnswer(`No Catalogue entry matches "${a.catalogue}". Read Guides/Catalogue.md for the ids.`);
        const r = await Mcp.mcpScreen(who, { kind: 'catalogue', id: e.id, title: `the Catalogue entry "${e.name}"` });
        if (r.shown) return `Opened the Catalogue entry "${e.name}" on screen.`;
        if (r.offered) return `The person was busy, so the app offered them a "Take me there" button for "${e.name}". It is not on screen yet; do not say it is.`;
        throw mcpAnswer('The app did not respond, so nothing was shown.');
      }
      const p = mcpProject(a.project);
      // a crew tab never takes over the screen mid-run (a regression test 2026-11-07: a member's research notes popped up and broke the
      // crew's flow); what it made goes in its finish line, which the person reads in Needs you
      const crew = who.pty && require('./crews').crewOf(who.pty);
      if (crew) throw mcpAnswer(`You are a tab of the crew "${crew}", so nothing is shown on the person's screen while it runs. Name what you made, and where, in your finish line: the person reads it before approving.`);
      if ([a.board, a.page, a.file].filter(Boolean).length !== 1) throw mcpAnswer('Give one of board, page or file to show.');
      const t = { pid: p.id };
      if (a.file) {   // a picture, model, video, sound or other file, in the app's viewer (the maintainer, 2026-10-28: agents gave paths to look up by hand)
        // A file elsewhere (a screenshot a browser tool saved, say) is copied into the project's assets first, so it is one call
        // (a regression test 2026-10-28: agents skipped the copy step and gave paths or markdown instead). Only from the workspace's own
        // folder and the folders beside it (Doughnut Tools, Doughnut Cache), and only kinds the viewer shows.
        let name = String(a.file).replace(/\\/g, '/').replace(/^assets\//, '');
        if (!name || name.includes('..') || !fs.existsSync(path.join(assetsDir(p.id), name))) {
          const src = path.resolve(agentDir(), String(a.file)), home = path.dirname(S.root);
          if (!fs.existsSync(src) || !fs.statSync(src).isFile()) throw mcpAnswer(`There is no file "${a.file}" (paths are read from Agent files, where you start). Give its full path, or assets/<file> for one already in ${p.title}.`);
          if (!(src.toLowerCase() + path.sep).startsWith(home.toLowerCase() + path.sep)) throw mcpAnswer(`The app only shows files from inside ${home} (the workspace, Doughnut Tools, Doughnut Cache). Save it there first.`);
          if (!SHOWABLE.test(src)) throw mcpAnswer('The viewer shows pictures, 3D models (.glb), video, sound and PDFs. Tell the person where the file is instead.');
          if (fs.statSync(src).size > 200 * 1048576) throw mcpAnswer('That file is over 200 MB: tell the person where it is instead.');
          if (!inside(path.resolve(src), path.resolve(assetsDir(p.id)))) {
            const ext = path.extname(src), d = assetsDir(p.id); fs.mkdirSync(d, { recursive: true });
            name = uniqueName(d, slug(path.basename(src, ext)) || 'file', ext.toLowerCase()) + ext.toLowerCase();
            const dest = path.join(d, name); noteSelf(dest); fs.copyFileSync(src, dest);
            t.copied = true;
          } else name = path.relative(assetsDir(p.id), src).replace(/\\/g, '/');
        }
        Object.assign(t, { kind: 'file', file: name, title: `the file "${name}"` });
      } else if (a.page) { const pg = pickPage(p, a.page); Object.assign(t, { kind: pg.html ? 'html' : 'page', id: pg.id, title: `the ${pg.html ? 'HTML page' : 'page'} "${pg.title}"` }); }
      else {
        const b = mcpPick(mcpBoards(p), a.board, 'board', p.title); Object.assign(t, { kind: 'board', id: b.id, title: `the board "${b.title}"` });
        if (a.card) {
          const q = String(a.card).trim().toLowerCase(), items = ((readJson(boardFile(p.id, b.id), {}) || {}).items) || [];
          const fields = (it) => [it.text, it.title, it.url, it.file].filter(Boolean).map((v) => String(v).toLowerCase());
          let hits = items.filter((it) => it.id === a.card);
          if (!hits.length) hits = items.filter((it) => fields(it).some((v) => v === q));                 // an exact match beats partial ones
          if (!hits.length) hits = items.filter((it) => fields(it).some((v) => v.includes(q)));
          if (!hits.length) throw mcpAnswer(`No card on "${b.title}" matches "${a.card}". Use read_board or find to see its cards.`);
          if (hits.length > 1) throw mcpAnswer(`${hits.length} cards on "${b.title}" match "${a.card}", so nothing was shown. Ask which one, or pass its card id:\n` +
            hits.slice(0, 8).map((it) => `- ${it.id}: ${it.type}, ${String(it.file || it.title || it.text || it.url).replace(/\s+/g, ' ').slice(0, 70)}`).join('\n'));
          const hit = hits[0];
          t.card = hit.id; t.title = `a card on the board "${b.title}"`;
        }
      }
      const r = await Mcp.mcpScreen(who, t), name = String((readJson(S.settingsFile, {}) || {}).userName || '').trim() || 'The person using the app';
      const copied = t.copied ? ` (copied into ${p.title}'s assets as ${t.file}, where it stays)` : '';
      if (r.shown) return `Opened ${t.title} in ${p.title} on screen${copied}.`;
      if (r.offered) return `${name} was busy in the app, so it offered them a "Take me there" button for ${t.title} instead${copied}. It is not on screen yet; do not say it is.`;
      throw mcpAnswer('The app did not respond, so nothing was shown.');
    }
  },
  // Tools per project (feature area, the maintainer's concern 2026-10-28): an agent that needs a server its tab did not get asks for it
  // here, instead of struggling without it. Always asks the person, whatever the trust level. Servers load when an agent
  // starts, so the tab restarts with the same conversation once the agent finishes (if the person ticks that).
  {
    name: 'ask_for_tool',
    description: 'Ask the person to switch on an MCP server your session file lists as off, saying why. If they agree, it loads when your tab restarts (the conversation carries on).',
    inputSchema: { type: 'object', properties: { server: { type: 'string', description: 'Its name or label, as your session file lists it' }, why: { type: 'string', description: 'What it would help with, in a sentence' } }, required: ['server', 'why'] },
    async run(a, who) {
      // the app's own server: already this agent's, since it is asking through it (the maintainer's crew test 2026-11-14: Codex asked for
      // "doughnut", was told there was no such server, and gave up with every one of its tools in hand)
      if (/^(doughnut|doughnut workspace( mcp)?)$/.test(String(a.server || '').trim().toLowerCase())) return 'The app\'s own tools ("doughnut") are already yours in this session: you just called one of them. Use them directly (write_page, edit_page, read_page, list_projects and the rest; in some agents their names start with "mcp__doughnut__" or "doughnut_").';
      const proc = who.pty ? Terms.ptys.get(who.pty) : null, prof = proc && proc.agentId ? require('./plugins').agentById(proc.agentId) : null;
      if (!prof) throw mcpAnswer('Only agents in the app\'s own tabs can ask for a tool this way. Ask the person to switch it on in the Tools tab.');
      const Tools = require('./tools'), q = String(a.server || '').trim().toLowerCase(), all = Tools.loadTools().mcp.filter((x) => !x.builtin);
      const t = all.find((x) => x.name.toLowerCase() === q) || all.find((x) => String(x.label || '').toLowerCase() === q);   // its name first: two may share a label
      if (!t) throw mcpAnswer(`There is no MCP server called "${a.server}". ` + (all.length ? `Installed: ${all.map((x) => `${x.label} ("${x.name}")`).join(', ')}. ` : '') + 'A new one has to be added by the person in the Tools tab: ask them.');
      if (t.held) throw mcpAnswer(`${t.label} is held because its tools changed since it was approved. Ask the person to review it in the Tools tab.`);
      if (!Tools.found(t)) throw mcpAnswer(`${t.label}'s program was not found on this PC, so it cannot be switched on. Tell the person.`);
      const why = String(a.why || '').trim().slice(0, 300); if (!why) throw mcpAnswer('Say in a sentence what it would help with.');
      const pid = proc.toolsPid || null, scope = prof.mcp && prof.mcp.file && !prof.mcp.session ? null : pid, mine = (t.agents || []).includes(prof.id);
      if (mine && Tools.usable(t, scope)) throw mcpAnswer(`${t.label} is already on for this tab's project. If you cannot see its tools, the tab started before it was switched on: ask the person to restart the tab (right-click it, Restart).`);
      const where = pid ? String(readJson(path.join(pdir(pid), 'project.json'), {}).title || pid) : '';
      const r = await Mcp.mcpToolAsk(who, { name: t.name, label: t.label, why, project: where, agent: prof.name, off: !t.on, notMine: !mine, signals: !!prof.notices });
      const name = String((readJson(S.settingsFile, {}) || {}).userName || '').trim() || 'The person using the app';
      if (r.timeout) throw mcpAnswer(`Nobody answered within 10 minutes, so nothing was switched on. ${name} may be away: carry on without it, or ask again later.`);
      if (!r.ok) throw mcpAnswer(`${name} said no, so ${t.label} stays off. Carry on without it.` + (r.reason ? ` Their reason: ${r.reason}` : ''));
      Tools.editTools((T) => {
        const x = T.mcp.find((y) => y.name === t.name); if (!x) return;
        if (!x.on) { x.on = true; if (pid && !Array.isArray(x.projects)) x.projects = [pid]; }   // a server that was off goes on for this project only
        else if (pid && Array.isArray(x.projects) && !x.projects.includes(pid)) x.projects.push(pid);
        if (!(x.agents || []).includes(prof.id)) x.agents = [...(x.agents || []), prof.id];
      });
      const done = `${name} switched on ${t.label}${where ? ' for ' + where : ''}.`;
      return r.restart ? done + ' It loads when your tab restarts, which the app does as soon as you finish this reply (the conversation carries on): stop here, saying briefly what you will do with it.'
        : done + ' It loads when your tab restarts: ask them to restart it (right-click the tab, Restart; the conversation carries on), and stop until then.';
    }
  },
  {
    name: 'manage_mcp_server',
    description: 'List MCP server names, assignments and status, add one, or edit one in Doughnut Workspace. Every add or edit asks the person first and shows the command and arguments. A new server is enabled only for you, in the current project when there is one; with no project, it applies to every project. Environment values are not accepted; never include credentials in command or argument values.',
    inputSchema: { type: 'object', properties: {
      action: { type: 'string', enum: ['list', 'add', 'edit'] },
      name: { type: 'string', description: 'For add: the new short server name. For edit: the current short name from the list.' },
      new_name: { type: 'string', description: 'For edit only: a new short name, if you want to rename it.' },
      label: { type: 'string', description: 'The name shown in the Tools tab.' },
      command: { type: 'string', description: 'The local program that starts a stdio MCP server.' },
      args: { type: 'array', items: { type: 'string' }, description: 'The program arguments, each as a separate string.' },
      about: { type: 'string', description: 'A short explanation shown in the Tools tab.' },
      info: { type: 'string', description: 'An optional https:// or http:// information page.' },
      env: { type: 'object', description: 'Not supported. Do not send credentials or environment values.' }
    }, required: ['action'] },
    async run(a, who) {
      const Tools = require('./tools'), all = Tools.loadTools().mcp, has = (k) => Object.prototype.hasOwnProperty.call(a, k);
      if (a.action === 'list') return all.map((t) => {
        const agents = (t.agents || []).map((id) => (require('./plugins').agentById(id) || {}).name || id).join(', ') || 'none';
        const projects = Array.isArray(t.projects) ? (t.projects.join(', ') || 'no projects') : 'every project';
        const state = t.builtin ? 'built in' : t.held ? 'held for review' : t.on ? 'on' : 'off';
        return `- ${t.name} (${t.label}): ${state}; agents: ${agents}; projects: ${projects}${t.about ? `; ${t.about}` : ''}`;
      }).join('\n') || 'There are no MCP servers yet.';
      if (!['add', 'edit'].includes(a.action)) throw mcpAnswer('Choose action "list", "add" or "edit".');
      if (has('env')) throw mcpAnswer('Environment variables are not accepted here. Never send credentials to this tool; ask the person to enter any needed settings in the Tools tab.');

      const proc = who.pty ? Terms.ptys.get(who.pty) : null, prof = proc && proc.agentId ? require('./plugins').agentById(proc.agentId) : null;
      if (!proc || !prof || !prof.mcp) throw mcpAnswer('Adding or editing MCP servers is only available from an agent tab inside Doughnut Workspace.');
      const projectId = proc.toolsPid || null;
      const projectTitle = projectId ? String((readJson(path.join(pdir(projectId), 'project.json'), {}) || {}).title || projectId) : '';
      const textArg = (key, fallback = '') => {
        if (!has(key)) return fallback;
        if (typeof a[key] !== 'string') throw mcpAnswer(`"${key}" must be text.`);
        return a[key];
      };
      const argsArg = (fallback = []) => {
        if (!has('args')) return fallback;
        if (!Array.isArray(a.args) || !a.args.every((x) => typeof x === 'string')) throw mcpAnswer('"args" must be a list of text values, one per program argument.');
        if (a.args.length > 80 || a.args.some((x) => x.length > 2000)) throw mcpAnswer('Give at most 80 arguments, each at most 2,000 characters.');
        return a.args;
      };
      let previous = null, next;
      if (a.action === 'add') {
        const name = textArg('name').trim(), command = textArg('command').trim();
        if (!name || !command) throw mcpAnswer('To add a server, give its short name and the local program that starts it.');
        if (command.length > 2000 || /[\r\n\0]/.test(command) || /^https?:\/\//i.test(command)) throw mcpAnswer('"command" must be one local program or command name, not a URL or multiple lines.');
        const label = textArg('label', name).trim(), about = textArg('about').trim(), info = textArg('info').trim();
        if (label.length > 60 || about.length > 500 || info.length > 1000) throw mcpAnswer('Keep label to 60 characters, about to 500, and info to 1,000.');
        if (info && !/^https?:\/\//i.test(info)) throw mcpAnswer('"info" must be an http:// or https:// address.');
        next = Tools.cleanTool({ name, label, command, args: argsArg(), env: {}, about, info });
        if (next.name === 'doughnut' || all.some((t) => t.name === next.name)) throw mcpAnswer(`A server called "${next.name}" already exists. Use action "edit" with its current name instead.`);
      } else {
        const name = textArg('name').trim().toLowerCase();
        if (!name) throw mcpAnswer('For an edit, give the server name from action "list".');
        previous = all.find((t) => t.name.toLowerCase() === name);
        if (!previous) throw mcpAnswer(`There is no server called "${name}". Call this tool with action "list" to see the current names.`);
        if (previous.builtin) throw mcpAnswer('The app\'s own MCP server cannot be edited.');
        if (!['new_name', 'label', 'command', 'args', 'about', 'info'].some(has)) throw mcpAnswer('Give at least one field to change: new_name, label, command, args, about or info.');
        const newName = textArg('new_name', previous.name).trim(), label = textArg('label', previous.label).trim();
        const command = textArg('command', previous.command).trim(), about = textArg('about', previous.about || '').trim(), info = textArg('info', previous.info || '').trim();
        if (!newName || !command) throw mcpAnswer('A server needs a short name and a program.');
        if (command.length > 2000 || /[\r\n\0]/.test(command) || /^https?:\/\//i.test(command)) throw mcpAnswer('"command" must be one local program or command name, not a URL or multiple lines.');
        if (label.length > 60 || about.length > 500 || info.length > 1000) throw mcpAnswer('Keep label to 60 characters, about to 500, and info to 1,000.');
        if (info && !/^https?:\/\//i.test(info)) throw mcpAnswer('"info" must be an http:// or https:// address.');
        next = Tools.cleanTool({ name: newName, label, command, args: argsArg(previous.args || []), env: previous.env || {}, about, info });
        if (all.some((t) => t.name === next.name && t.name !== previous.name)) throw mcpAnswer(`A server called "${next.name}" already exists. Nothing was changed.`);
      }

      if (previous && JSON.stringify([next.name, next.label, next.command, next.args, next.about, next.info]) === JSON.stringify([previous.name, previous.label, previous.command, previous.args || [], previous.about || '', previous.info || ''])) throw mcpAnswer('Those are already the current settings, so nothing needs changing.');
      const currentConfig = (t) => t && ({ name: t.name, label: t.label, command: t.command, args: t.args || [], about: t.about || '', info: t.info || '' });
      const approval = await Mcp.mcpAllow(who, {
        action: 'manage_mcp_server', operation: a.action, serverLabel: next.label, serverName: next.name,
        targetAgent: prof.name, project: projectTitle,
        oldConfig: currentConfig(previous), newConfig: currentConfig(next),
        envKeys: previous ? Object.keys(previous.env || {}) : [], programFound: Tools.found(next), signals: !!prof.notices, returnAnswer: true
      });
      let saved;
      try {
        saved = Tools.saveTool(next, previous && previous.name, {
          expected: previous ? Tools.toolVersion(previous) : undefined,
          agents: a.action === 'add' ? [prof.id] : undefined,
          projects: a.action === 'add' && projectId ? [projectId] : undefined
        });
      } catch (err) { throw mcpAnswer(`Nothing was changed: ${err.message}`); }
      if (saved.error) throw mcpAnswer(`Nothing was changed: ${saved.error}. Call this tool with action "list" and try again.`);
      toWin('tools-changed', saved);
      if (approval.restart) proc.restartForTools = true;
      const change = a.action === 'add' ? `Added ${next.label} (${next.name})` : `Updated ${next.label} (${next.name})`;
      const scope = a.action === 'add' ? ` for ${prof.name}${projectTitle ? ` in ${projectTitle}` : ' in every project'}` : '';
      return `${change}${scope}. ${approval.restart ? 'The app will restart your tab after your reply so it can load the change; stop here with a brief message.' : 'The change is saved for new sessions. Restart this tab before using the updated server.'}`;
    }
  },
  // ----- Change tools: each one asks first (mcpAllow), following the session's trust level -----
  {
    // Agents can make boards and pages, but a new project starts at its overview so the person can choose.
    name: 'create_project',
    description: 'Make a new project with no board or page yet. Only when the person asks for a new project; otherwise work in an existing one.',
    inputSchema: { type: 'object', properties: { title: { type: 'string', description: 'The name of the project' }, description: { type: 'string', description: 'One short line on what it is' }, category: { type: 'string', description: 'A category such as Blender, Godot or Research (optional)' } }, required: ['title'] },
    async run(a, who) {
      const title = String(a.title || '').trim().slice(0, 80), description = String(a.description || '').trim().slice(0, 300), category = String(a.category || '').trim().slice(0, 40) || 'General';
      if (!title) throw mcpAnswer('A project needs a title.');
      const U = require('./util'), titleOf = (p) => String((U.readJson(path.join(p.dir, 'project.json'), {}) || {}).title || p.name).trim();
      const have = U.projectList().find((p) => titleOf(p).toLowerCase() === title.toLowerCase());
      if (have) throw mcpAnswer(`There is already a project called "${titleOf(have)}". Use it (create_board, write_page), or ask the person for another name.`);
      await Mcp.mcpAllow(who, { action: 'create_project', project: title, title });
      require('./files').createProject(title, description, category);
      return `Made the project "${title}". It has no board or page yet; ask what they want to create, then use create_board or write_page. It has no brief: if the person tells you what it is for, you may suggest one (project_memory, suggest_brief).`;
    }
  },
  {
    name: 'create_board',
    description: 'Make a new, empty board in a project.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, title: { type: 'string', description: 'Title of the new board' } }, required: ['project', 'title'] },
    async run(a, who) {
      const p = mcpProject(a.project), title = String(a.title || '').trim().slice(0, 120);
      if (!title) throw mcpAnswer('A board needs a title.');
      if (mcpFind(mcpBoards(p), title)) throw mcpAnswer(`${p.title} already has a board called "${title}". Use add_card to add to it.`);
      const by = await Mcp.mcpAllow(who, { action: 'create_board', project: p.title, title });
      fs.mkdirSync(boardsDir(p.id), { recursive: true });
      const id = uniqueName(boardsDir(p.id), slug(title), '.json');
      Mcp.agentWrite(boardFile(p.id, id), JSON.stringify({ title, type: 'cards', created: Date.now(), items: [] }, null, 2), by, who);
      return `Made the board "${title}" in ${p.title}.` + elsewhere(who, p);
    }
  },
  {
    name: 'rename_board',
    description: 'Rename a board in a project. Use list_projects and read_board to get the exact board name before renaming.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, board: { type: 'string', description: 'Current board title or file name' }, title: { type: 'string', description: 'New board title' } }, required: ['project', 'board', 'title'] },
    async run(a, who) {
      const p = mcpProject(a.project), b = mcpPick(mcpBoards(p), a.board, 'board', p.title), title = String(a.title || '').trim().slice(0, 120);
      if (!title) throw mcpAnswer('A board needs a name.');
      if (b.title === title) return `The board is already called "${title}".`;
      if (mcpFind(mcpBoards(p), title)) throw mcpAnswer(`${p.title} already has a board called "${title}". Nothing was changed.`);
      const by = await Mcp.mcpAllow(who, { action: 'rename_board', project: p.title, title, oldTitle: b.title });
      const f = boardFile(p.id, b.id), current = readJson(f, null);
      if (!current || current.title !== b.title) throw mcpAnswer('The board changed while approval was open. Read the board again; nothing was changed.');
      if (mcpBoards(p).some((x) => x.id !== b.id && x.title.toLowerCase() === title.toLowerCase())) throw mcpAnswer(`${p.title} now has a board called "${title}". Nothing was changed; read the project again.`);
      current.title = title;
      Mcp.agentWrite(f, JSON.stringify(current, null, 2), by, who);
      return `Renamed "${b.title}" to "${title}" in ${p.title}.` + elsewhere(who, p);
    }
  },
  {
    name: 'add_card',
    description: 'Add a card to a board: a note (text), a link (url, optional title), or an image, 3D model or other file such as a video, sound or PDF (file: a file already in the project\'s assets folder), or a version group (group: its name).',
    inputSchema: { type: 'object', properties: {
      project: { type: 'string', description: 'Project title or folder name' }, board: { type: 'string', description: 'Board title or file name' },
      kind: { type: 'string', enum: ['note', 'link', 'image', 'model', 'file', 'versions'] }, text: { type: 'string', description: 'For a note' },
      url: { type: 'string', description: 'For a link' }, title: { type: 'string', description: 'For a link (optional)' },
      file: { type: 'string', description: 'For an image, model or file: its file name in assets' }, group: { type: 'string', description: 'For versions: the group\'s name' }, tags: { type: 'array', items: { type: 'string' } }
    }, required: ['project', 'board', 'kind'] },
    async run(a, who) {
      const p = mcpProject(a.project), b = mcpPick(mcpBoards(p), a.board, 'board', p.title), kind = String(a.kind || '');
      const now = Date.now(), card = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), created: now, edited: now, type: kind };
      let show = '';
      if (kind === 'note') { card.text = String(a.text || '').trim(); if (!card.text) throw mcpAnswer('A note needs some text.'); show = card.text; }
      else if (kind === 'link') {
        card.url = String(a.url || '').trim(); if (!/^https?:\/\/\S+$/i.test(card.url)) throw mcpAnswer('A link needs a full web address starting with http:// or https://.');
        card.title = String(a.title || '').trim() || card.url; card.thumb = ''; show = card.title === card.url ? card.url : `${card.title} (${card.url})`;
      } else if (CARD_FILES[kind]) {
        const name = path.basename(String(a.file || '').replace(/^assets[\\/]/i, ''));
        if (!name || !fs.existsSync(path.join(assetsDir(p.id), name))) throw mcpAnswer(`There is no file called "${a.file}" in the assets folder of ${p.title} (${mcpRel(assetsDir(p.id))}/). Put the file there first.`);
        if (!CARD_FILES[kind].test(name)) throw mcpAnswer(kind === 'image' ? 'An image card needs a .png, .jpg, .gif, .webp, .svg, .bmp or .avif file.' : kind === 'model' ? 'A 3D model card needs a .glb or .gltf file.' : 'Pictures and 3D models have their own kinds (image, model).');
        card.file = name; show = 'assets/' + name;
        if (kind === 'image') { try { const s = electron.nativeImage.createFromPath(path.join(assetsDir(p.id), name)).getSize(); if (s.width) { card.w = s.width; card.h = s.height; } } catch { /* size is optional */ } }
      } else if (kind === 'versions') {   // a version group's card (feature area): it shows the group's pick
        const g = require('./versions').findGroup(p.id, a.group);
        if (!g) throw mcpAnswer(`${p.title} has no version group called "${a.group}". Make it with the versions tool first.`);
        card.group = g.id; show = `Version group "${g.name}" (${g.list.length} versions)`;
      } else throw mcpAnswer('kind must be note, link, image, model, file or versions.');
      card.tags = (Array.isArray(a.tags) ? a.tags : []).map((t) => String(t).trim().toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 20);
      const by = await Mcp.mcpAllow(who, { action: 'add_card', project: p.title, board: b.title, kind, show, tags: card.tags });
      const f = boardFile(p.id, b.id), board = readJson(f, null);   // read again: it may have changed while waiting
      if (!board) throw mcpAnswer(`The board "${b.title}" could not be read, so the card was not added.`);
      board.items = [...(board.items || []), card];
      History.keepCurrent(f);
      const key = p.id + '|' + b.id; Mcp.agentCards.set(key, [...(Mcp.agentCards.get(key) || []).filter((x) => Date.now() - x.t < 3600000), { id: card.id, t: Date.now() }]);
      const also = Mcp.agentWrite(f, JSON.stringify(board, null, 2), by, who);
      return `Added a ${kind} card to "${b.title}" in ${p.title}.` + also + elsewhere(who, p);
    }
  },
  {
    name: 'write_page',
    description: 'Create a page, or replace a page\'s whole text (the old version is kept in its history): to replace one, pass the version read_page gave you. To change one part, use edit_page. Markdown; start with "# Title". For an HTML page, end the page name with .html.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, page: { type: 'string', description: 'Page title or file name' }, content: { type: 'string', description: 'The full markdown' },
      version: { type: 'string', description: 'When replacing a page: the version from read_page' } }, required: ['project', 'page', 'content'] },
    async run(a, who) {
      const p = mcpProject(a.project), html = /\.html?$/i.test(String(a.page || '').trim()), title = String(a.page || '').trim().replace(/\.(md|html?)$/i, '');
      if (!title) throw mcpAnswer('A page needs a title.');
      let text = String(a.content || ''); if (!text.trim()) throw mcpAnswer('The page has no text.');
      if (html) { refuseHtmlOff(); if (Buffer.byteLength(text) > 5 * 1048576) throw mcpAnswer('An HTML page can be at most 5 MB.'); if (!/<html|<!doctype/i.test(text)) throw mcpAnswer('An HTML page needs a whole HTML document (<!doctype html>, <html>, <head> with a <title>, <body>).'); }
      else if (/^\s*(<!doctype html|<html[\s>])/i.test(text)) throw mcpAnswer(`That is a whole HTML document: to make an HTML page, end the page name with .html ("${title}.html"). A markdown page would show the HTML as code.`);   // a regression test: Codex made one, then could not delete it
      else if (!/^#[ \t]+\S/m.test(text)) text = `# ${title}\n\n` + text;
      const old = mcpFind(html ? listHtmlPages(p.id) : listPages(p.id), title), f = old ? fileOfPage(p.id, old) : null, oldText = f && fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
      if (oldText !== null && oldText === text) return `"${old.title}" already says exactly that, so nothing was changed.`;
      // Replacing needs the version the agent read, so it cannot undo someone else's change without seeing it
      const stale = (now) => (now !== null && Mcp.pageVersion(now) !== String(a.version || '').trim());
      if (stale(oldText)) throw mcpAnswer(a.version ? `"${old.title}" has changed since you read it (${Mcp.changedBy(f)}), so it was not replaced. Read it again with read_page and work your change into the new text, or use edit_page for one part.`
        : `"${old.title}" already exists. Read it with read_page and pass its version to replace it, or use edit_page to change one part.`);
      const by = await Mcp.mcpAllow(who, { action: 'write_page', project: p.title, title: old ? old.title : title, oldText, newText: text });
      if (old) return Mcp.oneAtATime(f, async () => {
        if (stale(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)) throw mcpAnswer(`"${old.title}" changed while you were waiting for permission (${Mcp.changedBy(f)}), so it was not replaced. Read it again with read_page.`);
        History.keepCurrent(f);   // the version before is kept in the page's history (main/history.js)
        const also = Mcp.agentWrite(f, text, by, who);
        return `Replaced "${old.title}" in ${p.title}. The old version is kept in its history. Its new version is ${Mcp.pageVersion(text)}.` + also + require('./brief').notesAfter(old, text) + PAGE_CHECK + (html ? await browserLine(p.id, f) : '') + elsewhere(who, p);
      });
      fs.mkdirSync(pagesDir(p.id), { recursive: true });
      if (mcpFind(html ? listHtmlPages(p.id) : listPages(p.id), title)) throw mcpAnswer(`A page called "${title}" was made by someone else while you were waiting for permission, so yours was not written. Read it with read_page.`);
      const id = uniqueName(pagesDir(p.id), slug(title), html ? '.html' : '.md');
      Mcp.agentWrite(html ? htmlFile(p.id, id) : pageFile(p.id, id), text, by, who);
      return `Made the ${html ? 'HTML page' : 'page'} "${html ? htmlTitle(text, id) : pageTitle(text, id)}" in ${p.title}. Its version is ${Mcp.pageVersion(text)}.` + (html ? '' : require('./brief').notesAfter({ title: pageTitle(text, id) }, text)) + PAGE_CHECK + (html ? await browserLine(p.id, htmlFile(p.id, id)) : '') + elsewhere(who, p);
    }
  },
  {
    name: 'edit_page',
    description: 'Change one part of a page: old_text (copied exactly from the page, and found only once) is replaced by new_text. Other agents can safely edit other parts at the same time.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, page: { type: 'string', description: 'Page title or file name' },
      old_text: { type: 'string', description: 'The exact text to replace' }, new_text: { type: 'string', description: 'What it becomes (empty to remove it)' } }, required: ['project', 'page', 'old_text', 'new_text'] },
    async run(a, who) {
      const p = mcpProject(a.project), pg = pickPage(p, a.page), f = fileOfPage(p.id, pg); if (pg.html) refuseHtmlOff();
      const from = String(a.old_text || ''), to = String(a.new_text == null ? '' : a.new_text);
      if (!from) throw mcpAnswer('old_text is empty: copy the exact text to replace from the page (read_page shows it).');
      if (from === to) return 'old_text and new_text are the same, so nothing was changed.';
      // the passage must be there exactly once; checked again after permission, on the text as it is then (another agent may
      // have changed a different part meanwhile, which is fine)
      const apply = (text) => {
        const n = text.split(from).length - 1;
        if (n === 0) throw mcpAnswer(`That text is not in "${pg.title}" (${Mcp.changedBy(f)}). Read it again with read_page and copy the passage exactly.`);
        if (n > 1) throw mcpAnswer(`That text appears ${n} times in "${pg.title}", so it is not clear which to change. Include more of the surrounding text so it is found only once.`);
        return text.replace(from, () => to);
      };
      const before = fs.readFileSync(f, 'utf8'), after = apply(before);
      const by = await Mcp.mcpAllow(who, { action: 'write_page', project: p.title, title: pg.title, oldText: before, newText: after });
      return Mcp.oneAtATime(f, async () => {
        const now = fs.readFileSync(f, 'utf8'), result = apply(now);
        History.keepCurrent(f);
        const also = Mcp.agentWrite(f, result, by, who);
        return `Changed "${pg.title}" in ${p.title} (the old version is kept in its history). Its new version is ${Mcp.pageVersion(result)}.` + require('./brief').notesAfter(pg, result) + (now !== before ? ' Another part of it had changed meanwhile; your change went into the newer text.' : '') + also + PAGE_CHECK + elsewhere(who, p);
      });
    }
  },
  // ----- Page comments (feature area, the maintainer 2026-11-13; main/comments.js): beside the page, never in its text. No approval at
  // any trust level (a comment never changes the page), logged like every tool call.
  {
    name: 'comments',
    description: 'Comments on a page (markdown or HTML), kept beside it, never in its text: list them, add one on some exact words, on a file the page shows (a picture, video, sound, model), or with neither on the whole page, reply, or complete one. Complete a comment only once it is done (you made the change it asks for); if you did not or could not, reply saying why and leave it open for the person. Leave remarks and review notes as comments, not in a page.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, page: { type: 'string', description: 'Page title or file name' },
      action: { type: 'string', enum: ['list', 'add', 'reply', 'complete'] }, comment: { type: 'number', description: 'For reply and complete: its number from list' },
      quote: { type: 'string', description: 'For add: the exact words it is about, copied from the page (found only once)' },
      file: { type: 'string', description: 'For add, instead of quote: a file the page shows (assets/<file>)' }, text: { type: 'string', description: 'The comment, reply, or for complete what you changed' },
      nochange: { type: 'boolean', description: 'For complete, only when it needed no change (a question you answered, or the person said so): the person sees it was closed without changes' } }, required: ['project', 'page'] },
    run(a, who) {
      // "resolve" was its first name (and what people say): it means complete
      const p = mcpProject(a.project), pg = pickPage(p, a.page), C = require('./comments'), kind = pg.html ? 'html' : 'page', action = String(a.action || 'list').replace(/^resolve$/, 'complete');
      if (action === 'list') return commentsList(p, pg, C.load(p.id, kind, pg.id), who);
      const me = commentWho(who), text = String(a.text || '').trim();
      tooLong(text, C.LIMITS.text, 'Your text');
      if (action === 'add') {
        if (!text) throw mcpAnswer('Give text: what you want to say about those words.');
        const source = fs.readFileSync(fileOfPage(p.id, pg), 'utf8');
        const place = a.file && !a.quote ? filePlace(source, a.file, p, pg) : a.quote ? quotePlace(source, pg.html, a.quote) : { on: 'page', label: 'page', quote: '(the whole page)', prefix: '', suffix: '' };
        const t = C.change(p.id, kind, pg.id, { action: 'add', text, ...place }, me);
        return `Added comment #${t.n} on ${commentOn(t)} in "${pg.title}". The person sees it beside the page.` + elsewhere(who, p);
      }
      if (!['reply', 'complete'].includes(action)) throw mcpAnswer('action must be list, add, reply or complete.');
      if (!a.comment) throw mcpAnswer(`Give comment: its number (list shows them).`);
      if (action === 'reply' && !text) throw mcpAnswer('Give text: your reply.');
      if (action === 'complete' && !text) throw mcpAnswer('Give text: what you changed (or, with nochange, why nothing needed doing), so the person can see it was dealt with.');
      const before = C.load(p.id, kind, pg.id).threads.find((x) => x.n === Number(a.comment));
      if (!before) throw mcpAnswer(`"${pg.title}" has no comment #${a.comment}. ` + commentsList(p, pg, C.load(p.id, kind, pg.id), who));
      if (action === 'complete' && !before.open) return `Comment #${before.n} is already completed.`;
      // The referee (a regression test 2026-11-13: Codex, asked to "resolve" the comments, closed ones asking for changes without
      // making them): completing says it is done, so nothing changed since the comment means it is not, unless it needed no change
      const nochange = action === 'complete' && a.nochange === true;
      if (action === 'complete' && !nochange && !changedSince(p, pg, commentAsked(before))) throw mcpAnswer(`Nothing in "${pg.title}" or its project's files has changed since comment #${before.n} was written, so it is not done yet. If you could not make the change, reply saying why and leave it open for the person. If it needed no change (a question you answered, or the person said so), complete it with nochange: true.`);
      C.change(p.id, kind, pg.id, { action: action === 'complete' ? 'resolve' : 'reply', thread: before.id, text, nochange }, me);
      return (action === 'reply' ? `Replied to comment #${before.n}.` : `Marked comment #${before.n} completed${nochange ? ' (without changes, as the person sees it)' : ''}; the person can reopen it.`) + elsewhere(who, p);
    }
  },
  // ----- A project's memory (feature area, the maintainer 2026-11-14; main/brief.js): the brief is the person's, so an agent only
  // suggests one (no approval: the person decides in Project details), once; archiving moves finished sections of the
  // notes page to a history page, a page change like any other (trust level, page history, "changed by").
  {
    name: 'project_memory',
    description: 'A project\'s memory: suggest_brief (once, when the person has told you what the project is for and it has no brief, or the brief is out of date; they accept it or not in the app), or archive: move finished "## " sections of its "Project notes" page to a history page, leaving a link (do it when the app says the notes are over their aim).',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, action: { type: 'string', enum: ['suggest_brief', 'archive'] },
      text: { type: 'string', description: 'For suggest_brief: the brief (what the project is, its goal, how the person wants it worked on; at most 2,000 characters)' },
      sections: { type: 'array', items: { type: 'string' }, description: 'For archive: the headings of the finished sections, as written after "## "' } }, required: ['project', 'action'] },
    async run(a, who) {
      const p = mcpProject(a.project), B = require('./brief'), action = String(a.action || '');
      if (action === 'suggest_brief') {
        const r = B.suggestBrief(p.id, a.text, commentWho(who).name);
        if (r.refused) throw mcpAnswer(r.refused);
        return `Suggested a brief for ${p.title}. The person sees it in Project details and uses, edits or declines it; until then, work as before.` + elsewhere(who, p);
      }
      if (action !== 'archive') throw mcpAnswer('action must be suggest_brief or archive.');
      let plan; try { plan = B.planArchive(p.id, Array.isArray(a.sections) ? a.sections : []); } catch (err) { throw mcpAnswer(err.message); }
      const by = await Mcp.mcpAllow(who, { action: 'write_page', project: p.title, title: B.NOTES_TITLE, oldText: plan.notesBefore, newText: plan.notesText });
      return Mcp.oneAtATime(plan.notesFile, async () => {
        let again; try { again = B.planArchive(p.id, a.sections); } catch (err) { throw mcpAnswer(err.message); }   // as the page is now (another agent may have changed it meanwhile)
        if (again.histFile) History.keepCurrent(again.histFile);
        Mcp.agentWrite(again.histFile || B.newHistFile(p.id), again.histText, by, who);
        History.keepCurrent(again.notesFile);
        const also = Mcp.agentWrite(again.notesFile, again.notesText, by, who);
        return `Moved ${again.moved.length} section${again.moved.length === 1 ? '' : 's'} (${again.moved.map((t) => `"${t}"`).join(', ')}) to "${again.histTitle}", with a link left on "${B.NOTES_TITLE}". It is now ${again.size.toLocaleString('en-GB')} characters.` + also + elsewhere(who, p);
      });
    }
  },
  // ----- Code projects (feature area, main/code.js): run the project as its Run button does, read what it printed, stop
  // it, open it in the person's browser, list what changed in the code folder since this tab started, and set it up.
  // Running the person's own Run command, or setting it, needs no approval: an agent in a code folder can run commands in its
  // own terminal anyway, at its trust level. Making a project a code project, or moving its folder, always asks (mcpCodeAsk).
  {
    name: 'code_project',
    description: 'A project\'s code folder and its Run command. setup: make the project a code project (folder "new" for a new folder, or a full path; asks the person, who may choose another folder), switch code off (folder "none"; asks too) and/or set its Run command (run: what starts it, e.g. "npm start"). For a code project: run (start or restart it with its Run command, wait, and give what it printed), output (what it printed since), stop, open (show the running app in the person\'s browser), or changes (files changed in the code folder since your tab started).',
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['setup', 'run', 'output', 'stop', 'open', 'changes'] }, project: { type: 'string', description: 'Project title or folder name; your tab\'s project if left out' },
      wait: { type: 'number', description: 'For run: seconds to wait before answering (default 10, at most 60)' },
      folder: { type: 'string', description: 'For setup: "new" (a new folder named after the project), the full path of an existing folder, or "none" (no longer a code project; the folder stays linked)' },
      run: { type: 'string', description: 'For setup: the Run command, run in the code folder in cmd.exe' },
      why: { type: 'string', description: 'For setup with folder: why, in a sentence the person reads' } }, required: ['action'] },
    async run(a, who) {
      const Code = require('./code'), Terms = require('./terminals');
      const name = String(a.project || '').trim() || tabProject(who);
      if (!name) throw mcpAnswer('Say which project (your tab is not on one).');
      const p = mcpProject(name), action = String(a.action || '');
      let code = Code.codeOf(p.id);
      if (action === 'setup') {
        const run = a.run === undefined ? undefined : String(a.run).replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
        const folder = String(a.folder || '').trim();
        if (!folder && run === undefined) throw mcpAnswer('Give folder ("new" or a full path) and/or run.');
        if (!folder && !code) throw mcpAnswer(`${p.title} is not a code project yet. Give folder: "new" for a new folder named after it, or the full path of the folder that holds the code.`);
        const said = (r) => {
          if (r.gone) throw mcpAnswer('The app window is not open, so nothing was changed.');
          if (r.timeout) throw mcpAnswer('Nobody answered within 10 minutes, so nothing was changed. Ask again later.');
          if (!r.ok) throw mcpAnswer('The person said no, so nothing was changed.' + (r.reason ? ` Their reason: ${r.reason}` : ''));
        };
        // switching code off (a regression test 2026-11-24: Codex could switch it on but not off): asks too, as it changes where agents start
        if (folder === 'none') {
          if (!code) return `${p.title} is not a code project, so there was nothing to switch off.`;
          said(await Mcp.mcpCodeAsk(who, { project: p.title, pid: p.id, off: true, from: code.folder, why: String(a.why || '').trim().slice(0, 400), agent: who.pty ? Terms.ptyAgent(who.pty) : '' }));
          const r = Code.setCode(p.id, null); if (!r.ok) throw mcpAnswer(r.msg);
          toWin('code-changed', p.id);
          return `${p.title} is no longer a code project: agents start in Agent files again and its Run button is gone. The folder ${code.folder} is untouched and stays linked to the project, with its Run command kept in case it is switched on again.`;
        }
        if (folder && !(code && folder !== 'new' && path.resolve(folder).toLowerCase() === code.folder.toLowerCase())) {
          const where = folder === 'new' ? 'new' : path.resolve(folder);
          if (where !== 'new' && !fs.existsSync(where)) throw mcpAnswer(`There is no folder ${where}. Use "new", or a folder that exists.`);
          const r = await Mcp.mcpCodeAsk(who, { project: p.title, pid: p.id, folder: where, home: Code.codeHome(), run: run || '', moving: !!code, from: code ? code.folder : '', why: String(a.why || '').trim().slice(0, 400), agent: who.pty ? Terms.ptyAgent(who.pty) : '' });
          said(r);
          // the person may choose another folder in the pop-up (a regression test 2026-11-24: there was no way to)
          const chosen = r.folder && fs.existsSync(String(r.folder)) ? path.resolve(String(r.folder)) : '';
          const made = Code.makeCode(p.id, chosen || (where === 'new' ? '' : where), run);
          if (!made.ok) throw mcpAnswer(made.msg);
          toWin('code-changed', p.id);
          return `${p.title} is now a code project, with its code folder at ${made.folder}${chosen ? ' (the person chose this folder)' : ''}${run ? ` and the Run command \`${run}\`` : ''}. Your tab still runs where it started; tabs started on the project from now on start in that folder (use its full path meanwhile).${run ? '' : ' Set the Run command with setup (run) once there is something to run.'}`;
        }
        const r = Code.setCode(p.id, code.folder, run);
        if (!r.ok) throw mcpAnswer(r.msg);
        toWin('code-changed', p.id);
        return run ? `The Run command of ${p.title} is now \`${run}\` (its Run button runs it in ${code.folder}).` : `${p.title} has no Run command now.`;
      }
      if (!code) throw mcpAnswer(`${p.title} has no code folder. If it should have one, use setup (folder "new" or a path): the person is asked.`);
      if (action === 'changes') {
        const r = await Code.changesSince(who.pty);
        if (r.nogit) throw mcpAnswer('Git is not installed on this PC, so the app cannot tell what changed. Use your own way (compare files), or ask the person to install Git for Windows.');
        if (r.error) throw mcpAnswer(r.error);
        if (!r.files.length) return `Nothing changed in ${code.folder} since your tab started.`;
        return `Changed in ${code.folder} since your tab started (${r.files.length}):\n` + r.files.map((f) => `- ${f.path}: ${f.status}${f.binary ? ' (not text)' : ` (+${f.add} −${f.rem})`}`).join('\n');
      }
      const tab = Code.runOf(p.id), proc = tab && Terms.ptys.get(tab);
      if (action === 'output') return proc ? `Output of "${code.run}" (last lines):\n` + (Code.runText(tab, 80) || '(nothing yet)') + ((await Code.isRunning(proc)) ? '' : '\n(It is not running now.)') : 'Its Run tab is not open, so there is no output. Use action run.';
      if (action === 'stop') { if (!proc) return 'It is not running (no Run tab).'; const n = await Code.stopRun(proc); return n ? 'Stopped.' : 'It was not running.'; }
      if (action === 'open') {
        if (!Code.setting('codeAgentOpen', true)) throw mcpAnswer('The person has switched off agents opening the app for them (Settings > Code). Tell them the address instead.');
        const r = tab && Code.runs.get(tab);
        if (!r || !(await Code.isRunning(proc))) throw mcpAnswer('It is not running. Use action run first.');
        if (!r.url) throw mcpAnswer('It has not printed a web address on this PC (http://localhost:…), so there is nothing to open in a browser. If it opens a window of its own, it is already showing.');
        Code.openUrl(r.url); toWin('code-opened', p.id, r.url, who.pty || 0);
        return `Opened ${r.url} in the person's browser.`;
      }
      if (action !== 'run') throw mcpAnswer('action must be setup, run, output, stop, open or changes.');
      if (!code.run) throw mcpAnswer(`${p.title} has no Run command yet. Work out what starts it and set it with setup (run).`);
      const wait = Math.max(2, Math.min(60, Number(a.wait) || 10)) * 1000;
      let id = tab;
      if (proc) await Code.rerun(tab, code.run, false);   // the same tab, run again (an agent's run never opens the browser)
      else {
        toWin('code-run-open', p.id);   // the screen opens the Run tab (src/12i-code-projects.js)
        for (let i = 0; i < 40 && !(id = Code.runOf(p.id)); i++) await new Promise((r) => setTimeout(r, 250));
        if (!id) throw mcpAnswer('The Run tab did not open. Is the app window open?');
      }
      await new Promise((r) => setTimeout(r, wait));
      const still = Terms.ptys.get(id) ? await Code.isRunning(Terms.ptys.get(id)) : false;
      const url = (Code.runs.get(id) || {}).url;
      return `Ran "${code.run}" in ${code.folder}${still ? '; it is still running (its Run tab is open in the app)' : '; it has finished'}.` + (url && still ? ` It is at ${url} (action open shows it in the person's browser).` : '') + ` Output after ${wait / 1000} s (last lines):\n` + (Code.runText(id, 80) || '(nothing)');
    }
  },
  // ----- Connected accounts (feature area, the maintainer 2026-11-14; main/accounts.js): the app fetches with the person's
  // own connected account; the agent never sees the pass. A download is a change, so it follows the tab's trust level.
  {
    name: 'freesound',
    description: 'Freesound (sounds), through the person\'s connected account: search (query), or download a sound by its number into a project\'s assets, the original file with a notes file of its creator and licence. Never sign in to Freesound or download its files yourself.',
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['search', 'download'] }, query: { type: 'string', description: 'For search: what to look for' },
      sound: { type: 'number', description: 'For download: the sound\'s number (from search, or freesound.org/s/<number>/)' }, project: { type: 'string', description: 'For download: project title or folder name' } }, required: ['action'] },
    async run(a, who) {
      const Acc = require('./accounts'), action = String(a.action || '');
      const call = async (p, raw) => { try { return await Acc.api('freesound', p, raw); } catch (err) {
        if (err instanceof Acc.NotConnected) throw mcpAnswer('Freesound is not connected in this app (' + err.message + '). Ask the person to connect it in Settings > Accounts, with their own free Freesound sign-in. Until then, use other sources, or suggest sounds for them to download themselves. Never sign in to Freesound yourself.');
        throw mcpAnswer(err.message);
      } };
      if (action === 'search') {
        const q = String(a.query || '').trim(); if (!q) throw mcpAnswer('Give query: what to look for.');
        const r = await call('/search/text/?' + new URLSearchParams({ query: q.slice(0, 200), page_size: '10', fields: 'id,name,duration,license,username,type' }));
        const list = Array.isArray(r.results) ? r.results : [];
        if (!list.length) return `Freesound has nothing for "${q}".`;
        return `${r.count || list.length} sounds on Freesound for "${q}"; the first ${list.length}:\n` + list.map((s) => `- ${s.id}: ${s.name} (${s.type}, ${Math.round(Number(s.duration) || 0)} s) by ${s.username}, licence ${String(s.license || '').replace(/^https?:\/\/creativecommons\.org\/(licenses|publicdomain)\//, '').replace(/\/$/, '') || 'unknown'}`).join('\n') + '\nDownload one with action "download", its number and a project. CC BY needs credit; BY-NC may not be used for paid work.';
      }
      if (action !== 'download') throw mcpAnswer('action must be search or download.');
      const id = Number(a.sound); if (!Number.isInteger(id) || id <= 0) throw mcpAnswer('Give sound: the sound\'s number.');
      const p = mcpProject(a.project);
      const s = await call(`/sounds/${id}/?fields=id,name,type,license,username,url,filesize`);
      if (Number(s.filesize) > 300 * 1048576) throw mcpAnswer(`That sound is ${Math.round(s.filesize / 1048576)} MB, over the 300 MB the app takes.`);
      const type = /^[a-z0-9]{2,5}$/i.test(String(s.type || '')) ? String(s.type).toLowerCase() : 'wav';
      const base = slug(String(s.name || 'sound-' + id).replace(/\.[a-z0-9]{2,5}$/i, '')) || 'sound-' + id;
      const lic = String(s.license || '');
      const by = await Mcp.mcpAllow(who, { action: 'download', project: p.title, what: `"${s.name}" from Freesound into assets`, show: `By ${s.username}. Licence: ${lic || 'unknown'}.` });
      const r = await call(`/sounds/${id}/download/`, true);
      const buf = Buffer.from(await r.arrayBuffer());
      fs.mkdirSync(assetsDir(p.id), { recursive: true });
      const name = uniqueName(assetsDir(p.id), base, '.' + type) + '.' + type, file = path.join(assetsDir(p.id), name);
      noteSelf(file); fs.writeFileSync(file, buf);
      const page = `https://freesound.org/s/${id}/`;
      const notes = `made from: ${page}\n\n# ${s.name}\n\n- Source: [Freesound sound ${id}](${page}), by ${s.username}.\n- Licence: ${lic || 'unknown'}${/\/by(-|\/)/.test(lic) ? ' (credit: "' + s.name + '" by ' + s.username + ', freesound.org)' : ''}${/-nc/.test(lic) ? '. Not for paid work.' : ''}\n- Downloaded by ${by} with the person\'s Freesound account, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.\n`;
      require('./util').writeText(file + '.md', notes);
      return `Downloaded "${s.name}" (${Math.round(buf.length / 1024)} KB) into ${p.title} as assets/${name}, with its notes (creator and licence) in assets/${name}.md.` + (/-nc/.test(lic) ? ' Its licence is non-commercial: say so if the work may be paid.' : '') + elsewhere(who, p);
    }
  },
  // ----- Crews (feature area, the maintainer 2026-11-06; main/crews.js): an agent proposes a crew for a big job, with its tasks; the
  // person picks the crew and starts it, fresh agent tabs check in and take tasks one by one, and the person approves each
  // result. Proposing never asks (the person decides in the crew panel); claiming and reporting are the agents' own
  // bookkeeping and are logged.
  {
    name: 'crew',
    // Hand-overs (feature area, the maintainer 2026-11-24; design notes): one task is a hand-over to another agent.
    // Tested on the test machine: a reading-heavy job handed to Codex cost Claude about a third, the result correct but plainer;
    // handing over has a fixed cost of its own, so small jobs stay with the agent.
    description: 'Hand work to other agents the person picks, each in a fresh tab. One task: a hand-over, for a big job with a lot of reading or writing that you can describe fully and check once (a free agent saves your allowance; small jobs: do them yourself). Several tasks: a crew, for a job that splits into separate parts changing different pages or files. You are told when it is done. Without tasks, reads one.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, crew: { type: 'string', description: 'A name for the crew run (the job)' },
      tasks: { type: 'array', description: 'To propose a crew: its tasks', items: { type: 'object', properties: { title: { type: 'string' }, about: { type: 'string', description: 'What to do and what counts as done' },
        waits_on: { type: 'array', items: { type: ['number', 'string'] }, description: 'Task numbers (or titles) that must be approved first' }, touches: { type: 'array', items: { type: 'string' }, description: 'Pages or files it will change' } }, required: ['title'] } } }, required: ['project', 'crew'] },
    run(a, who) {
      const p = mcpProject(a.project), C = require('./crews'), name = String(a.crew || '').trim(), tasks = Array.isArray(a.tasks) ? a.tasks.filter((x) => x && String(x.title || '').trim()) : [];
      if (!name) throw mcpAnswer('Give the crew a name, such as "Title screen".');
      tasks.forEach((x, i) => { tooLong(x.title, 120, `Task ${i + 1}'s title`); tooLong(x.about, C.LIMITS.about, `Task ${i + 1}'s about`); });
      if (!tasks.length) { const r = C.findRun(p.id, name); if (!r) throw mcpAnswer(`${p.title} has no crew called "${name}". Give tasks to propose one.`); return C.describe(C.load(p.id, r.id)); }
      if (tasks.length > C.MAX_TASKS) throw mcpAnswer(`At most ${C.MAX_TASKS} tasks; a few self-contained ones work best.`);
      if (tasks.length === 1 && String(tasks[0].about || '').trim().length < 40) throw mcpAnswer('A hand-over needs the whole job in "about": what to do, where, and what counts as done. The other agent starts fresh and knows nothing else.');
      const lead = who.pty ? { pty: who.pty, session: who.session || '', name: Terms.ptyAgent(who.pty) + ' (lead)' } : null;
      const r = C.propose(p.id, name, tasks, lead);
      if (r.count === 1) return `Proposed handing over "${name}". The person now sees a panel: they pick the agent (free ones first) and start it, or decline. Do not do the job yourself meanwhile. ` +
        (lead ? 'You will be told here when it is done, to check it once and tell them (or if they decline).' : 'You are outside the app, so you will not be told when it finishes: read it later with this tool.') + elsewhere(who, p);
      return `Proposed the crew "${name}" with ${r.count} tasks. The person now sees a crew panel: they pick which agents work on it and start it, or decline. Do not take its tasks yourself. ` +
        (lead ? 'You will be told here when every task is approved, to write the summary (or if they decline).' : 'You are outside the app, so you will not be told when it finishes: read it later with this tool.') + elsewhere(who, p);
    }
  },
  {
    name: 'task',
    description: 'For a crew member: "ready" checks in when your tab starts; then claim the task you are given, note progress, and finish it with what you made (it goes straight to Done). Only for a decision: "ask" puts a question to the person and waits, or finish with "check" if you changed the plan or could not do part of it. "release" if you stop. A claim runs out after 15 minutes without activity.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, crew: { type: 'string', description: 'The crew\'s name' },
      task: { type: 'number', description: 'Its number from the crew tool (not needed for ready)' }, action: { type: 'string', enum: ['ready', 'claim', 'note', 'ask', 'finish', 'release'] }, text: { type: 'string', description: 'For note, finish and release: a line on what you did or why; for ask: your question' },
      check: { type: 'string', description: 'For finish, only when the person must decide: what you changed from the plan or could not do' },
      made: { type: 'array', items: { type: 'string' }, description: 'For finish: the pages (by title) and files (assets/<file>) you made or changed, so the person can open them' } }, required: ['project', 'crew', 'action'] },
    async run(a, who) {
      const p = mcpProject(a.project), C = require('./crews'), action = String(a.action || ''), r = C.findRun(p.id, a.crew);
      if (!r) throw mcpAnswer(`${p.title} has no crew called "${a.crew}".`);
      if (!who.pty) throw mcpAnswer('Only agents in the app\'s tabs can work on crew tasks: the app watches the tab to know the claim is still alive.');
      // its crew name ("Codex 2"), or the lead's; the app's own tab number is shown nowhere (a regression test 2026-11-07)
      const b0 = C.load(p.id, r.id) || {}, mem = C.memberOf(b0, who.pty), isLead = b0.lead && Number(b0.lead.pty) === Number(who.pty);
      const me = mem ? mem.name : isLead ? b0.lead.name : Terms.ptyAgent(who.pty) + ' (not in the crew)', n = Number(a.task), text = String(a.text || '').trim();
      tooLong(text, action === 'ask' ? C.LIMITS.question : C.LIMITS.note, 'Your text'); tooLong(a.check, C.LIMITS.question, 'Your check');
      if (['finish', 'release', 'ask'].includes(action) && !text) throw mcpAnswer(action === 'finish' ? 'Say in text what you made or changed (the person reads it in Done).' : action === 'ask' ? 'Put your question in text, short enough to answer in one line.' : 'Say in text why you are stopping, so the next agent knows.');
      const out = await C.change(p.id, r.id, (b) => {
        if (action === 'ready') { if (!C.checkIn(b, who.pty)) throw mcpAnswer(`You are not one of the crew "${b.title}"'s tabs.`); return `Checked in with the crew "${b.title}". Wait: the app types your first task here.`; }
        const t = C.tasksOf(b)[n - 1]; if (!t) throw mcpAnswer(`The crew "${b.title}" has no task ${a.task}. Read it with the crew tool.`);
        const mine = t.status === 'doing' && t.claim && Number(t.claim.pty) === Number(who.pty);
        if (action === 'claim') { const no = C.claim(b, t, { ...who, name: me }); if (no) throw mcpAnswer(no); return `Claimed task ${n}, "${t.title}". Note progress with action "note" now and then; when done, action "finish" with what you made.` + (t.about ? ` The task: ${t.about}` : '') + (t.notes ? ` The person's notes from last time: ${t.notes}` : '') + ((t.touches || []).length ? ` Change only: ${t.touches.join(', ')}.` : ''); }
        if (!mine) throw mcpAnswer(`Task ${n} is not yours${t.claim ? ` (${t.claim.name} has it)` : ''}: claim it first.`);
        if (action === 'note') { C.note(t, me, text || 'working on it'); return 'Noted.'; }
        // approve by exception (the maintainer, 2026-11-07: approving every finished task was slow and soon unread): finished work goes
        // to Done; only a question or a finish with "check" (a changed plan, a part not done) waits in Needs you
        if (action === 'finish') {
          const check = String(a.check || '').trim();
          C.note(t, me, 'finished: ' + text); t.made = crewMade(p, Array.isArray(a.made) && a.made.length ? a.made : (t.touches || [])); t.claim = null; t.question = '';
          if (check) { t.status = 'you'; t.flag = check; C.news(p.id, r.id, `${me} finished "${t.title}" but needs you: ${check}`); return `Task ${n} is with the person, for: ${check}. Wait here: the app types your next task when there is one.`; }
          t.status = 'done'; t.flag = ''; return `Task ${n} is done. Wait here: the app types your next task when there is one.`;
        }
        if (action === 'ask') { t.status = 'you'; t.question = text; C.note(t, me, 'asked: ' + text); C.news(p.id, r.id, `${me} asks about "${t.title}": ${text}`); return 'Your question is with the person. Wait here: their answer is typed into this tab, and the task stays yours.'; }
        if (action === 'release') { C.note(t, me, 'stopped: ' + text); C.free(t, `${me} stopped: ${text}`); return `Released task ${n}; it is back in To do.`; }
        throw mcpAnswer('action must be ready, claim, note, ask, finish or release.');
      }, (f, body) => Mcp.agentWrite(f, body, me, who));
      return out + elsewhere(who, p);
    }
  },
  // ----- What a file is (feature area, the maintainer 2026-11-06; main/file-info.js): an agent could not check a video or a sound
  // (a regression test, 2026-10-23). One answer: the file's details, whether the app plays it, and its links (step 5).
  {
    name: 'file_info',
    description: 'Details of a file in a project\'s assets: size; pictures: width and height; video and sound: length, codecs, whether it has anything to hear, whether the app plays it; 3D models: meshes, vertices, textures, animations; .blend: the Blender version and its preview picture. Also its notes, "made from", version groups and where it is used.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, file: { type: 'string', description: 'The file name in assets' } }, required: ['project', 'file'] },
    async run(a) {
      const p = mcpProject(a.project), FI = require('./file-info'), name = String(a.file || '').replace(/^assets[\\/]/i, '').replace(/\\/g, '/').trim();
      const r = name ? await FI.info(p.id, name, true) : null;
      if (!r) throw mcpAnswer(`There is no file called "${a.file}" in the assets folder of ${p.title} (${mcpRel(assetsDir(p.id))}/).`);
      const f = path.join(assetsDir(p.id), ...name.split('/')), notesFile = f + '.md', notes = fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8') : '';
      const out = [`assets/${name} in ${p.title}: ${FI.sizeText(r.size)}, changed ${mcpWhen(r.mtime)}.`, ...r.facts.map(([k, v]) => `${k}: ${v}`)];
      const from = require('../src/06d-versions.js').madeFrom(notes); if (from) out.push(`Made from: ${from.text}${from.kind === 'item' ? ' (in assets)' : from.kind === 'path' ? ' (elsewhere on the PC)' : ''}`);
      try { for (const g of require('./versions').groups(p.id)) { const i = g.list.findIndex((v) => v.file === name); if (i >= 0) out.push(`Part of: the version group "${g.name}" (V${i + 1} of ${g.list.length}${g.pick === i + 1 ? ', the pick' : ''})`); } } catch { /* a group file that cannot be read */ }
      const used = usedBy(p, name); out.push(`Used by: ${used.length ? used.join(', ') : 'nothing yet'}`);
      if (notes) out.push(`Notes: assets/${name}.md`);
      const thumb = r.kind === 'blend' ? await FI.blendPreview(f).catch(() => null) : null;
      if (thumb) out.push('Its preview picture (as Blender saved it) is below.');
      return thumb ? { content: [{ type: 'text', text: out.join('\n') }, { type: 'image', data: thumb.toString('base64'), mimeType: 'image/png' }] } : out.join('\n');
    }
  },
  // ----- Version groups (feature area, the maintainer 2026-11-06): tries at one thing side by side, one marked as the pick. The group
  // is a plain file in assets (main/versions.js); this tool reads it, or adds a version and sets the pick, following the trust level.
  {
    name: 'versions',
    description: 'Read or change a version group: tries at one thing kept side by side (any files in assets), in order, one marked as the pick. Give add (a file) to add a version, pick (a number) to choose one; neither just reads it. A page shows a group with ":::versions <name>" and ":::"; a board with add_card kind "versions".',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, group: { type: 'string', description: 'The group\'s name (a new name makes a new group)' },
      add: { type: 'string', description: 'A file in assets to add as the next version' }, note: { type: 'string', description: 'One line about the added version' }, pick: { type: 'number', description: 'The version to mark as the pick' } }, required: ['project', 'group'] },
    async run(a, who) {
      const p = mcpProject(a.project), Ver = require('./versions'), name = String(a.group || '').trim();
      if (!name) throw mcpAnswer('Give the group a name, such as "Dragon concept".');
      let g = Ver.findGroup(p.id, name);
      const show = (x) => `Version group "${x.name}" in ${p.title} (file: ${mcpRel(Ver.groupFile(p.id, x.id))}), ${x.list.length} version${x.list.length === 1 ? '' : 's'}:\n` +
        x.list.map((v, i) => `V${i + 1}${x.pick === i + 1 ? ' (the pick)' : ''}: assets/${v.file}${v.note ? ' - ' + v.note : ''}${v.missing ? ' (missing file)' : ''}`).join('\n');
      if (!a.add && a.pick == null) { if (!g) throw mcpAnswer(`${p.title} has no version group called "${name}". Groups: ${Ver.groups(p.id).map((x) => x.name).join(', ') || 'none yet'}. Give add to make one.`); return show(g); }
      const file = a.add ? path.basename(String(a.add).replace(/^assets[\\/]/i, '')) : '';
      if (file && !fs.existsSync(path.join(assetsDir(p.id), file))) throw mcpAnswer(`There is no file called "${a.add}" in the assets folder of ${p.title} (${mcpRel(assetsDir(p.id))}/). Put it there first.`);
      if (file && g && g.list.some((v) => v.file.toLowerCase() === file.toLowerCase())) throw mcpAnswer(`"${file}" is already V${g.list.findIndex((v) => v.file.toLowerCase() === file.toLowerCase()) + 1} of "${g.name}".`);
      const count = (g ? g.list.length : 0) + (file ? 1 : 0), pick = a.pick == null ? null : Number(a.pick);
      if (pick !== null && !(Number.isInteger(pick) && pick >= 1 && pick <= count)) throw mcpAnswer(`pick must be a version number from 1 to ${count}.`);
      if (!g && !file) throw mcpAnswer(`There is no version group called "${name}" yet. Give add (a file) to make it.`);
      if (count > Ver.MAX_VERSIONS) throw mcpAnswer(`A group holds at most ${Ver.MAX_VERSIONS} versions.`);
      const what = `the version group "${g ? g.name : name}"`, did = [file ? `add assets/${file} as V${count}` : '', pick !== null ? `make V${pick} the pick` : ''].filter(Boolean).join(' and ');
      const by = await Mcp.mcpAllow(who, { action: 'versions', project: p.title, what, show: did.charAt(0).toUpperCase() + did.slice(1) + '.' });
      g = Ver.findGroup(p.id, name);   // read again: it may have changed while waiting
      let out;
      if (!g) out = Ver.make(p.id, name, [{ file, note: a.note }]);
      else {
        const list = g.list.concat(file && !g.list.some((v) => v.file.toLowerCase() === file.toLowerCase()) ? [{ file, note: String(a.note || '') }] : []);
        out = Ver.save(p.id, g.id, { ...g, list, pick: pick !== null ? pick : g.pick });
      }
      if (pick !== null && !g) out = Ver.save(p.id, out.id, { ...out, pick });
      Mcp.agentWrote.set(path.resolve(Ver.groupFile(p.id, out.id)), { who: by, key: who.session || '', t: Date.now(), v: Mcp.pageVersion(fs.readFileSync(Ver.groupFile(p.id, out.id), 'utf8')) });
      return `Done: ${did}.\n` + show({ ...out, list: out.list.map((v) => ({ ...v, missing: !fs.existsSync(path.join(assetsDir(p.id), v.file)) })) }) + elsewhere(who, p);
    }
  },
  // ----- History (feature area, the maintainer 2026-11-06): every version is kept, whoever made it (main/history.js). Agents may read
  // it and bring a version back, following the trust level like every other change.
  {
    name: 'history',
    description: 'List the kept versions of a page, board or file, newest first: who changed it, when and how much. restore_version brings one back.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, kind: { type: 'string', enum: ['page', 'board', 'file'] },
      name: { type: 'string', description: 'Page or board title, or the file name in assets' } }, required: ['project', 'kind', 'name'] },
    run(a, who) {
      const { p, kind, id, label } = historyThing(a), list = History.listOf(p.id, kind, id);
      if (!list.length) return `${cap(label)} has no versions kept yet.`;
      const lines = list.slice(0, HISTORY_MAX).map((v) => `#${v.n} · ${History.whenText(v.t)} · ${historyWho(v, who)}${historySum(kind, v)}${v.note ? ' · ' + v.note : ''}`);
      return `Versions of ${label} in ${p.title}, newest first (#${list[0].n} is the one there now):\n` + lines.join('\n') + (list.length > HISTORY_MAX ? `\n…and ${list.length - HISTORY_MAX} older.` : '') +
        '\nTo undo a change, bring back the version just before it with restore_version.';
    }
  },
  {
    name: 'restore_version',
    description: 'Bring back an earlier version of a page, board or file (its number from history). It becomes the newest version, so it can be undone too.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Project title or folder name' }, kind: { type: 'string', enum: ['page', 'board', 'file'] },
      name: { type: 'string', description: 'Page or board title, or the file name in assets' }, number: { type: 'number', description: 'The version\'s number from history' } }, required: ['project', 'kind', 'name', 'number'] },
    async run(a, who) {
      const { p, kind, id, label } = historyThing(a), list = History.versions(p.id, kind, id), n = Number(a.number), v = list.find((x) => x.n === n);
      if (!v) throw mcpAnswer(`${cap(label)} has no version #${a.number}. Use history to see the numbers.`);
      if (v.gone || v.big) throw mcpAnswer(v.gone ? `Version #${n} is the moment it was deleted, so there is nothing to bring back from it.` : `Version #${n} was not kept (files over 50 MB are not).`);
      const cur = list[list.length - 1], text = kind === 'asset' ? null : (History.showVersion(p.id, kind, id, n) || {}).text;
      const later = list.filter((x) => x.n > n && x.name !== 'You' && x.pty !== who.pty).map((x) => x.name), others = [...new Set(later)];
      const by = await Mcp.mcpAllow(who, kind === 'page' || kind === 'html'
        ? { action: 'write_page', project: p.title, title: label.replace(/^the (HTML )?page "|"$/g, ''), oldText: cur && !cur.gone ? (History.showVersion(p.id, kind, id, cur.n) || {}).text : null, newText: text }
        : { action: 'restore_version', project: p.title, what: `${label}: version #${n} from ${History.whenText(v.t)}`, show: historySum(kind, v).replace(/^ · /, '') });
      const f = History.fileOf(p.id, kind, id);
      return Mcp.oneAtATime(f, async () => {
        const r = History.restore(p.id, kind, id, n, { by: 'agent', name: Terms.ptyAgent(who.pty) || String(by).split(',')[0], label: by, pty: who.pty, session: who.session || '' });
        if (r.same) return `${cap(label)} is already the same as version #${n}, so nothing was changed.`;
        if (text !== null) Mcp.agentWrote.set(require('path').resolve(f), { who: by, key: who.session || '', t: Date.now(), v: Mcp.pageVersion(text) });
        return `Brought back version #${n} of ${label} in ${p.title}; it is now version #${r.v.n}.` + (kind === 'page' || kind === 'html' ? ` Its version for write_page is ${Mcp.pageVersion(text)}.` : '') +
          (others.length ? ` Note: ${others.join(' and ')} changed it after version #${n}; those changes are gone from it now (still in its history). Tell the person.` : '') + elsewhere(who, p);
      });
    }
  },
  // ----- Delete (feature area, the maintainer 2026-10-23): follows the trust level like every other change; nothing is lost, because
  // it waits 30 days in Recently deleted (main/deleted.js). Never projects, linked folders or Agent files.
  {
    name: 'delete',
    description: 'Delete a page, board, card or file from a project. It waits 30 days in Recently deleted, where the person can restore it. A page needs the version read_page gave you; a card is its board plus its number from read_board.',
    inputSchema: { type: 'object', properties: {
      project: { type: 'string', description: 'Project title or folder name' }, kind: { type: 'string', enum: ['page', 'board', 'card', 'file'] },
      name: { type: 'string', description: 'Page or board title, or the file name in assets' }, board: { type: 'string', description: 'For a card: its board' },
      card: { type: 'number', description: 'For a card: its number from read_board' }, version: { type: 'string', description: 'For a page: the version from read_page' },
      even_if_used: { type: 'boolean', description: 'For a file still used by a card, page or the cover: delete it anyway' }
    }, required: ['project', 'kind'] },
    async run(a, who) {
      const p = mcpProject(a.project), kind = String(a.kind || ''), person = String((readJson(S.settingsFile, {}) || {}).userName || '').trim() || 'the person using the app';
      const done = (what, by) => { Mcp.agentDeleted(who, by); return `Deleted ${what} from ${p.title}. It waits 30 days in Recently deleted, where ${person} can restore it.` + elsewhere(who, p); };
      const byRec = (by) => ({ label: by, session: (who && who.session) || null });
      if (kind === 'page') {
        const pg = pickPage(p, a.name), f = fileOfPage(p.id, pg), text = fs.readFileSync(f, 'utf8');
        const stale = (now) => Mcp.pageVersion(now) !== String(a.version || '').trim();
        if (stale(text)) throw mcpAnswer(a.version ? `"${pg.title}" has changed since you read it (${Mcp.changedBy(f)}), so it was not deleted. Read it again with read_page first.`
          : `To delete "${pg.title}", read it with read_page first and pass its version, so you delete what you saw.`);
        const by = await Mcp.mcpAllow(who, { action: 'delete', project: p.title, what: `the ${pg.html ? 'HTML page' : 'page'} "${pg.title}"`, show: text.split('\n').slice(0, 40).join('\n') });
        return Mcp.oneAtATime(f, async () => {
          if (!fs.existsSync(f) || stale(fs.readFileSync(f, 'utf8'))) throw mcpAnswer(`"${pg.title}" changed while you were waiting for permission (${Mcp.changedBy(f)}), so it was not deleted. Read it again with read_page.`);
          if (Deleted.hold([{ pid: p.id, kind: pg.html ? 'html' : 'page', id: pg.id, label: pg.title }], byRec(by)).failed.length) throw mcpAnswer(`"${pg.title}" could not be moved (perhaps it is open in another program), so it was not deleted.`);
          return done(`the page "${pg.title}"`, by);
        });
      }
      if (kind === 'board') {
        const b = mcpPick(mcpBoards(p), a.name, 'board', p.title), n = ((readJson(boardFile(p.id, b.id), {}) || {}).items || []).length;
        const by = await Mcp.mcpAllow(who, { action: 'delete', project: p.title, what: `the board "${b.title}"`, show: `${n} card${n === 1 ? '' : 's'} (their files stay in assets)` });
        if (Deleted.hold([{ pid: p.id, kind: 'board', id: b.id, label: b.title }], byRec(by)).failed.length) throw mcpAnswer(`The board "${b.title}" could not be moved, so it was not deleted.`);
        return done(`the board "${b.title}" (its ${n} card${n === 1 ? '' : 's'} with it; their files stay in assets)`, by);
      }
      if (kind === 'card') {
        const b = mcpPick(mcpBoards(p), a.board, 'board', p.title), f = boardFile(p.id, b.id), board = readJson(f, null);
        if (!board) throw mcpAnswer(`The board "${b.title}" could not be read, so nothing was deleted.`);
        const shown = boardOrder(board.items || [], board), n = Number(a.card), it = Number.isInteger(n) ? shown[n - 1] : null;
        if (!it) throw mcpAnswer(`"${b.title}" has ${shown.length} card${shown.length === 1 ? '' : 's'}: give the card's number from read_board (1 to ${shown.length}).`);
        const label = cardLabel(it);
        const by = await Mcp.mcpAllow(who, { action: 'delete', project: p.title, what: `card ${n} on the board "${b.title}"`, show: label + (it.file ? `\n(its file assets/${it.file} stays)` : '') });
        const now = readJson(f, null), index = now ? (now.items || []).findIndex((x) => x.id === it.id) : -1;   // read again: it may have changed while waiting
        if (index < 0) throw mcpAnswer(`That card is not on "${b.title}" any more (${Mcp.changedBy(f)}), so nothing was deleted.`);
        const [card] = now.items.splice(index, 1);
        History.keepCurrent(f);
        const also = Mcp.agentWrite(f, JSON.stringify(now, null, 2), by, who);
        Deleted.hold([{ pid: p.id, kind: 'card', bid: b.id, card, index, label }], byRec(by));
        return done(`card ${n} ("${label}") on "${b.title}"`, by) + also;
      }
      if (kind === 'file') {
        const name = path.basename(String(a.name || '').replace(/^assets[\\/]/i, ''));
        if (!name || !fs.existsSync(path.join(assetsDir(p.id), name))) throw mcpAnswer(`There is no file called "${a.name}" in the assets folder of ${p.title} (${mcpRel(assetsDir(p.id))}/).`);
        const used = usedBy(p, name);
        if (used.length && !a.even_if_used) throw mcpAnswer(`"${name}" is still used by ${used.join(', ')}, so it was not deleted (they would show "Missing file"). Delete those cards first, or pass even_if_used if that is really what the person wants.`);
        const by = await Mcp.mcpAllow(who, { action: 'delete', project: p.title, what: `the file "${name}"`, show: 'assets/' + name + (used.length ? `\nStill used by ${used.join(', ')}: they will show "Missing file".` : '') });
        if (Deleted.hold([{ pid: p.id, kind: 'asset', id: name, label: name }], byRec(by)).failed.length) throw mcpAnswer(`"${name}" could not be moved (perhaps it is open in another program), so it was not deleted.`);
        return done(`the file "${name}" (with its notes, if it had any)`, by);
      }
      throw mcpAnswer('kind must be page, board, card or file. Whole projects are deleted only by the person, in the app.');
    }
  }
];
// History helpers: the thing an agent names (a page of either kind, a board, a file in assets), and one version in a line
const HISTORY_MAX = 30;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function historyThing(a) {
  const p = mcpProject(a.project), kind = String(a.kind || '');
  if (kind === 'page') { const pg = pickPage(p, a.name); return { p, kind: pg.html ? 'html' : 'page', id: pg.id, label: `the ${pg.html ? 'HTML page' : 'page'} "${pg.title}"` }; }
  if (kind === 'board') { const b = mcpPick(mcpBoards(p), a.name, 'board', p.title); return { p, kind: 'board', id: b.id, label: `the board "${b.title}"` }; }
  if (kind === 'file') {
    const name = path.basename(String(a.name || '').replace(/^assets[\\/]/i, ''));
    if (!name || (!fs.existsSync(path.join(assetsDir(p.id), name)) && !History.versions(p.id, 'asset', name).length)) throw mcpAnswer(`There is no file called "${a.name}" in the assets folder of ${p.title} (${mcpRel(assetsDir(p.id))}/).`);
    return { p, kind: 'asset', id: name, label: `the file "${name}"` };
  }
  throw mcpAnswer('kind must be page, board or file.');
}
// What a crew task made, as links the person can open from Needs you (a regression test 2026-11-07: what was made was buried in
// the task's text): pages by title, files in assets; anything else (a pattern such as assets/maple-img-*) stays plain text.
function crewMade(p, list) {
  return list.slice(0, 8).map((x) => String(x || '').trim()).filter(Boolean).map((x) => {
    const name = x.replace(/\\/g, '/').replace(/^assets\//i, '');
    if (!/[*?]/.test(name) && !name.includes('..') && fs.existsSync(path.join(assetsDir(p.id), name)) && fs.statSync(path.join(assetsDir(p.id), name)).isFile()) return { kind: 'file', file: name, label: 'assets/' + name };
    try { const pg = pickPage(p, x.replace(/^pages[\\/]/i, '').replace(/\.(md|html?)$/i, '')); return { kind: pg.html ? 'html' : 'page', id: pg.id, label: pg.title }; } catch { /* not a page */ }
    return { kind: 'text', label: x.slice(0, 120) };
  });
}
const historyWho = (v, who) => (v.by === 'agent' ? v.name + (who && who.pty && v.pty === who.pty && v.launch === History.LAUNCH ? ' (you, in this session)' : '') : v.by === 'outside' ? 'outside the app (who is unknown)' : v.by === 'first' ? 'already there when history started' : v.name);
function historySum(kind, v) {
  const s = v.sum || {};
  if (v.gone) return ' · deleted';
  if (v.big) return ' · changed (over 50 MB, not kept)';
  if (kind === 'board') { const bits = [['added', 'added'], ['removed', 'removed'], ['edited', 'edited']].filter(([k]) => s[k]).map(([k, w]) => `${s[k]} card${s[k] === 1 ? '' : 's'} ${w}`); if (s.order) bits.push('order changed'); return bits.length ? ' · ' + bits.join(', ') : ''; }
  if (kind === 'asset') return v.size ? ` · ${(v.size / 1048576).toFixed(1)} MB` : '';
  return s.add || s.rem ? ` · +${s.add || 0} −${s.rem || 0} lines` : '';
}
// What a card is called in Recently deleted and in the Ask pop-up: the start of a note, a link's title, or a file's name.
// Crew text that is too long is refused with its length, never cut mid-sentence (a regression test 2026-11-07: a finish note was
// cut off in the crew record, and nobody could tell)
function tooLong(v, n, what) { const s = String(v || '').trim(); if (s.length > n) throw mcpAnswer(`${what} is ${s.length} characters: keep it under ${n}, and put detail in a page.`); }
const cardLabel = (it) => (it.type === 'note' ? String(it.text || 'A note').split('\n')[0].slice(0, 60) : it.type === 'link' ? String(it.title || it.url || 'A link').slice(0, 60) : it.file ? path.basename(it.file) : 'A card');
// Where a file in assets is still used: cards on boards, pages that show it, the project cover.
function usedBy(p, name) {
  const enc = encodeURIComponent(name), out = [];
  for (const b of mcpBoards(p)) if (((readJson(boardFile(p.id, b.id), {}) || {}).items || []).some((it) => it.file && (it.file === name || it.file.split('/')[0] === name))) out.push(`a card on the board "${b.title}"`);
  for (const pg of allPages(p.id)) { let t = ''; try { t = fs.readFileSync(fileOfPage(p.id, pg), 'utf8'); } catch { /* unreadable */ } if (t.includes(name) || t.includes(enc)) out.push(`the page "${pg.title}"`); }
  try { for (const g of require('./versions').groups(p.id)) { const i = g.list.findIndex((v) => v.file === name); if (i >= 0) out.push(`V${i + 1} of the version group "${g.name}"`); } } catch { /* a group file that cannot be read: the rest still answers */ }
  if ((readJson(path.join(pdir(p.id), 'project.json'), {}) || {}).cover === name) out.push('the project cover');
  return out;
}
// Pages of both kinds (HTML pages: main/html-pages.js). A name ending in .html means the HTML page of that name.
// an HTML page's preview address (main/html-pages.js), for a browser tool such as Playwright MCP
// the browser address changes every run, so a link from another page uses the dwh: one (a regression test 2026-11-07: a crew linked with the browser one)
const browserLine = async (pid, file) => { const H = require('./html-pages'), u = await H.previewUrl(pid, path.basename(file)); return (u ? ` To open it in a browser tool (such as Playwright), use ${u} : it shows the page as the person sees it, with the theme, on this PC only and while the app is open (such tools refuse file:// addresses). Never use that address as a link: it changes every time the app starts.` : '') + ` To link to it from another HTML page, use href="${H.pageLink(pid, path.basename(file))}" (it opens in the app).`; };
const allPages = (pid) => [...listPages(pid), ...listHtmlPages(pid)];
// "Name (HTML)" as list_projects shows it, or "name.html", means the HTML page (a regression test: Codex copied the " (HTML)" too)
const pickPage = (p, q) => { const s = String(q || '').trim(), m = /^(.*?)(\s*\(html\)|\.html?)$/i.exec(s); return m ? mcpPick(listHtmlPages(p.id), m[1].trim(), 'HTML page', p.title) : mcpPick(allPages(p.id), s, 'page', p.title); };
const fileOfPage = (pid, pg) => (pg.html ? htmlFile(pid, pg.id) : pageFile(pid, pg.id));
// ----- page comments (main/comments.js) -----
const commentWho = (who) => { const pr = who.pty && Terms.ptys.get(who.pty); return { kind: 'agent', name: pr ? pr.agentName : 'An agent outside the app', agent: pr ? pr.agentId || '' : '', pty: who.pty || 0 }; };
const commentBy = (b, who) => (b.kind === 'person' ? personName('The person') : b.name + (who && who.pty && b.pty === who.pty ? ' (you)' : ''));
// The end of read_page's answer: the cheapest place to tell an agent there are comments (the context ladder)
function commentsLine(p, pg) {
  let open = []; try { open = require('./comments').load(p.id, pg.html ? 'html' : 'page', pg.id).threads.filter((t) => t.open); } catch { return ''; }
  if (!open.length) return '';
  const people = [...new Set(open.map((t) => commentBy(t.msgs[0].by)))];
  return `\n${open.length} open comment${open.length === 1 ? '' : 's'} (from ${people.join(', ')}). Read them with comments (page: "${pg.title}"); reply, or complete each once it is done.`;
}
// what a comment is on, for agents: the words, "the picture assets/cake.png", or "the table starting "…"" (look at those
// two with page_picture)
const commentOn = (t) => { const q = t.quote.length > 120 ? t.quote.slice(0, 117) + '…' : t.quote; return t.on === 'page' ? 'the page as a whole' : t.on === 'file' ? `the ${t.label} assets/${t.file}` : t.on === 'part' ? `the ${t.label} starting "${q.slice(0, 60)}${q.length > 60 ? '…' : ''}" (as a whole; page_picture shows it)` : `"${q}"`; };
// A file the page shows, for a comment on it: named in the page's source, by its file name
function filePlace(source, file, p, pg) {
  const name = path.basename(String(file).replace(/\\/g, '/').replace(/^assets\//i, ''));
  if (!name || !(source.includes(name) || source.includes(encodeURIComponent(name)))) throw mcpAnswer(`"${pg.title}" does not show a file called "${name}". Give the file name as the page uses it (assets/<file>), or use quote for words.`);
  const label = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(name) ? 'picture' : /\.(mp4|webm|mov|mkv)$/i.test(name) ? 'video' : /\.(mp3|wav|ogg|oga|opus|flac|m4a)$/i.test(name) ? 'sound' : /\.(glb|gltf)$/i.test(name) ? '3D model' : 'file';
  return { on: 'file', file: name, nth: 0, label, quote: name, prefix: '', suffix: '' };
}
// When a comment last asked for something: the person's newest word on it (an agent's reply asks nothing), else when it was made
const commentAsked = (t) => Math.max(t.at, ...t.msgs.filter((m) => m.by.kind === 'person').map((m) => m.at));
// The page or any file in its project's assets changed since then (a comment on the music is done by changing the music)
function changedSince(p, pg, t) {
  const newer = (f) => { try { return fs.statSync(f).mtimeMs > t; } catch { return false; } };
  if (newer(fileOfPage(p.id, pg))) return true;
  let names = []; try { names = fs.readdirSync(assetsDir(p.id), { recursive: true }); } catch { return false; }
  return names.some((n) => newer(path.join(assetsDir(p.id), String(n))));
}
function commentsList(p, pg, data, who) {
  const open = data.threads.filter((t) => t.open), done = data.threads.length - open.length;
  if (!data.threads.length) return `"${pg.title}" in ${p.title} has no comments.`;
  const show = (t) => `#${t.n} (${t.open ? 'open' : 'completed by ' + commentBy(t.resolved ? t.resolved.by : { kind: 'person' }, who)}) on ${commentOn(t)}:\n` +
    t.msgs.map((m) => `  ${commentBy(m.by, who)}, ${mcpWhen(m.at)}: ${m.text.replace(/\n/g, '\n    ')}`).join('\n');
  return `Comments on "${pg.title}" in ${p.title}: ${open.length} open${done ? `, ${done} completed (not shown)` : ''}.\n` + (open.length ? open.map(show).join('\n\n') : 'None open.');
}
// The words a new comment is on, checked against the page as people see it (markdown marks and HTML tags left out), with
// a little before and after so the screen finds the same place (src/12f-comment-anchor.js)
function quotePlace(source, html, quote) {
  const K = require('../src/12f-comment-anchor.js').commentAnchorKit();
  const shown = html ? String(source).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&') : String(source);
  const text = K.loose(shown), q = K.loose(quote);
  if (!q) throw mcpAnswer('Give quote: the exact words the comment is about, copied from the page.');
  const n = text.split(q).length - 1;
  if (!n) throw mcpAnswer('Those words are not in the page. Copy a short passage exactly as it is (read_page shows it).');
  if (n > 1) throw mcpAnswer(`Those words appear ${n} times in the page. Include a few more words so they are found only once.`);
  const i = text.indexOf(q);
  return { quote: q, prefix: text.slice(Math.max(0, i - 32), i), suffix: text.slice(i + q.length, i + q.length + 32) };
}
const refuseHtmlOff = () => { if ((readJson(S.settingsFile, {}) || {}).htmlPages === false) throw mcpAnswer('HTML pages are switched off in this workspace (Settings > Pages), so write a markdown page instead.'); };
// The project the asking agent's tab is on (the maintainer, 2026-10-21: a Codex tab on Test Doughnuts worked in another project that
// had a page of a similar name, never having read its session file). The session file is the agent's own word: a label,
// not proof, which is all this needs.
function tabProject(who) {
  const f = String((who && who.session) || ''); if (!/session-\d+\.txt$/i.test(f)) return '';
  try { const m = /^Project:[ \t]*(.+?)[ \t]*$/m.exec(fs.readFileSync(f, 'utf8').split('\n')[0]); return m && m[1].toLowerCase() !== 'none' ? m[1] : ''; } catch { return ''; }
}
const elsewhere = (who, p) => { const tab = tabProject(who); return tab && tab.toLowerCase() !== String(p.title).toLowerCase() ? ` Note: your tab is on the project "${tab}", but this was in "${p.title}". If that was not what the person meant, tell them.` : ''; };
const mcpWhen = (t) => (t ? new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'unknown');
const mcpFind = (list, q) => { const s = String(q || '').trim().toLowerCase().replace(/\.(md|json)$/, ''); return list.find((x) => x.id.toLowerCase() === s) || list.find((x) => String(x.title).toLowerCase() === s) || null; };
// image: every picture type the app's own "add picture" takes (main/files.js). .svg, .bmp and .avif were missing until
// a regression test) fitted no kind at all. A card shows a picture as a picture, so code inside an SVG never runs.
const CARD_FILES = { image: /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i, model: /\.(glb|gltf)$/i, file: /^(?!.*\.(png|jpe?g|gif|webp|bmp|svg|avif|glb|gltf)$).+\.[a-z0-9]{1,8}$/i };   // file: anything else with a file ending

Object.assign(module.exports, { MCP_TOOLS });
