// The conversation view's background part (feature area): answers the screen's "conv-read" with one conversation as
// items, read from the agent's own record by main/conv-read.js. Which reader: the agent profile's "resume.find". Where the
// records are: the same places the usage readers look (main/usage.js, "homes"), so the test kit swaps both at once.
const { ipcMain } = require('electron');
const Plugins = require('./plugins');
const Read = require('./conv-read');

// q: { agentId, conv, have }. have: the "rev" of the last answer; an unchanged conversation answers { rev, same: true }.
// Answers null for an agent with no reader, or a conversation with no record yet.
ipcMain.handle('conv-read', (e, q) => {
  if (!q || typeof q !== 'object') return null;
  const prof = Plugins.agentById(String(q.agentId || '')), find = prof && prof.resume ? prof.resume.find : '';
  const homes = require('./usage').homes, conv = String(q.conv || ''), have = String(q.have || '').slice(0, 80);
  try {
    if (find === 'claude') return Read.claude(homes.claude(conv), conv, have);
    if (find === 'codex') return Read.codex(homes.codex(), conv, have);
    if (find === 'antigravity') return Read.antigravity(homes.antigravity(), conv, have);
    if (find === 'opencode') return Read.opencode(homes.opencode(), conv, have);
    if (find === 'goose') return Read.goose(homes.goose(), conv, have);
  } catch { /* a record in a shape the reader does not know: nothing, and the terminal still shows everything */ }
  return null;
});
