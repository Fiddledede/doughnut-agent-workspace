// Style kits (to-do 9, stage 4): one look for a project's pages. An HTML page links "/kit/doughnut.css" (served by
// main/html-pages.js at the page's own sealed address), which is built fresh each time from the app's current theme, so
// pages follow a theme change like markdown pages do; a project's own "kit.css" (in its folder, optional, never made
// automatically) is added after it, to change the accent, fonts or background. The same file tints that project's
// markdown pages (accent and heading font only, checked: projectLook). Agents get the class list in "Page kit.md".
const { ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { agentDir, noteSelf, pdir, writeText } = require('./util');

// the theme's colours, sent by the screen whenever the theme changes (09-themes.js); Midnight until then
let theme = { mode: 'dark', vars: { '--bg': '#101216', '--card': '#181a1e', '--raised': '#201e25', '--field': '#0c0d10', '--line': '#252728', '--text': '#e8e6ea', '--muted': '#8b8a93',
  '--accent': 'hsl(345 42% 85%)', '--accent-dark': 'hsl(345 30% 14%)', '--secondary': 'hsl(265 35% 76%)', '--ok': '#7fc8a0', '--warn': '#e6b866', '--bad': '#e58a8a' } };
const SAFE_VALUE = /^[#\w\s.,%()+-]{1,80}$/;   // a colour: no quotes, semicolons, braces or url()
ipcMain.handle('kit-theme', (e, t) => {
  if (!t || typeof t.vars !== 'object') return false;
  const vars = {}; for (const [k, v] of Object.entries(t.vars)) if (/^--[a-z-]{2,20}$/.test(k) && typeof v === 'string' && SAFE_VALUE.test(v) && !/url\(/i.test(v)) vars[k] = v;
  theme = { mode: t.mode === 'light' ? 'light' : 'dark', vars: { ...theme.vars, ...vars } }; return true;
});
const kitFile = (pid) => path.join(pdir(pid), 'kit.css');
// Project settings > Style > Standard (a regression test): the project's own
// kit.css goes to the Recycle Bin. pdir cleans the project name, and only that one file can be touched.
// Project settings' style tiles (a regression test): the whole kit, standard and the
// project's own, drawn on a small sample page in a sealed frame on the screen. Only reads.
ipcMain.handle('kit-preview', (e, pid) => { const own = fs.existsSync(kitFile(String(pid || ''))); return { standard: kitCss(''), own: own ? kitCss(String(pid)) : null }; });
ipcMain.handle('kit-remove', async (e, pid) => {
  const f = kitFile(String(pid || '')); if (!fs.existsSync(f)) return true;
  try { noteSelf(f); await shell.trashItem(f); return true; } catch (err) { return { error: err.message }; }
});

const KIT_BASE = `
*,*::before,*::after{box-sizing:border-box}
html{color-scheme:var(--k-scheme)}
body{margin:0;background:var(--k-bgimg),var(--k-bg);color:var(--k-text);font:var(--k-size)/1.65 var(--k-font)}
.k-page{max-width:1000px;margin:0 auto;padding:36px 24px 64px}
h1,h2,h3,h4{font-family:var(--k-head);line-height:1.2;margin:1.4em 0 .5em}h1{font-size:2.2em;margin-top:.2em;letter-spacing:-.02em}h2{font-size:1.5em}h3{font-size:1.2em}
a{color:var(--k-accent)}img{max-width:100%}hr{border:0;border-top:1px solid var(--k-line);margin:2em 0}
code{font-family:var(--k-mono);font-size:.9em;background:var(--k-field);padding:.1em .35em;border-radius:4px}
pre{font-family:var(--k-mono);background:var(--k-field);border:1px solid var(--k-line);border-radius:10px;padding:12px 14px;overflow:auto}pre code{background:none;padding:0}
.k-eyebrow{color:var(--k-accent);font-size:.78em;letter-spacing:.14em;text-transform:uppercase}
.k-lead{color:var(--k-muted);font-size:1.08em;max-width:62ch;margin:0 0 1.4em}
.k-muted{color:var(--k-muted)}
.k-hero{display:grid;grid-template-columns:1.2fr 1fr;gap:20px;align-items:center;margin:0 0 28px}
.k-grid-2,.k-grid-3,.k-grid-4{display:grid;gap:14px;margin:14px 0}.k-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}.k-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}.k-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.k-card{background:var(--k-surface);border:1px solid var(--k-line);border-radius:14px;padding:16px 18px}.k-card>:first-child{margin-top:0}.k-card>:last-child{margin-bottom:0}
.k-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:14px 0}
.k-stat{background:var(--k-surface);border:1px solid var(--k-line);border-radius:12px;padding:10px 14px}.k-stat b{display:block;font:700 1.6em/1.2 var(--k-head);font-variant-numeric:tabular-nums}.k-stat span{font-size:.82em;color:var(--k-muted)}
.k-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.k-chip{font-size:.8em;font-weight:600;padding:1px 10px;border-radius:999px;border:1px solid var(--k-line);background:var(--k-surface)}
.k-chip.good{color:var(--k-good);border-color:currentColor}.k-chip.warn{color:var(--k-warn);border-color:currentColor}.k-chip.bad{color:var(--k-bad);border-color:currentColor}
.k-btn{display:inline-block;background:var(--k-accent);color:var(--k-on-accent);font-weight:700;padding:8px 16px;border-radius:9px;border:0;text-decoration:none;cursor:pointer;font-size:.92em}
.k-btn.ghost{background:none;color:var(--k-accent);border:1px solid var(--k-accent)}
.k-callout{border:1px solid var(--k-line);border-left:4px solid var(--k-second);background:var(--k-surface);border-radius:10px;padding:12px 16px;margin:14px 0}.k-callout.tip{border-left-color:var(--k-good)}.k-callout.warn{border-left-color:var(--k-warn)}
.k-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin:14px 0}.k-gallery figure{margin:0}.k-gallery img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;display:block}.k-gallery figcaption{font-size:.82em;color:var(--k-muted);margin-top:4px}
.k-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 10px}.k-tabs button{font:600 .88em var(--k-font);background:var(--k-surface);color:var(--k-muted);border:1px solid var(--k-line);border-radius:999px;padding:5px 14px;cursor:pointer}
.k-tabs button[aria-selected="true"],.k-tabs button.on{background:var(--k-accent);color:var(--k-on-accent);border-color:transparent}
table.k-table{border-collapse:collapse;width:100%;margin:14px 0;font-size:.95em}.k-table th,.k-table td{border-bottom:1px solid var(--k-line);padding:8px 10px;text-align:left}.k-table th{color:var(--k-muted);font-weight:600}
@media (max-width:720px){.k-hero,.k-grid-2,.k-grid-3,.k-grid-4{grid-template-columns:minmax(0,1fr)}h1{font-size:1.8em}}
`;
// The kit as one stylesheet: the theme's colours as --k-* names, the parts above, then the project's own kit.css.
function kitCss(pid) {
  const v = theme.vars, c = (k, d) => v[k] || d;
  const vars = `:root{--k-scheme:${theme.mode};--k-bg:${c('--bg', '#101216')};--k-surface:${c('--card', '#181a1e')};--k-raised:${c('--raised', '#201e25')};--k-field:${c('--field', '#0c0d10')};` +
    `--k-line:${c('--line', '#252728')};--k-text:${c('--text', '#e8e6ea')};--k-muted:${c('--muted', '#8b8a93')};--k-accent:${c('--accent', '#f2a7be')};--k-on-accent:${c('--accent-dark', '#2a1a20')};` +
    `--k-second:${c('--secondary', '#c4b2e0')};--k-good:${c('--ok', '#7fc8a0')};--k-warn:${c('--warn', '#e6b866')};--k-bad:${c('--bad', '#e58a8a')};` +
    `--k-font:"Segoe UI",system-ui,sans-serif;--k-head:"Segoe UI",system-ui,sans-serif;--k-mono:Consolas,"Cascadia Mono",monospace;--k-size:15px;--k-bgimg:none}`;
  let own = ''; try { const f = kitFile(pid); if (fs.existsSync(f) && fs.statSync(f).size < 200000) own = '\n/* this project\'s own look (kit.css) */\n' + fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { /* none */ }   // the replace: PowerShell saves with a mark that would break the first rule
  return `/* Doughnut Workspace style kit: your current theme (${theme.mode}), built fresh each time it is shown */\n${vars}${KIT_BASE}${own}`;
}
// What the app takes from a project's kit.css for its markdown pages: the accent and the heading font, checked strictly.
function projectLook(pid) {
  let css = ''; try { const f = kitFile(pid); if (!fs.existsSync(f) || fs.statSync(f).size > 200000) return null; css = fs.readFileSync(f, 'utf8'); } catch { return null; }
  const val = (k) => { const m = new RegExp(k + '\\s*:\\s*([^;}]+)').exec(css); return m ? m[1].trim() : ''; };
  const accent = val('--k-accent'), head = val('--k-head'), look = {};
  if (/^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/deg-]+\))$/i.test(accent)) look.accent = accent;
  if (/^[\w\s,"'-]{1,120}$/.test(head) && !/url\(/i.test(head)) look.head = head;
  return Object.keys(look).length ? look : null;
}

// "Page kit.md" in Agent files: how to use the kit (the rules point to it)
const KIT_GUIDE = `# Page kit

How to style an HTML page in Doughnut Workspace so it follows the person's theme (and the project's own look, if it has one). Read this before writing an HTML page. Written by the app: do not edit.

## Use it
Put this in the page's <head>, and do not set your own colours or fonts unless asked:

    <link rel="stylesheet" href="/kit/doughnut.css">

The kit is built fresh from the app's current theme each time the page is shown, so the page changes with the theme. Wrap the content in \`<main class="k-page">\`. Pictures: \`../assets/<file>\`.

## Colours and fonts (CSS variables)
--k-bg, --k-surface, --k-raised, --k-field, --k-line, --k-text, --k-muted, --k-accent, --k-on-accent (text on the accent), --k-second, --k-good, --k-warn, --k-bad, --k-font, --k-head, --k-mono, --k-size, --k-bgimg.
Use them in your own CSS (\`color: var(--k-accent)\`) instead of fixed colours.

## Parts
- \`k-eyebrow\` (small label above a heading), \`k-lead\` (intro line), \`k-muted\`
- \`k-hero\` (two columns: text and a picture), \`k-grid-2\`, \`k-grid-3\`, \`k-grid-4\` (stack on narrow screens)
- \`k-card\` (a box), \`k-stats\` with \`k-stat\` (\`<div class="k-stat"><b>12,400</b><span>triangles</span></div>\`)
- \`k-chips\` with \`k-chip\` (\`good\`, \`warn\`, \`bad\`), \`k-btn\` (\`ghost\` for an outline button)
- \`k-callout\` (\`tip\`, \`warn\`), \`k-gallery\` (figures with \`<img>\` and \`<figcaption>\`), \`table.k-table\`
- \`k-tabs\`: a row of buttons styled as tabs (\`aria-selected="true"\` or \`on\` marks the open one); write the few lines of script that switch them

## The project's own look
A project may have \`kit.css\` in its folder (\`../Project files/<project>/kit.css\`): plain CSS that sets some of the variables above in \`:root\` (for example \`--k-accent\`, \`--k-head\`, \`--k-bg\`, \`--k-bgimg\` for a faint pattern) and adds to the parts. The kit adds it automatically. Leave out \`--k-bg\` and the project still follows the theme. Make or change it only when the person asks; when they ask for a showcase page in a project without one, you may mention once that the project could have its own look. Inspired by a game, a film or a website is fine; never copy logos or artwork, and use only fonts whose licence allows it (font files go in the project's assets with a notes file saying where they came from and their licence).

## Textures and pictures
When a style or the person's notes call for textures, grime, patterns or real-world looks, use real ones, in the mock-ups too: shapes drawn with CSS alone are the fallback. Find free ones in \`Catalogue.md\` (asset sources; CC0 first), download them by hand into the project's assets with a notes file each (where it came from, its licence, any credit), and use them from \`kit.css\` as \`url(../assets/<file>)\`. Keep each one small (a few hundred KB), and say in the chat what you added.
`;
function writeKitGuide() {
  const f = path.join(agentDir(), 'Guides', 'Page kit.md');   // with the other guides (feature area)
  fs.mkdirSync(path.dirname(f), { recursive: true });
  try { if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== KIT_GUIDE) writeText(f, KIT_GUIDE); } catch { /* best effort */ }
}
Object.assign(module.exports, { kitCss, projectLook, writeKitGuide, kitFile });
