// ---------- changes by agents through the app's own MCP tools ----------
// The background (main/mcp-server.js) asks here before an agent adds a card, makes a board or writes a page (mcp-ask). The tab's trust level decides:
// Accept edits, Auto and Full bypass go straight through; Ask, and agents started outside the app, get a pop-up with
// Allow, "Allow for the rest of this session" and Deny (with an optional reason the agent is told).
const mcpAllowAll = new Set();   // tab ids allowed for the rest of their session
const mcpOpenAsk = { n: 0 };     // the pop-up on screen now, so a timeout can close it
const mcpGaveUp = new Set();     // requests main stopped waiting for (10 minutes passed) while still queued
const MCP_VERBS = { add_card: 'add a card', create_project: 'make a project', create_board: 'make a board', rename_board: 'rename a board', write_page: 'write a page', delete: 'delete something', restore_version: 'bring back an earlier version', versions: 'change a version group', download: 'download a file', manage_mcp_server: 'change an MCP server' };

window.api.onMcpAsk((n, c) => {
  const s = c.pty ? agentState.sessions.find((x) => x.id === c.pty) : null;
  const a = s && AGENTS.find((x) => x.id === s.agentId);
  const label = s ? `${a ? a.name : 'an agent'}, session "${s.title}"` : 'an agent started outside the app';
  if (s && c.action !== 'manage_mcp_server' && (['edits', 'auto', 'bypass'].includes(s.trust) || mcpAllowAll.has(s.id))) return window.api.mcpAnswer(n, { ok: true, label });
  if (s) noticeWaiting(s.id, 'ask' + n, c.action === 'manage_mcp_server' ? (c.operation === 'add' ? 'it asks to add an MCP server' : `it asks to change ${c.serverLabel}`) : `it asks to ${MCP_VERBS[c.action] || c.action}`);   // the tab's bell, sound and notification (10e-notices.js)
  showWhenFree(() => askAgentChange(n, c, label, s));
});
window.api.onMcpAskCancel((n) => { noticeAnswered('ask' + n); mcpGaveUp.add(n); if (mcpOpenAsk.n === n) { const d = $('#dlg'); if (d.open) d.close(); } });

function askAgentChange(n, c, label, s) {
  return new Promise((resolve) => {
    if (mcpGaveUp.has(n)) return resolve();
    if (s && c.action !== 'manage_mcp_server' && mcpAllowAll.has(s.id)) { window.api.mcpAnswer(n, { ok: true, label }); return resolve(); }   // tool changes always need their own approval
    const d = $('#dlg'); if (d.open) { showWhenFree(() => askAgentChange(n, c, label, s)); return resolve(); }
    const toolChange = c.action === 'manage_mcp_server';
    d.replaceChildren(); d.style.width = c.action === 'write_page' ? 'min(780px, 94vw)' : toolChange ? 'min(720px, 94vw)' : '';
    const f = el('form'); f.method = 'dialog';
    const replacing = c.action === 'write_page' && c.oldText !== null && c.oldText !== undefined;
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    // stage 10b (agreed with the maintainer 2026-11-15): who and which tab first, then the question itself, then the facts. Each one is
    // specific, because warnings that look the same every time stop being read (the warning-fatigue research)
    const from = el('div', 'askfrom'); if (s) from.append(agentIcon(s.agentId)); from.append(s ? `${(AGENTS.find((a) => a.id === s.agentId) || {}).name || cap(label)} · ${s.title}` : cap(label));
    const Q = { write_page: replacing ? `Change the page "${c.title}"?` : `Write a new page "${c.title}"?`, add_card: `Add a card to the board "${c.board}"?`, create_project: `Make a new project "${c.title}"?`, create_board: `Make a new board "${c.title}"?`, rename_board: `Rename the board "${c.oldTitle}" to "${c.title}"?`,
      delete: `Delete ${c.what}?`, restore_version: `Bring back an earlier version of ${c.what}?`, versions: `Change the version group ${c.what}?`, download: `Download ${c.what}?`,
      manage_mcp_server: c.operation === 'add' ? `Add ${c.serverLabel}?` : `Change ${c.oldConfig ? c.oldConfig.label : c.serverLabel}?` };
    f.append(from, el('h2', 'askq', Q[c.action] || `${cap(label.replace(/, session.*/, ''))} wants to ${MCP_VERBS[c.action] || c.action}`));
    const facts = el('div', 'askfacts'), fact = (k, v) => { if (v) facts.append(el('span', '', k), el('b', '', v)); };
    fact('Project', c.project); fact('Agent', c.targetAgent);
    fact('Tab', toolChange ? 'Every MCP server change needs your approval' : s ? 'Set to Ask, so you decide each change' : 'An agent outside the app (its trust level is unknown, so the app asks)');
    f.append(facts);
    if (toolChange) {
      f.append(el('p', 'tnote warnline', 'An MCP server is a program the app starts for agent sessions. It runs with the same access to this PC as the agent. Approve only a command and arguments you trust.'));
      const configBox = (title, x) => {
        if (!x) return null;
        const box = el('div', 'tdiff'); box.append(el('div', 'tk', title));
        for (const [key, value] of [['Name', x.name], ['Shown as', x.label], ['Program', x.command], ['Arguments', JSON.stringify(x.args || [])], ['What it does', x.about]]) {
          if (value) box.append(el('div', 'dl', `${key}: ${value}`));
        }
        if (x.info) box.append(el('div', 'dl', `Info: ${x.info}`));
        return box;
      };
      if (c.oldConfig) f.append(configBox('Current settings', c.oldConfig));
      f.append(configBox(c.oldConfig ? 'Proposed settings' : 'It would run', c.newConfig));
      if (c.envKeys && c.envKeys.length) f.append(el('p', 'tnote', `Existing environment settings stay unchanged (${c.envKeys.join(', ')}); their values are hidden.`));
      f.append(el('p', 'tnote', c.operation === 'add' ? `It will be enabled for ${c.targetAgent}${c.project ? ` in ${c.project} only` : ' in every project'}.` : 'Its current agent and project assignments stay unchanged.'));
      f.append(el('p', 'tnote', c.programFound ? 'The program file exists on this PC.' : 'The app could not find this as a program file. It may be a command such as npx, which can download code when it runs.'));
    } else if (c.action === 'delete') {   // feature area: what goes, and that it can be restored
      f.append(el('p', 'tnote', 'It waits 30 days in Recently deleted (bottom of the Files tab), where you can restore it.'));
      const box = el('div', 'tdiff'); String(c.show || '').split('\n').forEach((t) => box.append(el('div', 'dl del', t || ' '))); f.append(box);
    } else if (c.action === 'download') {   // feature area: a file fetched with your connected account
      if (c.show) f.append(el('p', 'tnote', c.show));
    } else if (c.action === 'restore_version' || c.action === 'versions') {   // feature areas 4 and 5
      if (c.action === 'restore_version') f.append(el('p', 'tnote', 'The version there now stays in the history.'));
      if (c.show) f.append(el('p', 'tnote', c.show));
    } else if (c.action === 'add_card') {
      f.append(el('p', 'tnote', { note: 'Note', link: 'Link', image: 'Image', model: '3D model' }[c.kind] + (c.tags && c.tags.length ? ' · tags: ' + c.tags.join(', ') : '')));
      const box = el('div', 'tdiff'); String(c.show || '').split('\n').forEach((t) => box.append(el('div', 'dl', t || ' '))); f.append(box);
    } else if (c.action === 'write_page') {
      const box = el('div', 'tdiff');
      if (replacing) {
        f.append(el('p', 'tnote', 'Red lines would be taken out, green lines added. The old version stays in the page\'s history.'));
        // only the changed lines and three either side; a long unchanged stretch becomes one line (a regression test: a change at the end of
        // a long page meant scrolling to find it)
        const diff = lineDiff(c.oldText, c.newText), near = diff.map((x, i) => diff.slice(Math.max(0, i - 3), i + 4).some(([k]) => k !== ' '));
        for (let i = 0; i < diff.length;) {
          if (near[i]) { const [k, t] = diff[i]; box.append(el('div', 'dl' + (k === '+' ? ' add' : k === '-' ? ' del' : ''), (k === ' ' ? '  ' : k + ' ') + t)); i++; continue; }
          let j = i; while (j < diff.length && !near[j]) j++; box.append(el('div', 'dl skip', `… ${j - i} unchanged ${j - i === 1 ? 'line' : 'lines'} …`)); i = j;
        }
      } else String(c.newText || '').split('\n').forEach((t) => box.append(el('div', 'dl', t || ' ')));
      f.append(box);
    }
    // Allow is the main button; Deny sits apart at the right (as Cancel does) and asks for the reason only once pressed
    const why = el('textarea'); why.rows = 2; why.placeholder = 'Tell the agent why (optional)'; why.className = 'askwhy';
    const row = el('div', 'row askacts');
    // step 18c: the main button says what it does ("Add card", not "Allow"), and saying no is not drawn as danger
    const YES = { write_page: replacing ? 'Change page' : 'Write page', add_card: 'Add card', create_project: 'Make project', create_board: 'Make board', rename_board: 'Rename board', delete: 'Delete', restore_version: 'Bring it back', versions: 'Change group', download: 'Download', manage_mcp_server: c.operation === 'add' ? 'Add server' : 'Save changes' };
    const no = el('button', 'askdeny', 'Deny…'); no.type = 'button';
    const all = el('button', '', 'Allow for this session'); all.type = 'button'; all.title = 'Allow this and every later change from this tab until it closes';
    const yes = el('button', c.action === 'delete' ? 'primary danger' : 'primary', YES[c.action] || 'Allow'); yes.type = 'submit';
    if (!s || toolChange) all.style.display = 'none';   // tool changes always get their own approval
    let restartBox = null;
    if (toolChange && s && RESUMABLE[s.agentId] && c.signals) {
      const chk = el('label', 'askchk'); restartBox = el('input'); restartBox.type = 'checkbox'; restartBox.checked = true;
      chk.append(restartBox, el('span', '', 'Restart this tab when it has finished, so it can load the change (the conversation carries on)')); f.append(chk);
    }
    const whyRow = el('div', 'askwhyrow hidden'), sendNo = el('button', '', `Deny and tell ${s ? (AGENTS.find((a) => a.id === s.agentId) || {}).name || 'the agent' : 'the agent'}`); sendNo.type = 'button';
    whyRow.append(why, sendNo);
    row.append(yes, all, no); f.append(row, whyRow); d.append(f);
    // Esc (or the 10-minute timeout) counts as Deny. A late "closed" from the pop-up before can arrive while this one is
    // open; it is not this one's (found 2026-11-06: it would have denied the agent's change without you seeing it)
    const onClose = () => { if (!d.open) finish({ ok: false }); };
    let done = false; const finish = (r) => {
      if (done) return; done = true; d.removeEventListener('close', onClose); mcpOpenAsk.n = 0; noticeAnswered('ask' + n); if (d.open) d.close(); d.style.width = '';
      window.api.mcpAnswer(n, r); resolve();
    };
    no.addEventListener('click', () => { if (whyRow.classList.contains('hidden')) { whyRow.classList.remove('hidden'); no.textContent = 'Deny'; why.focus(); return; } finish({ ok: false, reason: why.value.trim().slice(0, 500) }); status('Change denied'); });
    sendNo.addEventListener('click', () => { finish({ ok: false, reason: why.value.trim().slice(0, 500) }); status('Change denied'); });
    all.addEventListener('click', () => { mcpAllowAll.add(s.id); finish({ ok: true, label }); status(`${label}: changes allowed for the rest of this session`); });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish({ ok: true, label, ...(restartBox ? { restart: restartBox.checked } : {}) }); if (toolChange) status(c.operation === 'add' ? `${c.serverLabel} added` : `${c.serverLabel} updated`); });
    d.addEventListener('close', onClose);
    mcpOpenAsk.n = n; d.showModal(); yes.focus();
  });
}

// ---------- show_in_app: an agent shows you a board, page or card ----------
// Busy = something open for editing or a pop-up open, or an intentional action (click, key, scroll, drag; not mouse
// movement) in the last 8 seconds while the app is the window in front. Idle: the app goes there and offers Back.
// Busy, or the setting "Always ask me first": a green ribbon offers "Take me there". The agent is told which happened.
// Talking to an agent in its terminal does not count: "take me there" + Enter must not make the app hold back (the maintainer, 2026-10-20).
let lastAct = 0;
const inTerminal = (e) => !!(e.target && e.target.closest && e.target.closest('.termbox'));
['pointerdown', 'keydown', 'wheel', 'dragstart'].forEach((t) => window.addEventListener(t, (e) => { if (document.hasFocus() && !inTerminal(e)) lastAct = Date.now(); }, true));
const userActive = () => {
  const a = document.activeElement, field = a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.isContentEditable) && !a.closest('.termbox');
  return !!field || !!state.editing || !!document.querySelector('dialog[open]') || (document.hasFocus() && Date.now() - lastAct < 8000);
};

// The ribbon (stage 10b: the theme's own colours, under the bars). It follows pop-ups like the other notices (placeToasts in 01-core.js).
// In the toast corner with the others (stage 10g: at the top it covered the crew view's header), first in the stack; it moves
// into an open pop-up with them (placeToasts)
const doneRibbon = el('div', 'hidden'); doneRibbon.id = 'doneRibbon'; onTop[0].prepend(doneRibbon);
let ribbonTimer = null;
function showRibbon(text, label, act, fade) {
  clearTimeout(ribbonTimer); doneRibbon.replaceChildren();
  const go = el('button', '', label); go.type = 'button';
  go.addEventListener('click', (e) => { e.stopPropagation(); hideRibbon(); act(); });
  const x = xBtn('x'); x.type = 'button'; x.title = 'Dismiss'; x.setAttribute('aria-label', 'Dismiss');
  x.addEventListener('click', (e) => { e.stopPropagation(); hideRibbon(); });
  doneRibbon.append(el('span', '', text), go, x); doneRibbon.classList.remove('hidden'); placeToasts();
  if (fade) ribbonTimer = setTimeout(hideRibbon, 8000);
}
function hideRibbon() { clearTimeout(ribbonTimer); doneRibbon.classList.add('hidden'); }

async function goToTarget(t) {
  if (t.kind === 'catalogue') { state.leftTab = 'tools'; renderLeft(); return openTool('sec:catalogue:' + t.id); }   // an agent's suggestion (stage 10e)
  if (t.kind === 'file') return openFilesViewer(t.pid, t.file);   // a picture or other file, in the viewer
  if (t.kind === 'page') await openPage(t.pid, t.id); else if (t.kind === 'html') await openHtmlPage(t.pid, t.id); else await openProject(t.pid, t.id);
  if (t.card) setTimeout(() => {   // scroll the card into view and light it up for a moment
    const c = document.querySelector(`.card[data-id="${CSS.escape(t.card)}"]`);
    if (!c) return hint('That card is hidden by the board\'s current filter or search.');
    c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 2600);
  }, 250);
}
// Following an agent's ribbon also shows that agent's tab, so you can see why it sent you (the maintainer, 2026-10-27): switched to if
// the agent drawer is open; if it is closed it stays closed, with that tab ready for when you open it.
function showAgentTab(pty) {
  if (!pty || !agentState.sessions.some((x) => x.id === pty)) return;
  if (state.drawer === 'agent') showSession(pty); else { agentState.active = pty; agentState.chooser = false; }
}
async function goBackTo(v) { if (v.htmlId) await openHtmlPage(v.pid, v.htmlId); else if (v.pageId) await openPage(v.pid, v.pageId); else if (v.pid) await openProject(v.pid, v.bid); else await goHome(); }

window.api.onMcpShow((n, t) => {
  const s = t.pty ? agentState.sessions.find((x) => x.id === t.pty) : null, a = s && AGENTS.find((x) => x.id === s.agentId);
  const who = s && a ? a.name : 'An agent';
  if ((state.settings.agentShow || 'idle') === 'idle' && !userActive()) {
    const was = { pid: state.pid, bid: state.bid, pageId: state.pageId, htmlId: state.htmlId };
    window.api.mcpAnswer(n, { shown: true });
    goToTarget(t).then(() => showRibbon(`${who} took you to ${t.title}`, 'Back', () => goBackTo(was), true));
  } else {
    window.api.mcpAnswer(n, { offered: true });
    showRibbon(`${who} has something to show you: ${t.title}`, 'Take me there', () => { showAgentTab(t.pty); return goToTarget(t); }, false);
  }
});

// ---------- two agent sessions changed the same page or board within 10 minutes ----------
// The app never sees prompts, so two agents given the same job show up only by their changes. One notice per page or board
// every 10 minutes; the agents themselves are told in their answers.
const overlapSeen = new Map();   // "pid|kind|id" -> time shown
window.api.onAgentOverlap((o) => {
  const k = `${o.pid}|${o.kind}|${o.id}`; if (Date.now() - (overlapSeen.get(k) || 0) < 600000) return;
  overlapSeen.set(k, Date.now());
  const what = o.kind === 'page' ? `the page "${o.title}"` : `the board "${o.title}"`;
  logMsg('hint', `Two agents changed ${what}`);
  showWhenFree(() => notice('Two agents are working on the same thing',
    `${o.a} and ${o.b} both changed ${what} in the last ${o.mins} minute${o.mins === 1 ? '' : 's'}.\n\nBoth changes were kept: nothing was written over. If you gave them the same job, check ${what} for doubled work. Every earlier version is in its history.`));
});

// ---------- an agent asks for an MCP server its tab did not get (ask_for_tool, feature area) ----------
// Always a pop-up, whatever the tab's trust level: it changes which tools agents get. Switching it on happens in the
// background (main/mcp-tools.js); here the person decides, and may let the tab restart with the same conversation once the
// agent has finished (servers load when an agent starts). Agents with no "finished" signal (Antigravity) are restarted by hand.
window.api.onMcpToolAsk((n, c) => {
  const s = c.pty ? agentState.sessions.find((x) => x.id === c.pty) : null;
  if (s) noticeWaiting(s.id, 'ask' + n, `it asks for ${c.label}`);
  showWhenFree(() => askForTool(n, c, s));
});
function askForTool(n, c, s) {
  return new Promise((resolve) => {
    if (mcpGaveUp.has(n)) return resolve();
    const d = $('#dlg'); if (d.open) { showWhenFree(() => askForTool(n, c, s)); return resolve(); }
    d.replaceChildren(); d.style.width = '560px'; mcpOpenAsk.n = n;
    const f = el('form'), t = (state.tools.tools || []).find((x) => x.name === c.name); f.method = 'dialog';
    const tab = s ? `, session "${s.title}"` : '';
    f.append(el('h2', '', `${c.agent} asks for ${c.label}`));
    f.append(el('p', 'msg', `${c.agent}${tab} asks you to switch on ${c.label}${c.project ? ' for ' + c.project : ''}. Its reason:`));
    f.append(el('blockquote', 'askquote', c.why));
    const what = [c.off ? `${c.label} is switched off: this switches it on${c.project ? ' for ' + c.project + ' only' : ''}.` : c.project ? `It is switched on for other projects: this adds ${c.project}.` : '',
      c.notMine ? `It also gives it to ${c.agent}.` : '', t && t.pin && t.pin.cost ? `Agents in ${c.project || 'these tabs'} will read about ${fmtNum(t.pin.cost)} more tokens per session.` : ''].filter(Boolean).join(' ');
    if (what) f.append(el('p', 'tnote', what));
    const can = !!(s && RESUMABLE[s.agentId] && c.signals), chk = el('label', 'askchk'), box = el('input'); box.type = 'checkbox'; box.checked = can;
    chk.append(box, el('span', '', 'Restart the tab when it has finished, so it can use it (the conversation carries on)'));
    if (can) f.append(chk);
    const why = el('textarea'); why.rows = 2; why.placeholder = 'Tell the agent why (optional, only sent if you say no)'; why.className = 'askwhy'; f.append(why);
    const row = el('div', 'row'), no = el('button', '', 'Not now'); no.type = 'button';
    const yes = el('button', 'primary', 'Switch it on'); yes.type = 'submit';
    row.append(yes, no); f.append(row); d.append(f);   // the main action first, "no" at the right end (step 18c)
    const onClose = () => { if (!d.open) finish({ ok: false }); };   // as in the change pop-up: a late "closed" from the pop-up before is not this one's
    let done = false; const finish = (r) => {
      if (done) return; done = true; d.removeEventListener('close', onClose); mcpOpenAsk.n = 0; noticeAnswered('ask' + n); if (d.open) d.close(); d.style.width = '';
      window.api.mcpAnswer(n, r); resolve();
      if (!r.ok) return status(`${c.label} stays off`);
      status(`${c.label} switched on${c.project ? ' for ' + c.project : ''}`);
      setTimeout(() => window.api.syncTools().then((x) => applyTools(x)).catch(() => {}), 300);
      if (r.restart && s) s.restartForTools = true;   // restarted on its next "finished" signal (10e-notices.js)
    };
    no.addEventListener('click', () => finish({ ok: false, reason: why.value.trim().slice(0, 500) }));
    f.addEventListener('submit', (e) => { e.preventDefault(); finish({ ok: true, restart: can && box.checked }); });
    d.addEventListener('close', onClose);
    d.showModal(); no.focus();
  });
}
