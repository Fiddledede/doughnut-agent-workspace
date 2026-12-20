// ---------- the Tools tab, part 2: skills (new, view, review held changes); MCP servers are in 14a-tools.js ----------
// ----- skills -----
async function newSkill() {
  const v = await ask('New skill', [{ key: 'name', label: 'Short name (lower-case and dashes, e.g. blender-to-page)' }, { key: 'desc', label: 'What is it for? One sentence, e.g. "Export a Blender model and show it on a page." Agents read this to decide when to use the skill.', multiline: true }], 'Create');
  if (!v || !v.name) return;
  try { const r = await toolsAct(window.api.skillCreate(v.name, v.desc)); const made = r.skills[r.skills.length - 1]; if (made) openTool('skill:' + made.name, true); }
  catch (err) { problemToast('Could not create the skill', String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
}

function renderSkill(v, name) {
  const sk = state.tools.skills.find((x) => x.name === name);
  if (!sk) { v.append(el('div', 'empty', 'This skill is no longer on the list.')); return; }
  const head = el('div', 'thead'); head.append(el('h2', '', sk.name), el('span', 'sp'), closeX()); v.append(head);
  if (sk.description) v.append(el('p', 'tabout', sk.description));
  const rows = el('div', 'tgrid'), line = (k, val) => infoRow(rows, k, val);
  const sw = el('label', 'tswitch'); sw.append(cToggle(() => sk.on, async (on) => { await toolsAct(window.api.skillSwitch(sk.name, on)); status(sk.name + (on ? ' switched on' : ' switched off')); }), el('span', '', sk.on ? 'On: agents can use it' : 'Off: agents cannot see it'));
  line('Use', sw);
  line('Files', sk.files.join(', ') || '(empty)');
  line('Agents', agentFold('skill', sk));
  v.append(rows);
  if (state.toolEdit) {
    const ta = el('textarea', 'tsrc'); ta.value = sk.text; ta.spellcheck = true; ta.rows = 22; v.append(ta);
    const act = el('div', 'tact');
    act.append(cBtn('Save', async () => { await toolsAct(window.api.skillSave(sk.name, ta.value)); state.toolEdit = false; render(); status(sk.name + ' saved'); }, 'primary'), cBtn('Cancel', () => { state.toolEdit = false; render(); }));
    v.append(act, el('p', 'tnote', 'Keep the lines between the two --- marks: "name" must stay the same as the skill\'s short name, and "description" tells the agent when to use it.'));
    ta.focus(); return;
  }
  const doc = el('div', 'doc tskill'); doc.innerHTML = mdBlocks(sk.text.replace(/^---[\s\S]*?\n---\n?/, ''), { pid: null, assetsUrl: '' }); v.append(doc);
  const act = el('div', 'tact');
  act.append(cBtn('Edit', () => { state.toolEdit = true; render(); }, 'primary'), cBtn('Open folder', () => window.api.skillFolder(sk.name)));
  act.append(cBtn('Remove', async () => {
    if (await removeSkill(sk)) closeTool();
  }, 'danger'));
  v.append(act, el('p', 'tnote', 'Changes reach new agent sessions. An agent that is already open may need restarting to see them.'));
}

// A small line-by-line comparison (longest common subsequence), good enough for skill files of a few hundred lines.
function lineDiff(a, b) {
  const A = a.split('\n'), B = b.split('\n'), n = A.length, m = B.length;
  if (n * m > 400000) return [...A.map((t) => ['-', t]), ...B.map((t) => ['+', t])];
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { out.push([' ', A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(['-', A[i++]]); else out.push(['+', B[j++]]); }
  while (i < n) out.push(['-', A[i++]]); while (j < m) out.push(['+', B[j++]]);
  return out;
}

// The approval pop-up for a skill that appeared, or changed, without going through the app.
function reviewSkill(p) {
  return new Promise((resolve) => {
    const d = $('#dlg'); if (d.open) { showWhenFree(() => reviewSkill(p)); return resolve(); }
    d.replaceChildren(); d.style.width = 'min(780px, 94vw)';
    const isNew = p.kind === 'new', who = (p.who || []).filter((c) => c);
    const whoText = who.length === 1 ? `An agent (probably ${agentName(who[0])}, the only one open)` : who.length ? 'An agent' : 'Something outside the app (an agent, or you in File Explorer)';
    const f = el('form'); f.method = 'dialog';
    f.append(el('h2', '', isNew ? 'A new skill wants to be added' : 'A skill was changed outside the app'));
    f.append(el('p', 'msg', isNew
      ? `${whoText} put a skill called "${p.name}" in ${p.where}. The app has moved it out of reach: no agent can use it until you decide.`
      : `${whoText} changed the skill "${p.name}" in ${p.where}. Agents keep using your approved version until you decide.`));
    if (p.description) f.append(el('p', 'tnote', 'Its description: ' + p.description));
    const df = p.diff || {}; const parts = [];
    if ((df.added || []).length) parts.push('added ' + df.added.join(', '));
    if ((df.changed || []).length) parts.push('changed ' + df.changed.join(', '));
    if ((df.removed || []).length) parts.push('removed ' + df.removed.join(', '));
    if (parts.length) f.append(el('p', 'tnote', 'Files: ' + parts.join('; ') + '.'));
    if (p.files.some((x) => x !== 'SKILL.md')) f.append(el('p', 'tnote warnline', 'It includes files besides SKILL.md. These can be scripts that an agent runs when it uses the skill, so check them with Open folder after approving, or ask an agent to explain them.'));
    const box = el('div', 'tdiff');
    if (isNew || p.oldText === null) {
      if (!isNew) f.append(el('p', 'tnote warnline', 'The approved version could not be found, so only the new one is shown. The skill is switched off for now.'));
      p.newText.split('\n').forEach((t) => box.append(el('div', 'dl', t || ' ')));
    } else {
      f.append(el('p', 'tnote', 'Red lines were taken out, green lines were added. SKILL.md only.'));
      const rows = lineDiff(p.oldText, p.newText);
      if (!rows.some(([k]) => k !== ' ')) box.append(el('div', 'dl', '(SKILL.md itself is unchanged; only the other files listed above differ.)'));
      rows.forEach(([k, t]) => box.append(el('div', 'dl' + (k === '+' ? ' add' : k === '-' ? ' del' : ''), (k === ' ' ? '  ' : k + ' ') + t)));
    }
    f.append(box);
    const row = el('div', 'row');
    const later = el('button', '', 'Decide later'); later.type = 'button';
    const no = el('button', 'danger', isNew ? 'Reject' : p.oldText === null ? 'Leave it off' : 'Undo change'); no.type = 'button';
    const yes = el('button', 'primary', isNew ? 'Approve' : 'Keep change'); yes.type = 'submit';
    row.append(el('span', 'sp'), later, no, yes); f.append(row); d.append(f);
    let done = false; const finish = async (choice) => {
      if (done) return; done = true; if (d.open) d.close(); d.style.width = '';
      if (choice === 'yes') { await toolsAct(window.api.skillApprove(p.name)); status(p.name + (isNew ? ' approved' : ': change kept')); }
      else if (choice === 'no') { await toolsAct(window.api.skillReject(p.name)); status(p.name + (isNew ? ' rejected (in the Recycle Bin)' : ': change undone (the changed copy is in the Recycle Bin)')); }
      resolve();
    };
    later.addEventListener('click', () => finish('later')); no.addEventListener('click', () => finish('no'));
    d.addEventListener('cancel', () => finish('later'), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish('yes'); });
    d.showModal(); later.focus();
  });
}

// Removing a skill, from its page or its right-click menu: asks first (stage 10f). True once removed.
async function removeSkill(sk) {
  if (!(await confirmBox('Remove ' + sk.name + '?', 'Agents will no longer have this skill. Its folder goes to the Recycle Bin, so you can get it back.', 'Remove', true))) return false;
  await toolsAct(window.api.skillRemove(sk.name)); status(sk.name + ' removed'); return true;
}
