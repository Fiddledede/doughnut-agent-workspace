// ---------- layout: resizable and hideable panels, menu actions ----------
function applyLayout() {
  const S = state.settings, s = document.body.style, rw = 0;
  let lw = !S.leftHidden ? S.leftW : 0;   // on the launch page too (stage 10f)
  const col = state.drawer && !(state.drawer === 'history' && typeof histInSide === 'function' && histInSide());   // a page's History sits in its side panel (stage 10d)
  const want0 = col ? (state.drawer === 'agent' ? S.agentW : S.drawerW) : 0;
  const autoHide = !!(lw && want0 && innerWidth - lw < 360 + 280);
  if (autoHide) lw = 0;
  const want = want0;
  const dw = want ? Math.max(240, Math.min(want, innerWidth - rw - lw - 360)) : 0;
  s.setProperty('--lw', lw + 'px'); s.setProperty('--dw', dw + 'px');
  document.body.classList.toggle('left-off', !!S.leftHidden || autoHide);
  const lb = $('#leftBtn'); if (lb) { lb.classList.toggle('active', !(S.leftHidden || autoHide)); lb.setAttribute('aria-pressed', String(!(S.leftHidden || autoHide))); }
  const gl = $('#gripL'), gd = $('#gripD');
  gl.style.display = lw ? 'block' : 'none'; gl.style.left = (lw - 3) + 'px';
  gd.style.display = dw ? 'block' : 'none'; gd.style.right = (rw + dw - 3) + 'px';
}
let saveTimer;
const persistSettings = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => window.api.saveSettings(state.settings), 300); };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function grip(g, setWidth, reset) {
  g.addEventListener('pointerdown', (e) => {
    e.preventDefault(); g.setPointerCapture(e.pointerId);
    const move = (ev) => { setWidth(ev.clientX); applyLayout(); };
    const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); persistSettings(); };
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', up);
  });
  g.addEventListener('dblclick', () => { reset(); applyLayout(); persistSettings(); });
}
grip($('#gripL'), (x) => { state.settings.leftW = clamp(x, 160, 420); }, () => { state.settings.leftW = 230; });
grip($('#gripD'), (x) => {
  const w = innerWidth - x;
  if (state.drawer === 'agent') state.settings.agentW = clamp(w, 320, Math.max(320, innerWidth - 320)); else state.settings.drawerW = clamp(w, 240, 640);
}, () => { if (state.drawer === 'agent') state.settings.agentW = 520; else state.settings.drawerW = 300; });

window.addEventListener('resize', applyLayout);
$('#leftBtn').addEventListener('click', () => { state.settings.leftHidden = !state.settings.leftHidden; applyLayout(); persistSettings(); });
$('#menuBtn').addEventListener('click', () => { const r = $('#menuBtn').getBoundingClientRect(); window.api.showMenu(Math.round(r.left), Math.round(r.bottom)); });

function menuAction(a) {
  const S = state.settings;
  if (a === 'new-project') newProject();
  else if (a === 'new-board') { if (state.pid) newBoard(); else hint('Open a project first'); }
  else if (a === 'home') goHome();
  else if (a === 'jump') openJump();
  else if (a === 'new-page') newPage();
  else if (a === 'toggle-left') { S.leftHidden = !S.leftHidden; applyLayout(); persistSettings(); }
  else if (a === 'toggle-drawer') { state.drawer = state.drawer ? null : (state.last || 'agent'); renderDrawer(); }
  else if (a === 'drawer:settings') openSettings();
  else if (a.startsWith('drawer:')) { const n = a.slice(7); state.drawer = state.drawer === n ? null : n; renderDrawer(); }
  else if (a === 'copy-pack') copyPack();
  else if (a === 'settings:context') openSettings('context');
  else if (a === 'edit-brief') { openSettings('context'); brief.focus(); }
  else if (a === 'save-summary') { openSettings('context'); sumBox.focus(); }
  else if (a.startsWith('agent:')) openAgent(a.slice(6));
  else if (a.startsWith('open-chat:')) openWebChat(a.slice(10));
  else if (a === 'help-ask') helpAsk();
  else if (a === 'help-keys') helpKeys();
  else if (a.startsWith('settings:')) openSettings(a.slice(9));
}
window.api.onMenu((a) => menuAction(a));
// Ctrl+3 opened Settings before Ctrl+, did (stage 10f); kept, outside a terminal you are typing in
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || e.shiftKey || e.altKey || e.key !== '3' || (e.target && e.target.closest && e.target.closest('.termbox'))) return;
  e.preventDefault(); openSettings();
});
