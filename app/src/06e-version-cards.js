// ---------- version groups and the information panel on screen (feature area; the group file's rules: 06d-versions.js) ----------
// A group's card shows its pick, with ‹ › to step through the versions (stepping never changes the pick). The "i" button
// (it replaced "Notes", the maintainer 2026-11-06) shows a file's information: its notes, the group it is part of, what it was made
// from (another file here, a file elsewhere on the PC with Open, or a website) and where it is used. Groups are made and
// filled from a card's right-click menu (a regression test 2026-11-06: dropping one card on another was too easy to miss, so the
// grip only moves cards). Mock-up agreed with the maintainer: [design reference removed]
const verState = { pid: null, list: [], cur: new Map() };   // the open project's groups; card id -> version shown on it
async function loadVersions(pid) {
  if (!pid) return;
  let list = []; try { list = await window.api.versionsList(pid); } catch { return; }
  const same = verState.pid === pid && JSON.stringify(list) === JSON.stringify(verState.list);
  verState.pid = pid; verState.list = Array.isArray(list) ? list : [];
  if (!same && state.pid === pid) { if (state.board && !state.pageId) renderBoard(); else if (state.pageId && !state.editing) renderPage(); }
}
const groupById = (id) => (verState.pid === state.pid ? verState.list.find((g) => g.id === id) : null) || null;
const groupByName = (q) => { const s = String(q || '').trim().toLowerCase(); return verState.pid === state.pid ? verState.list.find((g) => g.name.toLowerCase() === s || g.id.toLowerCase() === s) || null : null; };
const groupsWith = (file) => (verState.pid === state.pid ? verState.list.filter((g) => g.list.some((v) => v.file === file)) : []);
const versionOn = (item, g) => { const k = verState.cur.get(item.id); return Number.isInteger(k) && k >= 0 && k < g.list.length ? k : Math.max(0, g.pick - 1); };

// The media of one version, drawn as its own card would draw it
function versionMedia(file, box, open) {
  if (viewKind(file) === 'image') {
    const img = new Image(); img.alt = file; img.className = 'zoom'; img.title = 'Click to view full size'; img.draggable = false; img.src = state.assetsUrl + encodeURIComponent(file) + assetQ(file);
    img.addEventListener('click', open); box.append(img); return;
  }
  if (viewKind(file) === 'model') {
    const b = el('button', 'modelcard'); b.title = 'Click to open in 3D'; b.append(el('span', 'm3icon', '3D'), el('span', 'm3name', file.replace(/^\d+-/, '')));
    b.addEventListener('click', open); box.append(b);
    modelPreview(state.pid, file).then((url) => { if (!url || !b.isConnected) return; const im = new Image(); im.alt = ''; im.src = url; im.className = 'm3pic'; b.querySelector('.m3icon').replaceWith(im); b.classList.add('pic'); });
    return;
  }
  const w = el('div', 'filewrap'); drawFile({ type: 'file', file, id: 'v:' + file }, w); box.append(w);
}
// A group's card (called by card() in 06-cards.js)
function versionsCard(c, item) {
  const g = groupById(item.group);
  c.classList.add('vstack');
  if (!g || !g.list.length) { c.append(el('div', 'note', g ? `${g.name}: no versions yet` : `Version group "${item.group}" was not found. Its file may have been renamed or deleted.`)); return; }
  const k = versionOn(item, g), v = g.list[k], pick = g.pick === k + 1;
  const art = el('div', 'vart'); versionMedia(v.file, art, () => openViewer(g.list.map((x, i) => ({ file: x.file, name: `${g.name}: V${i + 1}` })), k));
  const badge = el('span', 'vbadge'); badge.innerHTML = (pick ? '<span class="vpick">★</span> ' : '') + `V${k + 1} of ${g.list.length}`;
  art.append(badge);
  const step = (d) => { verState.cur.set(item.id, (k + d + g.list.length) % g.list.length); if (c.isConnected) c.replaceWith(card(item)); else renderBoard(); };   // only this card is drawn again, so nothing else on the board moves
  const strip = el('div', 'vstrip'), prev = el('button', '', '‹'), next = el('button', '', '›');
  prev.title = 'Previous version'; next.title = 'Next version'; prev.setAttribute('aria-label', 'Previous version'); next.setAttribute('aria-label', 'Next version');
  prev.addEventListener('click', () => step(-1)); next.addEventListener('click', () => step(1));
  const mid = el('span', 'vmid'); mid.append(el('b', '', g.name), el('span', '', v.note || v.file.replace(/^\d+-/, '')));
  strip.append(prev, mid, next);
  c.append(art, strip);
  if (v.missing) c.append(el('div', 'meta', 'Missing file: ' + v.file));
}
// The "i" button, for a card's foot and the viewer: filled when the file has notes
function infoButton(file, onClick) {
  const b = el('button', 'infobtn' + (hasNotes(file) ? ' has' : ''), 'i'); b.type = 'button';
  b.title = 'Information: notes, where it came from, where it is used'; b.setAttribute('aria-label', 'Information');
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); }); return b;
}

// ----- the information panel: one file's notes, group, "made from" and "used in" -----
async function infoBox(file, opts = {}) {
  const pid = state.pid, box = el('div', 'infobox');
  let text = null; try { text = await window.api.assetNotes(pid, file); } catch { /* none */ }
  // short facts as tiles, two to a row, each with its label above (stage 10d, the maintainer's note); links and lists take a whole row
  const rows = el('div', 'inforows tiles'), row = (k, v, wide) => { const r = el('div', 'inforow' + (wide ? ' wide' : '')); r.append(el('span', 'ik', k), v); rows.append(r); return r; };
  box.append(el('div', 'ilabel', 'Information'), el('h3', '', file.replace(/^\d+-/, '')), rows);
  const facts = el('div', 'inforows'); rows.append(facts);   // the file's details, as agents read them with file_info (main/file-info.js)
  window.api.fileInfo(pid, file).then((r) => {
    if (!r || r.error) return;
    const fr = (k, v) => { const x = el('div', 'inforow'); x.append(el('span', 'ik', k), el('span', 'iv', v)); facts.append(x); };
    fr('File size', r.size >= 1048576 ? (r.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(r.size / 1024)) + ' KB');
    fr('Changed', whenAt(r.mtime));
    r.facts.filter(([k]) => k !== 'Inside').forEach(([k, v]) => fr(k, v));
  }).catch(() => {});
  groupsWith(file).forEach((g) => {
    const i = g.list.findIndex((v) => v.file === file), s = el('span', 'iv');
    s.append(`${g.name} · V${i + 1} of ${g.list.length}`); if (g.pick === i + 1) s.append(' · ', el('span', 'vpick', '★ my pick'));
    row('Part of', s);
    const acts = el('div', 'infoacts');
    if (g.pick !== i + 1) { const b = el('button', 'primary', 'Make this my pick'); b.type = 'button'; b.addEventListener('click', () => makePick(g, i)); acts.append(b); }
    if (g.list.length > 1) { const c = el('button', '', 'Compare…'); c.type = 'button'; c.title = 'This version and another side by side (06f-compare.js)'; c.addEventListener('click', () => { if (opts.close) opts.close(); openCompare(g, g.pick !== i + 1 ? g.pick - 1 : i, g.pick !== i + 1 ? i : i ? i - 1 : 1); }); acts.append(c); }
    if (acts.childElementCount) box.append(acts);
  });
  const mf = madeFrom(text);
  if (mf) {
    const s = el('span', 'iv');
    if (mf.kind === 'path') {
      const o = el('button', '', 'Open'); o.type = 'button'; o.addEventListener('click', async () => { const r = await window.api.openOutside(mf.text); if (r) hint(r); });
      s.append(el('span', 'ipath', mf.text), ' ', o, ' ', el('span', 'itag', 'outside the workspace'));
    } else if (mf.kind === 'web') { const a = el('a', '', mf.text); a.href = '#'; a.addEventListener('click', (e) => { e.preventDefault(); window.api.openUrl(mf.text); }); s.append(a, ' ', el('span', 'itag', 'website')); }
    else { const a = el('a', '', mf.text.replace(/^\d+-/, '')); a.href = '#'; a.addEventListener('click', (e) => { e.preventDefault(); openViewer([{ file: mf.text, name: mf.text }], 0); }); s.append(a); }
    row('Made from', s, true);
  }
  const used = el('span', 'iv', '…'); row('Used in', used, true);
  window.api.usedIn(pid, file).then((list) => {
    used.replaceChildren(); if (!list || !list.length) { used.append('Nothing yet'); return; }
    list.forEach((u, n) => {
      if (n) used.append(' · ');
      const a = el('a', '', u.title); a.href = '#'; a.title = { board: 'A board', page: 'A page', html: 'An HTML page' }[u.kind] || '';
      a.addEventListener('click', (e) => { e.preventDefault(); if (opts.close) opts.close(); if (u.kind === 'board') openProject(pid, u.id); else if (u.kind === 'html') openHtmlPage(pid, u.id); else openPage(pid, u.id); });
      used.append(a);
    });
  }).catch(() => { used.textContent = ''; });
  const notes = String(text || '').replace(/^made from:.*\n?/im, '');
  const doc = el('div', 'doc infonotes');
  if (notes.trim()) doc.innerHTML = mdBlocks(notes, { pid, assetsUrl: state.assetsUrl }); else doc.append(el('p', 'tnote', 'No notes yet: what it is, where it came from, its licence and credit.'));
  const edit = el('button', '', text ? 'Edit notes' : 'Write notes'); edit.type = 'button'; edit.addEventListener('click', () => editNotes(pid, file, file.replace(/^\d+-/, '')));
  const acts = el('div', 'fileacts'); acts.append(edit, ...fileActionButtons(pid, file, opts.close)); if (opts.back) acts.append(opts.back);
  box.append(doc);
  // long notes show a few lines and "Show more" (the maintainer's note on long lines, stage 10d)
  if (notes.trim().length > 160 || notes.trim().split(/\n\s*\n/).length > 2) {
    doc.classList.add('clamped'); const more = el('button', 'showmore', 'Show more'); more.type = 'button';
    more.addEventListener('click', () => { const shut = doc.classList.toggle('clamped'); more.textContent = shut ? 'Show more' : 'Show less'; });
    box.append(more);
  }
  box.append(acts);
  return box;
}
async function makePick(g, i) {
  const r = await window.api.versionsSave(state.pid, g.id, { ...g, pick: i + 1 }).catch((err) => ({ error: err.message }));
  if (!r || r.error) return problemToast('The pick could not be saved', r ? r.error : '');
  await loadVersions(state.pid); status(`V${i + 1} is now the pick of “${g.name}”`);
  if (!lb.classList.contains('hidden')) showViewerNotes();
}

// ----- the right-click menu on a file card or a group card -----
const STACKABLE = ['image', 'model', 'file'];
const newCardId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function versionMenu(item) {
  if (item.type === 'versions') {
    const g = groupById(item.group); if (!g || !g.list.length) return [['Remove this card', () => deleteItem(item), true]];
    const k = versionOn(item, g), m = [];
    if (g.pick !== k + 1) m.push([`Make V${k + 1} my pick`, () => makePick(g, k)]);
    if (g.list.length > 1) m.push(['Compare versions…', () => openCompare(g, g.pick - 1, k)]);
    m.push([`Take V${k + 1} out of the group`, () => takeOut(item, g, k)]);
    return m;
  }
  const others = (verState.pid === state.pid ? verState.list : []).filter((g) => !g.list.some((v) => v.file === item.file));
  const m = others.length <= 5 ? others.map((g) => [`Add to “${g.name}”`, () => addToGroup(item, g)])
    : [['Add to a version group…', async () => { const v = await ask('Add to a version group', [{ key: 'g', label: 'Group', choices: others.map((g) => g.name) }], 'Add'); const g = v && others.find((x) => x.name === v.g); if (g) addToGroup(item, g); }]];
  m.push(['New version group…', () => newGroupFrom(item)]);
  return m;
}
// A file card joins a group as its newest version; its own card goes (the group's card shows it), unless the group has no
// card on this board yet, in which case the file's card becomes the group's card
async function addToGroup(item, g) {
  const r = await window.api.versionsSave(state.pid, g.id, { ...g, list: [...g.list, { file: item.file, note: '' }] }).catch((err) => ({ error: err.message }));
  if (!r || r.error) return problemToast('It could not be added to the group', r ? r.error : '');
  const b = state.board, groupCard = b.items.find((i) => i.type === 'versions' && i.group === g.id);
  if (groupCard) { b.items = b.items.filter((i) => i !== item); if (Array.isArray(b.order)) b.order = b.order.filter((x) => x !== item.id); verState.cur.set(groupCard.id, g.list.length); }
  else swapCard(item, { id: newCardId(), created: item.created, edited: Date.now(), type: 'versions', group: g.id, tags: item.tags || [] });
  save(); await loadVersions(state.pid); renderBoard(); status(`Added as V${g.list.length + 1} of “${g.name}”`);
}
async function newGroupFrom(item) {
  const v = await ask('New version group', [{ key: 'name', label: 'Group name', value: itemName(item).replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[-_ ]?v\d+$/i, '') }], 'Make group');
  if (!v || !String(v.name || '').trim()) return;
  const g = await window.api.versionsMake(state.pid, v.name.trim(), [item.file]).catch((err) => ({ error: err.message }));
  if (!g || g.error) return problemToast('The group could not be made', g ? g.error : '');
  swapCard(item, { id: newCardId(), created: item.created, edited: Date.now(), type: 'versions', group: g.id, tags: item.tags || [] });
  save(); await loadVersions(state.pid); renderBoard(); status(`Made “${g.name}”. Right-click other cards to add them to it.`);
}
// One version leaves its group and comes back as its own card beside the group
async function takeOut(item, g, k) {
  const v = g.list[k], list = g.list.filter((x, i) => i !== k), pick = g.pick === k + 1 ? list.length : g.pick > k + 1 ? g.pick - 1 : g.pick;
  const r = await window.api.versionsSave(state.pid, g.id, { ...g, list, pick }).catch((err) => ({ error: err.message }));
  if (!r || r.error) return problemToast('It could not be taken out of the group', r ? r.error : '');
  const b = state.board, card = { id: newCardId(), created: Date.now(), edited: Date.now(), type: viewKind(v.file) === 'image' ? 'image' : viewKind(v.file) === 'model' ? 'model' : 'file', file: v.file, tags: [] };
  b.items.splice(b.items.indexOf(item) + 1, 0, card);
  if (Array.isArray(b.order)) { const at = b.order.indexOf(item.id); b.order.splice(at < 0 ? b.order.length : at + 1, 0, card.id); }
  verState.cur.delete(item.id); save(); await loadVersions(state.pid); renderBoard(); status(`V${k + 1} is its own card again`);
}
function swapCard(old, card) {
  const b = state.board; b.items = b.items.map((i) => (i === old ? card : i));
  if (Array.isArray(b.order)) b.order = b.order.map((x) => (x === old.id ? card.id : x));
}
