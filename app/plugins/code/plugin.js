// Code and data files: the start of the file in colour on its card, the whole file (up to 1 MB) in the viewer.
// The colours come from the app (ui.highlight, highlight.js); this list says which file endings are which language.
doughnut.register('code', (d) => {
  const LANGS = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
    py: 'python', pyw: 'python', gd: 'gdscript', cs: 'csharp', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp',
    java: 'java', kt: 'kotlin', rs: 'rust', go: 'go', lua: 'lua', rb: 'ruby', php: 'php', swift: 'swift', dart: 'dart', r: 'r', vb: 'vbnet',
    sh: 'bash', bash: 'bash', ps1: 'powershell', psm1: 'powershell', bat: 'dos', cmd: 'dos',
    json: 'json', jsonc: 'json', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini',
    tscn: 'ini', tres: 'ini', godot: 'ini', import: 'ini',   // Godot's scene, resource and project files
    xml: 'xml', html: 'xml', htm: 'xml', css: 'css', scss: 'scss', less: 'less', sql: 'sql', graphql: 'graphql',
    glsl: 'glsl', vert: 'glsl', frag: 'glsl', gdshader: 'glsl', shader: 'glsl', hlsl: 'glsl',
    md: 'markdown', txt: 'plaintext', log: 'plaintext', csv: 'plaintext', tsv: 'plaintext', diff: 'diff', patch: 'diff', cmake: 'cmake', mk: 'makefile',
  };
  const NAMES = { javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', gdscript: 'GDScript', csharp: 'C#', c: 'C', cpp: 'C++', java: 'Java', kotlin: 'Kotlin',
    rust: 'Rust', go: 'Go', lua: 'Lua', ruby: 'Ruby', php: 'PHP', swift: 'Swift', dart: 'Dart', r: 'R', vbnet: 'Visual Basic', bash: 'Shell script', powershell: 'PowerShell',
    dos: 'Batch file', json: 'JSON', yaml: 'YAML', ini: 'Settings', xml: 'XML / HTML', css: 'CSS', scss: 'SCSS', less: 'Less', sql: 'SQL', graphql: 'GraphQL', glsl: 'Shader',
    markdown: 'Markdown', plaintext: 'Text', diff: 'Changes (diff)', cmake: 'CMake', makefile: 'Makefile' };
  const LINES = 14;
  d.cards.add({
    id: 'code', name: 'Code and data', exts: Object.keys(LANGS), height: () => 250,
    render(item, box, ui) {
      const lang = LANGS[ui.ext(item)] || 'plaintext', big = !!item.big;
      const head = ui.el('div', 'codehead'); head.append(ui.el('span', 'cname', ui.name(item)), ui.el('span', 'codelang', NAMES[lang] || lang));
      const pre = ui.el('pre', 'codebox' + (big ? ' big' : '')), code = ui.el('code'); pre.append(code); box.append(head, pre);
      if (!big) { pre.title = 'Click to see it all'; pre.addEventListener('click', () => ui.openBig(item)); }
      const plain = (why) => { box.replaceChildren(ui.el('div', 'cname', ui.name(item)), ui.el('div', 'filesub', why), ui.actions(item)); };
      ui.text(item, big ? 1048576 : 8192).then((r) => {
        if (!r || r.error || r.missing) { plain((r && r.error) || 'The file was not found in the assets folder.'); return; }
        if (r.binary) { plain('This file is not plain text, so it cannot be shown here.'); return; }
        const text = big ? r.text : r.text.split(/\r?\n/).slice(0, LINES).join('\n');
        code.textContent = text;   // plain at once; the colours follow
        if (big) box.append(ui.el('div', 'filesub', r.cut ? 'Only the first 1 MB is shown. Open it in its program to see it all.' : ''), ui.actions(item));
        return ui.highlight(text, lang).then((html) => { if (code.isConnected) code.innerHTML = html; });
      }).catch(() => plain('This file could not be read.'));
    }
  });
});
