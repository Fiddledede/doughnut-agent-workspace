# Actions the screen can ask the background for (IPC)

Made by `node dev/make-ipc-table.mjs` from the code (audit A6, 2026-10-20); the test kit fails when it is out of date. Every new action needs a note in that script.

## Trust

- **The main window is the app itself**, so it may ask for anything, including starting a terminal with any command. Its safety therefore rests on never running code it did not ship: agent-written pages and skills are turned into HTML by escaping everything first (checked against attack patterns by the kit, group "HTML safety"), and the page's security rules (`index.html`) refuse inline script code, so even HTML that slipped through could not run. Add-ons run only after you approve them, from their checked files.
- **Picture windows** (they draw an agent-written page for `page_picture`) may only use the read-only actions marked below; everything else answers nothing (`main/fence.js`). They cannot open windows or navigate.
- **The first-start window** has its own bridge (`setup-preload.js`) with only its four actions.
- **Agents** never use these actions: they reach the app through its MCP server (`main/mcp-server.js`), on 127.0.0.1 only, with a secret key in `workspace/mcp-connection.json`, refusing any request from a web page (an Origin header). Every change an agent asks for goes through the app's own permission checks (trust levels, the Ask pop-up).
- **The dwa:// address** (3D models on pages) serves only model and picture files from inside a project's assets folder, after resolving links (`main.js`).
- Names that become file or folder names are cleaned in one place (`safe()` in `workspace-read.js`: the last part of the name only, never "." or "..").

## The 213 actions

| Action | File | Who may ask | What it accepts / how it is checked |
|---|---|---|---|
| `accounts-cancel` | main/accounts.js | main window | nothing; stops listening for a sign-in's return |
| `accounts-connect` | main/accounts.js | main window | a known site with a client id; opens the site's own sign-in page in your browser (a fresh PKCE code and state kept in memory) |
| `accounts-disconnect` | main/accounts.js | main window | a known site; removes its pass from the key store |
| `accounts-finish` | main/accounts.js | main window | a known site and the pasted code or address (its state must match, within 10 minutes); asks the site for the pass and keeps it, encrypted, in the key store |
| `accounts-list` | main/accounts.js | main window | nothing; reads accounts.json and the key store's names (never a value) |
| `accounts-set` | main/accounts.js | main window | a known site, a client id (letters and numbers) and a redirect address (http or https); writes only accounts.json in the app's data folder |
| `activity-list` | main/activity.js | main window | nothing sent; only reads the last three months of the activity log |
| `addon-get` | main/addon-get.js | main window | id must be on the official list; kept only if its SHA-256 fingerprint matches; then the review pop-up |
| `addon-get-cancel` | main/addon-get.js | main window | id looked up |
| `addons-official` | main/addon-get.js | main window | nothing sent; the list ships with the app |
| `agent-ask-answer` | main/agent-asks.js | main window | the id of a question the app is holding and one of allow, deny or nothing; an unknown id does nothing; only a question the agent itself put (through its hook) can be answered, and anything but allow or deny gives no decision |
| `agent-question-answer` | main/agent-asks.js | main window | the id of a held Claude Code AskUserQuestion and one nonempty answer per question; only the original session can answer; returns the original questions plus the answers to Claude Code through PreToolUse |
| `agent-question-terminal` | main/agent-asks.js | main window | the id of a held Claude Code AskUserQuestion; releases the hook without a decision so Claude Code can show the question in its terminal; an unknown id does nothing |
| `agent-programs` | main/agent-programs.js | main window | an optional agent id and deep (true or false); runs only where.exe and the profile's own program with --version and --help, and asks npm's public registry for the newest version of the profile's package; changes nothing |
| `brief-load` | main/brief.js | main window | a project name (cleaned by pdir); only reads its project.json |
| `brief-save` | main/brief.js | main window | the same, and the brief (cut to 2,000 characters), clearing a suggestion, or suggestions on or off; writes only project.json, as you |
| `notes-archive` | main/brief.js | main window | the same, and section headings that must be on that page; writes only that page and its history page, as you (page history keeps both) |
| `notes-sections` | main/brief.js | main window | a project name; only reads its "Project notes" page |
| `code-changes` | main/code.js | main window | a tab number; lists what changed in the folder that tab started in, without touching the Git of the person (a separate index file) |
| `code-file` | main/code.js | main window | a tab number and a path, refused outside the code folder of that tab; reads only |
| `code-info` | main/code.js | main window | nothing; reads settings and asks Git, Node.js, npm and Python for their versions |
| `code-make` | main/code.js | main window | a project id, a folder (or none: a new folder named after the project in the code home) and a Run command; refuses drives, the user folder, the workspace and overlapping links; writes only that project.json |
| `code-of` | main/code.js | main window | a project id (its code folder from its own project.json); reads Git, changes nothing |
| `code-open-url` | main/code.js | main window | a web address, opened only if it is on this PC (localhost) |
| `code-pick` | main/code.js | main window | nothing; the person picks a folder in the Windows folder window |
| `code-rerun` | main/code.js | main window | a tab number that is a Run tab, its command and whether to open the browser; ends what it started, then types the command |
| `code-set` | main/code.js | main window | a project id, one of its own linked folders (or none) and a Run command (one line, 300 characters); writes only that project.json |
| `code-stop` | main/code.js | main window | a tab number; ends the programs started by the cmd.exe of that tab |
| `comments-change` | main/comments.js | main window | the same, and one change (add, reply, resolve, reopen, delete); text and quote cut to their limits; writes only the page's comments file, as you |
| `comments-html-paint` | main/comments.js | main window | a page frame's address (must be a dwh: frame already in the window) and the comments to mark; runs the comment kit in that frame only |
| `comments-html-preview` | main/comments.js | main window | a page frame's address and one menu item's target (or none); outlines it in that frame only, never saved |
| `comments-html-scroll` | main/comments.js | main window | a page frame's address and a comment id; scrolls that frame only |
| `comments-load` | main/comments.js | main window | a project, page kind and page name (cleaned by pageFile/htmlFile); only reads its comments file |
| `conv-read` | main/conversation.js | main window | an agent id and a conversation id (must look like an id); only reads that agent's own record of the conversation, never writes |
| `convert-cancel` | main/convert.js | main window | no input; stops the conversion running now, if any |
| `convert-video` | main/convert.js | main window | a file inside that project's assets; runs only ffmpeg.exe from Doughnut Tools\ffmpeg, without a shell, writing a new MP4 beside the original (never over a file); one at a time |
| `ffmpeg-find` | main/convert.js | main window | no input; answers where ffmpeg.exe is in Doughnut Tools\ffmpeg (next to the workspace), if anywhere |
| `crew-act` | main/crews.js | main window | a project, a run id and a task id with approve, back (notes cut to 1,000 characters), add (a title) or remove; read fresh and written one change at a time |
| `crew-alive` | main/crews.js | main window | tab numbers; only reads their last signal |
| `crew-cancel` | main/crews.js | main window | a project and a run id; only a run waiting to start; types one line into the proposing agent's tab |
| `crew-list` | main/crews.js | main window | a project name (cleaned); only reads its crews folder |
| `crew-load` | main/crews.js | main window | a project and a run id (cleaned with safe); only reads |
| `crew-start` | main/crews.js | main window | a project, a run id and the crew's tab numbers with agent ids and names (cut to length, at most 12); only a run waiting to start or running; written one change at a time |
| `crew-stop` | main/crews.js | main window | a project and a run id; only a running run |
| `crew-summary` | main/crews.js | main window | a project and a run id; only a finished run, once; types one fixed request into the lead's tab |
| `deleted-list` | main/deleted.js | main window | nothing sent; only reads the held.json of each batch in Recently deleted |
| `deleted-remove` | main/deleted.js | main window | the same; each item goes back to its place (when free), then to the Recycle Bin |
| `deleted-restore` | main/deleted.js | main window | a batch in Recently deleted and an item number; only places inside the workspace; never overwrites something new, never into a deleted project |
| `hold-delete` | main/deleted.js | main window | names cleaned (pages, boards, files with their notes, and cards kept whole with their place); moved into the workspace's .recently-deleted folder only |
| `undo-delete` | main/deleted.js | main window | only a batch the app itself held; never overwrites something new with the same name |
| `file-info` | main/file-info.js | main window | a file inside that project's assets (no ".."); only reads its start (a .glb's JSON and picture headers, a .blend's first part); video and sound through ffprobe from Doughnut Tools, run without a shell |
| `asset-info` | main/files.js | main window, picture windows | no ".." parts; only looks |
| `asset-notes` | main/files.js | main window | a file's notes ("<file>.md" beside it); the name may sit in a model folder but never leaves assets |
| `asset-text` | main/files.js | main window, picture windows | a file inside that project's assets (no ".."); only reads, at most 1 MB from its start; a file with a NUL byte near the start counts as not text; allowed in picture windows |
| `create-board` | main/files.js | main window | title through slug |
| `create-page` | main/files.js | main window | title through slug |
| `create-project` | main/files.js | main window | title becomes a folder name through slug |
| `delete-asset` | main/files.js | main window | name cleaned; with its notes, to Recently deleted |
| `delete-board` | main/files.js | main window | names cleaned; to Recently deleted |
| `delete-page` | main/files.js | main window | names cleaned; to Recently deleted |
| `delete-project` | main/files.js | main window | project name cleaned; to Recently deleted |
| `import-asset` | main/files.js | main window | a file path from a drop (Windows gives it, not typed); files only, never folders; copied into that project's assets, an identical file there is reused |
| `link-folder` | main/files.js | main window | folder from the Windows picker; refuses drives, your user folder and the workspace |
| `links-status` | main/files.js | main window | nothing sent |
| `list-projects` | main/files.js | main window, picture windows | nothing sent |
| `load-board` | main/files.js | main window | names cleaned |
| `load-pages` | main/files.js | main window, picture windows | project name cleaned |
| `notes-list` | main/files.js | main window | project name cleaned; only looks |
| `open-file` | main/files.js | main window | file name cleaned; programs, scripts, shortcuts and disk images refused (also with dots or spaces at the end, or a hidden stream) |
| `open-linked` | main/files.js | main window | only a folder already linked to that project |
| `open-pdf` | main/files.js | main window | .pdf from inside that project's assets only; opens in its own sandboxed window with no access to the app, links go to the browser |
| `pick-files` | main/files.js | main window | files from the Windows picker; "Any file…" copies them into assets in the background |
| `project-files` | main/files.js | main window | project name cleaned |
| `project-images` | main/files.js | main window | project name cleaned |
| `read-asset` | main/files.js | main window, picture windows | .glb only, inside assets, up to 250 MB |
| `relink-asset` | main/files.js | main window | name cleaned; file from the Windows picker |
| `rename-page` | main/files.js | main window | names cleaned, title through slug |
| `save-asset` | main/files.js | main window | file name reduced to letters, numbers, dot, dash |
| `save-asset-group` | main/files.js | main window | folder and file names cleaned |
| `save-asset-notes` | main/files.js | main window | the same check; text under 1 MB; empty sends the notes file to the Recycle Bin |
| `save-board` | main/files.js | main window | names cleaned |
| `save-page` | main/files.js | main window | project and page names cleaned |
| `search-words` | main/files.js | main window | only the words to look for (up to 200 characters); reads the workspace, changes nothing |
| `set-pinned` | main/files.js | main window | project name cleaned (safe) |
| `show-in-folder` | main/files.js | main window | names cleaned |
| `unlink-folder` | main/files.js | main window | only removes a link from the list |
| `update-project` | main/files.js | main window | only known fields, numbers clamped |
| `watch-pages` | main/files.js | main window | project name cleaned |
| `watch-workspace` | main/files.js | main window | nothing sent |
| `handover-save` | main/handover.js | main window | a hand over note (title, agent, project, fullness, the note, the tab's changes): only writes one new file in Agent files\Hand overs, its name made safe and cut short, its text cut at 60,000 characters |
| `history-list` | main/history.js | main window | a project, kind (page, html, board, asset) and name; only reads |
| `history-plan` | main/history.js | main window | the same plus version numbers; only reads |
| `history-restore` | main/history.js | main window | the same; writes a kept version back to its own place only (cleaned names, never outside the project) |
| `history-session` | main/history.js | main window | a tab number; only reads this run's changes |
| `history-show` | main/history.js | main window | the same plus a version number; only reads |
| `history-space` | main/history.js | main window | nothing sent; only counts |
| `history-undo` | main/history.js | main window | the same plus "part" or "whole" and an optional card id; writes back to its own place, or moves it to Recently deleted |
| `html-page-delete` | main/html-pages.js | main window | the same check; to Recently deleted |
| `html-page-save` | main/html-pages.js | main window | the same check; the page must already exist; text up to 5 MB |
| `html-page-text` | main/html-pages.js | main window | the same check; only reads, up to 5 MB |
| `html-page-url` | main/html-pages.js | main window | an .html page in that project's pages folder (its name only, no folders); answers its address in the sealed box (dwh:, one code per project) |
| `keys-list` | main/keys.js | main window | nothing; the key store's names, what each is for and when used (never a value) |
| `keys-remove` | main/keys.js | main window | a name; removes that one secret |
| `mcp-answer` | main/mcp-server.js | main window | only answers a question the app is waiting on |
| `notice-show` | main/notices.js | main window | a title and a line of text (cut to 120 and 300 characters) for a Windows notification, shown silently; a taskbar flash only while the window is not in front |
| `tool-pin-check` | main/pins.js | main window | name looked up; starts its saved command only to list its tools |
| `tool-pin-decide` | main/pins.js | main window | name looked up; only approve (the new look becomes the approved one) or off |
| `tool-pin-diff` | main/pins.js | main window | name looked up; read only |
| `plugin-screen-call` | main/plugin-helpers.js | main window | plugin id looked up; only a running plugin whose label adds "screen", and only its own named jobs |
| `plugin-status` | main/plugin-helpers.js | main window | nothing sent |
| `plugin-switch` | main/plugin-helpers.js | main window | id looked up |
| `addon-approve` | main/plugins.js | main window | id and fingerprint must match what was shown |
| `addon-reject` | main/plugins.js | main window | id looked up; to the Recycle Bin |
| `addon-script` | main/plugins.js | main window, picture windows | id looked up; code only if it still matches its approved fingerprint |
| `addon-uninstall` | main/plugins.js | main window | id looked up; to the Recycle Bin |
| `addons-info` | main/plugins.js | main window | nothing sent |
| `addons-open` | main/plugins.js | main window | nothing sent |
| `addons-pending` | main/plugins.js | main window | nothing sent |
| `list-plugins` | main/plugins.js | main window, picture windows | nothing sent |
| `pick-file` | main/plugins.js | main window | Windows' own file picker; extensions plain words only; returns only the path you picked |
| `plugin-data-load` | main/plugins.js | main window | plugin id cleaned; only its own file in "Plugin data" |
| `plugin-data-save` | main/plugins.js | main window | plugin id cleaned; JSON, 5 MB at most; refused if saved from an older version |
| `restart-app` | main/plugins.js | main window | nothing sent |
| `startup-done` | main/plugins.js | main window | nothing sent |
| `preview-get` | main/previews.js | main window | a file inside that project's assets (no ".."); answers with a picture from the cache next to the workspace; a .blend's own preview is read from its start; a PDF is photographed in a hidden sandboxed window that cannot navigate or open windows |
| `preview-save` | main/previews.js | main window | a .glb or .gltf inside that project's assets; a PNG data address under 2 MB that Electron can read as a picture |
| `clipboard-read` | main/programs.js | main window | nothing sent |
| `clipboard-write` | main/programs.js | main window | text only |
| `launch-program` | main/programs.js | main window | only your approved list (or, if you allowed it, a full .exe path, asking every time) |
| `pick-program` | main/programs.js | main window | from the Windows picker (.exe) |
| `agent-file-remove` | main/rules.js | main window | only a plain .md name in Agent files, never a rules file or the brief |
| `agent-file-write` | main/rules.js | main window | only a plain .md name in Agent files, never a rules file or the brief; text under 200 KB |
| `guides-sync` | main/rules.js | main window | plain .md names only, written only inside Agent files/Guides; removes guides nobody keeps |
| `sync-agent-files` | main/rules.js | main window | text, written into the rules files |
| `app-about` | main/settings.js | main window | nothing sent |
| `fetch-meta` | main/settings.js | main window | web addresses only; 6 seconds and 200 KB at most; picture address must be a web address |
| `get-system-info` | main/settings.js | main window | nothing sent |
| `licences-open` | main/settings.js | main window | nothing sent; opens the app’s licences folder |
| `load-brief` | main/settings.js | main window | nothing sent |
| `load-settings` | main/settings.js | main window, picture windows | nothing sent |
| `log-problem` | main/settings.js | main window | text only, into debug/problems.log |
| `open-url` | main/settings.js | main window | web addresses only, in your browser; a link to one of its own HTML pages opens it in the app |
| `open-workspace` | main/settings.js | main window | nothing sent |
| `read-problems` | main/settings.js | main window | a number |
| `save-brief` | main/settings.js | main window | text only |
| `save-report` | main/settings.js | main window | text, into the debug folder |
| `save-screenshot` | main/settings.js | main window | nothing sent |
| `save-settings` | main/settings.js | main window | written as JSON |
| `set-spellcheck` | main/settings.js | main window | on or off |
| `set-zoom` | main/settings.js | main window | clamped 0.7 to 1.6 |
| `storage-list` | main/settings.js | main window | nothing sent; only reads the sizes of the app’s own fixed folders |
| `storage-open` | main/settings.js | main window | one of the app’s fixed folder names; never a path |
| `theme-export` | main/settings.js | main window | a name and three colours, each checked as #rrggbb; the person picks where it is saved |
| `theme-import` | main/settings.js | main window | nothing, or a dropped .json file’s path; only a name and three checked colours come back |
| `skill-approve` | main/skills.js | main window | name looked up in the held list |
| `skill-create` | main/skills.js | main window | name: small letters, numbers, dashes |
| `skill-folder` | main/skills.js | main window | name cleaned |
| `skill-reject` | main/skills.js | main window | name looked up in the held list |
| `skill-remove` | main/skills.js | main window | name looked up |
| `skill-save` | main/skills.js | main window | name looked up |
| `skill-switch` | main/skills.js | main window | name looked up |
| `kit-preview` | main/style-kit.js | main window | a project name (cleaned); only reads the style kit, standard and the project’s own |
| `kit-remove` | main/style-kit.js | main window | a project name (cleaned); only that project’s kit.css, to the Recycle Bin |
| `kit-theme` | main/style-kit.js | main window | the current theme's colours for the style kit: only names like --bg, and only plain colour values (no quotes, semicolons, braces or url()) |
| `agent-convs` | main/terminals.js | main window | agent id looked up in the profiles |
| `agent-signed-in` | main/terminals.js | main window | takes an agent id only; the command comes from that agent's checked profile ("signedIn", plain options only) |
| `conv-exists` | main/terminals.js | main window | conversation id checked against its agent's pattern |
| `detect-agents` | main/terminals.js | main window | program names: letters, numbers, dot, dash only |
| `pty-conv` | main/terminals.js | main window | looked up in the app's own list |
| `pty-create` | main/terminals.js | main window | runs the command it is given: the screen is the app itself (see "Trust" above); a first message goes last, in double quotes, without quotes, % or line breaks |
| `pty-kill` | main/terminals.js | main window | session number must be a number |
| `pty-project` | main/terminals.js | main window | session number must be a number |
| `pty-resize` | main/terminals.js | main window | only a terminal the app started |
| `pty-write` | main/terminals.js | main window | only to a terminal the app started |
| `sessions-load` | main/terminals.js | main window | nothing sent |
| `sessions-save` | main/terminals.js | main window | written as JSON to sessions.json; the tab titles (second part) are only kept in memory, for the activity log |
| `claude-ask-again` | main/tools.js | main window | only removes a name from Claude Code's "no" list |
| `sync-tools` | main/tools.js | main window | nothing sent |
| `tool-agents` | main/tools.js | main window | names looked up |
| `tool-approve` | main/tools.js | main window | id looked up in the waiting list; its options can only keep it off or give it to every agent that takes MCP servers |
| `tool-browse` | main/tools.js | main window | from the Windows picker |
| `tool-projects` | main/tools.js | main window | name looked up; project ids kept only if the project exists, anything else means every project |
| `tool-reject` | main/tools.js | main window | id looked up |
| `tool-remove` | main/tools.js | main window | name looked up |
| `tool-save` | main/tools.js | main window | from the app's own form; names checked |
| `tool-switch` | main/tools.js | main window | name looked up |
| `tool-test` | main/tools.js | main window | name looked up; runs that tool's saved command |
| `tools-switch-many` | main/tools.js | main window | names looked up |
| `watch-tools` | main/tools.js | main window | nothing sent |
| `update-check` | main/updates.js | main window | a yes or no (check now even if checked today); only reads GitHub releases of the public releases repository |
| `update-install` | main/updates.js | main window | nothing sent; fetches the selected app release only after the person clicks; requires a packaged Windows build and verifies the signed manifest and installer against the bundled Doughnut public key |
| `update-start` | main/updates.js | main window | whether the person has the check on |
| `update-state` | main/updates.js | main window | nothing sent; current in-app update download state only |
| `usage-list` | main/usage.js | main window | a time; only reads workspace/usage.json |
| `usage-read` | main/usage.js | main window | a list of open tabs (at most 60): keys must be plain ids, conversation ids must look like ids, titles and names are cut short; only reads the agents' own records and writes workspace/usage.json |
| `open-outside` | main/versions.js | main window | a full path from a "made from" line; programs, scripts and shortcuts refused (the open-file list), hidden streams refused; opened in its own program |
| `used-in` | main/versions.js | main window | a project and a file name; only reads |
| `versions-list` | main/versions.js | main window, picture windows | a project name (cleaned); only reads |
| `versions-make` | main/versions.js | main window | a project, a name (cleaned for a file name) and file names (reduced to plain names); a new file in assets only |
| `versions-save` | main/versions.js | main window | a project, a group name (cleaned with safe) and the group: file names reduced to plain names in assets, notes cut to 200 characters, at most 200 versions; only an existing group |
| `menu-state` | main/window.js | main window | malformed parts left out |
| `show-menu` | main/window.js | main window | two numbers |
| `backup-now` | main/workspace.js | main window | nothing sent |
| `do-workspace` | main/workspace.js | main window | only the place plan-workspace checked just before |
| `pick-folder` | main/workspace.js | main window | from the Windows picker |
| `plan-workspace` | main/workspace.js | main window | folder from the Windows picker, checked (not Program Files, not inside itself) |
| `setup-agents` | main/workspace.js | first-start window only | nothing sent; looks up the known agents’ commands (plain names only) with where.exe, and reads the graphics card from Windows’ records for the local agent |
| `setup-browse` | main/workspace.js | first-start window only | from the Windows picker, checked |
| `setup-check` | main/workspace.js | first-start window only | a folder, checked like setup-start but without finishing |
| `setup-info` | main/workspace.js | first-start window only | nothing sent |
| `setup-quit` | main/workspace.js | first-start window only | nothing sent |
| `setup-start` | main/workspace.js | first-start window only | folder checked again (not Program Files, writable, empty or a workspace), and the first-start answers: only known settings, each a short string; agents to install are plain ids, each asking first |
| `workspace-info` | main/workspace.js | main window, picture windows | nothing sent |
