// Settings > Accounts (feature area; background: main/accounts.js and main/keys.js): connected accounts
// (Freesound first, and optional: nothing in the app needs it) and the secrets the app keeps for you, by name only, with
// Remove. a regression test 2026-11-14: the caution first, in the caution colour; a search of its own; every entry folded.
function accountsTab() {
  const wrap = el('div', 'accttab');
  // first, as the maintainer asked (2026-11-14); a calm note with an (i), not amber, because it reassures rather than warns (step 18c, the maintainer 2026-11-29)
  const note = el('p', 'acctwarn'); note.innerHTML = icon('info', 16); note.append(el('span', '', 'Keys and passes here are stored only on this PC, encrypted by Windows, and are never given to agents: agents ask the app, and the app uses them for them.'));
  wrap.append(note);
  const find = el('input', 'acctfind'); find.type = 'search'; find.placeholder = 'Search accounts and keys'; find.setAttribute('aria-label', 'Search accounts and keys');
  const accts = el('div', 'accts'), keys = el('div', 'accts');
  wrap.append(find, el('h4', 'accthead', 'Connected accounts'), el('p', 'agpnote', 'Optional. Where your own account lets agents fetch more (original files). You sign in on the site itself.'), accts, el('h4', 'accthead', 'Kept for you'), keys);
  const filter = () => { const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean); wrap.querySelectorAll('details.acct').forEach((d) => { d.hidden = !words.every((w) => d.dataset.find.includes(w)); }); };   // every word, in any order
  find.addEventListener('input', filter);
  const drawAll = async () => { await Promise.all([drawAccounts(accts, await window.api.accountsList(), drawAll), drawSecrets(keys, drawAll)]); filter(); };
  drawAll(); return wrap;
}
const cleanErr = (err) => String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const acctEntry = (title, state, ok, findText) => {
  const d = el('details', 'acct'); d.dataset.find = findText.toLowerCase();
  const s = el('summary'); s.append(el('b', '', title), el('span', 'agpstate' + (ok ? ' ok' : ''), state)); d.append(s); return d;
};
function drawAccounts(box, list, redraw) {
  box.replaceChildren();
  list.forEach((a) => {
    const d = acctEntry(a.name, a.connected ? `Connected${a.user ? ' as ' + a.user : ''}` : 'Not connected', a.connected, `${a.name} ${a.about} account`);
    d.append(el('div', 'agpnote', a.about));
    if (a.connected) {
      const acts = el('div', 'agpacts'); acts.append(cBtn('Disconnect', async () => { if (await confirmBox(`Disconnect ${a.name}?`, `Agents can no longer fetch from ${a.name} for you. You can connect again at any time.`, 'Disconnect', true)) { await window.api.accountsDisconnect(a.id); redraw(); } }));
      d.append(acts); box.append(d); return;
    }
    // not connected: your own free credential, then Connect. The app catches the sign-in's return itself (the maintainer, 2026-11-14:
    // no copying); pasting the address stays as a fallback.
    const cbAddr = a.callback || 'http://localhost:47823/doughnut-freesound';
    const steps = el('ol', 'acsteps');
    const s1 = el('li'); s1.append('Sign in to ', Object.assign(el('a', '', `${a.name}'s API page`), { href: '#' }), ' and ask for a free API credential (a short form).');
    s1.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); window.api.openUrl(a.apply); });
    const copy = cBtn('Copy', () => { navigator.clipboard.writeText(cbAddr).then(() => status('Copied')).catch(() => {}); });
    const s2 = el('li'); s2.append('Where it asks for a "Callback URL", enter ', el('code', '', cbAddr), ' ', copy, el('small', '', 'Where your browser comes back to after you allow access. The app listens there, on this PC only, while you connect. If you entered a different address before, change it on Freesound\'s page to this one.'));
    const s3 = el('li', '', 'Copy its "Client id" here, and its "Client secret" too if it shows one:');
    const cid = el('input'); cid.placeholder = 'Client id'; cid.value = a.clientId; cid.setAttribute('aria-label', 'Client id');
    const sec = el('input'); sec.type = 'password'; sec.placeholder = a.secret ? 'Client secret (kept: type to replace it)' : 'Client secret, if it shows one'; sec.setAttribute('aria-label', 'Client secret');
    const fields = el('div', 'acfields'); fields.append(cid, sec); s3.append(fields);
    const s4 = el('li', '', 'Press Connect, and allow access in your browser. The app finishes by itself.');
    steps.append(s1, s2, s3, s4);
    const acts = el('div', 'agpacts'), mark = el('span', 'agpmark'), msg = el('div', 'agpnote');
    // the fallback: paste the address the browser landed on
    const manual = el('details', 'acmanual'), code = el('input'); manual.append(el('summary', '', 'If it does not finish by itself'));
    code.placeholder = 'Paste the code, or the whole address your browser landed on'; code.setAttribute('aria-label', 'The address or code');
    const finishB = cBtn('Finish', async () => {
      try { const res = await window.api.accountsFinish(a.id, code.value); done({ ok: true, user: res && res.user }); }
      catch (err) { msg.textContent = cleanErr(err); }
    });
    manual.append(code, finishB);
    const waiting = (on) => { connect.disabled = on; connect.textContent = on ? 'Waiting for your browser…' : 'Connect'; cancel.classList.toggle('hidden', !on); if (on) { mark.className = 'agpmark spin'; mark.textContent = ''; } };
    const done = (r) => {
      ACCT_WAIT.delete(a.id); cancel.classList.add('hidden'); mark.className = 'agpmark ' + (r.ok ? 'ok' : 'fail'); mark.replaceChildren(iconEl(r.ok ? 'check' : 'x', 12)); connect.disabled = false; connect.textContent = 'Connect';
      if (r.ok) { hint(`Connected to ${a.name}${r.user ? ' as ' + r.user : ''}.`); setTimeout(redraw, 1800); }
      else { msg.textContent = r.error || 'It did not connect.'; manual.open = true; }
    };
    const connect = cBtn('Connect', async () => {
      try {
        msg.textContent = ''; mark.className = 'agpmark spin'; mark.textContent = '';
        // always the app's own address (a regression test 2026-11-14: an address saved from an earlier try was used, so the app was not listening)
        await window.api.accountsSet(a.id, { clientId: cid.value, clientSecret: sec.value, redirect: cbAddr });
        const r = await window.api.accountsConnect(a.id);
        waiting(true); ACCT_WAIT.set(a.id, done);
        if (!r || !r.catching) { msg.textContent = 'The app could not listen for the return (another program holds its address), so paste the address your browser lands on below.'; manual.open = true; }
        else msg.textContent = 'Allow access in your browser; this finishes by itself.';
      } catch (err) { mark.className = 'agpmark fail'; mark.replaceChildren(iconEl('x', 12)); msg.textContent = cleanErr(err); }
    }, 'primary');
    // a way out while it waits (a regression test 2026-11-14: it stayed on "Waiting for your browser")
    const cancel = el('button', 'linkish hidden', 'Cancel'); cancel.type = 'button';
    cancel.addEventListener('click', async () => { await window.api.accountsCancel(); ACCT_WAIT.delete(a.id); waiting(false); mark.className = 'agpmark'; msg.textContent = ''; });
    acts.append(mark, connect, cancel);
    d.append(steps, acts, msg, manual); box.append(d);
    if (ACCT_WAIT.has(a.id)) { ACCT_WAIT.set(a.id, done); waiting(true); }
  });
}
// A sign-in that came back to the app's own address (main/accounts.js): the row waiting for it shows the tick or the reason
const ACCT_WAIT = new Map();   // site -> its row's "done"
window.api.onAccountDone((r) => {
  const f = ACCT_WAIT.get(r.site);
  if (f) f(r); else if (r.ok) hint(`Connected to ${(r.site || '').replace(/^./, (c) => c.toUpperCase())}${r.user ? ' as ' + r.user : ''}.`);
});
async function drawSecrets(box, redraw) {
  const list = await window.api.keysList(); box.replaceChildren();
  if (!list.length) { box.append(el('div', 'agpnote', 'Nothing kept yet.')); return; }
  list.forEach((k) => {
    const d = acctEntry(k.about || k.name, k.used ? 'Last used ' + whenAt(k.used) : 'Not used yet', false, `${k.about} ${k.name}`);
    d.append(el('div', 'agpnote', `Kept since ${dateText(k.added)}. Its value is never shown again.`));
    const acts = el('div', 'agpacts'); acts.append(cBtn('Remove', async () => { if (await confirmBox('Remove it?', `Remove "${k.about || k.name}" from this PC? Whatever uses it stops working until you add it again.`, 'Remove', true)) { await window.api.keysRemove(k.name); redraw(); } }));
    d.append(acts); box.append(d);
  });
}
