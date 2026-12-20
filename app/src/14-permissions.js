// ---------- agent permissions: switches in Settings, and the rules file agents read ----------
const PERM_DEFAULTS = { openPrograms: false, autoAssets: false, autoEdit: true, screenshots: false, otherPrograms: false, checkInOn: true, checkIn: 15 };
const perm = (k) => {
  const p = state.settings.perm || {};
  if (k === 'checkIn') return Math.max(1, Number(p.checkIn) || PERM_DEFAULTS.checkIn);
  return p[k] === undefined ? PERM_DEFAULTS[k] : p[k];
};
const setPerm = (k, v) => { state.settings.perm = { ...(state.settings.perm || {}), [k]: v }; persistSettings(); syncAgentRules(); };
const PERM_ITEMS = [
  { k: 'openPrograms', label: 'Open approved programs without asking', lock: true, critical: true, group: 'care',
    desc: 'Lets agents, and links on pages, start the programs on your approved list (such as Blender) without asking you first. Off: the app asks before opening one, and agents are told to ask.' },
  { k: 'otherPrograms', label: 'Allow programs that are not on the approved list', lock: true, critical: true, group: 'care',
    desc: 'Lets a page link start any program on your computer if it gives the full file path. The app shows the path and asks you every single time. Scripts are always blocked. Only turn this on if you trust the pages you open.' },
  { k: 'screenshots', label: 'Take screenshots of my screen', critical: true, group: 'care',
    desc: 'Agents may capture what is on your screen, which could include anything you have open. Off: they ask you to describe it or send a picture yourself.' },
  { k: 'autoAssets', label: 'Create assets without asking', group: 'daily',
    desc: 'On: agents may make models, images and other files they think the task needs. Off: they describe what they plan to make and wait for your yes. Turn it on to save time once you trust the task.' },
  { k: 'autoEdit', label: 'Edit project files without asking', group: 'daily',
    desc: 'On: agents may create and change pages and files inside the project folder as they work. Off: they ask before each change. Files outside the workspace are always off limits without asking.' }
];

// (Helper agents, the text-only helpers of the "helper" doorway, were retired after feature area, the maintainer 2026-11-24: whole jobs go
// to other agents as hand-overs through the crew tool instead; design notes)

// "About you" in Settings > About you (every box optional): one line telling agents who they are working with.
function aboutYouLine() {
  const s = state.settings, n = String(s.userName || '').trim(), pr = String(s.userPronouns || '').trim();
  const country = (COUNTRIES.find((c) => c[0] === s.userCountry) || [])[1] || '';
  const sub = country ? ((COUNTRY_REGIONS[s.userCountry] || []).find((r) => r[0] === s.userSubregion) || [])[1] || '' : '';
  const place = [sub, country].filter(Boolean).join(', ');
  if (!n && !pr && !place) return '';
  return `You are working with ${n || 'me'}${pr ? ' (pronouns: ' + pr.toLowerCase() + ')' : ''}` + (place ? `, in ${place}. Use the spelling, date style and time zone used there.` : '.');
}
// The rules speak for whoever uses the app, not one person (stage 10g; audit A5, 2026-10-20: they described the maintainer to everyone):
// how much agents explain, and how they treat money, come from Settings > About you. Unset, they read as before (new to this,
// free tools first), which also keeps the free-first cornerstone the default.
const EXPERIENCE_LINES = {
  new: '- I am new to this and learning by doing. Go in small steps, one thing at a time. Say what you are about to do and why, in plain words, before using a technical term, and explain a term the first time you use it.',
  some: '- I know the basics. Explain new or unusual terms briefly, and say in a line what you are about to do before you do it.',
  expert: '- I am experienced. Be concise: skip the basics and long explanations unless I ask, and say in a line what you are about to do.'
};
// Costs (the maintainer, 2026-11-17: "free first" and "paid is fine" read as both true): three distinct steps, each a different behaviour
const BUDGET_LINES = {
  only: '- Use free tools only. Do not suggest paid tools, accounts or services; if a job truly cannot be done for free, tell me so and stop. Avoid using a lot of my plan allowance (long autonomous runs, big downloads), keep work focused and do not repeat large searches.',
  free: '- Free first. Prefer free and open-source tools. Where a paid option is clearly better, you may suggest it alongside the free one, with what it costs, and ask before using it. Ask before anything that costs money or uses a lot of my plan allowance (long autonomous runs, big downloads). Keep work focused and do not repeat large searches.',
  best: '- Use the best tool for the job, free or paid. Ask before anything that costs money or uses a lot of my plan allowance (long autonomous runs, big downloads), saying what it costs. Keep work focused and do not repeat large searches.'
};
const experienceLine = () => EXPERIENCE_LINES[state.settings.userExperience] || EXPERIENCE_LINES.new;
const budgetLine = () => BUDGET_LINES[state.settings.userBudget === 'paid' ? 'best' : state.settings.userBudget] || BUDGET_LINES.free;
// ---------- files plugins keep in Agent files for agents to read (the "agent-file" doorway) ----------
// d.agentFiles.write(name, text, about): a markdown file in Agent files (such as Catalogue.md), plus one line in the rules
// saying what it is (about), so agents know to read it. Switching the plugin off removes the file and the line. about null:
// a part of another of the plugin's files, which says when to read it, so it gets no line of its own (the Catalogue's types).
const AGENT_FILES = [];   // { name, about, from }
function writeAgentFile(name, text, about, from) {
  const have = AGENT_FILES.find((x) => x.name === name);
  if (have && have.from !== from) throw new Error(`the file "${name}" in Agent files belongs to another plugin`);
  if (about !== null && (typeof about !== 'string' || !about.trim() || about.length > 200)) throw new Error(`"${name}" needs a short "about" line (under 200 characters) for the rules agents read, or null for a part of another file`);
  const line = about === null ? null : about.trim();
  if (!have) { AGENT_FILES.push({ name, about: line, from }); pluginAdded(from, 'agent-file', name); syncAgentRules(); }
  else if (have.about !== line) { have.about = line; syncAgentRules(); }
  return window.api.agentFileWrite(name, text);
}
function removeAgentFiles(pid, names) {
  names.forEach((n) => { const i = AGENT_FILES.findIndex((x) => x.name === n && x.from === pid); if (i >= 0) { AGENT_FILES.splice(i, 1); window.api.agentFileRemove(n).catch(() => {}); } });
  syncAgentRules();
}
DOORWAYS['agent-file'] = { prop: 'agentFiles', make: (pid) => Object.freeze({ write: (name, text, about) => Promise.resolve().then(() => writeAgentFile(name, text, about, pid)) }), live: true, off: removeAgentFiles };
// Blender MCP's own advice goes in only while a Blender MCP server is switched on in the Tools tab (in Guides/Programs.md).
const blenderMcpOn = () => ((state.tools && state.tools.tools) || []).some((t) => t.on && !t.held && (t.name === 'blender' || /blender/.test(t.detect || '')));
// Budget: every agent reads this file at the start of every session, so it costs time and allowance each time. Since the
// context ladder (feature area, 2026-10-28) it holds only what nearly every job needs; the rest is in guides (14c-guides.js).
// The part the app writes (everything but your brief and About me) should stay under RULES_BUDGET characters, checked by the
// test kit with every plugin and setting that adds text switched on. A new instruction goes on the cheapest rung that works
// (a tool's answer, its description, a guide) and only lands here if nearly every job needs it.
const RULES_BUDGET = 8000;
function buildAgentRules() {
  const yes = (k) => perm(k), n = perm('checkInOn') ? perm('checkIn') : 0;
  const progs = (state.settings.programs || []).map((x) => x.name);
  const linked = (state.projects || []).flatMap((pr) => (pr.links || []).map((lk) => `  - ${pr.title}: \`${lk.path}\`${lk.missing ? ' (missing right now)' : ''}`));
  const L = ['# Rules for agents in this workspace', '',
    'This workspace belongs to the person described below. Read this file at the start of every session. Follow it unless they tell you otherwise in the chat.', '',
    '## About me', ...(aboutYouLine() ? [aboutYouLine(), ''] : []), (brief.value || '').trim() || '(not written yet)', '',
    '## How the workspace is laid out',
    '- Two folders: `Project files/` (one folder per project, each with `boards/`, `pages/` for markdown pages and `assets/` for files) and `Agent files/`, where you start (these rules, my brief and `Guides/`). So my projects are at `../Project files/<project name>`.',
    '- Your session file (its path is in the environment variable `DOUGHNUT_SESSION`) names the project I had open when your session began, and its linked folders. Its first line labels your tab: when you start working on a different project, change only that line, to `Project: <project name>` (or `Project: none`). If it says none, or I mention another project, ask or look in `Project files/`.',
    '- Linked folders are real folders elsewhere on my computer that belong to a project (a Godot project, say). Work in them where they are; never move, copy or reorganise them into the workspace.',
    ...(linked.length ? ['  Linked folders right now:', ...linked] : ['  (No folders are linked yet.)']),
    '- Memory: each project has my brief for it and a "Project notes" page shared by every agent; the app shows you both the first time you work in a project. Keep the notes current (where things stand, decisions, next steps), and put anything worth remembering there, not only in your own memory, which other agents and I cannot see. Before a task, also look in `pages/` for pages on the topic and build on them.', '',
    ...guideIndex(),
    '## The app and its tools',
    '- The app has its own MCP server, "doughnut". Use its tools to read and change projects, boards and pages (tidy summaries, cheaper than the raw files). To show me something, including a picture or other result, use show_in_app, never just a path or markdown. If its tools are missing or fail, tell me, and never change projects, boards, pages or comments by editing their files instead (the app cannot check or log that). Never look for the app\'s program files, run its MCP program yourself, or try to start, drive or fix the app.',
    '- Do not edit MCP configuration files yourself or write/register MCP server code. When I ask you to add or edit a local stdio server, use manage_mcp_server; every change waits for my approval. If a task needs a tool that is missing or switched off, explain the gap and suggest a suitable MCP server; use ask_for_tool for an installed server that is off. Never invent or save credentials in server settings.', '',
    '## How to work with me',
    experienceLine(),
    '- Before anything I must approve (a command, a web page, a download), say in one plain line what it does and why. Prefer the simplest approach that works. Do not add features, libraries or files I did not ask for.',
    '- When there is a real choice (which tool, which approach), give me two or three options with a recommendation and the trade-off, so I can answer in one reply. Do not ask a string of separate questions.',
    '- Be honest. If my idea has a problem, or you are not sure, say so. Do not agree just to be agreeable, and do not claim something works until you have checked it.',
    budgetLine(),
    '- I use Windows. Give commands for PowerShell and paths in Windows style. Never install software, change system settings or run scripts you downloaded without asking me first.',
    '- Never put passwords, API keys or private details into a page, a board or a file in this workspace.',
    '- Never name a video, tutorial, forum post, website or book unless you have opened it yourself and have its real address. If you cannot check one, leave it out. Do not name sources from memory.',
    '- Finish what you write. Put one short note at the top of a page about anything you could not check, and do not repeat "unchecked" or "not tested" after individual points. A page full of hedges is not useful to me.',
    '- Never write a program\'s version, menus or shortcuts from memory: check the program itself first (`Guides/Programs.md`).', '',
    '## What you may do without asking (my settings)',
    `- Open programs: ${yes('openPrograms') ? 'yes, you may open programs on my approved list' + (progs.length ? ' (' + progs.join(', ') + ')' : '') + ' if the task needs them.' : 'ask me first. Do not start programs yourself.'}`,
    `- Create assets (models, images, files): ${yes('autoAssets') ? 'yes, make what the task needs.' : 'describe what you plan to make and wait for my yes.'}`,
    `- Edit files in this project folder: ${yes('autoEdit') ? 'yes.' : 'ask before each change.'}`,
    `- Linked project folders: ${yes('autoEdit') ? 'treat them like the project folder, so you may edit them for the task.' : 'ask before each change.'} Take extra care: they hold real work, and nothing in them is backed up by this app unless you tell me.`,
    '- Any other files outside the workspace folder and the linked folders: never change them without asking.',
    `- Screenshots of my screen: ${yes('screenshots') ? 'yes, when it helps you see my progress. Save useful ones into the page.' : 'ask me first.'}`,
    `- Check-ins: ${n > 0 ? `after about every ${n} steps (a step is one action such as running a command or editing a file), stop, say briefly what you have done and what comes next, and wait for me to say go on.` : 'no automatic pauses, but stop and ask whenever you are unsure.'}`, '',
    '## Always',
    '- Never use force pushes or delete history in Git. Commit only when I ask you to.',
    '- Save files you download straight into the project\'s `assets/` folder, never your own temporary folder.',
    '- Deleting: in the app, use the delete tool, only for what the task needs. Never delete other files without asking. End with a brief summary; mention deletions only when you deleted something or I ask.',
    '- If something fails, say what happened and what you would try next, instead of repeating the same action again and again.'];
  return L.join('\n') + '\n';
}
let rulesTimer;
const syncAgentRules = () => { clearTimeout(rulesTimer); rulesTimer = setTimeout(() => { try { window.api.syncAgentFiles(buildAgentRules()); syncGuides(); } catch (e) { /* not ready yet */ } }, 400); };   // the guides follow the same settings (14c-guides.js)
brief.addEventListener('input', syncAgentRules);
