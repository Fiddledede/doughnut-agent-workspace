// ---------- the compare view (feature area, agreed with the maintainer 2026-11-06): two versions of a group side by side ----------
// Opened from the "i" side ("Compare…") and from a group card's right-click menu. Each side picks its version and can
// make it the pick. Pictures: side by side, or one over the other with a slider (the page block's slider). Sound: one
// player that switches between A and B at the same moment, one heard at a time (audio comparison tools do this, so the
// two are judged on the same bar), at the same loudness. Video: both play together, A or B heard. 3D models: two viewers
// that turn together. The pop-up fits the window: tall pictures shrink to fit.
// Anything else: each file's card. Mock-up: [design reference removed] (Compare)
const cmp = { g: null, a: 0, b: 1, slider: false, ab: 'a' };
function openCompare(g, a, b) {
  if (!g || g.list.length < 2) return hint('A group needs two versions to compare.');
  const d = $('#dlg'); if (d.open) return;
  Object.assign(cmp, { g, a, b: b === a ? (a ? a - 1 : 1) : b, slider: false, ab: 'a' });
  d.replaceChildren(); d.style.width = 'min(1200px, 96vw)'; d.classList.add('cmpdlg');
  const stop = () => d.querySelectorAll('audio, video').forEach((x) => x.pause());
  const onClose = () => { if (d.open) return; stop(); d.removeEventListener('close', onClose); d.classList.remove('cmpdlg'); d.style.width = ''; d.replaceChildren(); cmp.g = null; };   // emptied, so 3D viewers let go of their graphics memory
  d.addEventListener('close', onClose);
  paintCompare(); d.showModal();
}
function paintCompare() {
  const d = $('#dlg'), g = cmp.g; if (!g) return;
  d.querySelectorAll('audio, video').forEach((x) => x.pause());
  d.replaceChildren();
  // the pop-up opens on its heading, not ringed on its × (stage 10d: the × wore the accent ring every time)
  const h = el('h2', '', `Compare: ${g.name}`); h.tabIndex = -1; h.autofocus = true; const head = el('div', 'chead'); head.append(h);
  const x = el('button', 'cclose iconbtn'); x.type = 'button'; x.innerHTML = icon('x', 18); x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => d.close()); head.append(x);
  d.append(head);
  const fa = g.list[cmp.a].file, fb = g.list[cmp.b].file, ka = viewKind(fa), kb = viewKind(fb), both = (k) => ka === k && kb === k;
  const tools = el('div', 'cmptools');
  if (both('image')) {
    const seg = el('span', 'seg');
    [['Side by side', false], ['Slider', true]].forEach(([t, v]) => { const b = el('button', cmp.slider === v ? 'active' : '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(cmp.slider === v)); b.addEventListener('click', () => { cmp.slider = v; paintCompare(); }); seg.append(b); });
    tools.append(seg);
  }
  d.append(tools);
  let slider = null;
  if (both('image') && cmp.slider) {   // one over the other, with the page block's slider (12c-page-blocks.js)
    const wrap = slider = el('div', 'doc cmpslider'); wrap.innerHTML = PAGE_BLOCKS.compare([`![V${cmp.a + 1}](assets/${mdFile(fa)})`, `![V${cmp.b + 1}](assets/${mdFile(fb)})`], { pid: state.pid, assetsUrl: state.assetsUrl });
    hydratePageBlocks(wrap);
  }
  const panes = el('div', 'cmppanes');
  [['a', cmp.a], ['b', cmp.b]].forEach(([side, k]) => {
    const pane = el('div', 'cmppane'), top = el('div', 'cmptop'), sel = el('select'); sel.setAttribute('aria-label', side === 'a' ? 'Left version' : 'Right version');
    g.list.forEach((v, i) => { const o = el('option', '', `V${i + 1}${v.note ? ': ' + v.note : ''}${g.pick === i + 1 ? ' ★' : ''}`); o.value = String(i); sel.append(o); });
    sel.value = String(k); sel.addEventListener('change', () => { cmp[side] = Number(sel.value); paintCompare(); });
    top.append(el('b', 'cmpside', side.toUpperCase()), sel);
    if (g.pick === k + 1) top.append(el('span', 'vpick', '★ my pick'));
    else { const p = el('button', '', 'Make my pick'); p.type = 'button'; p.addEventListener('click', async () => { await makePick(g, k); cmp.g = groupById(g.id) || g; paintCompare(); }); top.append(p); }
    pane.append(top);
    const file = g.list[k].file, box = el('div', 'cmpbox');
    if (both('sound')) box.append(el('div', 'cmpname', file.replace(/^\d+-/, '')));   // the A/B player below plays them
    else if (both('video')) { const v = el('video'); v.src = state.assetsUrl + assetPath(file) + assetQ(file); v.preload = 'metadata'; v.dataset.side = side; v.muted = side !== cmp.ab; box.append(v); }
    else if (both('model')) { const m = el('span', 'model3d'); m.dataset.name = file; m.dataset.alt = `V${k + 1}`; m.append(el('span', 'm3msg', 'Loading 3D model...')); box.append(m); hydrateModels(box); }   // live viewers, so they can turn together
    else if (!slider) versionMedia(file, box, () => { d.close(); openViewer(g.list.map((y, i) => ({ file: y.file, name: `${g.name}: V${i + 1}` })), k); });   // the viewer is not a pop-up, so Compare closes first
    pane.append(box); panes.append(pane);
  });
  d.append(panes);   // the version menus first, so a tall picture never pushes them out of sight (the maintainer, 2026-11-06)
  if (slider) { d.append(el('div', 'cmpnames', `Left V${cmp.a + 1}, right V${cmp.b + 1}. Drag the slider.`), slider); panes.classList.add('picks'); }
  if (both('sound') || both('video')) d.append(abPlayer(d, both('video')));
  if (both('model')) syncModels(panes);
}
// One play button and a seek bar for both; A and B switch at the same moment, one heard at a time
function abPlayer(d, video) {
  const g = cmp.g, bar = el('div', 'cmpab'), play = el('button', 'primary', '▶ Play'), seek = el('input'), time = el('span', 'cmptime', '0:00');
  play.type = 'button'; seek.type = 'range'; seek.min = '0'; seek.max = '1000'; seek.value = '0'; seek.setAttribute('aria-label', 'Position');
  let els;
  if (video) els = { a: d.querySelector('video[data-side="a"]'), b: d.querySelector('video[data-side="b"]') };
  else { els = {}; ['a', 'b'].forEach((s) => { const au = el('audio'); au.preload = 'metadata'; au.src = state.assetsUrl + assetPath(g.list[cmp[s]].file) + assetQ(g.list[cmp[s]].file); els[s] = au; bar.append(au); }); }
  const cur = () => els[cmp.ab], other = () => els[cmp.ab === 'a' ? 'b' : 'a'];
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const sw = ['a', 'b'].map((s) => { const b = el('button', cmp.ab === s ? 'active' : '', `${s.toUpperCase()}: V${cmp[s] + 1}`); b.type = 'button'; b.dataset.ab = s; return b; });
  const paintSw = () => sw.forEach((b) => b.classList.toggle('active', b.dataset.ab === cmp.ab));
  sw.forEach((b) => b.addEventListener('click', () => {
    if (cmp.ab === b.dataset.ab) return;
    const from = cur(), playing = !from.paused, at = from.currentTime; cmp.ab = b.dataset.ab; const to = cur();
    try { to.currentTime = Math.min(at, isFinite(to.duration) ? to.duration : at); } catch { /* not loaded yet */ }
    if (video) { from.muted = true; to.muted = false; } else if (playing) { from.pause(); to.play().catch(() => {}); }
    paintSw();
  }));
  play.addEventListener('click', () => {
    const c = cur();
    if (c.paused) { if (video) { other().currentTime = c.currentTime; other().play().catch(() => {}); } c.play().catch(() => {}); play.textContent = '❚❚ Pause'; }
    else { c.pause(); if (video) other().pause(); play.textContent = '▶ Play'; }
  });
  ['a', 'b'].forEach((s) => {
    els[s].addEventListener('timeupdate', () => { if (s !== cmp.ab) return; const c = els[s]; time.textContent = fmt(c.currentTime); if (isFinite(c.duration) && c.duration) seek.value = String(Math.round(c.currentTime / c.duration * 1000)); });
    els[s].addEventListener('ended', () => { if (s === cmp.ab) play.textContent = '▶ Play'; });
  });
  seek.addEventListener('input', () => { ['a', 'b'].forEach((s) => { const c = els[s]; if (isFinite(c.duration)) c.currentTime = Number(seek.value) / 1000 * c.duration; }); });
  bar.append(play, ...sw, seek, time);
  if (!video) bar.append(sameLoudness(els, g.list[cmp.a].file, g.list[cmp.b].file));
  bar.append(el('span', 'cmphint', 'One is heard at a time; switching keeps the moment.'));
  return bar;
}
// Same loudness (the maintainer, 2026-11-06): the louder sound is turned down to match the quieter, since the louder of two usually
// sounds better just for being louder. Loudness is the average of a sound's loud parts, measured in 0.4-second blocks
// with the two gates loudness meters use (EBU R 128: quieter than -70 dB, then 10 dB under the average, left out),
// without their frequency weighting. Measured once per file; files over 40 MB play as they are.
const loudCache = new Map();
async function loudnessOf(file) {
  if (loudCache.has(file)) return loudCache.get(file);
  const r = await fetch('dwa://asset/' + encodeURIComponent(state.pid) + '/' + assetPath(file)); if (!r.ok) throw new Error('could not read the file');
  const buf = await r.arrayBuffer(); if (buf.byteLength > 40 * 1048576) return null;
  const au = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf), size = Math.max(1, Math.round(au.sampleRate * 0.4)), blocks = [];
  for (let at = 0; at < au.length; at += size) {
    let sum = 0, n = Math.min(size, au.length - at);
    for (let c = 0; c < au.numberOfChannels; c++) { const ch = au.getChannelData(c); for (let i = at; i < at + n; i++) sum += ch[i] * ch[i]; }
    blocks.push(sum / n);
  }
  const mean = (xs) => xs.reduce((t, x) => t + x, 0) / (xs.length || 1);
  const loud = blocks.filter((z) => z > 1e-7), gate = mean(loud) * 0.1, power = mean(loud.filter((z) => z > gate));
  loudCache.set(file, power); return power;
}
function sameLoudness(els, fa, fb) {
  const box = el('label', 'cmploud'), on = el('input'), note = el('span', 'cmploudnote', 'Measuring…'); on.type = 'checkbox'; on.checked = true;
  box.append(on, document.createTextNode(' Same loudness'), note); box.title = 'Turns the louder sound down to match the quieter one';
  let gains = null;
  const apply = () => { els.a.volume = gains && on.checked ? gains.a : 1; els.b.volume = gains && on.checked ? gains.b : 1; };
  on.addEventListener('change', apply);
  Promise.all([loudnessOf(fa), loudnessOf(fb)]).then(([la, lb]) => {
    if (!(la > 0 && lb > 0)) { note.textContent = la === null || lb === null ? 'Too large to measure' : 'Could not measure'; on.disabled = true; return; }
    const q = Math.min(la, lb); gains = { a: Math.sqrt(q / la), b: Math.sqrt(q / lb) }; note.textContent = ''; apply();
  }).catch(() => { note.textContent = 'Could not measure'; on.disabled = true; });
  return box;
}
// Two model viewers that turn together: moving one moves the other
function syncModels(root) {
  let tries = 0;
  const hook = () => {
    const mvs = [...root.querySelectorAll('model-viewer')];
    if (mvs.length < 2) { if (++tries < 40) setTimeout(hook, 250); return; }
    let busy = false;
    mvs.forEach((mv, i) => mv.addEventListener('camera-change', (e) => {
      if (busy || !e.detail || e.detail.source !== 'user-interaction') return;
      const o = mvs[1 - i]; busy = true;
      try { o.cameraOrbit = mv.getCameraOrbit().toString(); o.cameraTarget = mv.getCameraTarget().toString(); o.fieldOfView = mv.getFieldOfView() + 'deg'; o.jumpCameraToGoal(); } catch { /* an older viewer: they turn on their own */ }
      busy = false;
    }));
    root.dataset.synced = '1';
  };
  hook();
}
