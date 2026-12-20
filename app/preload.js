const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);

contextBridge.exposeInMainWorld('api', {
  listProjects: call('list-projects'),
  createProject: call('create-project'),
  setPinned: call('set-pinned'),
  updateProject: call('update-project'),
  deleteProject: call('delete-project'),
  projectImages: call('project-images'),
  loadPages: call('load-pages'),
  projectFiles: call('project-files'),
  holdDelete: call('hold-delete'),
  restoreHeld: call('undo-delete'),
  deletedList: call('deleted-list'),
  deletedRestore: call('deleted-restore'),
  deletedRemove: call('deleted-remove'),
  savePage: call('save-page'),
  createPage: call('create-page'),
  renamePage: call('rename-page'),
  deletePage: call('delete-page'),
  openFile: call('open-file'),
  setZoom: call('set-zoom'),
  setSpellcheck: call('set-spellcheck'),
  syncAgentFiles: call('sync-agent-files'),
  syncTools: call('sync-tools'),
  toolSave: call('tool-save'),
  toolSwitch: call('tool-switch'),
  toolAgents: call('tool-agents'),
  toolsSwitchMany: call('tools-switch-many'),
  toolRemove: call('tool-remove'),
  toolApprove: call('tool-approve'),
  toolReject: call('tool-reject'),
  toolPinCheck: call('tool-pin-check'),
  guidesSync: call('guides-sync'),
  toolProjects: call('tool-projects'),
  toolPinDiff: call('tool-pin-diff'),
  toolPinDecide: call('tool-pin-decide'),
  claudeAskAgain: call('claude-ask-again'),
  toolBrowse: call('tool-browse'),
  toolTest: call('tool-test'),
  watchTools: call('watch-tools'),
  skillCreate: call('skill-create'),
  skillSave: call('skill-save'),
  skillSwitch: call('skill-switch'),
  skillRemove: call('skill-remove'),
  skillApprove: call('skill-approve'),
  skillReject: call('skill-reject'),
  skillFolder: call('skill-folder'),
  onToolsChanged: (cb) => ipcRenderer.on('tools-changed', (e, r) => cb(r)),
  pickProgram: call('pick-program'),
  launchProgram: call('launch-program'),
  backupNow: call('backup-now'),
  clipboardRead: call('clipboard-read'),
  clipboardWrite: call('clipboard-write'),
  pickFolder: call('pick-folder'),
  // code projects (feature area, main/code.js)
  codeOf: call('code-of'),
  codeSet: call('code-set'),
  codeChanges: call('code-changes'),
  codeFile: call('code-file'),
  codeStop: call('code-stop'),
  codeMake: call('code-make'),
  codePick: call('code-pick'),
  codeInfo: call('code-info'),
  codeRerun: call('code-rerun'),
  codeOpenUrl: call('code-open-url'),
  onCodeRunOpen: (cb) => ipcRenderer.on('code-run-open', (e, pid) => cb(pid)),
  onCodeChanged: (cb) => ipcRenderer.on('code-changed', (e, pid) => cb(pid)),           // an agent set up a code folder or Run command
  onCodeOpened: (cb) => ipcRenderer.on('code-opened', (e, pid, url, pty) => cb(pid, url, pty)),   // an agent opened the running app in the browser
  onCodeRunUrl: (cb) => ipcRenderer.on('code-run-url', (e, pid, url) => cb(pid, url)),    // a Run tab printed its web address
  onMcpCodeAsk: (cb) => ipcRenderer.on('mcp-code-ask', (e, n, ask) => cb(n, ask)),        // an agent asks to make a project a code project
  workspaceInfo: call('workspace-info'),
  logProblem: call('log-problem'),
  readProblems: call('read-problems'),
  planWorkspace: call('plan-workspace'),
  doWorkspace: call('do-workspace'),
  onBackupStatus: (cb) => ipcRenderer.on('backup-status', (e, s) => cb(s)),
  showInFolder: call('show-in-folder'),
  watchPages: call('watch-pages'),
  watchWorkspace: call('watch-workspace'),
  onWorkspaceChanged: (cb) => ipcRenderer.on('workspace-changed', (e, list) => cb(list)),
  usageRead: call('usage-read'),             // usage (main/usage.js): the open tabs' numbers now, and every agent's plan limits
  agentAskAnswer: call('agent-ask-answer'),  // an agent's own permission question (main/agent-asks.js): 'allow', 'deny', or '' when it was settled in its terminal
  onAgentAsk: (cb) => ipcRenderer.on('agent-ask', (e, a) => cb(a)),
  onAgentAskClosed: (cb) => ipcRenderer.on('agent-ask-closed', (e, c) => cb(c)),
  agentQuestionAnswer: call('agent-question-answer'),
  agentQuestionTerminal: call('agent-question-terminal'),
  onAgentQuestion: (cb) => ipcRenderer.on('agent-question', (e, a) => cb(a)),
  onAgentQuestionClosed: (cb) => ipcRenderer.on('agent-question-closed', (e, c) => cb(c)),
  handoverSave: call('handover-save'),       // hand over (main/handover.js): the note for the fresh conversation, saved in Agent files\Hand overs
  convRead: call('conv-read'),             // the conversation view (main/conversation.js): one conversation as items, from the agent's own record
  usageList: call('usage-list'),            // the Usage view's records since a time
  onUsageChanged: (cb) => ipcRenderer.on('usage-changed', () => cb()),   // Claude Code's status line just reported
  activityList: call('activity-list'),
  onActivity: (cb) => ipcRenderer.on('activity-added', (e, a) => cb(a)),   // one new line in the activity log (main/activity.js)
  onDeletedChanged: (cb) => ipcRenderer.on('deleted-changed', (e, many) => cb(many)),   // an agent deleted something (Recently deleted)
  historyList: call('history-list'),         // page history (main/history.js): the versions of one thing, newest first
  historyShow: call('history-show'),         // one version, with its changes against the one before
  historyRestore: call('history-restore'),
  historyPlan: call('history-plan'),         // what undoing some versions would mean
  historyUndo: call('history-undo'),
  historySession: call('history-session'),   // what one agent's tab changed in this run of the app
  historySpace: call('history-space'),
  commentsLoad: call('comments-load'),           // page comments (main/comments.js): beside the page, never in it
  commentsChange: call('comments-change'),
  commentsHtmlPaint: call('comments-html-paint'),   // marks inside a sealed HTML page, drawn from the background
  commentsHtmlScroll: call('comments-html-scroll'),
  commentsHtmlPreview: call('comments-html-preview'),   // outlines what a right-click menu item would comment on
  onCommentsChanged: (cb) => ipcRenderer.on('comments-changed', (e, x) => cb(x)),
  agentPrograms: call('agent-programs'),
  accountsList: call('accounts-list'),         // connected accounts (main/accounts.js) and the key store (main/keys.js): names only, never a value
  accountsSet: call('accounts-set'),
  accountsConnect: call('accounts-connect'),
  accountsFinish: call('accounts-finish'),
  accountsDisconnect: call('accounts-disconnect'),
  accountsCancel: call('accounts-cancel'),
  onAccountDone: (cb) => ipcRenderer.on('account-done', (e, x) => cb(x)),   // a sign-in that came back to the app's own address
  keysList: call('keys-list'),
  keysRemove: call('keys-remove'),     // the agents' programs: versions, Install and Update (main/agent-programs.js)
  briefLoad: call('brief-load'),             // a project's brief and notes page (main/brief.js)
  briefSave: call('brief-save'),
  notesSections: call('notes-sections'),
  notesArchive: call('notes-archive'),
  onBriefChanged: (cb) => ipcRenderer.on('brief-changed', (e, x) => cb(x)),
  versionsList: call('versions-list'),       // version groups (main/versions.js): "<Name>.versions.md" in assets
  versionsSave: call('versions-save'),
  versionsMake: call('versions-make'),
  usedIn: call('used-in'),                   // where a file or group shows: boards and pages
  openOutside: call('open-outside'),
  fileInfo: call('file-info'),
  crewList: call('crew-list'),               // crew runs (main/crews.js): list, load, start, cancel, stop, and the person's task actions
  crewLoad: call('crew-load'),
  crewStart: call('crew-start'),
  crewCancel: call('crew-cancel'),
  crewStop: call('crew-stop'),
  crewSummary: call('crew-summary'),
  crewAct: call('crew-act'),
  crewAlive: call('crew-alive'),
  onCrewPropose: (cb) => ipcRenderer.on('crew-propose', (e, n) => cb(n)),   // an agent proposes a crew: the setup panel
  onCrewUpdate: (cb) => ipcRenderer.on('crew-update', (e, n) => cb(n)),
  onCrewNews: (cb) => ipcRenderer.on('crew-news', (e, n) => cb(n)),
  onOpenHtmlLink: (cb) => ipcRenderer.on('open-html-link', (e, n) => cb(n)),
  onCrewFinishedAlone: (cb) => ipcRenderer.on('crew-finished-alone', (e, title) => cb(title)),               // what a file is: size, length, codecs, model counts (main/file-info.js)         // a "made from" file elsewhere on the PC (never programs or scripts)
  onHistory: (cb) => ipcRenderer.on('history-added', (e, h) => cb(h)),
  onAgentState: (cb) => ipcRenderer.on('agent-state', (e, id, sig) => cb(id, sig)),   // an agent's own signal: working, waiting, finished (main/notices.js)
  onNoticeOpen: (cb) => ipcRenderer.on('notice-open', (e, id) => cb(id)),             // a Windows notification was clicked
  noticeShow: call('notice-show'),
  onMcpAsk: (cb) => ipcRenderer.on('mcp-ask', (e, n, change) => cb(n, change)),          // an agent wants to change something
  onMcpAskCancel: (cb) => ipcRenderer.on('mcp-ask-cancel', (e, n) => cb(n)),           // nobody answered in time
  mcpAnswer: (n, answer) => ipcRenderer.send('mcp-answer', n, answer),
  onMcpShow: (cb) => ipcRenderer.on('mcp-show', (e, n, target) => cb(n, target)),     // an agent wants to show something
  onMcpToolAsk: (cb) => ipcRenderer.on('mcp-tool-ask', (e, n, ask) => cb(n, ask)),     // an agent asks for an MCP server its tab did not get
  onMcpChoices: (cb) => ipcRenderer.on('mcp-choices', (e, n, offer) => cb(n, offer)),   // an agent offers options to choose from
  onMcpChoicesCancel: (cb) => ipcRenderer.on('mcp-choices-cancel', (e, n) => cb(n)),
  onAgentOverlap: (cb) => ipcRenderer.on('agent-overlap', (e, info) => cb(info)),       // two agent sessions changed the same page or board
  onPagesChanged: (cb) => ipcRenderer.on('pages-changed', (e, pid) => cb(pid)),
  createBoard: call('create-board'),
  loadBoard: call('load-board'),
  saveBoard: call('save-board'),
  deleteBoard: call('delete-board'),
  saveAsset: call('save-asset'),
  saveAssetGroup: call('save-asset-group'),
  pickFiles: call('pick-files'),
  importAsset: call('import-asset'),
  assetNotes: call('asset-notes'),
  searchWords: call('search-words'),   // Jump to: words inside pages, cards and notes (main/files.js)
  saveAssetNotes: call('save-asset-notes'),
  notesList: call('notes-list'),
  openPdf: call('open-pdf'),
  assetText: call('asset-text'),
  previewGet: call('preview-get'),
  htmlPageUrl: call('html-page-url'),
  setKitTheme: call('kit-theme'),
  htmlPageText: call('html-page-text'),
  htmlPageSave: call('html-page-save'),
  htmlPageDelete: call('html-page-delete'),
  previewSave: call('preview-save'),
  ffmpegFind: call('ffmpeg-find'),
  convertVideo: call('convert-video'),
  convertCancel: call('convert-cancel'),
  onConvertProgress: (cb) => ipcRenderer.on('convert-progress', (e, p) => cb(p)),   // { pid, name, pct }
  pathOf: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },   // where a dropped file is on the PC ('' for a pasted one)
  pluginDataLoad: call('plugin-data-load'),
  pluginDataSave: call('plugin-data-save'),
  onPluginDataChanged: (cb) => ipcRenderer.on('plugin-data-changed', (e, id, from) => cb(id, from)),
  agentFileWrite: call('agent-file-write'),
  agentFileRemove: call('agent-file-remove'),
  deleteAsset: call('delete-asset'),
  relinkAsset: call('relink-asset'),
  loadSettings: call('load-settings'),
  listPlugins: call('list-plugins'),
  restartApp: call('restart-app'),
  pluginStatus: call('plugin-status'),
  pluginSwitch: call('plugin-switch'),
  startupDone: call('startup-done'),
  addonsPending: call('addons-pending'),
  addonsInfo: call('addons-info'),
  addonsOpen: call('addons-open'),
  addonScript: call('addon-script'),
  addonApprove: call('addon-approve'),
  addonReject: call('addon-reject'),
  addonUninstall: call('addon-uninstall'),
  addonsOfficial: call('addons-official'),   // Get add-ons (main/addon-get.js)
  addonGet: call('addon-get'),
  addonGetCancel: call('addon-get-cancel'),
  onAddonGetProgress: (cb) => ipcRenderer.on('addon-get-progress', (e, id, p) => cb(id, p)),
  pickFile: call('pick-file'),   // for plugins (d.pickFile)
  pluginScreenCall: call('plugin-screen-call'),   // the "screen" doorway: a plugin's screen part asks its own background part (main/plugin-helpers.js)
  onPluginProgress: (cb) => ipcRenderer.on('plugin-progress', (e, callId, v) => cb(callId, v)),
  onAddonsChanged: (cb) => ipcRenderer.on('addons-changed', () => cb()),   // something new or changed in the add-ons folder
  onPluginBroken: (cb) => ipcRenderer.on('plugin-broken', (e, info) => cb(info)),          // a plugin's helper kept failing, or did not start
  onPluginStatusChanged: (cb) => ipcRenderer.on('plugin-status-changed', () => cb()),
  saveSettings: call('save-settings'),
  loadBrief: call('load-brief'),
  saveBrief: call('save-brief'),
  assetInfo: call('asset-info'),
  readAsset: call('read-asset'),
  linkFolder: call('link-folder'),
  linksStatus: call('links-status'),
  unlinkFolder: call('unlink-folder'),
  openLinked: call('open-linked'),
  openWorkspace: call('open-workspace'),
  kitRemove: call('kit-remove'),
  kitPreview: call('kit-preview'),         // Project settings: the style kits for the style tiles           // Project settings: back to the standard style (main/style-kit.js)
  storageList: call('storage-list'),         // Settings > Storage: the app's folders, their sizes (main/settings.js)
  storageOpen: call('storage-open'),
  themeExport: call('theme-export'),        // your own theme saved as a file to share (main/settings.js, stage 10f)
  themeImport: call('theme-import'),        // a shared theme file read back: its name and three colours only
  updateCheck: call('update-check'),        // release discovery only; update-install downloads only after the person clicks
  updateStart: call('update-start'),
  updateState: call('update-state'),
  updateInstall: call('update-install'),
  onUpdateAvailable: (cb) => ipcRenderer.on('update-available', (e, s) => cb(s)),
  onUpdateState: (cb) => ipcRenderer.on('update-state', (e, s) => cb(s)),
  appAbout: call('app-about'),               // Settings > About: the version
  licencesOpen: call('licences-open'),
  fetchMeta: call('fetch-meta'),
  openUrl: call('open-url'),
  getSystemInfo: call('get-system-info'),
  saveReport: call('save-report'),
  saveScreenshot: call('save-screenshot'),
  onMenu: (cb) => ipcRenderer.on('menu', (e, action) => cb(action)),
  detectAgents: call('detect-agents'),
  agentSignedIn: call('agent-signed-in'),
  setMenuState: (s) => ipcRenderer.send('menu-state', s),
  showMenu: (x, y) => ipcRenderer.send('show-menu', x, y),
  ptyCreate: call('pty-create'),
  ptyConv: call('pty-conv'),
  convExists: call('conv-exists'),
  agentConvs: call('agent-convs'),
  sessionsLoad: call('sessions-load'),
  sessionsSave: call('sessions-save'),
  ptyWrite: (id, data) => ipcRenderer.send('pty-write', id, data),
  ptyResize: (id, cols, rows) => ipcRenderer.send('pty-resize', id, cols, rows),
  ptyProject: call('pty-project'),
  ptyKill: (id) => ipcRenderer.send('pty-kill', id),
  onPtyData: (cb) => ipcRenderer.on('pty-data', (e, id, data) => cb(id, data)),
  onSessions: (cb) => ipcRenderer.on('sessions-changed', (e, map) => cb(map)),
  onPtyExit: (cb) => ipcRenderer.on('pty-exit', (e, id, code) => cb(id, code))
});
