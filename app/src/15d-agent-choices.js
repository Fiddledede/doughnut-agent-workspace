// ---------- offer_choices: an agent shows 2 to 4 options side by side (to-do 9, stage 4c; panels as bundles, step 5b) ----------
// Each option is one item or a bundle of items judged together (step 5b, the maintainer 2026-11-06: "three styles AND an ambient
// track"): files from the project's assets shown the way they show on a board (pictures, 3D models, and every card kind:
// video, sound, code…), small HTML mock-ups in their own sealed box (main/html-pages.js, /choices/…), colours, short text,
// and kinds plugins add through the "panel-item" doorway. Shared items go with every option and show once. A second
// question can share the panel (a style, then a track). One send button whose words follow what you did: pick (picking
// again un-picks), write notes, or both; Close walks away without answering. One sound or video plays at a time.
// Busy people (userActive, 15c) get a notice to look when ready, not a window.
// Mock-ups agreed with the maintainer: [design reference removed] and [design reference removed]
const choicesWaiting = new Set();   // offers main has stopped waiting for (10 minutes passed)
const choiceQuestions = (c) => (Array.isArray(c.questions) && c.questions.length ? c.questions : [{ question: c.question, options: c.options, shared: c.shared || [] }]);
const optionItems = (o) => (o.kind === 'plain' ? [] : Array.isArray(o.items) && o.items.length ? o.items : [o.kind === 'html' ? { kind: 'html', url: o.url } : { kind: 'file', file: o.file }]);   // offers from before 5b
window.api.onMcpChoices((n, c) => {
  const s = c.pty ? agentState.sessions.find((x) => x.id === c.pty) : null, a = s && AGENTS.find((x) => x.id === s.agentId);
  const who = s ? `${a ? a.name : 'An agent'} ("${s.title}")` : 'An agent', count = choiceQuestions(c).reduce((t, q) => t + q.options.length, 0);
  const open = () => showWhenFree(() => showChoices(n, c, who));
  if (s) noticeWaiting(s.id, 'choice' + n, `${count} options to look at`);   // the tab's bell (10e-notices.js)
  if (userActive()) showRibbon(`${who} has ${count} options for you to look at`, 'Look', () => { showAgentTab(c.pty); open(); }, false);
  else open();
});
window.api.onMcpChoicesCancel((n) => { noticeAnswered('choice' + n); choicesWaiting.add(n); if ($('#dlg').dataset.choices === String(n) && $('#dlg').open) $('#dlg').close(); });

// ----- panel items: what can be shown, and the doorway for plugins to add more (charts, maps…) -----
const PANEL_ITEMS = [];   // { id, name, render(data, box, { big }), from }
function addPanelItem(k, from) {
  if (!k || !/^[a-z0-9-]{1,30}$/.test(k.id || '')) throw new Error('a panel item needs an "id" (small letters, numbers and dashes)');
  if (['file', 'html', 'colour', 'text'].includes(k.id) || PANEL_ITEMS.some((x) => x.id === k.id)) throw new Error(`a panel item called "${k.id}" is already there`);
  if (typeof k.name !== 'string' || typeof k.render !== 'function') throw new Error(`the panel item "${k.id}" needs a "name" and "render"`);
  PANEL_ITEMS.push({ id: k.id, name: k.name, about: String(k.about || ''), render: k.render, from }); pluginAdded(from, 'panel-item', k.id); syncAgentRules();   // the Tools guide lists them
}
function removePanelItems(pid, ids) { ids.forEach((id) => { const i = PANEL_ITEMS.findIndex((x) => x.id === id && x.from === pid); if (i >= 0) PANEL_ITEMS.splice(i, 1); }); syncAgentRules(); }
DOORWAYS['panel-item'] = { prop: 'panelItems', make: (pid) => Object.freeze({ add: (k) => addPanelItem(k, pid) }), live: true, off: removePanelItems };

// One item drawn into box: small in an option, or big in the "Open big" view
function drawItem(it, box, big, openBig, title) {
  if (it.kind === 'html') { const fr = el('iframe'); fr.setAttribute('sandbox', 'allow-scripts'); fr.setAttribute('referrerpolicy', 'no-referrer'); fr.title = title || 'Mock-up'; fr.src = it.url; box.append(fr); return; }
  if (it.kind === 'colour') { const s = el('span', 'chsw'); s.style.background = it.hex; s.title = (it.name ? it.name + ' ' : '') + it.hex; box.append(s); return; }
  if (it.kind === 'text') { box.append(el('p', 'chtext', it.text)); return; }
  if (it.kind === 'file') {
    if (PIC.test(it.file)) { const img = new Image(); img.alt = title || it.file; img.draggable = false; img.src = state.assetsUrl + assetPath(it.file) + assetQ(it.file); box.append(img); return; }
    if (MODEL.test(it.file)) {
      const m = el('span', 'model3d'); m.dataset.name = it.file; m.dataset.alt = title || it.file; m.append(el('span', 'm3msg', 'Loading 3D model...'));
      box.classList.add('model'); box.append(m); hydrateModels(box); return;
    }
    const w = el('div', 'filewrap'); box.classList.add('file'); box.append(w);
    drawFile({ type: 'file', file: it.file, big, onBig: big || !openBig ? null : openBig }, w); return;   // a code card's "see it all" opens the big view here
  }
  const k = PANEL_ITEMS.find((x) => x.id === it.kind);
  if (!k) { box.append(el('p', 'tnote', `This needs a plugin that is switched off or missing (“${it.kind}”).`)); return; }
  try { k.render(it.data || {}, box, { big: !!big }); } catch (err) { box.append(el('p', 'tnote', `${k.name} could not draw this: ${err.message}`)); }
}
// The items after the main one, in a fixed order so options line up: colours in a row, then text, then files and the rest
function drawExtras(items, box, openBig) {
  const cols = items.filter((x) => x.kind === 'colour'), texts = items.filter((x) => x.kind === 'text'), rest = items.filter((x) => x.kind !== 'colour' && x.kind !== 'text');
  if (cols.length) { const r = el('div', 'chswatches'); cols.forEach((x) => drawItem(x, r)); box.append(r); }
  texts.forEach((x) => drawItem(x, box));
  rest.forEach((x) => { const b = el('div', 'chextra'); drawItem(x, b, false, openBig); box.append(b); });
}
const isSoundFile = (f) => (cardKindOf({ file: f }) || {}).id === 'sound';
const mainIsSmall = (it) => !it || it.kind === 'colour' || it.kind === 'text' || (it.kind === 'file' && isSoundFile(it.file));
async function showChoices(n, c, who) {
  const qs = choiceQuestions(c), files = qs.flatMap((q) => [...(q.shared || []), ...q.options.flatMap(optionItems)]).filter((x) => x.kind === 'file');
  // files show from the open project's folder, so a choice for another project opens it first (as the Files tab does)
  if (files.length && c.pid !== state.pid && !choicesWaiting.has(n)) await openProject(c.pid);
  return new Promise((resolve) => {
    if (choicesWaiting.has(n)) { hint('Those options waited too long, so the agent was told nobody answered.'); return resolve(); }
    const d = $('#dlg'); if (d.open) { showWhenFree(() => showChoices(n, c, who)); return resolve(); }
    d.replaceChildren(); d.style.width = 'min(1100px, 96vw)'; d.classList.add('choicesdlg'); d.dataset.choices = String(n);
    const f = el('form'); f.method = 'dialog';
    const head = el('div', 'chhead'); head.append(el('div', 'chwho', `${who} · ${c.project}`), el('h2', '', qs.length > 1 ? 'Two questions' : qs[0].question)); f.append(head);
    f.addEventListener('play', (e) => f.querySelectorAll('audio, video').forEach((x) => { if (x !== e.target) x.pause(); }), true);   // one plays at a time, to compare them
    const picks = qs.map(() => 0), cards = qs.map(() => []);
    qs.forEach((q, qi) => {
      if (qs.length > 1) f.append(el('h3', 'chq', `${qi + 1}. ${q.question}`));
      const grid = el('div', 'chopts');
      q.options.forEach((o, i) => {
        const items = optionItems(o), main = items[0], small = mainIsSmall(main), card = el('div', 'chopt'), shot = el('div', 'chshot');
        if (!small) drawItem(main, shot, false, () => openBig(o), o.title);   // no picture or mock-up: its sound, colours and text sit under its title
        const meta = el('div', 'chmeta'); meta.append(el('b', '', `${i + 1}. ${o.title}`)); if (o.about) meta.append(el('span', '', o.about));
        if (small || items.length > 1) { const ex = el('div', 'chextras'); drawExtras(small ? items : items.slice(1), ex, () => openBig(o)); meta.append(ex); }
        const acts = el('div', 'chacts'), pb = el('button', 'primary chpick', 'Pick this'); pb.type = 'button';
        const big = el('button', '', 'Open big'); big.type = 'button';
        pb.addEventListener('click', () => { picks[qi] = picks[qi] === i + 1 ? 0 : i + 1; paint(); });
        big.addEventListener('click', () => openBig(o));
        acts.append(pb); if (items.length && !(items.length === 1 && small)) acts.append(big); if (!small) card.append(shot); card.append(meta, acts); grid.append(card); cards[qi].push(card);
      });
      f.append(grid);
      if (q.shared && q.shared.length) {   // shown once, judged with every option (a track, a palette)
        const sh = el('div', 'chshared'); sh.append(el('span', 'chshlabel', 'Goes with every option'));
        const body = el('div', 'chshbody'); drawExtras(q.shared, body, null); sh.append(body); f.append(sh);
      }
    });
    const lab = el('label', 'chnotes', 'Notes for the agent (optional): what to change, or something different altogether'), notes = el('textarea'); notes.rows = 2; lab.append(notes); f.append(lab);
    const row = el('div', 'row'), wait = el('span', 'chwait', 'The agent is waiting for your answer (up to 10 minutes).');
    const close = el('button', '', 'Close'); close.type = 'button';
    const send = el('button', 'primary', ''); send.type = 'submit';
    row.append(wait, el('span', 'sp'), send, close); f.append(row);   // the main button, then Close at the right end (stage 10e)
    const bigBox = el('div', 'chbig hidden'); f.append(bigBox);
    function openBig(o) {
      bigBox.replaceChildren(); const back = el('button', '', '← Back to the options'); back.type = 'button'; back.addEventListener('click', () => { pauseMedia(bigBox); bigBox.classList.add('hidden'); });
      f.querySelectorAll('audio, video').forEach((x) => x.pause());
      const items = optionItems(o), view = el('div', 'chview'); bigBox.append(back, el('b', '', o.title), view);
      if (mainIsSmall(items[0])) drawExtras(items, view); else { drawItem(items[0], view, true, null, o.title); if (items.length > 1) { const ex = el('div', 'chextras big'); drawExtras(items.slice(1), ex); bigBox.append(ex); } }
      bigBox.classList.remove('hidden');
    }
    function paint() {
      const t = notes.value.trim(), all = picks.every(Boolean), some = picks.some(Boolean);
      cards.forEach((list, qi) => list.forEach((x, i) => { x.classList.toggle('picked', picks[qi] === i + 1); x.querySelector('.chpick').textContent = picks[qi] === i + 1 ? '✓ Picked' : 'Pick this'; }));
      send.disabled = !(all || t);
      send.textContent = all ? `Send: ${qs.length > 1 ? picks.map((p, k) => `${k + 1}. option ${p}`).join(', ') : 'option ' + picks[0]}` + (t ? ' and notes' : '')
        : t ? (some ? 'Send my picks and notes' : 'Send my notes') : qs.length > 1 && some ? 'Pick in both, or write notes' : 'Pick an option or write notes';
    }
    notes.addEventListener('input', paint); paint();
    let done = false; const onClose = () => { if (!d.open) finish({ closed: true }); };   // Esc counts as Close; a late "closed" from the panel before arrives while this one is open, and is not this one's
    const finish = (r) => { if (done) return; done = true; d.removeEventListener('close', onClose); noticeAnswered('choice' + n); d.classList.remove('choicesdlg'); delete d.dataset.choices; if (d.open) d.close(); d.style.width = ''; window.api.mcpAnswer(n, r); if (c.pty) noticeTyped(c.pty); resolve(); };   // the answer is typed into the tab: a new turn
    close.addEventListener('click', () => { finish({ closed: true }); status('Closed without choosing'); });
    f.addEventListener('submit', (e) => { e.preventDefault(); if (send.disabled) return; finish({ pick: picks[0], picks, notes: notes.value.trim().slice(0, 2000) }); status(picks.some(Boolean) ? 'Sent your choice' : 'Sent your notes'); });
    d.addEventListener('close', onClose);
    d.append(f); d.showModal(); notes.blur();
  });
}
