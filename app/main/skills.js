// Skills: approved copies in Skills/, copied to where each agent reads them; outside changes are held for review.
const { ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { S } = require('./state');
const { agentDir, noteSelf, safe, writeJson } = require('./util');
const Plugins = require('./plugins');
const Tools = require('./tools');

// ---------- skills ----------
// A skill is a folder holding SKILL.md (plus any helper files). The approved copies live in workspace/Skills; the app copies
// each switched-on skill to where each chosen agent looks (skillTargets). tools.json remembers a fingerprint (hash) of every
// approved skill, and of what the app last copied for each agent, so any change made outside the app is spotted: the changed
// version is moved to Skills/.held and shown to you (keep or undo), and agents keep using the approved version meanwhile.
// New folders nobody approved are held too.
const skillsDir = () => path.join(S.root, 'Skills');
const heldDir = () => path.join(skillsDir(), '.held');
// Where each agent reads skills (its profile's "skills"). Agents that read a folder another agent already covers say
// "sharedSkills" (Codex reads Antigravity's .agents/skills), so each folder has one tick box.
function skillTargets() {
  const live = Plugins.liveAgents();
  return live.filter((a) => a.skills && !a.sharedSkills).map((a) => {
    const readers = live.filter((x) => x.skills === a.skills).map((x) => x.name);
    const others = readers.filter((n) => n !== a.name);
    return { id: a.id, label: others.length ? `${a.name} (and ${others.join(', ')}, which read${others.length === 1 ? 's' : ''} the same folder)` : a.name, where: readers.length > 1 ? `the shared ${a.skills.split('/')[0]} skills folder (${readers.join(', ')})` : `${a.name}'s skills folder`, dir: () => path.join(agentDir(), ...a.skills.split('/')) };
  });
}
const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
function readTree(dir) {   // { 'SKILL.md': Buffer, 'scripts/x.py': Buffer }, or null when the folder is missing
  const out = {};
  const walk = (d, pre) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const rel = pre ? pre + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(d, e.name), rel); else if (e.isFile()) out[rel] = fs.readFileSync(path.join(d, e.name)); } };
  try { walk(dir, ''); } catch { return null; }
  return out;
}
const hashTree = (t) => { if (!t) return null; const h = require('crypto').createHash('sha1'); for (const k of Object.keys(t).sort()) h.update(k + '\0').update(t[k]).update('\0'); return h.digest('hex'); };
function removeTree(dir) { S.toolsQuietUntil = Date.now() + 1500; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } }
function writeTree(dir, tree) {
  removeTree(dir); S.toolsQuietUntil = Date.now() + 1500;
  for (const [rel, buf] of Object.entries(tree)) { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); noteSelf(f); fs.writeFileSync(f, buf); }
}
const skillText = (t) => (t && t['SKILL.md'] ? t['SKILL.md'].toString('utf8') : '');
const skillDesc = (text) => { const m = text.match(/^---[\s\S]*?\ndescription:\s*(.+)\n[\s\S]*?---/); return m ? m[1].trim().replace(/^["']|["']$/g, '') : ''; };
const treeDiff = (a, b) => { a = a || {}; b = b || {}; const out = { added: [], changed: [], removed: [] }; for (const k of Object.keys(b)) { if (!(k in a)) out.added.push(k); else if (!a[k].equals(b[k])) out.changed.push(k); } for (const k of Object.keys(a)) if (!(k in b)) out.removed.push(k); return out; };
function syncSkills(T, notes) {
  fs.mkdirSync(skillsDir(), { recursive: true });
  const dirsIn = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name); } catch { return []; } };
  const hold = (name, tree, kind, extra) => {
    writeTree(path.join(heldDir(), name), tree);
    T.skillPending = T.skillPending.filter((p) => p.name !== name).concat({ name, kind, seen: Date.now(), who: Tools.runningAgents(), ...extra });
  };
  // 1. folders that appeared without your approval (in any of the places) are moved out of reach and held
  for (const [where, dir] of [['the Skills folder', skillsDir()], ...skillTargets().map((x) => [x.where, x.dir()])]) {
    for (const name of dirsIn(dir)) {
      if (T.skills.some((s) => s.name === name)) continue;
      const tree = readTree(path.join(dir, name));
      if (tree && Object.keys(tree).length) hold(name, tree, 'new', { where, oldText: null, diff: treeDiff(null, tree) });
      removeTree(path.join(dir, name));
    }
  }
  // 2. approved skills: spot outside changes, then make each agent's copy match the approved one
  for (const s of [...T.skills]) {
    const mDir = path.join(skillsDir(), s.name);
    let m = readTree(mDir); const hM = hashTree(m);
    const copies = skillTargets().map((x) => { const d = path.join(x.dir(), s.name), t = readTree(d); return { x, d, t, h: hashTree(t) }; });
    const good = hM === s.hash ? m : (copies.find((c) => c.h === s.hash) || {}).t || null;   // the approved version, wherever it still survives
    if (hM !== s.hash) {
      if (m) {
        hold(s.name, m, 'changed', { where: 'the Skills folder', oldText: good ? skillText(good) : null, diff: treeDiff(good, m) });
        if (!good) { s.hash = hM; s.on = false; notes.push(`The skill "${s.name}" was changed outside the app and its approved version could not be found, so it has been switched off until you look at it.`); }
      } else if (!good) { T.skills = T.skills.filter((x) => x !== s); notes.push(`The skill "${s.name}" was deleted outside the app, so it has been taken off the list.`); continue; }
      else notes.push(`The skill "${s.name}" was deleted outside the app, so it has been put back.`);
      if (good) { writeTree(mDir, good); m = good; }
    }
    for (const c of copies) {
      const last = s.copies[c.x.id];   // the version the app itself last put there
      if (c.t && c.h !== s.hash && c.h !== last && c.h !== hM) hold(s.name, c.t, 'changed', { where: c.x.where, oldText: skillText(m), diff: treeDiff(m, c.t) });
      if (s.on && m && s.agents.includes(c.x.id)) { if (hashTree(readTree(c.d)) !== s.hash) writeTree(c.d, m); s.copies[c.x.id] = s.hash; }
      else { if (readTree(c.d)) removeTree(c.d); delete s.copies[c.x.id]; }
    }
  }
  T.skillPending = T.skillPending.filter((p) => readTree(path.join(heldDir(), p.name)));   // held copy gone: nothing left to decide
}
function skillsOut(T) {
  return {
    skills: T.skills.map((s) => { const m = readTree(path.join(skillsDir(), s.name)); const text = skillText(m); return { ...s, text, description: skillDesc(text), files: Object.keys(m || {}) }; }),
    skillPending: T.skillPending.map((p) => { const h = readTree(path.join(heldDir(), p.name)); return { ...p, newText: skillText(h), description: skillDesc(skillText(h)), files: Object.keys(h || {}) }; })
  };
}
const skillTemplate = (name, desc) => `---\nname: ${name}\ndescription: ${desc.replace(/\n/g, ' ')}\n---\n\n# ${name}\n\nSteps for the agent to follow:\n\n1. \n`;
ipcMain.handle('skill-create', (e, name, desc) => Tools.editTools((T) => {
  name = String(name || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!SKILL_NAME.test(name)) throw new Error('Use lower-case letters, numbers and dashes, for example blender-to-page');
  if (T.skills.some((s) => s.name === name) || fs.existsSync(path.join(skillsDir(), name))) throw new Error('A skill called ' + name + ' already exists');
  const tree = { 'SKILL.md': Buffer.from(skillTemplate(name, String(desc || 'Describe when an agent should use this skill.').trim()), 'utf8') };
  writeTree(path.join(skillsDir(), name), tree); T.skills.push({ name, on: true, agents: Plugins.agentIds(), copies: {}, hash: hashTree(tree) });
}));
ipcMain.handle('skill-save', (e, name, text) => Tools.editTools((T) => {
  const s = T.skills.find((x) => x.name === name); if (!s) return false;
  const dir = path.join(skillsDir(), name); const tree = readTree(dir) || {};
  tree['SKILL.md'] = Buffer.from(String(text), 'utf8'); writeTree(dir, tree); s.hash = hashTree(tree);
}));
ipcMain.handle('skill-switch', (e, name, on) => Tools.editTools((T) => { const s = T.skills.find((x) => x.name === name); if (!s) return false; s.on = !!on; }));
ipcMain.handle('skill-remove', async (e, name) => {
  const T = Tools.loadTools(); if (!T.skills.some((x) => x.name === name)) return { ...Tools.toolsReply(), error: 'Not found' };
  T.skills = T.skills.filter((x) => x.name !== name); writeJson(Tools.toolsFile(), T);
  for (const x of skillTargets()) removeTree(path.join(x.dir(), name));
  S.toolsQuietUntil = Date.now() + 3000;
  try { await shell.trashItem(path.join(skillsDir(), name)); } catch { /* already gone */ }   // to the Recycle Bin, so it can be recovered
  return Tools.toolsReply();
});
ipcMain.handle('skill-approve', (e, name) => Tools.editTools((T) => {   // "Approve" for a new skill, "Keep change" for a changed one
  const p = T.skillPending.find((x) => x.name === name); const held = readTree(path.join(heldDir(), name)); if (!p || !held) return false;
  writeTree(path.join(skillsDir(), name), held);
  const s = T.skills.find((x) => x.name === name);
  if (s) { s.hash = hashTree(held); s.on = true; } else T.skills.push({ name, on: true, agents: Plugins.agentIds(), copies: {}, hash: hashTree(held) });
  T.skillPending = T.skillPending.filter((x) => x.name !== name); removeTree(path.join(heldDir(), name));
}));
ipcMain.handle('skill-reject', async (e, name) => {   // "Reject" for a new skill, "Undo change" for a changed one: the held copy goes to the Recycle Bin
  const T = Tools.loadTools(); T.skillPending = T.skillPending.filter((x) => x.name !== name); writeJson(Tools.toolsFile(), T);
  S.toolsQuietUntil = Date.now() + 3000;
  try { await shell.trashItem(path.join(heldDir(), name)); } catch { removeTree(path.join(heldDir(), name)); }
  return Tools.toolsReply();
});
ipcMain.handle('skill-folder', (e, name) => { const d = path.join(skillsDir(), safe(name)); return fs.existsSync(d) ? shell.openPath(d) : 'Folder not found'; });

Object.assign(module.exports, { skillTargets, skillsDir, skillsOut, syncSkills });
