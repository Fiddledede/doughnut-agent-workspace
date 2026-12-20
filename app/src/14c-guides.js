// ---------- guides for agents: the context ladder (feature area, agreed with the maintainer 2026-10-28; design notes.md, "What agents read, and when") ----------
// The rules file (14-permissions.js) is read at the start of every session by every agent, so it holds only what nearly every
// job needs. Everything for one kind of job is a guide in "Agent files/Guides/", read when that job comes up; the rules list
// each guide with one line saying when to read it. Cheaper still: a tool's own answer teaches the next step (main/mcp-tools.js).
// Guides come from three places: the app's own (APP_GUIDES below), "Page blocks.md" and "Page kit.md" (written by
// 12d-block-guide.js and main/style-kit.js), and plugins through the "agent-file" doorway (AGENT_FILES, such as the Catalogue).
// Each guide is rebuilt whenever the rules are (settings and switched-on features change what it says).
const GUIDE_BUDGET = 9000;   // characters for each of the app's own guides (checked by the test kit), so none grows into a second rules file

// when: finishes "read it ..." in the index; on(): whether it applies now; text(): the guide itself
const APP_GUIDES = [
  { name: 'Pages.md', when: 'before writing or changing a page', on: () => true, text: pagesGuide },
  { name: 'Files and downloads.md', when: 'before adding, downloading or using a file in a project\'s `assets/`', on: () => true, text: filesGuide },
  { name: 'Add-ons.md', when: 'before finding, reviewing or helping add a Doughnut Workspace add-on', on: () => true, text: addonsGuide },
  { name: 'Programs.md', when: 'before an answer that depends on a program I have installed, or work in Blender', on: () => true, text: programsGuide },
  { name: 'Tools and skills.md', when: 'before showing me something, listing or changing MCP servers, or suggesting a skill', on: () => true, text: toolsGuide },
];
// guides written elsewhere in the app, listed with the app's own
const OTHER_GUIDES = [
  { name: 'Page blocks.md', when: 'before using layout blocks in a page (columns, callouts, tabs, galleries…)' },
  { name: 'Page kit.md', when: 'before writing an HTML page or designing a project\'s style' }
];
const guidesNow = () => [...APP_GUIDES.filter((g) => g.on()), ...OTHER_GUIDES.filter((g) => !g.on || g.on())];
function guideIndex() {
  const L = ['## Guides (in `Agent files/Guides/`: read the one that fits before you start that kind of job)'];
  guidesNow().forEach((g) => L.push(`- \`Guides/${g.name}\`: read it ${g.when}.`));
  AGENT_FILES.filter((f) => f.about !== null).forEach((f) => L.push(`- \`Guides/${f.name}\`: ${f.about}`));
  return [...L, ''];
}
// The app's own guides, written with the rules; any other file in Guides that nobody keeps any more is removed
function syncGuides() {
  const mine = APP_GUIDES.filter((g) => g.on()).map((g) => ({ name: g.name, text: g.text() + '\n' }));
  const keep = [...mine.map((g) => g.name), ...guidesNow().map((g) => g.name), ...AGENT_FILES.map((f) => f.name)];
  return window.api.guidesSync(mine, keep).catch(() => {});
}

function pagesGuide() {
  const html = state.settings.htmlPages !== false;
  return ['# Pages', '', 'Pages are markdown files in a project\'s `pages/` folder (`<name>.md`). The app shows them live and reloads them when the file changes. Write guides, notes and summaries as pages; do not edit board JSON files by hand unless I ask.', '',
    '## Writing them',
    '- Use the app\'s tools (write_page, edit_page) rather than the files: I see the change live, and may be asked to approve it. After writing or changing a page, look at it with page_picture (normal and narrow) and fix anything that looks wrong before saying you are done.',
    '- Remarks, questions and review notes about a page go in comments (the `comments` tool), never into the page\'s text: I see them beside the page. When read_page says a page has open comments, read them. Mark one completed only once you have made the change it asks for; reply to any you cannot do, saying why, and leave it open.',
    '- Each project\'s "Project notes" page is shared memory: where things stand, decisions, next steps, in `## ` sections, kept short. When the app says it is over its aim, move finished sections out with project_memory (archive): they go to "Project notes history 1", 2… with a link left. Never write the project\'s brief yourself: when the person tells you what the project is for, suggest one with project_memory (suggest_brief).',
    '- Link to another page with `[[Page title]]`. A page that does not exist yet shows as a link that offers to create it.',
    '- Show a picture with `![description](assets/<file>)`; link any file with `[name](assets/<file>)`.',
    '- A 3D model shows as a turnable viewer with `![Caption](assets/model.glb)`: a `.glb` (one self-contained file; Blender: File > Export > glTF 2.0, format glTF Binary) or a `.gltf` whose `.bin` and textures sit beside it in `assets/`. Do not claim a model displays correctly until I have confirmed it.',
    '- Video, sound and other files show the same way: `![Caption](assets/clip.mp4)` gives a player (MP4 or WebM video; MP3, WAV, OGG or FLAC sound), and a PDF or any other file gets a card that opens it.',
    '- Layout blocks (columns, callouts, collapsible sections, galleries, tabs, stats, badges, progress, steps, colours, link cards, before and after, parts of other pages, footnotes): read `Guides/Page blocks.md` before using them.',
    '- Optional: one line at the very top sets how the page looks: `<!-- doughnut: width=full, font=serif, size=18, spacing=1.8 -->` (width `full` or 480-1600 px; font sans, serif or mono; size 13-24; spacing 1.2-2.4).',
    '- To let me start an approved program from a page, write a link such as `[Open Blender](launch:Blender)`.',
    ...(html ? ['- Write markdown pages unless I ask for an HTML page (a showcase or wiki). Then read `Guides/Page kit.md` first, and use write_page with a page name ending in `.html`: a whole HTML document with its scripts inside, styled with the app\'s style kit so it follows my theme and the project\'s look. It runs in a sealed box: it can use its project\'s files as `../assets/<file>`, but nothing from the internet (no web fonts, no code from the web). To open one in a browser tool (such as Playwright), use the address read_page gives you, not the file. To link to another HTML page (in any project), use its `dwh:` link address from read_page: the browser address changes every time the app starts.']
      : ['- HTML pages are switched off here: write pages as markdown (.md) only.']), '',
    '## Pages as shared memory',
    // the maintainer's crew test 2026-11-15: notes pages talked about the agent's own checks, said "tap" and named sites without links
    '- A page is for its readers: notes about your own work (what you checked, what you could not see) go in the chat or a comment, not the page. Link every website you name. This is a desktop app: "click", not "tap". Keep it to the point unless I ask for more.',
    '- When I say "do something like page X", read that page first and follow its structure and tone. Update an existing page instead of making a near-duplicate.',
    '- When you finish a task, tell me in the chat what you did and changed; do not make a page for it. Only when I ask, or when I say we are stopping for now, write or add to a short summary page named `Session <date> - <topic>` (what we did, what I learned, what is left, where we left off, links to the pages and files involved), brief and easy to scan.',
    '- Step-by-step guides: number the steps, say what I should see after each important step, and mention a checkpoint to compare with. Put a short warning callout before anything hard to undo. Show images from `assets/` where they help.',
    '- Several agents may work in the same workspace at once. Before you overwrite a page, read its current text, because it may have changed. Leave pages that another agent is clearly writing alone.'].join('\n');
}
function filesGuide() {
  return ['# Files and downloads', '',
    '- Put files you make or download in the project\'s `assets/` folder, straight there, never your own temporary folder. If `curl` or `Invoke-WebRequest` fails to connect, use Node\'s `fetch`.',
    '- A file in `assets/` may have a notes file beside it, its name plus `.md` (`dragon.png.md`): what it is, where it came from, its licence and credit. Read it before using the file. When you add a file you downloaded or made, write its notes file with its source and licence; change other notes only when I ask.',
    ...(AGENT_FILES.some((f) => f.name === 'Catalogue.md') ? ['- For free pictures, textures, models, sounds and other sources, look in `Guides/Catalogue.md` first: it says which sources I have approved and which ones agents can download from.'] : []),
    '- **Where it came from:** a file you make from something else gets a first line `made from: …` in its notes file: another file in assets, a full path elsewhere on the PC (a `.blend`), or a web address. Anything brought in from outside always says its source.',
    '- **Versions:** tries at one thing (sketch V1, V2, V3) go in a version group with the `versions` tool, not as loose files. A board shows it with add_card kind `versions`; a page with `:::versions <name>` and `:::`. The group file (`<name>.versions.md` in assets) holds the order and `pick: N`; change the pick only when I ask.',
    '- **Renders and my own changes:** a render from Blender goes into assets and becomes the next version with `versions`, its notes saying `made from:` the .blend\'s full path. When I ask you to save my own work as a version, do the same with the file I name.',
    '- **Checking a file:** `file_info` gives its details (size, length, whether it has sound and plays in the app, a model\'s counts, a .blend\'s preview). Use it instead of guessing or asking me.',
    '- Deleting: use the app\'s delete tool, only for what the task needs; it keeps things 30 days in Recently deleted. A file a page or board still uses needs `even_if_used`, and you should say why. End with a brief summary; mention deletions only when you deleted something or I ask.',
    '- If a project needs a tool you do not have, explain the gap and suggest a suitable MCP server. You can list, add or edit local MCP servers with `manage_mcp_server`; use it only for the person\'s requested work, and wait for the app\'s approval before changing anything. Never author server code or send credentials through this tool.',
    '- Boards can be renamed with `rename_board`. Reading pages fill the window by default; set a fixed width of 960 px or more only when the person asks for one. For a new project, ask what the person wants first, then make a board or page; do not create a default board.'].join('\n');
}
function programsGuide() {
  const yes = perm('openPrograms'), progs = (state.settings.programs || []).map((x) => x.name);
  return ['# Programs', '',
    '- When an answer depends on a program I have installed (its version, shortcuts, menus), check that program yourself before writing, instead of writing from memory: ask the program itself (through its MCP server if it has one, or its own version command). Do not hunt through folders for it, and never guess a version.',
    `- ${yes ? 'You may start an approved program for the check' + (progs.length ? ' (' + progs.join(', ') + ')' : '') + '.' : 'Ask me before starting a program for the check.'} First look whether it is already running. If you started it only for the check, close it again when you are done; never close a program that was already open (I may have unsaved work).`,
    // where my approved programs are, so a version check never needs a search (a regression test 2026-10-28: Blender was closed)
    ...((state.settings.programs || []).filter((x) => x && x.path).length ? ['- Where my approved programs are (a version check such as `"<path>" --version` works even while the program is closed, without opening its window):',
      ...state.settings.programs.filter((x) => x && x.path).map((x) => `  - ${x.name}: \`${x.path}\``)] : []),
    ...(blenderMcpOn() ? ['', '## Blender (through Blender MCP)',
      '- Most of Blender MCP\'s tools need Blender open with its MCP add-on running (the manual and Python reference searches below do not). If one cannot connect, Blender is closed: for its version, use the path above (`--version`); for anything else, ask me to open it' + (perm('openPrograms') ? ', or open it yourself' : '') + '. Do not use its tools ending in `_for_cli` (they hung for 2 minutes in a test on 2026-10-28).',
      '- To look at your work in Blender, use Blender MCP\'s `get_screenshot_of_window_as_image` (the picture comes straight back to you, no file). Only use `render_thumbnail_to_path` or `render_viewport_to_path` when I ask for a render: Blender MCP saves those files in Blender\'s own temporary folder on C:, outside the folders you should read.',
      '- For Blender questions, search the manual with Blender MCP\'s `search_manual_docs` (and its Python reference with `search_api_docs`) before the website: they work offline, even with Blender closed, and the manual\'s website turns agents away.'] : [])].join('\n');
}
function addonsGuide() {
  return ['# Add-ons', '',
    '- Settings > Add-ons > Get add-ons lists official Doughnut releases that are not installed. Installed official add-ons appear in their category; updates are under Updates. Tell me to use that list when an official add-on fits the job, and explain what it adds before I install it.',
    '- To find another add-on, research its source, licence, maintainer, current status, prerequisites and requested powers. Link the source and explain what you could not verify. Doughnut does not install a third-party add-on directly from a URL.',
    '- To add one manually, use Settings > Add-ons > Open Doughnut Add-ons folder and copy the add-on folder there. The folder needs `plugin.json` and `plugin.js`. Then return to Settings > Add-ons: inspect the review, requested powers and code, and let me decide whether to approve it. A new or changed add-on does not run before approval.',
    '- You may explain the steps, compare sources, and review files I provide. Prepare candidate add-on code only when I specifically ask and you can read the current add-on format and supported doorways. If that guidance is unavailable, say so and do not guess. Never copy files into the Doughnut Add-ons folder, approve, or install an add-on for me.'].join('\n');
}
function toolsGuide() {
  return ['# Tools and skills', '',
    '## Showing me things',
    '- show_in_app opens a board, page or card on my screen, or a file in the app\'s viewer: give a picture or other result (a screenshot your browser tool saved, a render) by its path as `file`, and the app copies it into the project and opens it. Never answer with just a path or a markdown image for something I asked to see. If I was busy in the app, it only offers me a "Take me there" button, so say so.',
    '- offer_choices shows me 2 to 4 options side by side when my taste decides (a style, a layout, which of several files): small HTML mock-ups, or files from the project\'s assets.',
    '- An option can be a bundle judged together (`items`: a picture or mock-up first, then colours `#RRGGBB`, short `text`, other files; at most 6). Something that goes with every option (a music track, a shared palette) goes in `shared` once. Two decisions at once (a style, and a track) use `second`, not two panels.' +
      (PANEL_ITEMS.length ? ' Items plugins add: ' + PANEL_ITEMS.map((k) => `\`${k.id}\` (${k.name}${k.about ? ': ' + k.about : ''})`).join(', ') + ', written `{ kind, data }`.' : ''), '',
    '## MCP servers',
    '- Do not edit MCP configuration files yourself. If I ask you to add or change a server, use manage_mcp_server: list first if you need its current name, then add or edit. Each change waits for my approval and shows the command and arguments. A new server is enabled only for you and your tab\'s project; if the tab has no project, it applies to every project. Environment values are not accepted: never send keys, passwords or other secrets in command or argument values.',
    '- Installed servers that are off for your session are listed when you start (by the app\'s own server) and in your session file. If a job needs one, ask with ask_for_tool, saying why. If I say yes, your tab restarts with it once you finish your reply, and the conversation carries on.', '',
    '- An approved MCP server in the Catalogue that is not set up yet (Guides/Catalogue - MCP servers.md) can be suggested when a job would clearly go better with it: say why, in a sentence, and open its entry with show_in_app (catalogue: its id), where I can set it up or say no. Suggest the fewest servers that do the job: each one an agent loads costs tokens in every session of the project.', '',
    '## Skills',
    '- You may suggest a new skill by writing `<skills folder>/<name>/SKILL.md` here in Agent files (Claude Code: `.claude/skills`, Antigravity and Codex: `.agents/skills`), or improve one by editing its SKILL.md. The app holds every such change until I approve it, so tell me what you changed and why.'].join('\n');
}
