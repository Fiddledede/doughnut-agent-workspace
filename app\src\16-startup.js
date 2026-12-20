// Picture mode (index.html?shot=1): a hidden window that draws one page for an agent's page_picture tool (main/mcp-server.js,
// pagePicture). It only loads settings and projects and draws the page; the background (main/fence.js) refuses it every action that is not read-only.
fillIcons();   // the icons named in index.html (data-icon, stage 10d)
if (!$('#status').textContent) { $('#status').innerHTML = icon('clock', 13); $('#status').append(el('span', 'stext', 'No messages yet')); }   // the status bar's first line (stage 10f)
const SHOT = new URLSearchParams(location.search).has('shot');
if (SHOT) {
  window.__shotPage = async (pid, id) => {
    state.settings = { theme: 'midnight', ...(await window.api.loadSettings()) };
    await loadPlugins();   // themes come from plugins
    loadMyThemes();
    if (!THEMES[state.settings.theme]) state.settings.theme = 'midnight';
    applyTheme(state.settings.theme);
    state.projects = await window.api.listProjects();
    state.pid = pid; state.pageId = id; state.editing = false; state.srcMode = false;
    await loadPageTexts(); await loadVersions(pid); renderPage();   // version groups first, so a :::versions block is drawn, not "Loading…"
    const pv = $('#pageView'); document.body.replaceChildren(pv); document.body.classList.add('shot'); pv.classList.remove('hidden');
    // wait for pictures and fonts, so the picture is complete
    await Promise.all([...document.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; setTimeout(r, 4000); }))));
    try { await document.fonts.ready; } catch { /* fine */ }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return Math.ceil(pv.getBoundingClientRect().bottom + window.scrollY + 24);   // the page's own height (not the window's), plus a little margin
  };
}
if (!SHOT) (async () => {
  try {
    state.settings = { theme: 'midnight', leftW: 230, drawerW: 300, leftHidden: false, drawer: null, agentW: 520, ...(await window.api.loadSettings()) };
    await loadPlugins();   // after settings (which plugins are off), before anything that uses what plugins add (themes)
    loadMyThemes();   // your own themes (09-themes.js, stage 10f)
    if (!THEMES[state.settings.theme] && !pluginsSafe) state.settings.theme = 'midnight';   // in a safe start the theme is only missing for now
    state.collapsedSecs = new Set(state.settings.collapsedSecs || []);   // a theme that no longer exists
    applyTheme(state.settings.theme);
    state.drawer = state.settings.drawer === 'agent' ? state.settings.drawer : null;
    brief.value = await window.api.loadBrief();
    await refreshProjects(); render(); ensureDetected().then(() => refreshReleaseNotices()); syncAgentRules(); writeBlockGuide(); applyAppearance();
    setTimeout(() => firstInstalls().catch(() => {}), 1200);   // agents ticked on the first start (10k-agent-programs.js)
    // the update check (main/updates.js): a while after start, once a day at most, only while switched on
    window.api.onUpdateAvailable((u) => { if (!u || !u.latest || state.settings.updateSeen === u.latest.version) return; state.settings.updateSeen = u.latest.version; persistSettings(); undoToast(`Version ${u.latest.version} is available`, () => openSettings('about'), 'Show'); });
    setTimeout(() => window.api.updateStart(state.settings.updateCheck !== false).catch(() => {}), 8000);
    loadSessions();   // tabs open last time come back asleep (or go to History, see Settings > Agents)
    window.api.watchWorkspace();   // so boards and pages from agents appear live
    startTools();   // MCP list -> each agent's config, repairs moved paths, asks about tools added from outside
    checkAddons();   // new or changed add-ons wait for your approval (a pop-up)
    refreshPluginBg();   // plugin helpers: the "Starting …" line and Settings > Add-ons
    window.api.startupDone();   // started fine: no "start with add-ons off?" question next time (main/plugins.js, checkLastStart)
  } catch (err) { errors.push('Startup failed: ' + err.message); problem('Startup problem', 'Part of the app did not start properly: ' + err.message + '\n\nSome things may not work. Open Settings > Troubleshooting > Copy report, and paste it to whoever is helping you.'); }
})();
