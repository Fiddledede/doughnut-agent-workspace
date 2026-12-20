// ---------- 3D models: the one file that uses the model-viewer library (Google, Apache-2.0) ----------
// Pages and the board's model pop-up only make a <span class="model3d" data-name="…"> and call hydrateModels(), so
// swapping the library means changing only this file (and the few model-viewer lines in styles.css).
// .glb and .gltf files, shown with the model-viewer library, loaded only when a page has one.
const modelCache = new Map();
let viewerPromise = null;
function loadViewer() {
  if (!viewerPromise) {
    // A plain script tag, the same way the terminal library loads. The UMD file is the version that works without a bundler.
    const tryFile = (f) => new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'node_modules/@google/model-viewer/dist/' + f;
      s.onload = () => (customElements.get('model-viewer') ? res() : rej(new Error('the library loaded but did not register')));
      s.onerror = () => { s.remove(); rej(new Error('could not find ' + f)); };
      document.head.append(s);
    });
    viewerPromise = (async () => {
      const errs = [];
      for (const f of ['model-viewer-umd.min.js', 'model-viewer-umd.js']) { try { await tryFile(f); return; } catch (e) { errs.push(e.message); } }
      throw new Error(errs.join('; '));
    })();
    viewerPromise.catch(() => { viewerPromise = null; });   // try again next time, after an install
  }
  return viewerPromise;
}
async function modelUrl(pid, name) {
  const key = pid + '/' + name, c = modelCache.get(key);
  const r = await window.api.readAsset(pid, name, c && c.mtime);
  if (r.error) throw new Error(r.error);
  if (r.same && c) return c.url;
  if (c) URL.revokeObjectURL(c.url);
  const url = URL.createObjectURL(new Blob([r.data], { type: 'model/gltf-binary' }));
  modelCache.set(key, { mtime: r.mtime, url }); return url;
}
// A picture of a model for its card: from the cache next to the workspace, or taken now with a model-viewer the person
// never sees (one at a time), then kept there (main/previews.js). Answers null when it cannot be made.
// A card drawn again while its picture is being taken waits for the same picture; one that failed is not tried again
// until the file changes.
let modelShots = Promise.resolve();
const modelShotsAsked = new Map();   // "project/file/date" -> the picture (or null)
async function modelPreview(pid, name) {
  const have = await window.api.previewGet(pid, name).catch(() => null);
  if (have && have.url) return have.url;
  const info = await window.api.assetInfo(pid, name).catch(() => null); if (!info || info.missing || info.error || !info.direct) return null;
  const key = pid + '/' + name + '/' + Math.round(info.mtime);
  if (modelShotsAsked.has(key)) return modelShotsAsked.get(key);
  const shot = modelShots.then(async () => {
    await loadViewer();
    const box = el('div', 'm3shot'), mv = document.createElement('model-viewer');
    mv.setAttribute('src', 'dwa://asset/' + encodeURIComponent(pid) + '/' + name.split('/').map(encodeURIComponent).join('/') + '?v=' + Math.round(info.mtime));
    mv.setAttribute('shadow-intensity', '1'); mv.setAttribute('interaction-prompt', 'none'); box.append(mv); document.body.append(box);
    try {
      await new Promise((res, rej) => { mv.addEventListener('load', res); mv.addEventListener('error', () => rej(new Error('could not load'))); setTimeout(() => rej(new Error('took too long')), 20000); });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const blob = await mv.toBlob({ mimeType: 'image/png', idealAspect: true });
      const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      const saved = await window.api.previewSave(pid, name, url);
      return saved && saved.ok ? url : null;
    } finally { box.remove(); }
  });
  modelShots = shot.catch(() => null); modelShotsAsked.set(key, modelShots);
  return modelShots;
}
// "Reset view" puts the camera back where it was when the model first showed (the maintainer, 2026-10-21).
// Setting "auto" first makes the viewer notice the change even when the same view was set by an earlier reset.
function addResetView(box, mv) {
  if (box.querySelector('.m3reset')) return;
  const o = mv.getCameraOrbit(), tg = mv.getCameraTarget(), view = {
    cameraOrbit: `${o.theta}rad ${o.phi}rad ${o.radius}m`, cameraTarget: `${tg.x}m ${tg.y}m ${tg.z}m`, fieldOfView: mv.getFieldOfView() + 'deg' };
  const b = el('button', 'm3reset', 'Reset view'); b.type = 'button'; b.title = 'Back to how it looked when it first opened';
  b.addEventListener('click', (e) => { e.stopPropagation(); for (const [k, v] of Object.entries(view)) { mv[k] = 'auto'; mv[k] = v; } });
  box.append(b);
}
// How to move a model, shown on it (stage 10c, the maintainer's note 2026-10-21): three mouse pictures (left button turn, wheel zoom, right
// button move), hidden with its × and shown again from the small mouse button; the choice is remembered.
const MOUSE_KEY = (part) => `<svg viewBox="0 0 16 22" width="14" height="19" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="19" rx="6.5"/><path d="M8 1.5v7M1.5 8.5h13"/>${part === 'l' ? '<path d="M8 2v6.5H2a6 6 0 0 1 6-6.5z" fill="currentColor"/>' : part === 'r' ? '<path d="M8 2v6.5h6a6 6 0 0 0-6-6.5z" fill="currentColor"/>' : '<rect x="6.6" y="3.5" width="2.8" height="4" rx="1.2" fill="currentColor"/>'}</svg>`;
function addMoveKey(box) {
  box.querySelector('.m3key')?.remove(); box.querySelector('.m3keyon')?.remove();
  if (state.settings.hideModelKey) {
    const on = el('button', 'ib m3keyon'); on.type = 'button'; on.innerHTML = icon('mouse-pointer-click', 16); on.title = 'How to move the model'; on.setAttribute('aria-label', 'Show how to move the model');
    on.addEventListener('click', (e) => { e.stopPropagation(); state.settings.hideModelKey = false; persistSettings(); document.querySelectorAll('.model3d').forEach((b) => { if (b.querySelector('model-viewer')) addMoveKey(b); }); });
    box.append(on); return;
  }
  const k = el('div', 'm3key'); k.setAttribute('role', 'note'); k.setAttribute('aria-label', 'How to move the model: drag to turn, scroll to zoom, right-drag to move');
  for (const [p, w] of [['l', 'Turn'], ['w', 'Zoom'], ['r', 'Move']]) { const f2 = el('span', 'm3k'); f2.innerHTML = MOUSE_KEY(p); f2.append(w); k.append(f2); }
  const x = el('button', 'ib'); x.type = 'button'; x.innerHTML = icon('x', 14); x.title = 'Hide this (the mouse button brings it back)'; x.setAttribute('aria-label', 'Hide how to move the model');
  x.addEventListener('click', (e) => { e.stopPropagation(); state.settings.hideModelKey = true; persistSettings(); document.querySelectorAll('.model3d').forEach((b) => { if (b.querySelector('model-viewer')) addMoveKey(b); }); });
  k.append(x); box.append(k);
}
async function hydrateModels(root) {
  const boxes = [...root.querySelectorAll('.model3d:not([data-done])')];
  if (!boxes.length) return;
  const pid = state.pid; let verr = null;
  try { await loadViewer(); } catch (e) { verr = e; }
  for (const b of boxes) {
    b.dataset.done = '1'; const msg = b.querySelector('.m3msg');
    if (verr) { msg.textContent = '3D viewer not installed. In the app folder run: npm install @google/model-viewer  and restart the app. (' + (verr.message || verr) + ')'; b.classList.add('m3err'); continue; }
    try {
      const name = b.dataset.name, info = await window.api.assetInfo(pid, name);
      if (info.missing) { b.replaceChildren(missingBox(name, pid)); b.classList.add('m3missing'); continue; }
      if (info.error) throw new Error(info.error);
      if (!b.isConnected) continue;
      const isGlb = /\.glb$/i.test(name);
      const direct = info.direct ? 'dwa://asset/' + encodeURIComponent(pid) + '/' + name.split('/').map(encodeURIComponent).join('/') + '?v=' + Math.round(info.mtime) : null;
      if (!direct && !isGlb) throw new Error('Showing a .gltf needs the direct file route, which is not available in this version of the app. Export as .glb instead (single file).');
      const mv = document.createElement('model-viewer');
      let usedFallback = false;
      mv.setAttribute('src', direct || await modelUrl(pid, name)); mv.setAttribute('camera-controls', ''); mv.setAttribute('touch-action', 'pan-y');
      mv.setAttribute('shadow-intensity', '1'); mv.setAttribute('interaction-prompt', 'none'); mv.setAttribute('alt', b.dataset.alt || name);
      mv.addEventListener('load', () => { msg.remove(); addResetView(b, mv); addMoveKey(b); });
      mv.addEventListener('error', async (ev) => {
        const why = (ev.detail && (ev.detail.sourceError && ev.detail.sourceError.message || ev.detail.type)) || 'unknown problem';
        if (direct && isGlb && !usedFallback) {   // safety net: the direct route failed, so try the older route once
          usedFallback = true;
          try { mv.setAttribute('src', await modelUrl(pid, name)); msg.textContent = 'Loading 3D model (backup route)...'; return; } catch (e2) { /* fall through to the message */ }
        }
        msg.textContent = 'Could not show this model: ' + why + (direct && !isGlb ? '. Check that the .gltf and the files it points to (.bin, textures) are all inside the assets folder.' : ''); b.classList.add('m3err'); mv.remove();
      });
      b.append(mv);
      if (b.dataset.alt) { const cap = el('span', 'm3cap', b.dataset.alt); b.append(cap); }
      b.title = 'Drag to turn, scroll to zoom, right-drag or shift-drag to move';
    } catch (err) { msg.textContent = err.message; b.classList.add('m3err'); }
  }
}
