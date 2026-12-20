// A project's memory on screen (feature area, the maintainer 2026-11-14; background: main/brief.js): the brief in Project settings
// (asked for in New project too; only the person edits it, and an agent's suggestion waits there with Use it / Edit
// first / Not now), two icons beside the project's name in the Files tab (its notes, which are not listed with the
// pages, and its settings), the notes page's size meter and "Archive finished
// work…", and the ribbon when an agent suggests a brief.
const NOTES_NAME = 'Project notes', NOTES_AIM_N = 12000, NOTES_LIMIT_N = 20000, BRIEF_MAX_N = 2000;
const isNotesTitle = (t) => String(t || '').trim().toLowerCase() === NOTES_NAME.toLowerCase();
const notesHistoryN = (t) => Number((/^project notes history (\d+)$/i.exec(String(t || '').trim()) || [])[1]) || 0;
const isNotesFamily = (t) => isNotesTitle(t) || notesHistoryN(t) > 0;   // kept out of the pages list (the maintainer, 2026-11-14)
const nf = (n) => fmtNum(n);
const BRIEF_HELP = 'What this project is, its goal, and how you want it worked on. Every agent reads it before working here, added to your workspace brief.';

// ----- Project settings: name, description, category, cover, style and the brief (the maintainer, 2026-11-14: one place, named
// "settings" for clarity; the project menu had grown to eleven entries, so Rename, the cover and the style moved in) -----
async function editProject(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return;
  let b = await window.api.briefLoad(pid), clearSuggest = false;
  const cats = [...new Set(state.projects.map((x) => x.category))];
  const d = $('#dlg'); d.replaceChildren(); d.style.width = '560px';
  const f = el('form', 'pdetails'); f.method = 'dialog'; f.append(el('h2', '', 'Project settings'));
  const field = (label, node) => { const l = el('label', '', label); l.append(node); f.append(l); return node; };
  const title = field('Project name', el('input')); title.value = p.title;
  const desc = field('Short description', el('textarea')); desc.rows = 2; desc.value = p.description || '';
  const cat = el('input'); cat.value = p.category || ''; const catL = el('label', '', 'Category'); const chips = el('div', 'chips');
  cats.forEach((o) => { const c = el('button', '', o); c.type = 'button'; c.addEventListener('click', () => { cat.value = o; cat.focus(); }); chips.append(c); });
  catL.append(cat, chips); f.append(catL);
  const brief = el('textarea', 'brieftext');
  // the cover and the style open their own pop-ups: what was typed here is saved first
  const keep = async () => {
    const v = { title: title.value.trim(), description: desc.value.trim(), category: cat.value.trim() || 'General' };
    if (v.title && (v.title !== p.title || v.description !== (p.description || '') || v.category !== (p.category || 'General'))) await window.api.updateProject(pid, v);
    if (brief.value !== b.brief || clearSuggest) await window.api.briefSave(pid, { brief: brief.value, clearSuggest });
    await refreshProjects(); render();
  };
  // the cover as a picture, with Change beside it; the style as two tiles, Standard or Custom (the maintainer's notes, stage 10e)
  const cov = el('div', 'pdcover'), covPic = el('div', 'pdcoverpic'), covSide = el('div', 'pdcoverside');
  if (p.cover && p.coverPick !== 'none') covPic.append(coverFrame(p, 'thumb')); else covPic.append(el('span', 'ssub', 'No cover'));
  const covBtn = el('button', '', 'Change…'); covBtn.type = 'button'; covBtn.addEventListener('click', async () => { await keep(); if (d.open) d.close(); changeCover(pid); });
  covSide.append(el('span', 'ssub', p.coverPick === 'none' ? 'None' : p.coverPick ? 'A picture you chose' : 'The newest picture, chosen for you'), covBtn);
  cov.append(covPic, covSide); f.append(el('div', 'pdhead', 'Cover'), cov);
  const tiles = el('div', 'pdstyles');
  // each tile shows a small sample page drawn with that style's whole kit: background, fonts, colours, textures (the maintainer's
  // second test of 10e: a colour and a font said too little). Sealed frames: no scripts, nothing clickable inside.
  const kits = await window.api.kitPreview(pid).catch(() => ({})), custom = !!(kits && kits.own);
  const SAMPLE = '<main class="k-page"><h1>Opening day</h1><p>Fresh doughnuts every morning, and a sign people can read from the street.</p><p><a class="k-btn">See the menu</a></p><div class="k-callout tip">Open at seven.</div></main>';
  const preview = (css) => {
    const pv = el('span', 'pdth' + (css ? '' : ' nokit'));   // not "empty": that is the app's empty-state class, with a big margin
    if (!css) { pv.append(el('span', '', 'Designed with an agent')); return pv; }
    const fr = el('iframe'); fr.setAttribute('sandbox', ''); fr.setAttribute('tabindex', '-1'); fr.setAttribute('aria-hidden', 'true'); fr.srcdoc = `<!doctype html><style>${css}</style>${SAMPLE}`;
    pv.append(fr); return pv;
  };
  const tile = (name, sub, on, fn, pv) => { const x = el('button', 'pdstyle' + (on ? ' on' : '')); x.type = 'button'; x.setAttribute('aria-pressed', String(on)); x.append(pv, el('b', '', name), el('span', 'ssub', sub)); x.addEventListener('click', fn); tiles.append(x); };
  // back to Standard: the app removes the project's own style itself (a regression test), after a warning
  tile('Standard', 'Follows the app\'s theme', !custom, async () => {
    if (!custom) return;
    if (!(await confirmOnTop('Go back to the standard style?', `${p.title}'s own style (its colours and fonts) is removed, and its pages follow the app's theme again.\n\nIt cannot be brought back here: to have it again, you would design it again with an agent. (Its kit.css file goes to the Recycle Bin.)`, 'Use the standard style', true))) return;
    const r = await window.api.kitRemove(pid); if (r && r.error) { problem('The style could not be removed', r.error); return; }
    await keep(); if (d.open) d.close(); status(p.title + ' now uses the standard style');
  }, preview(kits && kits.standard));
  tile('Custom', custom ? 'Its own look · Change…' : 'Its own colours and fonts', custom, async () => { await keep(); if (d.open) d.close(); designProjectStyle(pid); }, preview(custom ? kits.own : ''));
  f.append(el('div', 'pdhead', 'Style'), tiles);
  const codeSave = await codeSettings(f, p);   // whether it has code, its code folder and Run command (12i-code-projects.js)
  // the brief for agents
  const sugg = el('div', 'briefsugg'); f.append(sugg);
  const briefL = el('label', 'brieflbl', 'Brief for agents'); briefL.append(el('small', '', BRIEF_HELP));
  brief.rows = 6; brief.maxLength = BRIEF_MAX_N; brief.value = b.brief;
  brief.placeholder = 'Not written yet. Agents work from the project\'s pages until you write one, and may suggest one for you.';
  briefL.append(brief); f.append(briefL);
  const foot = el('div', 'brieffoot'), offLine = el('span', 'briefoff'), count = el('span', 'briefcount'); foot.append(offLine, count); f.append(foot);
  const recount = () => { count.textContent = `${nf(brief.value.length)} / ${nf(BRIEF_MAX_N)} characters`; count.classList.toggle('over', brief.value.length >= BRIEF_MAX_N); };
  brief.addEventListener('input', recount);
  const drawState = () => {
    sugg.replaceChildren(); sugg.classList.toggle('hidden', !b.suggest || clearSuggest);
    if (b.suggest && !clearSuggest) {
      const head = el('p'); head.append(el('b', '', `${b.suggest.by} suggests a brief`), document.createTextNode(b.suggest.at ? `, ${dateText(b.suggest.at)}.` : '.'));
      const row = el('div', 'row');
      const btn = (label, cls, fn) => { const x = el('button', cls, label); x.type = 'button'; x.addEventListener('click', fn); row.append(x); };
      btn('Use it', 'primary', async () => { b = await window.api.briefSave(pid, { brief: b.suggest.text, clearSuggest: true }); brief.value = b.brief; recount(); drawState(); refreshProjects().then(renderLeft); status('Brief saved'); });
      btn('Edit first', '', () => { brief.value = b.suggest.text; clearSuggest = true; recount(); drawState(); brief.focus(); });
      btn('Not now', '', async () => { b = await window.api.briefSave(pid, { clearSuggest: true, noSuggest: true }); drawState(); refreshProjects().then(renderLeft); });
      sugg.append(head, el('div', 'briefsuggtext', b.suggest.text), row);
    }
    offLine.replaceChildren();
    if (b.noSuggest) {
      const again = el('button', 'linkish', 'Allow suggestions again'); again.type = 'button';
      again.addEventListener('click', async () => { b = await window.api.briefSave(pid, { noSuggest: false }); drawState(); });
      offLine.append('Agents will not suggest a brief. ', again);
    }
  };
  drawState(); recount();
  const row = el('div', 'row'); const cancel = el('button', '', 'Cancel'); cancel.type = 'button'; const ok = el('button', 'primary', 'Save'); ok.type = 'submit';
  row.append(ok, cancel); f.append(row); d.append(f);
  let done = false; const finish = () => { if (done) return; done = true; if (d.open) d.close(); };
  cancel.addEventListener('click', finish); d.addEventListener('cancel', finish, { once: true });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (!title.value.trim()) { title.focus(); return; }
    await window.api.updateProject(pid, { title: title.value.trim(), description: desc.value.trim(), category: cat.value.trim() || 'General' });
    await window.api.briefSave(pid, { brief: brief.value, clearSuggest });
    if (codeSave) await codeSave();
    finish(); await refreshProjects(); render(); status('Project settings saved');
  });
  d.showModal(); if (b.suggest) sugg.scrollIntoView({ block: 'nearest' }); title.focus();
}

// ----- the Files tab: two icons beside a project's name, and Project notes first under it -----
const ICON_NOTES = icon('notebook-pen', 14);
const ICON_COG = icon('settings', 14);
function projectIcons(p) {
  const mk = (cls, svg, tip, fn) => { const x = el('button', 'tpicon ' + cls); x.type = 'button'; x.innerHTML = svg; x.title = tip; x.setAttribute('aria-label', tip.split(':')[0]); x.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return x; };
  // Project notes is reached only from here (the maintainer, 2026-11-14: a row of its own beside the icon repeated it), lit while
  // open, with the "changed" dot when someone else changed it; its history pages are linked from the page itself
  const pg = (p.pages || []).find((x) => isNotesTitle(x.title)), open = pg && p.id === state.pid && state.pageId === pg.id;
  const notes = mk('tpnotes' + (open ? ' on' : ''), ICON_NOTES, `${p.title} notes`, () => openProjectNotes(p.id));
  if (pg && !open && isTouched(p.id, 'page', pg.id)) notes.append(el('span', 'tbdot'));
  const cog = mk('tpcog', ICON_COG, p.briefSuggest ? 'Project settings: an agent suggested a brief to review' : 'Project settings', () => editProject(p.id));
  if (p.briefSuggest) cog.append(el('span', 'tbdot'));
  return [...codeIcons(p), notes, cog];   // Run first, for a project with a code folder (12i-code-projects.js)
}
// ----- the Project notes page: open it (made the first time it is needed), its meter, archiving -----
async function openProjectNotes(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return;
  const have = (p.pages || []).find((x) => isNotesTitle(x.title));
  if (have) return openPage(pid, have.id);
  const id = await window.api.createPage(pid, NOTES_NAME, `# ${NOTES_NAME}\n\nShared memory for everyone working on this project, people and agents: keep it current, not a diary.\n\n## Where things stand\n\n## Decisions\n\n## Next\n`);
  await refreshProjects(); renderLeft(); return openPage(pid, id);
}
function notesAfterRender() {
  const box = $('#pNotes'), on = !state.editing && isNotesTitle(pageTitleOf(state.pid, state.pageId));
  box.classList.toggle('hidden', !on); if (!on) return;
  // its heading and its line in the contents name the project ("Garden scene notes", the maintainer 2026-11-14); the file keeps
  // "# Project notes", the title agents and archiving find it by
  const shown = `${(project() || {}).title || ''} notes`, h1 = $('#pDoc h1'), t1 = $('#pTocList a');
  if (h1 && isNotesTitle(h1.textContent)) h1.textContent = shown;
  if (t1 && isNotesTitle(t1.textContent)) t1.textContent = shown;
  const n = String(state.pageTexts[state.pageId] || '').replace(/\r\n/g, '\n').length;
  const fill = $('#pNotesFill'); fill.style.width = Math.min(100, (n / NOTES_LIMIT_N) * 100) + '%';
  fill.classList.toggle('warn', n > NOTES_AIM_N && n <= NOTES_LIMIT_N); fill.classList.toggle('bad', n > NOTES_LIMIT_N);
  $('#pNotesText').textContent = `${nf(n)} characters` + (n > NOTES_LIMIT_N ? ', over the limit' : n > NOTES_AIM_N ? ', over the aim' : '');
  box.title = `Aim: ${nf(NOTES_AIM_N)} characters (the mark). Over it, agents move finished sections to a history page. Limit: ${nf(NOTES_LIMIT_N)}.`;
}
async function archiveNotes() {
  const pid = state.pid, s = await window.api.notesSections(pid); if (!s || !s.sections.length) { hint('This page has no "## " sections to move.'); return; }
  const d = $('#dlg'); d.replaceChildren(); d.style.width = '480px';
  const f = el('form'); f.method = 'dialog';
  f.append(el('h2', '', 'Archive finished work'), el('p', 'msg', 'Move finished sections to "Project notes history", with a link left here. Page history keeps both versions.'));
  const list = el('div', 'archlist'), boxes = [];
  s.sections.forEach((x) => {
    const l = el('label', 'archrow'), c = el('input'); c.type = 'checkbox'; c.checked = /\b(done|finished|completed?)\b/i.test(x.title);
    l.append(c, el('span', '', x.title), el('span', 'archn', nf(x.size))); list.append(l); boxes.push([c, x.title]);
  });
  f.append(list);
  const row = el('div', 'row'); const cancel = el('button', '', 'Cancel'); cancel.type = 'button'; const ok = el('button', 'primary', ''); ok.type = 'submit';
  const label = () => { const k = boxes.filter(([c]) => c.checked).length; ok.textContent = k ? `Move ${k} section${k === 1 ? '' : 's'}` : 'Choose sections'; ok.disabled = !k || k === boxes.length; ok.title = k === boxes.length ? 'Keep at least one section here' : ''; };
  boxes.forEach(([c]) => c.addEventListener('change', label)); label();
  row.append(ok, cancel); f.append(row); d.append(f);
  let done = false; const finish = () => { if (done) return; done = true; if (d.open) d.close(); };
  cancel.addEventListener('click', finish); d.addEventListener('cancel', finish, { once: true });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await window.api.notesArchive(pid, boxes.filter(([c]) => c.checked).map(([, t]) => t)); finish();
      await refreshProjects(); renderLeft(); await openPage(pid, s.id); status(`Moved ${r.moved.length} section${r.moved.length === 1 ? '' : 's'} to "${r.to}"`);
    } catch (err) { finish(); problemToast('Not archived', String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
  });
  d.showModal(); ok.focus();
}
$('#pNotesArch').addEventListener('click', (e) => { e.stopPropagation(); archiveNotes(); });

// An agent suggested a brief: a ribbon to review it (the brief is the person's, so nothing changes until they say)
window.api.onBriefChanged(({ pid, by }) => {
  if (!by) return;
  const p = state.projects.find((x) => x.id === pid);
  showRibbon(`${by} suggested a brief for ${p ? p.title : 'a project'}`, 'Review', () => editProject(pid), false); refreshProjects().then(renderLeft);
});
