// A project's brief and its "Project notes" page (feature area, agreed with the maintainer 2026-11-14:
// design notes G7). The brief is the person's (Project details), kept in project.json; agents
// may only suggest one, once: the app remembers a waiting suggestion or the person's "Not now", so no agent asks again.
// The notes page is shared memory every agent keeps current; over its aim, finished "## " sections move to numbered
// history pages ("Project notes history 1", "2"…) with a link left behind. Agents meet both at the top of their first
// tool answer about a project in each session (briefLead, from main/mcp-server.js), the cheapest rung of the context ladder.
const { ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { listPages, pageFile, pagesDir, pdir, personName, readJson, slug, toWin, uniqueName, writeJson, writeText } = require('./util');

const BRIEF_MAX = 2000, NOTES_AIM = 12000, NOTES_LIMIT = 20000, NOTES_TITLE = 'Project notes', HISTORY_TITLE = 'Project notes history';
const projFile = (pid) => path.join(pdir(pid), 'project.json');

// ----- the brief -----
function briefOf(pid) {
  const j = readJson(projFile(pid), {}) || {}, s = j.briefSuggest;
  return { brief: String(j.brief || ''), suggest: s && typeof s === 'object' && String(s.text || '').trim() ? { text: String(s.text), by: String(s.by || 'An agent'), at: Number(s.at) || 0 } : null, noSuggest: j.briefNoSuggest === true };
}
function setBrief(pid, patch) {
  const f = projFile(pid), j = readJson(f, null); if (!j) throw new Error('That project was not found.');
  if (typeof patch.brief === 'string') { j.brief = patch.brief.trim().slice(0, BRIEF_MAX); if (!j.brief) delete j.brief; }
  if (patch.suggest === null) delete j.briefSuggest; else if (patch.suggest) j.briefSuggest = patch.suggest;
  if (typeof patch.noSuggest === 'boolean') { if (patch.noSuggest) j.briefNoSuggest = true; else delete j.briefNoSuggest; }
  writeJson(f, j); toWin('brief-changed', { pid, by: patch.suggest ? patch.suggest.by : '' });
  return briefOf(pid);
}
// An agent's suggestion: refused while one waits or after "Not now", so the person is asked once at most
function suggestBrief(pid, text, by) {
  const b = briefOf(pid), t = String(text || '').trim();
  if (b.noSuggest) return { refused: 'The person does not want a brief suggested for this project. Do not suggest one or ask about it.' };
  if (b.suggest) return { refused: `A suggested brief (from ${b.suggest.by}) is already waiting for the person. Do not suggest another.` };
  if (!t) return { refused: 'Give text: the brief you suggest.' };
  if (t.length > BRIEF_MAX) return { refused: `A brief can be at most ${BRIEF_MAX} characters (yours is ${t.length}). Shorten it: what the project is, its goal, and how the person wants it worked on.` };
  setBrief(pid, { suggest: { text: t, by, at: Date.now() } });
  return { ok: true };
}

// ----- the notes page -----
const notesPage = (pid) => listPages(pid).find((p) => p.title.trim().toLowerCase() === NOTES_TITLE.toLowerCase()) || null;
const historyPages = (pid) => listPages(pid).map((p) => ({ ...p, n: Number((new RegExp('^' + HISTORY_TITLE + ' (\\d+)$', 'i').exec(p.title.trim()) || [])[1]) })).filter((p) => p.n > 0).sort((a, b) => a.n - b.n);
// The "## " sections of a page (headings inside ``` code blocks are not sections)
function sections(text) {
  const lines = String(text).split('\n'), out = []; let fence = false, at = 0;
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (!fence && /^##[ \t]+\S/.test(l)) out.push({ title: l.replace(/^##[ \t]+/, '').trim(), line: i, start: at });
    at += l.length + 1;
  });
  out.forEach((s, i) => { s.end = i + 1 < out.length ? out[i + 1].start : text.length; s.size = s.end - s.start; });
  return out;
}
// What archiving the chosen sections makes: the notes page without them (with its "Older notes:" line) and the history
// page they go to (the newest one while it stays under the limit, else the next number). Writing is the caller's
// (the person's save, or an agent's write with its permission and "changed by").
function planArchive(pid, titles) {
  const pg = notesPage(pid); if (!pg) throw new Error(`This project has no "${NOTES_TITLE}" page.`);
  const f = pageFile(pid, pg.id), text = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'), all = sections(text);
  const want = [...new Set((titles || []).map((t) => String(t).replace(/^#+\s*/, '').trim().toLowerCase()))];
  const pick = all.filter((s) => want.includes(s.title.toLowerCase()));
  const missing = want.filter((w) => !all.some((s) => s.title.toLowerCase() === w));
  if (missing.length) throw new Error(`"${NOTES_TITLE}" has no section called ${missing.map((m) => `"${m}"`).join(', ')}. Its sections: ${all.map((s) => `"${s.title}"`).join(', ') || 'none'}.`);
  if (!pick.length) throw new Error('Choose at least one section to move.');
  if (pick.length === all.length) throw new Error('Keep at least one section (where things stand) on the notes page.');
  let rest = text; [...pick].sort((a, b) => b.start - a.start).forEach((s) => { rest = rest.slice(0, s.start) + rest.slice(s.end); });
  const moved = pick.map((s) => text.slice(s.start, s.end).replace(/\n+$/, '')).join('\n\n');
  const hist = historyPages(pid), last = hist[hist.length - 1];
  const lastText = last ? fs.readFileSync(pageFile(pid, last.id), 'utf8').replace(/\r\n/g, '\n') : '';
  const reuse = last && lastText.length + moved.length < NOTES_LIMIT, n = reuse ? last.n : (last ? last.n + 1 : 1), histTitle = `${HISTORY_TITLE} ${n}`;
  const histText = reuse ? lastText.replace(/\n*$/, '\n\n') + moved + '\n' : `# ${histTitle}\n\nFinished sections moved from [[${NOTES_TITLE}]], oldest first.\n\n${moved}\n`;
  const names = [...new Set([...hist.map((h) => h.title), histTitle])].map((t) => `[[${t}]]`).join(', ');
  const older = `Older notes: ${names}`;
  if (/^Older notes:.*$/m.test(rest)) rest = rest.replace(/^Older notes:.*$/m, older);
  else rest = /^#[ \t]+.*\n/.test(rest) ? rest.replace(/^(#[ \t]+.*\n)\n*/, `$1\n${older}\n\n`) : `${older}\n\n${rest}`;
  rest = rest.replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n');
  return { notesFile: f, notesText: rest, notesBefore: text, histFile: reuse ? pageFile(pid, last.id) : null, histTitle, histText, moved: pick.map((s) => s.title), size: rest.length };
}
const newHistFile = (pid) => { fs.mkdirSync(pagesDir(pid), { recursive: true }); return pageFile(pid, uniqueName(pagesDir(pid), slug('project-notes-history'), '.md')); };

// What an agent is told at the top of its first tool answer about a project in each session (once per session and project)
const told = new Map();   // session (or pty) -> Set of project ids
function briefLead(pid, title, who) {
  const key = (who && (who.session || who.pty)) || 'outside';
  const seen = told.get(key) || new Set(); if (seen.has(pid)) return ''; seen.add(pid); told.set(key, seen);
  const b = briefOf(pid), pg = notesPage(pid);
  let size = 0; try { size = pg ? fs.readFileSync(pageFile(pid, pg.id), 'utf8').replace(/\r\n/g, '\n').length : 0; } catch { /* gone meanwhile */ }
  const notes = pg ? `Its notes are the page "${NOTES_TITLE}": read it before you start, and keep it current (where things stand, decisions, next steps; not a diary).` + notesSize(size)
    : `It has no "${NOTES_TITLE}" page yet: make one (write_page) when there is something worth remembering (where things stand, decisions, next steps; not a diary).`;
  const head = b.brief ? `About ${title} (its brief, written by ${personName()}):\n  ${b.brief.replace(/\n/g, '\n  ')}`
    : b.suggest ? `${title} has no brief yet; a suggested one is waiting for the person. Do not suggest another.`
      : b.noSuggest ? `${title} has no brief, and the person does not want one suggested. Work from its pages.`
        : `${title} has no brief yet. Work from its pages; do not ask the person to write one. If they tell you what the project is for, you may suggest a brief once (project_memory, suggest_brief).`;
  return `${head}\n${notes}\n${toolsTip(pid)}\n`;
}
// A lean starting set of MCP servers (stage 10f, the maintainer 2026-11-16, after seeing what each server costs every session): the
// first agent to look at a new project suggests up to three approved ones that fit it, each opened in the Catalogue where the
// person decides; told once, then the mark is gone. No fixed limit on servers: the app shows the cost, the person decides.
function toolsTip(pid) {
  const f = projFile(pid), j = readJson(f, null); if (!j || !j.toolsTip) return '';
  delete j.toolsTip; writeJson(f, j);
  return 'This project is new. Once you know what it is for (its brief, or what the person tells you), look at the approved MCP servers in the Catalogue that are not set up yet (Guides/Catalogue - MCP servers.md) and suggest up to three that clearly fit it, each with a sentence on why, opening each entry with show_in_app (catalogue: its id) so the person can set it up or say no. Fewer is better and none is fine: every server switched on costs space in every conversation. You are told this once.\n';
}
const notesSize = (n) => (n > NOTES_LIMIT ? ` It is ${n.toLocaleString('en-GB')} characters, over its ${NOTES_LIMIT.toLocaleString('en-GB')} limit: move finished sections out now (project_memory, archive).`
  : n > NOTES_AIM ? ` It is ${n.toLocaleString('en-GB')} characters, over its ${NOTES_AIM.toLocaleString('en-GB')} aim: move finished sections out (project_memory, archive).` : '');
// After an agent writes the notes page: a reminder only when it is over the aim
const notesAfter = (pg, text) => (pg && pg.title.trim().toLowerCase() === NOTES_TITLE.toLowerCase() ? notesSize(String(text).length) : '');

// ----- the screen -----
ipcMain.handle('brief-load', (e, pid) => briefOf(String(pid)));
ipcMain.handle('brief-save', (e, pid, patch) => setBrief(String(pid), { brief: typeof (patch || {}).brief === 'string' ? patch.brief : undefined, suggest: (patch || {}).clearSuggest ? null : undefined, noSuggest: typeof (patch || {}).noSuggest === 'boolean' ? patch.noSuggest : undefined }));
ipcMain.handle('notes-sections', (e, pid) => { const pg = notesPage(String(pid)); if (!pg) return null; const text = fs.readFileSync(pageFile(String(pid), pg.id), 'utf8').replace(/\r\n/g, '\n'); return { id: pg.id, size: text.length, sections: sections(text).map((s) => ({ title: s.title, size: s.size })) }; });
ipcMain.handle('notes-archive', (e, pid, titles) => {
  const plan = planArchive(String(pid), Array.isArray(titles) ? titles : []);
  writeText(plan.histFile || newHistFile(String(pid)), plan.histText);
  writeText(plan.notesFile, plan.notesText);
  return { moved: plan.moved, to: plan.histTitle, size: plan.size };
});

module.exports = { NOTES_TITLE, suggestBrief, sections, planArchive, newHistFile, briefLead, notesAfter };
