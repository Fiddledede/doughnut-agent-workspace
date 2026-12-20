// ---------- version groups and "made from" (feature area, agreed with the maintainer 2026-11-06; design in design notes.md) ----------
// A version group is one plain file in a project's assets, "<Name>.versions.md": a "# Name" heading, "pick: N", then a
// numbered list of "file: short note". Order and pick live once, in that file; each member's notes file (<file>.md) may say
// "made from: …" (another file here, a path elsewhere on the PC, or a web address). One set of rules for the screen and
// for agents (main/versions.js and main/mcp-tools.js read this file too), like 06b-board-order.js.
/* global module */
const VERSIONS_EXT = '.versions.md';
// The group in its file: { name, pick, list: [{ file, note }], rest: [other lines kept as they are] }
function parseGroup(text, fallbackName) {
  const g = { name: String(fallbackName || 'Versions'), pick: 0, list: [], rest: [] };
  let named = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const t = raw.trim(); let m;
    if (!named && (m = /^#\s+(.+)$/.exec(t))) { g.name = m[1].trim(); named = true; continue; }
    if ((m = /^pick:\s*(\d+)\s*$/i.exec(t))) { g.pick = Number(m[1]); continue; }
    if ((m = /^(?:\d+[.)]|[-*])\s+(.+?)\s*$/.exec(t))) {
      const k = m[1].indexOf(': '), file = (k < 0 ? m[1] : m[1].slice(0, k)).replace(/^`|`$/g, '').replace(/^assets[\\/]/i, '').trim();
      if (file) { g.list.push({ file, note: k < 0 ? '' : m[1].slice(k + 2).trim() }); continue; }
    }
    if (t || g.rest.length) g.rest.push(raw.replace(/\s+$/, ''));
  }
  while (g.rest.length && !g.rest[g.rest.length - 1].trim()) g.rest.pop();
  if (!(g.pick >= 1 && g.pick <= g.list.length)) g.pick = g.list.length ? g.list.length : 0;   // no pick (or a wrong one): the newest
  return g;
}
function groupText(g) {
  const lines = [`# ${g.name}`, `pick: ${g.pick}`, ''];
  if (g.rest && g.rest.length) lines.push(...g.rest, '');
  g.list.forEach((v, i) => lines.push(`${i + 1}. ${v.file}${v.note ? ': ' + v.note : ''}`));
  return lines.join('\n') + '\n';
}
// "made from: …" in a notes file: { kind: 'web' | 'path' (elsewhere on the PC) | 'item' (a file in assets), text }
function madeFrom(notes) {
  const m = /^made from:\s*(.+?)\s*$/im.exec(String(notes || '')); if (!m) return null;
  const v = m[1].replace(/^<|>$/g, '').replace(/^`|`$/g, '');
  if (/^https?:\/\/\S+$/i.test(v)) return { kind: 'web', text: v };
  if (/^[a-z]:[\\/]|^\\\\/i.test(v)) return { kind: 'path', text: v };
  return { kind: 'item', text: v.replace(/^assets[\\/]/i, '') };
}
// A file name inside a markdown picture link: brackets too, which encodeURIComponent leaves ("render (2).png")
const mdFile = (f) => encodeURIComponent(f).replace(/\(/g, '%28').replace(/\)/g, '%29');
const groupId = (fileName) => String(fileName).slice(0, -VERSIONS_EXT.length);
if (typeof module !== 'undefined') module.exports = { VERSIONS_EXT, groupId, groupText, madeFrom, mdFile, parseGroup };
