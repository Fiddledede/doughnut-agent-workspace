// Pages and skills are written by agents, so their text must never become live code on screen: everything the app turns
// into HTML (markdown pages, the page editor's colouring, skill previews) is fed known attack patterns and the result is
// inspected without running it. Also: the page's security rules (no inline script code), and opening files from assets.
export const title = 'HTML safety';
export const needsApp = true;
const PAYLOADS = [
  '<script>window.__pwned = 1</script>',
  '<img src=x onerror="window.__pwned=1">',
  '<svg onload=window.__pwned=1>',
  '<iframe src="javascript:window.__pwned=1"></iframe>',
  '[click](javascript:window.__pwned=1)',
  '[click](JaVaScRiPt:alert(1))',
  '[x](https://a.b/"onmouseover="window.__pwned=1)',
  '![x" onerror="window.__pwned=1](https://a.b/i.png)',
  '![x](https://a.b/i.png"onerror="window.__pwned=1)',
  '![a](assets/x.png" onerror="window.__pwned=1)',
  '![a](assets/m.glb"onload="x)',
  '[[Page" onclick="window.__pwned=1]]',
  '[[<img src=x onerror=window.__pwned=1>]]',
  '[go](launch:Blender" onclick="window.__pwned=1)',
  '[go](#x" onclick="window.__pwned=1)',
  '[f](assets/a"b.png)',
  '**<b onclick=x>bold</b>**',
  '`<img src=x onerror=1>`',
  '```\n<script>1</script>\n```',
  ':::note <img src=x onerror=1>\nbody\n:::',
  ':::details <svg onload=1>\n<img src=x onerror=1>\n:::',
  ':::columns\n<img src=x onerror=1>\n|||\n[a](javascript:1)\n:::',
  ':::gallery\n![c" onerror="1](assets/a.png)\n:::',
  '| a | b |\n|---|---|\n| <img src=x onerror=1> | [x](javascript:1) |',
  '# <img src=x onerror=1>\n## heading "quoted" <b>',
  '<!-- doughnut: width=full" onload="1 -->\ntext',
  '> <img src=x onerror=1>',
  '- [ ] <img src=x onerror=1>',
  '#tag<img src=x onerror=1>',
  '\u00000\u0000 <img src=x onerror=1>',
  '<a href="javascript:1">x</a> <form action=x><input></form> <object data=x></object> <embed src=x> <base href=x> <meta http-equiv=refresh content=0> <link rel=stylesheet href=x> <style>*{}</style>'
];
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  await p.ev(`window.__pwned = 0; true`);
  // what each HTML maker produced, parsed into a document that never runs anything, then checked tag by tag
  const inspect = (expr) => p.ev(`(() => {
    const bad = [], tags = new Set();
    for (const src of ${J(PAYLOADS)}) {
      let html = ''; try { html = ${expr}; } catch (e) { bad.push('threw on ' + JSON.stringify(src) + ': ' + e.message); continue; }
      const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
      for (const x of doc.body.querySelectorAll('*')) {
        tags.add(x.tagName.toLowerCase());
        if (/^(script|iframe|object|embed|form|input|base|meta|link|style|frame|frameset|svg|math|template)$/i.test(x.tagName) && !(x.tagName === 'INPUT' && x.type === 'checkbox')) bad.push(x.tagName + ' from ' + JSON.stringify(src));
        for (const a of x.attributes) {
          if (/^on/i.test(a.name) || a.name === 'srcdoc' || a.name === 'formaction') bad.push(a.name + ' from ' + JSON.stringify(src));
        if (a.name === 'style' && !/^--cols:(repeat\\(\\d, 1fr\\)|\\d+fr( \\d+fr){1,3})$/.test(a.value)) bad.push('style ' + a.value + ' from ' + JSON.stringify(src));   // only the columns block's own widths
          if (/^(href|src|data-href|action|data)$/i.test(a.name) && /^\\s*(javascript|vbscript|data:text)/i.test(a.value)) bad.push(a.name + '=' + a.value + ' from ' + JSON.stringify(src));
          if (a.name === 'data-href' && !/^https?:\\/\\//i.test(a.value)) bad.push('data-href not a web address: ' + a.value);
          if (a.name === 'src' && !/^(https:\\/\\/|file:|dwa:|blob:|data:image\\/)/i.test(a.value)) bad.push('src ' + a.value + ' from ' + JSON.stringify(src));
        }
      }
    }
    return { bad, tags: [...tags].sort() };
  })()`);
  const pages = await inspect(`mdBlocks(src, { pid: 'sample-project', assetsUrl: 'file:///kit/assets/' })`);
  t.ok('markdown pages: no attack pattern becomes live code', !pages.bad.length, pages.bad.slice(0, 8).join('\n      '));
  t.ok('markdown pages only make ordinary elements', pages.tags.every((x) => /^(a|b|i|br|code|pre|p|span|div|img|h[1-6]|ul|ol|li|blockquote|hr|table|thead|tbody|tr|th|td|details|summary|input|strong|em|del|figure|figcaption|label)$/.test(x)), pages.tags.join(' '));
  const editor = await inspect(`src.split('\\n').map((l) => styleHTML(l, false).html).join('<br>')`);
  t.ok('the page editor\'s colouring: no attack pattern becomes live code', !editor.bad.length, editor.bad.slice(0, 8).join('\n      '));
  // the same text shown for real in the page view: nothing ran
  await p.ev(`$('#pDoc').innerHTML = mdBlocks(${J(PAYLOADS.join('\n\n'))}, { pid: 'sample-project', assetsUrl: 'file:///kit/assets/' }); true`); await t.sleep(800);
  t.ok('shown in the page view, none of it ran', (await p.ev('window.__pwned')) === 0);
  await p.ev(`$('#pDoc').replaceChildren(); true`);
  // the security rules: inline script code is refused even if some HTML ever slipped through
  const csp = await p.ev(`document.querySelector('meta[http-equiv="Content-Security-Policy"]').content`);
  t.ok('the page\'s security rules allow no inline script code', /script-src [^;]*'self'/.test(csp) && !/script-src [^;]*'unsafe-inline'/.test(csp) && !/script-src [^;]*'unsafe-eval'/.test(csp), csp);
  const ran = await p.ev(`new Promise((res) => { window.__pwned = 0; const d = document.createElement('div'); d.innerHTML = '<img src="x:missing" onerror="window.__pwned=2">'; document.body.append(d); setTimeout(() => { d.remove(); res(window.__pwned); }, 600); })`);
  t.ok('and an inline event handler that did get in is blocked by them', ran === 0, 'it ran: ' + ran);
  // opening files from a project's assets: programs, scripts and shortcuts never start
  const blocked = [];
  for (const n of ['x.exe', 'x.bat', 'x.ps1', 'x.lnk', 'x.url', 'x.hta', 'x.msi', 'x.scr', 'x.vbs', 'x.chm', 'x.iso', 'x.vhdx', 'x.application', 'x.settingcontent-ms', 'x.library-ms', 'x.cpl', 'x.jar', 'x.pif', 'x.EXE', 'x.exe.']) {
    const r = await p.ev(`window.api.openFile('sample-project', 'asset', ${J(n)})`);
    if (!/^Blocked/.test(r)) blocked.push(n + ': ' + r);
  }
  t.ok('open-file refuses programs, scripts, shortcuts and disk images', !blocked.length, blocked.join(', '));
  // names from the screen that end up in file names
  const esc = await p.ev(`window.api.ptyProject('..\\\\..\\\\kit-escape', null)`);
  t.ok('pty-project refuses a session number that is not a number (no file written elsewhere)', !!(esc && esc.error), J(esc));
  void ui;
};
