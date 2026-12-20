// Small helpers every part uses: reading the workspace, saving files (noted as the app's own), the problems log,
// messages to the screen.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');

// The program's own folder is read-only when installed; a copy given its own data folder (the test kit) keeps its log apart too.
const debugDir = () => (app.isPackaged || app.commandLine.hasSwitch('user-data-dir') ? path.join(S.root, 'debug') : path.join(S.APP, 'debug'));
const { PF, AF } = require('../workspace-read');   // the folder names, shared with plugin helpers

// ---------- helpers ----------
// Reading the workspace (projects, boards, pages) is shared with plugin helpers: workspace-read.js.
const WR = require('../workspace-read'), RD = WR.makeReader(() => S.root);
const { readJson, safe, pageTitle, pageId } = WR;
const { projectsDir, agentDir, pdir, projectList, boardsDir, boardFile, assetsDir, pagesDir, pageFile, listPages, htmlFile, listHtmlPages } = RD;
const selfWrote = new Map();   // files this app wrote itself, so its own saves are not reported as outside changes
const noteSelf = (f) => { selfWrote.set(path.resolve(f), Date.now()); if (selfWrote.size > 400) for (const [k, t] of selfWrote) if (Date.now() - t > 10000) selfWrote.delete(k); };
const writeJson = (f, o) => { noteSelf(f); const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o, null, 2), 'utf8'); fs.renameSync(t, f); };
// The person's name from About me, for text agents read ("written by the maintainer"); 'the person' when none is set
const personName = (fallback = 'the person') => String((readJson(S.settingsFile, {}) || {}).userName || '').trim() || fallback;
const slug = (s) => (String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)) || 'untitled';
const uniqueName = (dir, base, ext = '') => { let n = base, i = 2; while (fs.existsSync(path.join(dir, n + ext))) n = base + '-' + i++; return n; };
const freeProjectId = (base) => { let n = base, i = 2; const taken = new Set(projectList().map((p) => p.name)); while (taken.has(n) || fs.existsSync(path.join(projectsDir(), n))) n = base + '-' + i++; return n; };
const writeText = (f, text) => { noteSelf(f); fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.tmp'; fs.writeFileSync(tmp, text, 'utf8'); fs.renameSync(tmp, f); };
// The problems log: real problems only (not "Saved"), with UK date and time, so the maintainer (or an agent asked to fix something) can see what happened and when.
const problemsFile = () => path.join(debugDir(), 'problems.log');
function ukTime(d = new Date()) {   // 2026-10-17 14:32:05 BST
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'short' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${p.timeZoneName}`;
}
function logProblem(where, text) {
  try {
    fs.mkdirSync(debugDir(), { recursive: true });
    const f = problemsFile();
    fs.appendFileSync(f, `${ukTime()}  [${String(where).slice(0, 120)}]  ${String(text).replace(/\s*\n\s*/g, ' | ').slice(0, 2000)}\n`, 'utf8');
    if (fs.statSync(f).size > 1024 * 1024) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').split('\n').slice(-2000).join('\n'), 'utf8');   // keeps it small
  } catch { /* the log must never cause a problem of its own */ }
}
const toWin = (channel, ...args) => { if (S.win && !S.win.isDestroyed()) S.win.webContents.send(channel, ...args); };
// Helpers for the tools. Agents may name things by title or by file/folder name; a near miss gets the list of real names back.
// mcpAnswer: an expected "no" (such as a name that does not exist) goes back to the agent as it is, without being logged as a problem.
const mcpAnswer = WR.answer;
const mcpRel = RD.rel;   // paths as agents see them: they start in Agent files
const mcpPick = RD.pick, mcpProject = RD.project;
const mcpBoards = RD.boards;
const searchWords = RD.searchWords;   // words inside things, for Jump to (feature area; also the agents' find)

Object.assign(module.exports, { AF, PF, searchWords, agentDir, assetsDir, boardFile, boardsDir, htmlFile, listHtmlPages, debugDir, freeProjectId, listPages, logProblem, mcpAnswer, mcpBoards, mcpPick, mcpProject, mcpRel, noteSelf, pageFile, pageId, pageTitle, pagesDir, pdir, personName, problemsFile, projectList, projectsDir, readJson, safe, selfWrote, slug, toWin, uniqueName, writeJson, writeText });
