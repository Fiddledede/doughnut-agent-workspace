// A small main-window list for official add-ons newly added to the app's release list, installed add-on updates,
// and agent program updates. Dismissal is kept per release, so a later version can notify again.
let releaseNoticeItems = [], releaseRefresh = null;
function releaseNoticeDraw() {
  const b = $('#releaseBtn'); if (!b) return;
  const n = releaseNoticeItems.length, dot = b.querySelector('.release-dot');
  dot.classList.toggle('hidden', !n);
  const label = n ? `${n} update${n === 1 ? '' : 's'} and new add-on${n === 1 ? '' : 's'}` : 'Updates and new add-ons';
  b.title = label; b.setAttribute('aria-label', label);
}
function releaseNoticeDismiss(key) {
  const item = releaseNoticeItems.find((x) => x.key === key);
  const seen = state.settings.releaseNoticeDismissed || {};
  state.settings.releaseNoticeDismissed = { ...seen, [key]: true };
  if (item && item.kind === 'addon-new' && item.id) state.settings.releaseAddonsKnown = [...new Set([...(state.settings.releaseAddonsKnown || []), item.id])];
  persistSettings();
  releaseNoticeItems = releaseNoticeItems.filter((x) => x.key !== key); releaseNoticeDraw();
}
async function refreshReleaseNotices() {
  if (releaseRefresh) return releaseRefresh;
  releaseRefresh = (async () => {
    let r; try { r = await window.api.addonsOfficial(); } catch { return; }
    const addons = r && Array.isArray(r.addons) ? r.addons : [], ids = addons.map((a) => a.id), settings = state.settings;
    const prior = settings.releaseAddonsKnown;
    const isFirstCheck = !Array.isArray(prior);
    const known = isFirstCheck ? ids : prior;
    const newlyListed = new Set(isFirstCheck ? [] : ids.filter((id) => !known.includes(id)));
    if (isFirstCheck) { settings.releaseAddonsKnown = ids; persistSettings(); }

    const items = [];
    for (const a of addons) {
      if (newlyListed.has(a.id) && !a.installed) items.push({ key: `addon-new:${a.id}:${a.version || ''}`, id: a.id, kind: 'addon-new', title: `New official add-on: ${a.name}`, detail: 'Available in Settings > Add-ons.', tab: 'addons' });
      if (a.installed && a.version && a.installed !== a.version) items.push({ key: `addon-update:${a.id}:${a.version}`, kind: 'addon-update', title: `Update ${a.name} to ${a.version}`, detail: `Installed version: ${a.installed}. Review the change before it runs.`, tab: 'addons' });
    }
    for (const a of Object.values(AGENT_UPDATES || {})) if (a && a.installed && a.newer && a.latest) {
      items.push({ key: `agent-update:${a.id}:${a.latest}`, kind: 'agent-update', agentId: a.id, title: `Update ${a.name} to ${a.latest}`, detail: `Installed version: ${a.version || 'unknown'}.`, tab: 'agents' });
    }
    const dismissed = settings.releaseNoticeDismissed || {};
    releaseNoticeItems = items.filter((x) => !dismissed[x.key]); releaseNoticeDraw();
  })().finally(() => { releaseRefresh = null; });
  return releaseRefresh;
}
function showReleaseNotices() {
  const d = $('#dlg'); if (d.open) d.close(); d.replaceChildren(); d.style.width = 'min(720px, 94vw)';
  const f = el('form', 'releasebox'); f.method = 'dialog';
  const head = el('div', 'helphead'), title = el('h2', '', 'Updates and new add-ons'), x = el('button', 'iconbtn tclose');
  x.type = 'submit'; x.innerHTML = icon('x', 18); x.title = 'Close'; x.setAttribute('aria-label', 'Close'); head.append(title, x); f.append(head);
  const list = el('div', 'release-list');
  if (!releaseNoticeItems.length) list.append(el('p', 'sdesc', 'Nothing new to review. Updates you hide stay out of this list until a newer release is available.'));
  for (const item of releaseNoticeItems) {
    const row = el('div', 'release-item'), main = el('div', 'release-main');
    main.append(el('b', '', item.title), el('span', '', item.detail));
    const actions = el('div', 'release-actions'), open = el('button', 'primary', 'Open'), hide = el('button', '', 'Hide');
    open.type = hide.type = 'button'; open.addEventListener('click', () => {
      releaseNoticeDismiss(item.key); d.close(); openSettings(item.tab);
      if (item.kind === 'agent-update') { setAgent = item.agentId || ''; renderSettings(); }
    });
    hide.addEventListener('click', () => { releaseNoticeDismiss(item.key); row.remove(); if (!list.querySelector('.release-item')) list.replaceChildren(el('p', 'sdesc', 'Nothing new to review. Updates you hide stay out of this list until a newer release is available.')); });
    actions.append(open, hide); row.append(main, actions); list.append(row);
  }
  f.append(list); d.append(f); d.showModal(); closeOnOutside(d); x.focus();
}
$('#releaseBtn').addEventListener('click', () => { refreshReleaseNotices().then(showReleaseNotices); });
try { window.api.onAddonsChanged(() => refreshReleaseNotices()); } catch { /* preview without the app */ }
