// Writes docs/ipc.md: every action the screen can ask the background for (IPC), which windows may ask, and how what
// they send is checked. The list of actions comes from the code, so a new one without a note shows up as "(no note yet)".
// Run: node dev/make-ipc-table.mjs   (the test kit fails if docs/ipc.md is out of date)
import fs from 'node:fs';
import path from 'node:path';
const APP = path.join(import.meta.dirname, '..');
const NOTES = {
  // projects, boards, pages, assets
  'kit-preview': 'a project name (cleaned); only reads the style kit, standard and the project’s own',
  'kit-remove': 'a project name (cleaned); only that project’s kit.css, to the Recycle Bin',
  'storage-list': 'nothing sent; only reads the sizes of the app’s own fixed folders', 'storage-open': 'one of the app’s fixed folder names; never a path', 'update-check': 'a yes or no (check now even if checked today); only reads GitHub releases of the public releases repository', 'update-start': 'whether the person has the check on', 'update-state': 'nothing sent; current in-app update download state only', 'update-install': 'nothing sent; fetches the selected app release only after the person clicks; requires a packaged Windows build and verifies the signed manifest and installer against the bundled Doughnut public key', 'theme-export': 'a name and three colours, each checked as #rrggbb; the person picks where it is saved', 'theme-import': 'nothing, or a dropped .json file’s path; only a name and three checked colours come back', 'app-about': 'nothing sent', 'licences-open': 'nothing sent; opens the app’s licences folder',
  'list-projects': 'nothing sent', 'link-folder': 'folder from the Windows picker; refuses drives, your user folder and the workspace',
  'links-status': 'nothing sent', 'unlink-folder': 'only removes a link from the list', 'open-linked': 'only a folder already linked to that project',
  'create-project': 'title becomes a folder name through slug', 'set-pinned': 'project name cleaned (safe)', 'update-project': 'only known fields, numbers clamped',
  'project-images': 'project name cleaned', 'load-pages': 'project name cleaned', 'save-page': 'project and page names cleaned', 'create-page': 'title through slug',
  'rename-page': 'names cleaned, title through slug', 'delete-page': 'names cleaned; to Recently deleted', 'open-file': 'file name cleaned; programs, scripts, shortcuts and disk images refused (also with dots or spaces at the end, or a hidden stream)',
  'asset-info': 'no ".." parts; only looks', 'read-asset': '.glb only, inside assets, up to 250 MB', 'show-in-folder': 'names cleaned',
  'watch-workspace': 'nothing sent', 'watch-pages': 'project name cleaned', 'delete-project': 'project name cleaned; to Recently deleted',
  'create-board': 'title through slug', 'load-board': 'names cleaned', 'save-board': 'names cleaned', 'delete-board': 'names cleaned; to Recently deleted',
  'save-asset': 'file name reduced to letters, numbers, dot, dash', 'save-asset-group': 'folder and file names cleaned', 'pick-files': 'files from the Windows picker; "Any file…" copies them into assets in the background',
  'code-of': 'a project id (its code folder from its own project.json); reads Git, changes nothing', 'code-set': 'a project id, one of its own linked folders (or none) and a Run command (one line, 300 characters); writes only that project.json', 'code-changes': 'a tab number; lists what changed in the folder that tab started in, without touching the Git of the person (a separate index file)', 'code-file': 'a tab number and a path, refused outside the code folder of that tab; reads only', 'code-stop': 'a tab number; ends the programs started by the cmd.exe of that tab', 'code-make': 'a project id, a folder (or none: a new folder named after the project in the code home) and a Run command; refuses drives, the user folder, the workspace and overlapping links; writes only that project.json', 'code-pick': 'nothing; the person picks a folder in the Windows folder window', 'code-info': 'nothing; reads settings and asks Git, Node.js, npm and Python for their versions', 'code-rerun': 'a tab number that is a Run tab, its command and whether to open the browser; ends what it started, then types the command', 'code-open-url': 'a web address, opened only if it is on this PC (localhost)', 'search-words': 'only the words to look for (up to 200 characters); reads the workspace, changes nothing', 'asset-notes': 'a file\'s notes ("<file>.md" beside it); the name may sit in a model folder but never leaves assets', 'save-asset-notes': 'the same check; text under 1 MB; empty sends the notes file to the Recycle Bin',
  'hold-delete': 'names cleaned (pages, boards, files with their notes, and cards kept whole with their place); moved into the workspace\'s .recently-deleted folder only',
  'undo-delete': 'only a batch the app itself held; never overwrites something new with the same name',
  'notice-show': 'a title and a line of text (cut to 120 and 300 characters) for a Windows notification, shown silently; a taskbar flash only while the window is not in front',
  'deleted-list': 'nothing sent; only reads the held.json of each batch in Recently deleted',
  'usage-read': 'a list of open tabs (at most 60): keys must be plain ids, conversation ids must look like ids, titles and names are cut short; only reads the agents\' own records and writes workspace/usage.json',
  'usage-list': 'a time; only reads workspace/usage.json',
  'agent-ask-answer': 'the id of a question the app is holding and one of allow, deny or nothing; an unknown id does nothing; only a question the agent itself put (through its hook) can be answered, and anything but allow or deny gives no decision',
  'agent-question-answer': 'the id of a held Claude Code AskUserQuestion and one nonempty answer per question; only the original session can answer; returns the original questions plus the answers to Claude Code through PreToolUse',
  'agent-question-terminal': 'the id of a held Claude Code AskUserQuestion; releases the hook without a decision so Claude Code can show the question in its terminal; an unknown id does nothing',
  'handover-save': 'a hand over note (title, agent, project, fullness, the note, the tab\'s changes): only writes one new file in Agent files\\Hand overs, its name made safe and cut short, its text cut at 60,000 characters',
  'conv-read': 'an agent id and a conversation id (must look like an id); only reads that agent\'s own record of the conversation, never writes',
  'activity-list':'nothing sent; only reads the last three months of the activity log',
  // page history (main/history.js): the project, kind and name go through the same cleaned paths as saving (safe, pageId)
  'history-list': 'a project, kind (page, html, board, asset) and name; only reads', 'history-show': 'the same plus a version number; only reads',
  'history-plan': 'the same plus version numbers; only reads', 'history-session': 'a tab number; only reads this run\'s changes', 'history-space': 'nothing sent; only counts',
  'history-restore': 'the same; writes a kept version back to its own place only (cleaned names, never outside the project)',
  // version groups (main/versions.js)
  'crew-list': 'a project name (cleaned); only reads its crews folder', 'crew-load': 'a project and a run id (cleaned with safe); only reads', 'crew-alive': 'tab numbers; only reads their last signal',
  'crew-start': 'a project, a run id and the crew\'s tab numbers with agent ids and names (cut to length, at most 12); only a run waiting to start or running; written one change at a time',
  'crew-cancel': 'a project and a run id; only a run waiting to start; types one line into the proposing agent\'s tab', 'crew-stop': 'a project and a run id; only a running run', 'crew-summary': 'a project and a run id; only a finished run, once; types one fixed request into the lead\'s tab',
  'crew-act': 'a project, a run id and a task id with approve, back (notes cut to 1,000 characters), add (a title) or remove; read fresh and written one change at a time',
  'versions-list': 'a project name (cleaned); only reads',
  'comments-load': 'a project, page kind and page name (cleaned by pageFile/htmlFile); only reads its comments file',
  'comments-change': 'the same, and one change (add, reply, resolve, reopen, delete); text and quote cut to their limits; writes only the page\'s comments file, as you',
  'brief-load': 'a project name (cleaned by pdir); only reads its project.json',
  'agent-programs': 'an optional agent id and deep (true or false); runs only where.exe and the profile\'s own program with --version and --help, and asks npm\'s public registry for the newest version of the profile\'s package; changes nothing',
  'accounts-list': 'nothing; reads accounts.json and the key store\'s names (never a value)',
  'accounts-set': 'a known site, a client id (letters and numbers) and a redirect address (http or https); writes only accounts.json in the app\'s data folder',
  'accounts-connect': 'a known site with a client id; opens the site\'s own sign-in page in your browser (a fresh PKCE code and state kept in memory)',
  'accounts-finish': 'a known site and the pasted code or address (its state must match, within 10 minutes); asks the site for the pass and keeps it, encrypted, in the key store',
  'accounts-disconnect': 'a known site; removes its pass from the key store',
  'accounts-cancel': 'nothing; stops listening for a sign-in\x27s return',
  'keys-list': 'nothing; the key store\'s names, what each is for and when used (never a value)',
  'keys-remove': 'a name; removes that one secret',
  'brief-save': 'the same, and the brief (cut to 2,000 characters), clearing a suggestion, or suggestions on or off; writes only project.json, as you',
  'notes-sections': 'a project name; only reads its "Project notes" page',
  'notes-archive': 'the same, and section headings that must be on that page; writes only that page and its history page, as you (page history keeps both)',
  'comments-html-paint': 'a page frame\'s address (must be a dwh: frame already in the window) and the comments to mark; runs the comment kit in that frame only',
  'comments-html-preview': 'a page frame\'s address and one menu item\'s target (or none); outlines it in that frame only, never saved',
  'comments-html-scroll':'a page frame\'s address and a comment id; scrolls that frame only', 'used-in': 'a project and a file name; only reads',
  'file-info': 'a file inside that project\'s assets (no ".."); only reads its start (a .glb\'s JSON and picture headers, a .blend\'s first part); video and sound through ffprobe from Doughnut Tools, run without a shell',
  'versions-save': 'a project, a group name (cleaned with safe) and the group: file names reduced to plain names in assets, notes cut to 200 characters, at most 200 versions; only an existing group',
  'versions-make': 'a project, a name (cleaned for a file name) and file names (reduced to plain names); a new file in assets only',
  'open-outside': 'a full path from a "made from" line; programs, scripts and shortcuts refused (the open-file list), hidden streams refused; opened in its own program',
  'history-undo': 'the same plus "part" or "whole" and an optional card id; writes back to its own place, or moves it to Recently deleted',
  'deleted-restore': 'a batch in Recently deleted and an item number; only places inside the workspace; never overwrites something new, never into a deleted project',
  'deleted-remove': 'the same; each item goes back to its place (when free), then to the Recycle Bin',
  'notes-list': 'project name cleaned; only looks',
  'import-asset': 'a file path from a drop (Windows gives it, not typed); files only, never folders; copied into that project\'s assets, an identical file there is reused',
  'preview-get': 'a file inside that project\'s assets (no ".."); answers with a picture from the cache next to the workspace; a .blend\'s own preview is read from its start; a PDF is photographed in a hidden sandboxed window that cannot navigate or open windows',
  'preview-save': 'a .glb or .gltf inside that project\'s assets; a PNG data address under 2 MB that Electron can read as a picture',
  'asset-text': 'a file inside that project\'s assets (no ".."); only reads, at most 1 MB from its start; a file with a NUL byte near the start counts as not text; allowed in picture windows',
  'kit-theme': 'the current theme\'s colours for the style kit: only names like --bg, and only plain colour values (no quotes, semicolons, braces or url())',
  'html-page-url': 'an .html page in that project\'s pages folder (its name only, no folders); answers its address in the sealed box (dwh:, one code per project)',
  'html-page-text': 'the same check; only reads, up to 5 MB',
  'html-page-save': 'the same check; the page must already exist; text up to 5 MB',
  'html-page-delete': 'the same check; to Recently deleted',
  'ffmpeg-find': 'no input; answers where ffmpeg.exe is in Doughnut Tools\\ffmpeg (next to the workspace), if anywhere',
  'convert-video': 'a file inside that project\'s assets; runs only ffmpeg.exe from Doughnut Tools\\ffmpeg, without a shell, writing a new MP4 beside the original (never over a file); one at a time',
  'convert-cancel': 'no input; stops the conversion running now, if any',
  'open-pdf': '.pdf from inside that project\'s assets only; opens in its own sandboxed window with no access to the app, links go to the browser',
  'project-files': 'project name cleaned', 'relink-asset': 'name cleaned; file from the Windows picker', 'delete-asset': 'name cleaned; with its notes, to Recently deleted',
  // agents and terminals
  'detect-agents': 'program names: letters, numbers, dot, dash only', 'agent-signed-in': 'takes an agent id only; the command comes from that agent\'s checked profile ("signedIn", plain options only)','pty-project': 'session number must be a number', 'pty-create': 'runs the command it is given: the screen is the app itself (see "Trust" above); a first message goes last, in double quotes, without quotes, % or line breaks',
  'sessions-load': 'nothing sent', 'sessions-save': 'written as JSON to sessions.json; the tab titles (second part) are only kept in memory, for the activity log', 'pty-conv': 'looked up in the app\'s own list', 'agent-convs': 'agent id looked up in the profiles',
  'conv-exists': 'conversation id checked against its agent\'s pattern', 'pty-write': 'only to a terminal the app started', 'pty-resize': 'only a terminal the app started', 'pty-kill': 'session number must be a number',
  // programs, helpers, clipboard
  'pick-program': 'from the Windows picker (.exe)', 'launch-program': 'only your approved list (or, if you allowed it, a full .exe path, asking every time)',
  'clipboard-read': 'nothing sent', 'clipboard-write': 'text only',
  // settings, debug
  'load-settings': 'nothing sent', 'save-settings': 'written as JSON', 'load-brief': 'nothing sent', 'save-brief': 'text only', 'set-zoom': 'clamped 0.7 to 1.6', 'set-spellcheck': 'on or off',
  'open-workspace': 'nothing sent', 'fetch-meta': 'web addresses only; 6 seconds and 200 KB at most; picture address must be a web address', 'open-url': 'web addresses only, in your browser; a link to one of its own HTML pages opens it in the app',
  'get-system-info': 'nothing sent', 'log-problem': 'text only, into debug/problems.log', 'read-problems': 'a number', 'save-report': 'text, into the debug folder', 'save-screenshot': 'nothing sent',
  // tools and skills
  'sync-tools': 'nothing sent', 'tool-save': 'from the app\'s own form; names checked', 'tool-switch': 'name looked up', 'tool-agents': 'names looked up', 'tools-switch-many': 'names looked up',
  'tool-remove': 'name looked up', 'tool-approve': 'id looked up in the waiting list; its options can only keep it off or give it to every agent that takes MCP servers', 'claude-ask-again': 'only removes a name from Claude Code\'s "no" list', 'tool-reject': 'id looked up', 'tool-projects': 'name looked up; project ids kept only if the project exists, anything else means every project', 'tool-pin-check': 'name looked up; starts its saved command only to list its tools', 'tool-pin-diff': 'name looked up; read only', 'tool-pin-decide': 'name looked up; only approve (the new look becomes the approved one) or off',
  'tool-browse': 'from the Windows picker', 'tool-test': 'name looked up; runs that tool\'s saved command', 'watch-tools': 'nothing sent',
  'skill-create': 'name: small letters, numbers, dashes', 'skill-save': 'name looked up', 'skill-switch': 'name looked up', 'skill-remove': 'name looked up', 'skill-approve': 'name looked up in the held list',
  'skill-reject': 'name looked up in the held list', 'skill-folder': 'name cleaned',
  // rules, plugins
  'sync-agent-files': 'text, written into the rules files', 'startup-done': 'nothing sent', 'list-plugins': 'nothing sent', 'addons-pending': 'nothing sent', 'addons-info': 'nothing sent',
  'addons-open': 'nothing sent', 'addon-script': 'id looked up; code only if it still matches its approved fingerprint', 'addon-approve': 'id and fingerprint must match what was shown',
  'addon-reject': 'id looked up; to the Recycle Bin', 'addon-uninstall': 'id looked up; to the Recycle Bin', 'restart-app': 'nothing sent',
  'addons-official': 'nothing sent; the list ships with the app', 'addon-get': 'id must be on the official list; kept only if its SHA-256 fingerprint matches; then the review pop-up', 'addon-get-cancel': 'id looked up',
  'plugin-screen-call': 'plugin id looked up; only a running plugin whose label adds "screen", and only its own named jobs',
  'pick-file': 'Windows\' own file picker; extensions plain words only; returns only the path you picked',
  'plugin-data-load': 'plugin id cleaned; only its own file in "Plugin data"', 'plugin-data-save': 'plugin id cleaned; JSON, 5 MB at most; refused if saved from an older version',
  'guides-sync': 'plain .md names only, written only inside Agent files/Guides; removes guides nobody keeps', 'agent-file-write': 'only a plain .md name in Agent files, never a rules file or the brief; text under 200 KB', 'agent-file-remove': 'only a plain .md name in Agent files, never a rules file or the brief', 'plugin-switch': 'id looked up', 'plugin-status': 'nothing sent',
  // workspace
  'backup-now': 'nothing sent', 'pick-folder': 'from the Windows picker', 'workspace-info': 'nothing sent', 'plan-workspace': 'folder from the Windows picker, checked (not Program Files, not inside itself)',
  'do-workspace': 'only the place plan-workspace checked just before', 'setup-info': 'nothing sent', 'setup-check': 'a folder, checked like setup-start but without finishing', 'setup-agents': 'nothing sent; looks up the known agents’ commands (plain names only) with where.exe, and reads the graphics card from Windows’ records for the local agent', 'setup-browse': 'from the Windows picker, checked', 'setup-start': 'folder checked again (not Program Files, writable, empty or a workspace), and the first-start answers: only known settings, each a short string; agents to install are plain ids, each asking first', 'setup-quit': 'nothing sent',
  // window, MCP
  'menu-state': 'malformed parts left out', 'show-menu': 'two numbers', 'mcp-answer': 'only answers a question the app is waiting on'
};
const SETUP = new Set(['setup-info', 'setup-browse', 'setup-check', 'setup-agents', 'setup-start', 'setup-quit']);
const fence = fs.readFileSync(path.join(APP, 'main', 'fence.js'), 'utf8');
const SHOT = new Set([...fence.match(/SHOT_OK = new Set\(\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
const rows = [];
for (const f of fs.readdirSync(path.join(APP, 'main')).filter((x) => x.endsWith('.js')).sort()) {
  const t = fs.readFileSync(path.join(APP, 'main', f), 'utf8');
  for (const m of t.matchAll(/ipcMain\.(handle|on)\('([a-z0-9-]+)'/g)) rows.push({ ch: m[2], file: 'main/' + f });
}
rows.sort((a, b) => a.file.localeCompare(b.file) || a.ch.localeCompare(b.ch));
const who = (ch) => (SETUP.has(ch) ? 'first-start window only' : SHOT.has(ch) ? 'main window, picture windows' : 'main window');
const out = ['# Actions the screen can ask the background for (IPC)', '',
  'Made by `node dev/make-ipc-table.mjs` from the code (audit A6, 2026-10-20); the test kit fails when it is out of date. Every new action needs a note in that script.', '',
  '## Trust', '',
  '- **The main window is the app itself**, so it may ask for anything, including starting a terminal with any command. Its safety therefore rests on never running code it did not ship: agent-written pages and skills are turned into HTML by escaping everything first (checked against attack patterns by the kit, group "HTML safety"), and the page\'s security rules (`index.html`) refuse inline script code, so even HTML that slipped through could not run. Add-ons run only after you approve them, from their checked files.',
  '- **Picture windows** (they draw an agent-written page for `page_picture`) may only use the read-only actions marked below; everything else answers nothing (`main/fence.js`). They cannot open windows or navigate.',
  '- **The first-start window** has its own bridge (`setup-preload.js`) with only its four actions.',
  '- **Agents** never use these actions: they reach the app through its MCP server (`main/mcp-server.js`), on 127.0.0.1 only, with a secret key in `workspace/mcp-connection.json`, refusing any request from a web page (an Origin header). Every change an agent asks for goes through the app\'s own permission checks (trust levels, the Ask pop-up).',
  '- **The dwa:// address** (3D models on pages) serves only model and picture files from inside a project\'s assets folder, after resolving links (`main.js`).',
  '- Names that become file or folder names are cleaned in one place (`safe()` in `workspace-read.js`: the last part of the name only, never "." or "..").', '',
  `## The ${rows.length} actions`, '',
  '| Action | File | Who may ask | What it accepts / how it is checked |', '|---|---|---|---|',
  ...rows.map((r) => `| \`${r.ch}\` | ${r.file} | ${who(r.ch)} | ${NOTES[r.ch] || '(no note yet)'} |`), ''];
const text = out.join('\n'), file = path.join(APP, 'docs', 'ipc.md');
if (process.argv.includes('--check')) { const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : ''; process.stdout.write(old === text ? 'same' : 'differs'); }
else { fs.writeFileSync(file, text); console.log(`docs/ipc.md: ${rows.length} actions, ${rows.filter((r) => !NOTES[r.ch]).length} without a note`); }
