// Every screen of the app, and how the test kit opens it (feature area, the final design check, 2026-11-29). Used by
// checks/18-screens.mjs, which opens each in turn on the test copy, checks it (accessibility, target sizes, keyboard) and,
// with KIT_SHOTS=1, takes its pictures. Add a screen here whenever one is added to the app, so the check covers it.
// Each entry: id (the picture's name), area, name (as the person would call it), open(p, t) and optional root (the part
// to check; the whole window when left out). open() never waits for a pop-up's answer: pop-ups are started without await.
const J = JSON.stringify;
const go = (p, code) => p.ev(`(async () => { ${code} })().then(() => 1)`);
const fire = (p, code) => p.ev(`(${code}, 1)`).catch(() => 0);   // starts a pop-up without waiting for its answer
const board = (p) => go(p, `await openProject('sample-project', 'ideas')`);
const page = (p, id = 'welcome') => go(p, `await openProject('sample-project'); await openPage('sample-project', ${J(id)})`);
const tab = (p) => go(p, `if (!agentState.sessions.some((s) => s.title === 'Tour')) await startSession('Tour', null, 'shell', 'sample-project'); state.drawer = 'agent'; showSession(agentState.sessions.find((s) => s.title === 'Tour').id)`);
const settings = (id) => ({ id: 'settings-' + id, area: 'Settings', root: '#setdlg', open: (p) => fire(p, `openSettings(${J(id)})`) });
const DLG = '#dlg';

export const SCREENS = [
  // the frame and the first impression
  { id: 'launch', area: 'Frame', name: 'Launch page', open: (p) => go(p, `await goHome()`) },
  { id: 'launch-drawer', area: 'Frame', name: 'Launch page, Files tab open', open: (p) => go(p, `await goHome(); state.leftTab = 'files'; renderLeft()`) },
  { id: 'jump', area: 'Frame', name: 'Jump to (Ctrl+K)', root: DLG, open: (p) => go(p, `await goHome(); openJump()`) },
  { id: 'help-ask', area: 'Frame', name: 'Help: What you can ask for', root: DLG, open: (p) => fire(p, `helpAsk()`) },
  { id: 'help-keys', area: 'Frame', name: 'Help: Keyboard shortcuts', root: DLG, open: (p) => fire(p, `helpKeys()`) },
  { id: 'recent', area: 'Frame', name: 'Recent messages', root: DLG, open: (p) => go(p, `hint('A tour hint'); status('A tour status line'); problem('A tour problem', 'What went wrong.'); openRecent()`) },
  { id: 'new-project', area: 'Frame', name: 'New project', root: DLG, open: (p) => fire(p, `newProject()`) },
  { id: 'theme-maker', area: 'Frame', name: 'Theme maker', root: DLG, open: (p) => fire(p, `openThemeMaker()`) },
  { id: 'tools-tab', area: 'Frame', name: 'Tools tab', open: (p) => go(p, `await openProject('sample-project'); state.leftTab = 'tools'; renderLeft()`) },

  // boards and cards
  { id: 'board', area: 'Boards', name: 'A board', open: board },
  { id: 'board-timeline', area: 'Boards', name: 'A board as a timeline', open: (p) => go(p, `await openProject('sample-project', 'ideas'); const b = document.querySelector('[data-view="timeline"]'); if (b) b.click()`) },
  { id: 'new-board', area: 'Boards', name: 'New board', root: DLG, open: async (p) => { await board(p); await fire(p, `newBoard()`); } },
  { id: 'viewer-image', area: 'Boards', name: 'Viewer: a picture', open: async (p) => { await board(p); await go(p, `openBoardViewer(state.board.items.find((x) => x.file === 'sunrise.png').id)`); } },
  { id: 'project-settings', area: 'Boards', name: 'Project settings', root: DLG, open: async (p) => { await board(p); await fire(p, `editProject('sample-project')`); } },
  { id: 'project-notes', area: 'Boards', name: 'Project notes page', open: (p) => go(p, `await openProject('sample-project'); await openProjectNotes('sample-project')`) },

  // pages
  { id: 'page', area: 'Pages', name: 'A page, reading', open: (p) => page(p) },
  { id: 'page-contents', area: 'Pages', name: 'A page with Contents', open: async (p) => { await page(p); await go(p, `state.settings.commentsOpen = false; state.settings.pageSide = 'contents'; renderPage()`); } },
  { id: 'page-links', area: 'Pages', name: 'A page with Links', open: async (p) => { await page(p); await go(p, `state.settings.commentsOpen = false; state.settings.pageSide = 'links'; renderPage()`); } },
  { id: 'page-comments', area: 'Pages', name: 'A page with Comments', open: async (p) => { await page(p); await go(p, `state.settings.commentsOpen = true; renderPage()`); } },
  { id: 'page-history', area: 'Pages', name: 'A page with its History', open: async (p) => { await page(p); await go(p, `openHistoryDrawer()`); } },
  { id: 'page-edit', area: 'Pages', name: 'A page, editing', open: async (p) => { await page(p, 'scratch'); await go(p, `startEdit()`); } },
  { id: 'page-blocks', area: 'Pages', name: 'A page, editing, with the blocks sheet', open: async (p) => { await page(p, 'scratch'); await go(p, `startEdit(); showBlockSheet(true)`); } },

  // agents
  { id: 'chooser', area: 'Agents', name: 'The agent chooser', open: (p) => go(p, `await openProject('sample-project'); state.drawer = 'agent'; renderDrawer(); openChooser()`) },
  { id: 'agents-empty', area: 'Agents', name: 'The agent drawer with no sessions', open: (p) => go(p, `await openProject('sample-project'); for (const s of agentState.sessions.filter((x) => x.title === 'Tour')) closeSession(s.id); state.drawer = 'agent'; renderDrawer()`) },
  { id: 'terminal', area: 'Agents', name: 'An agent tab (terminal)', open: tab },
  { id: 'sessions-history', area: 'Agents', name: 'Sessions History', root: DLG, open: async (p) => { await tab(p); await fire(p, `openHistory()`); } },
  { id: 'changes', area: 'Agents', name: 'A tab\'s Changes', root: DLG, open: async (p) => { await tab(p); await fire(p, `openChanges(agentState.sessions.find((s) => s.title === 'Tour'))`); } },
  { id: 'usage', area: 'Agents', name: 'Usage view', open: (p) => go(p, `await openProject('sample-project'); openTool('usage')`) },
  { id: 'activity', area: 'Agents', name: 'Activity log', open: (p) => go(p, `await openProject('sample-project'); state.drawer = 'activity'; renderDrawer()`) },
  { id: 'agent-ask', area: 'Agents', name: 'An agent asks (Ask pop-up)', root: DLG, open: async (p) => { await board(p); await fire(p, `askAgentChange(990101, { action: 'add_card', project: 'Sample Project', board: 'Ideas', kind: 'note', show: 'A note from the tour', tags: [] }, 'A tour agent', null)`); } },
  { id: 'choices', area: 'Agents', name: 'An agent offers choices', root: DLG, open: async (p) => { await board(p); await fire(p, `showChoices(990102, { project: 'Sample Project', question: 'Which look?', options: [{ title: 'Warm', about: 'Soft and friendly', items: [{ kind: 'colour', hex: '#e39b17', name: 'Amber' }, { kind: 'text', text: 'Rounded corners, warm greys.' }] }, { title: 'Cool', items: [{ kind: 'colour', hex: '#3f86d6' }, { kind: 'text', text: 'Square corners, blue greys.' }] }] }, 'A tour agent')`); } },

  // tools
  { id: 'tool-new', area: 'Tools', name: 'Add a tool', open: (p) => go(p, `await openProject('sample-project'); openTool('__new', true)`) },
  { id: 'rules', area: 'Tools', name: 'What agents are told', root: DLG, open: (p) => fire(p, `viewRules()`) },

  // Settings, every tab
  ...['appearance', 'pages', 'code', 'agents', 'permissions', 'notifications', 'context', 'accounts', 'workspace', 'addons', 'trouble', 'about'].map(settings),

  // second batch (2026-11-29): the rest of the frame, menus and agent pop-ups
  { id: 'toasts', area: 'Frame', name: 'A hint and a problem toast', open: async (p) => { await board(p); await go(p, `hint('Card added.'); problemToast('Could not open the folder', 'It was moved or deleted.')`); } },
  { id: 'recently-deleted', area: 'Frame', name: 'Files tab with Recently deleted', open: (p) => go(p, `await openProject('sample-project'); state.leftTab = 'files'; state.settings.deletedOpen = true; await refreshDeleted(true); renderLeft()`) },
  { id: 'files-menu', area: 'Frame', name: 'A file\'s right-click menu', root: '#ctx', open: async (p) => { await board(p); await go(p, `const r = document.querySelector('#left .tw'); const b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + 20, clientY: b.top + 8 }))`); } },
  { id: 'card-menu', area: 'Boards', name: 'A card\'s right-click menu', root: '#ctx', open: async (p) => { await board(p); await go(p, `const c = document.querySelector('.card'); const b = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: b.left + 30, clientY: b.top + 30 }))`); } },
  { id: 'card-info', area: 'Boards', name: 'A card\'s "i" side', open: async (p) => { await board(p); await go(p, `const b = document.querySelector('.card .infobtn'); if (!b) throw new Error('no i button'); b.click()`); } },
  { id: 'catalogue', area: 'Tools', name: 'The Catalogue', open: async (p) => { await board(p); await go(p, `state.leftTab = 'tools'; renderLeft(); document.querySelector('.left .lfoot .browsebtn').click()`); } },
  { id: 'html-page', area: 'Pages', name: 'An HTML page', open: async (p, t) => {
    const fs = await import('node:fs'), path = await import('node:path');
    fs.writeFileSync(path.join(t.ROOT, 'Project files', 'sample-project', 'pages', 'tour.html'), '<!doctype html><title>Tour page</title><h1>A sealed page</h1><p>Made by an agent.</p>');
    await go(p, `await refreshProjects(); await openProject('sample-project'); await openHtmlPage('sample-project', 'tour')`);
  } },
  { id: 'agent-page', area: 'Settings', name: 'An agent\'s own page in Settings', root: '#setdlg', open: async (p, t) => { await fire(p, `openSettings('agents')`); await t.sleep(1500); await go(p, `document.querySelector('#setdlg .agprog.agopen .agpinfo').click()`); } },
  // Hand over needs an agent to propose it through the crew tool: pictured and checked by checks/16zn-handover.mjs, not toured here.
  { id: 'code-setup', area: 'Agents', name: 'An agent asks to set up code', root: DLG, open: async (p) => { await board(p); await fire(p, `askCodeSetup(990103, { project: 'Sample Project', folder: 'new', home: 'C:\\\\Code', run: '', moving: false, why: 'You asked for a small app, so it needs a code folder.', agent: 'Codex' }, null)`); } },

  // the small pop-ups everything shares
  { id: 'confirm', area: 'Pop-ups', name: 'A confirm', root: DLG, open: (p) => fire(p, `confirmBox('Delete board?', 'The board and its cards go to Recently deleted.', 'Delete board', true)`) },
  { id: 'question', area: 'Pop-ups', name: 'A question', root: DLG, open: (p) => fire(p, `ask('Rename board', [{ key: 'title', label: 'Board name', value: 'Ideas' }], 'Rename')`) },
  { id: 'choice', area: 'Pop-ups', name: 'A choice', root: DLG, open: (p) => fire(p, `choiceBox('Which version?', 'Keep one.', ['Theirs', 'Mine'])`) },
];
