// Hand over (feature area, agreed with the maintainer 2026-11-13; design notes C4b to C4d).
// When a conversation passes the mark set in Settings, the tab carries on in a fresh conversation that starts by reading a
// note. The note is for agents, not on show: a file in Agent files\Hand overs\, kept (tidying old hidden files is in
// docs/later.md). The screen (src/10j-handover.js) does the asking and the restart; this part only writes the note.
const { ipcMain } = require('electron');
const path = require('path');
const { agentDir, writeText } = require('./util');

const DIR = () => path.join(agentDir(), 'Hand overs');
const two = (n) => String(n).padStart(2, '0');
// q: { title, agent, project, pct, text (the agent's note, markdown), changes (lines written by the app), byApp (the agent
// could not write it) }. Answers the file's path, relative to Agent files (what the fresh conversation is told to read).
ipcMain.handle('handover-save', (e, q) => {
  if (!q || typeof q !== 'object') throw new Error('Nothing to save.');
  const d = new Date(), stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`;
  const name = String(q.title || 'Session').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Session';
  const one = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const body = String(q.text || '').trim().slice(0, 60000);
  const changes = (Array.isArray(q.changes) ? q.changes : []).map((l) => '- ' + one(l, 200)).slice(0, 80);
  const text = [
    body || '# Hand over\n\n(The agent wrote no note.)',
    '',
    '## Changed in this session',
    '_Written by Doughnut Workspace from the tab\'s Changes, not by the agent._',
    '',
    changes.length ? changes.join('\n') : '- Nothing changed through Doughnut Workspace in this session.',
    '',
    '---',
    `_${q.byApp ? 'Written by Doughnut Workspace, because the agent could not write it' : 'Handed over'} at ${Math.round(Number(q.pct) || 0)}% full · ${one(q.agent, 40)} · tab "${one(q.title, 60)}"${q.project ? ` · project "${one(q.project, 60)}"` : ''} · ${d.toLocaleString('en-GB', { timeZone: 'Europe/London' })}_`,
    ''
  ].join('\n');
  const file = path.join(DIR(), `${stamp} ${name}.md`);
  writeText(file, text);
  return path.relative(agentDir(), file);
});
