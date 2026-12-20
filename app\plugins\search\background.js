// Search: the find tool. It runs in its own helper process and reads the
// workspace through d.workspace (the power "read-workspace": the app's own read-only helpers, workspace-read.js).
// The looking is searchWords() there, shared with Jump to (feature area), so both always find the same things;
// since then it also looks in the notes beside files (pictures' descriptions, sound and video transcripts).
doughnut.register('search', (d) => {
  const w = d.workspace;
  d.tools.add({
    name: 'find',
    description: 'Find every place a word or file name appears: cards on boards, lines in pages, the notes beside files (descriptions, transcripts), files in assets. In one project, or all of them.',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'A word, phrase or file name, e.g. "aurora"' }, project: { type: 'string', description: 'Optional: only this project' } }, required: ['text'] },
    run(a) {
      const q = String(a.text || '').trim(); if (q.length < 2) throw w.answer('Give at least two letters to look for.');
      const only = a.project ? w.project(a.project) : null;
      const cut = (s) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > 90 ? s.slice(0, 87) + '...' : s; };
      const hits = w.searchWords(q, { project: only, phrase: true, limit: 2000 });
      const byProject = new Map();
      for (const h of hits) { if (!byProject.has(h.pid)) byProject.set(h.pid, { title: h.ptitle, hits: [] }); byProject.get(h.pid).hits.push(h); }
      const out = [];
      for (const { title, hits: hs } of byProject.values()) {
        const lines = [], seen = new Map();   // a page or file's first 5 lines, then how many more
        for (const h of hs) {
          if (h.kind === 'card') { lines.push(`card on the board "${h.title}" (${h.type}${h.file ? ': ' + h.file : ''}, card id ${h.card}): ${cut(h.text)}`); continue; }
          if (h.kind === 'file') { lines.push(`file in assets: ${h.id}`); continue; }
          const key = h.kind + ':' + h.id, n = (seen.get(key) || 0) + 1; seen.set(key, n);
          const name = h.kind === 'page' ? `page "${h.title}"` : h.kind === 'html' ? `HTML page "${h.title}"` : `the notes of ${h.id}`;
          if (!h.line) { lines.push(`${name} (its title)`); continue; }
          if (n <= 5) lines.push(h.kind === 'page' || h.kind === 'notes' ? `${name}, line ${h.line}: ${cut(h.text)}` : `${name}: ${cut(h.text)}`);
        }
        for (const [key, n] of seen) if (n > 5) { const h = hs.find((x) => x.kind + ':' + x.id === key); lines.push(`${h.kind === 'page' ? `page "${h.title}"` : h.kind === 'html' ? `HTML page "${h.title}"` : `the notes of ${h.id}`}: ${n - 5} more lines`); }
        out.push(`${title}:\n` + lines.slice(0, 40).map((l) => '- ' + l).join('\n') + (lines.length > 40 ? `\n- ...and ${lines.length - 40} more` : ''));
      }
      const n = hits.length;
      return out.length ? `"${a.text}" appears ${n} time${n === 1 ? '' : 's'}:\n\n` + out.join('\n\n') : `"${a.text}" does not appear in ${only ? only.title : 'any project'}.`;
    }
  });
});
