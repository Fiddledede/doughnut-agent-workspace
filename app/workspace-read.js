// Reading the workspace: one shared set of helpers for the app (main/) and for plugin helpers (plugin-host.js), so a
// plugin finds projects, boards and pages exactly as the app does. Read-only on purpose: nothing here writes a file.
// makeReader(getRoot) takes a function giving the current workspace folder, since the workspace can be moved or switched.
// answer(msg): an expected "no" (a name that does not exist) that goes back to an agent as it is, without being logged.
'use strict';
const fs = require('fs');
const path = require('path');

const PF = 'Project files', AF = 'Agent files';
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// A name from outside may only ever be a plain file or folder name: never '..', never a path.
const safe = (s) => { const b = path.basename(String(s == null ? '' : s)); if (!b || b === '.' || b === '..') throw new Error('Invalid name'); return b; };
const answer = (msg) => Object.assign(new Error(msg), { plain: true });
const pageTitle = (text, id) => { const t = String(text).match(/^#[ \t]+(.+)$/m); return t ? t[1].trim() : id; };
const pageId = (id) => safe(id).replace(/\.md$/i, '');
const htmlTitle = (text, id) => { const m = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(text) || /<h1[^>]*>([^<]{1,200})<\/h1>/i.exec(text); return m ? m[1].trim() : id; };

function makeReader(getRoot) {
  const root = () => getRoot();
  const projectsDir = () => path.join(root(), PF);
  const agentDir = () => path.join(root(), AF);
  const pdir = (id) => path.join(projectsDir(), safe(id));
  function projectList() {   // every folder in "Project files" with a project.json
    let ents = []; try { ents = fs.readdirSync(projectsDir(), { withFileTypes: true }); } catch { /* none yet */ }
    return ents.filter((e) => e.isDirectory() && fs.existsSync(path.join(projectsDir(), e.name, 'project.json'))).map((e) => ({ name: e.name, dir: path.join(projectsDir(), e.name) }));
  }
  const boardsDir = (pid) => path.join(pdir(pid), 'boards');
  const boardFile = (pid, bid) => path.join(boardsDir(pid), safe(bid) + '.json');
  const assetsDir = (pid) => path.join(pdir(pid), 'assets');
  const pagesDir = (pid) => path.join(pdir(pid), 'pages');
  const pageFile = (pid, id) => path.join(pagesDir(pid), pageId(id) + '.md');
  function listPages(pid) {
    const dir = pagesDir(pid); if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const f of fs.readdirSync(dir)) {
      if (!/\.md$/i.test(f)) continue;
      const fp = path.join(dir, f); const id = f.replace(/\.md$/i, '');
      let text = ''; try { text = fs.readFileSync(fp, 'utf8'); } catch { continue; }
      out.push({ id, title: pageTitle(text, id), mtime: fs.statSync(fp).mtimeMs });
    }
    return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  }
  // HTML pages (to-do 9, stage 3): ".html" files in the same pages folder, titled from their <title>
  const htmlFile = (pid, id) => path.join(pagesDir(pid), safe(String(id).replace(/\.html?$/i, '')) + '.html');
  function listHtmlPages(pid) {
    const dir = pagesDir(pid); if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const f of fs.readdirSync(dir)) {
      if (!/\.html$/i.test(f)) continue;
      const fp = path.join(dir, f), id = f.replace(/\.html$/i, '');
      let head = ''; try { const fd = fs.openSync(fp, 'r'), b = Buffer.alloc(16384); const n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); head = b.subarray(0, n).toString('utf8'); } catch { continue; }
      out.push({ id, title: htmlTitle(head, id), mtime: fs.statSync(fp).mtimeMs, html: true });
    }
    return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  }
  // For agents: projects with their titles, picking by title or folder name, and a near miss lists the real names.
  const projects = () => projectList().map((e) => ({ id: e.name, dir: e.dir, title: (readJson(path.join(e.dir, 'project.json'), {}) || {}).title || e.name }));
  function pick(list, q, kind, where) {
    const s = String(q || '').trim().toLowerCase().replace(/\.(md|json)$/, '');
    const hit = list.find((x) => x.id.toLowerCase() === s) || list.find((x) => String(x.title).toLowerCase() === s);
    if (hit) return hit;
    throw answer(`There is no ${kind} called "${q}"${where ? ' in ' + where : ''}. ` + (list.length ? `The ${kind}s are: ${list.map((x) => x.title).join(', ')}.` : `It has no ${kind}s yet.`));
  }
  const project = (q) => pick(projects(), q, 'project');
  const boards = (p) => { const bd = path.join(p.dir, 'boards'), out = []; try { for (const f of fs.readdirSync(bd)) if (f.endsWith('.json')) out.push({ id: f.slice(0, -5), title: readJson(path.join(bd, f), {}).title || f.slice(0, -5) }); } catch { /* no boards */ } return out; };
  const board = (p, bid) => readJson(boardFile(p.id, bid), {}) || {};
  const pageText = (p, id) => { try { return fs.readFileSync(pageFile(p.id, id), 'utf8'); } catch { return null; } };
  const htmlText = (p, id) => { try { return fs.readFileSync(htmlFile(p.id, id), 'utf8'); } catch { return null; } };
  const assets = (p) => { try { return fs.readdirSync(assetsDir(p.id)); } catch { return []; } };
  const rel = (f) => path.relative(agentDir(), f).replace(/\\/g, '/');   // paths as agents see them: they start in Agent files
  // Words inside things (feature area): one search for Jump to and the agents' find, so they always agree.
  // Looks in cards, pages, HTML pages (their words, not their tags), the notes beside files (descriptions, transcripts) and
  // file names. phrase: the text as one piece (find); otherwise every word, in any order (Jump to). A hit:
  // { pid, ptitle, kind: card | page | html | notes | file, id (board, page or file), title, card, line, text }.
  function searchWords(q, { project: only, phrase = false, limit = 200 } = {}) {
    const s = String(q || '').trim().toLowerCase(), words = phrase ? [s] : s.split(/\s+/).filter(Boolean);
    if (!words.length || s.length < 2) return [];
    const has = (v) => { if (v == null) return false; const t = String(v).toLowerCase(); return words.every((w) => t.includes(w)); };
    const out = [], full = () => out.length >= limit;
    const lines = (text, push) => { String(text).split('\n').forEach((l, i) => { if (!full() && has(l)) push(i + 1, l); }); };
    for (const p of only ? [only] : projects()) {
      const base = { pid: p.id, ptitle: p.title };
      for (const b of boards(p)) for (const it of board(p, b.id).items || []) {
        if (full()) break;
        if (has([it.text, it.title, it.url, it.file, ...(it.tags || [])].filter(Boolean).join(' '))) out.push({ ...base, kind: 'card', id: b.id, title: b.title, card: it.id, type: it.type, file: it.file || '', text: it.text || it.title || it.url || it.file || '' });
      }
      for (const pg of listPages(p.id)) { const t = pageText(p, pg.id); if (t == null) continue; let n = 0; lines(t, (line, text) => { n++; out.push({ ...base, kind: 'page', id: pg.id, title: pg.title, line, text }); }); if (!n && has(pg.title) && !full()) out.push({ ...base, kind: 'page', id: pg.id, title: pg.title, line: 0, text: pg.title }); }
      for (const pg of listHtmlPages(p.id)) {
        const html = htmlText(p, pg.id); if (html == null) continue;
        const words2 = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        let n = 0; lines(words2.split('\n').map((l) => l.trim()).filter(Boolean).join('\n'), (line, text) => { n++; out.push({ ...base, kind: 'html', id: pg.id, title: pg.title, line, text }); });
        if (!n && has(pg.title) && !full()) out.push({ ...base, kind: 'html', id: pg.id, title: pg.title, line: 0, text: pg.title });
      }
      const files = assets(p), set = new Set(files);
      for (const f of files) {
        if (full()) break;
        const notesOf = /\.md$/i.test(f) && set.has(f.slice(0, -3)) ? f.slice(0, -3) : '';
        if (notesOf) { let t = ''; try { t = fs.readFileSync(path.join(assetsDir(p.id), f), 'utf8'); } catch { continue; } lines(t, (line, text) => { if (line === 1 && /^#\s/.test(text)) return; out.push({ ...base, kind: 'notes', id: notesOf, title: notesOf.replace(/^\d+-/, ''), line, text }); }); }   // not the notes' own heading (the file's name)
        else if (!/\.md$/i.test(f) && has(f)) out.push({ ...base, kind: 'file', id: f, title: f.replace(/^\d+-/, ''), line: 0, text: f });
      }
      if (full()) break;
    }
    return out;
  }
  return { root, projectsDir, agentDir, pdir, projectList, boardsDir, boardFile, assetsDir, pagesDir, pageFile, listPages, htmlFile, listHtmlPages, projects, pick, project, boards, board, pageText, htmlText, assets, rel, searchWords };
}

module.exports = { PF, AF, readJson, safe, answer, pageTitle, pageId, htmlTitle, makeReader };
