// ---------- dialogs ----------
function confirmBox(title, message, okLabel, danger) {
  return new Promise((resolve) => {
    const d = $('#dlg'); d.replaceChildren(); d.style.width = '';
    const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', title), el('p', 'msg', message));
    const row = el('div', 'row'); const cancel = el('button', '', 'Cancel'); cancel.type = 'button';
    const ok = el('button', danger ? 'danger' : 'primary', okLabel || 'OK'); ok.type = 'submit';
    row.append(ok, cancel); f.append(row); d.append(f);
    let done = false; const finish = (v) => { if (done) return; done = true; if (d.open) d.close(); resolve(v); };
    cancel.addEventListener('click', () => finish(false));
    d.addEventListener('cancel', () => finish(false), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish(true); });
    d.showModal(); (danger ? cancel : ok).focus();   // a deleting choice starts on Cancel, so Enter by habit never deletes
  });
}
// A confirmation that opens on top of another pop-up (for example the agent chooser) without replacing it.
function confirmOnTop(title, message, okLabel, danger) {
  return new Promise((resolve) => {
    const d = el('dialog', 'ontop'); const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', title), el('p', 'msg', message));
    const row = el('div', 'row'); const cancel = el('button', '', 'Cancel'); cancel.type = 'button';
    const ok = el('button', danger ? 'danger' : 'primary', okLabel || 'OK'); ok.type = 'submit';
    row.append(ok, cancel); f.append(row); d.append(f); document.body.append(d);
    let done = false; const finish = (v) => { if (done) return; done = true; if (d.open) d.close(); d.remove(); resolve(v); };
    cancel.addEventListener('click', () => finish(false));
    d.addEventListener('cancel', () => finish(false), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish(true); });
    d.showModal(); cancel.focus();
  });
}
// A pop-up with your own buttons (last one is the main choice). Resolves with the chosen button's index, or null for Cancel / Esc.
function choiceBox(title, message, labels) {
  return new Promise((resolve) => {
    const d = $('#dlg'); d.replaceChildren(); d.style.width = '';
    const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', title), el('p', 'msg', message));
    const row = el('div', 'row'); const cancel = el('button', '', 'Cancel'); cancel.type = 'button'; row.append(el('span', 'sp'));   // Cancel goes at the right end (stage 10e)
    let done = false; const finish = (v) => { if (done) return; done = true; if (d.open) d.close(); resolve(v); };
    labels.forEach((t, i) => { const b = el('button', i === labels.length - 1 ? 'primary' : '', t); b.type = 'button'; b.addEventListener('click', () => finish(i)); row.append(b); }); row.append(cancel); const main = row.children[labels.length];
    cancel.addEventListener('click', () => finish(null));
    d.addEventListener('cancel', () => finish(null), { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish(labels.length - 1); });
    f.append(row); d.append(f); d.showModal(); main.focus();
  });
}
// A message the person must see: it stays on screen until they press OK, unlike the small line at the bottom.
function notice(title, message) {
  message = plainCodes(message);
  return new Promise((resolve) => {
    const d = $('#dlg'); d.replaceChildren(); d.style.width = '';
    const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', title), el('p', 'msg', message));
    const row = el('div', 'row'); const ok = el('button', 'primary', 'OK'); ok.type = 'submit'; row.append(ok); f.append(row); d.append(f);
    let done = false; const finish = () => { if (done) return; done = true; if (d.open) d.close(); resolve(); };
    d.addEventListener('cancel', finish, { once: true });
    f.addEventListener('submit', (e) => { e.preventDefault(); finish(); });
    d.showModal(); ok.focus();
  });
}
function ask(title, fields, okLabel) {
  return new Promise((resolve) => {
    const d = $('#dlg'); d.replaceChildren(); d.style.width = '';
    const f = el('form'); f.method = 'dialog'; f.append(el('h2', '', title));
    const inputs = {};
    fields.forEach((fd) => {
      if (fd.node) { f.append(fd.node); return; }   // something shown between the fields, such as the new project window's style line
      const l = el('label', '', fd.label);
      if (fd.choices && fd.choices.length) {   // a fixed list to pick from (no typing), such as the Catalogue's types
        const s = el('select'); fd.choices.forEach((o) => { const op = el('option', '', o); op.value = o; s.append(op); }); if (fd.value) s.value = fd.value;
        inputs[fd.key] = s; l.append(s); f.append(l); return;
      }
      const i = el(fd.multiline ? 'textarea' : 'input'); if (fd.multiline) i.rows = fd.rows || 3; if (fd.max) i.maxLength = fd.max;
      if (fd.value) i.value = fd.value;
      if (fd.options && fd.options.length) {
        const chips = el('div', 'chips');
        fd.options.forEach((o) => { const c = el('button', '', o); c.type = 'button'; c.addEventListener('click', () => { i.value = o; i.focus(); }); chips.append(c); });
        l.append(i, chips); inputs[fd.key] = i; f.append(l); return;
      }
      inputs[fd.key] = i; l.append(i); f.append(l);
    });
    const row = el('div', 'row');
    const cancel = el('button', '', 'Cancel'); cancel.type = 'button';
    const ok = el('button', 'primary', okLabel || 'Create'); ok.type = 'submit';
    row.append(ok, cancel); f.append(row); d.append(f);
    let done = false;
    const finish = (v) => { if (done) return; done = true; if (d.open) d.close(); resolve(v); };
    cancel.addEventListener('click', () => finish(null));
    d.addEventListener('cancel', () => finish(null), { once: true });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const vals = {}; Object.keys(inputs).forEach((k) => { vals[k] = inputs[k].value.trim(); });
      finish(vals);
    });
    d.showModal(); const first = Object.values(inputs)[0]; first.focus(); if (first.select && first.value) first.select();
  });
}
