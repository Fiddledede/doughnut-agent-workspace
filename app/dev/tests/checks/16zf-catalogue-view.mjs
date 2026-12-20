// Stage 10e, second half (the maintainer 2026-11-16): the Tools tab holds what agents have, with Browse the Catalogue pinned at its foot
// (and Open Workspace Folder at the Files tab's); the Catalogue is its own view with Installed, Tools, Sources and To
// review; Check again; an agent's "may have changed" report; an MCP server's page as tiles with its agents in a fold.
import fs from 'node:fs';
import path from 'node:path';
import { ensureCatalogueEntry } from '../helpers/catalogue.mjs';
export const title = 'Tools tab and the Catalogue view (stage 10e)';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const file = path.join(t.ROOT, 'Plugin data', 'resources.json'), saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const waitFor = async (fn, ms = 6000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  const view = () => p.ev(`$('#toolView').classList.contains('hidden') ? '' : $('#toolView').textContent`);
  const tab = async (name) => { await p.ev(`[...document.querySelectorAll('#toolView .cattabs button')].find((x) => x.textContent.startsWith(${J(name)})).click(); true`); await t.sleep(250); };
  const ag = t.agent();
  try {
    await ui.closeAll(); await p.ev(`openProject('sample-project').then(() => { state.leftTab = 'files'; renderLeft(); return true; })`); await t.sleep(500);
    await ensureCatalogueEntry(t, ag, { name: 'Poly Haven', kind: 'assets', approved: true });
    await ensureCatalogueEntry(t, ag, { name: 'Kit Marks Source', kind: 'assets' });
    await p.ev(`closeTool(); state.leftTab = 'files'; renderLeft(); true`);
    t.ok('the Files tab keeps Open Workspace Folder in a footer pinned to the drawer\'s bottom', await p.ev(`(() => { const f = document.querySelector('.left .lfoot'); return !!f && !!f.querySelector('.wsbtn') && getComputedStyle(f).position === 'sticky' && f === document.querySelector('.left').lastElementChild; })()`));
    await p.ev(`(state.leftTab = 'tools', renderLeft(), 1)`); await t.sleep(300);
    const leftText = await p.ev(`document.querySelector('.left').innerText`);
    t.ok('the Tools tab: MCP servers and skills, and Browse the Catalogue pinned at its foot instead of the long list', /MCP servers/i.test(leftText) && /Skills/i.test(leftText) && !/Poly Haven/.test(leftText) && await p.ev(`(() => { const f = document.querySelector('.left .lfoot'); return !!f && /Browse the Catalogue/.test(f.textContent) && f === document.querySelector('.left').lastElementChild; })()`), leftText.slice(0, 300));
    await p.ev(`document.querySelector('.left .lfoot .browsebtn').click(); true`); await t.sleep(500);
    t.ok('it opens the Catalogue as its own view: Installed, Tools, Sources and To review, with a search box and a ×', J(await p.ev(`[...document.querySelectorAll('#toolView .cattabs button')].map((b) => b.firstChild.textContent)`)) === J(['Installed', 'Tools', 'Sources', 'To review']) && await p.ev(`!!$('#toolView .catfind') && !!$('#toolView .tclose')`));
    await tab('Sources');
    t.ok('rows show a mark, not a word: a tick for approved, a question mark for not checked', await p.ev(`!!$('#toolView .catrow .catmark.ok') && !!$('#toolView .catrow .catmark.q') && ![...document.querySelectorAll('#toolView .catrow')].some((r) => /approved|not checked/.test(r.querySelector('.cattags').textContent))`));
    await tab('Installed');
    t.ok('Installed says what it holds when nothing is set up', /Tools set up on this PC/.test(await view()));

    // an agent checks a new source: it waits in To review, counted on the button
    await ag.call('catalogue_report', { name: 'Kit Sounds', url: 'https://kit-sounds.invalid/', kind: 'assets', purpose: 'Stand-in sounds.' });
    let r = await ag.call('catalogue_report', { id: 'kit-sounds', verdict: 'cannot use', reason: 'Personal use only', licence: 'Personal', cost: 'free', windows: 'Website', how_to_use: 'x', ai_use: 'not stated', how_checked: 'Opened its terms' });
    t.ok('(a stand-in agent checks a source: cannot use)', !r.error, r.text);
    await p.ev(`openTool('sec:catalogue:')`); await t.sleep(400); await tab('To review');
    t.ok('To review lists it under "waiting for your yes", and the browse button counts it', await waitFor(async () => /Checked: waiting for your yes[\s\S]*Kit Sounds/i.test(await view())) && await p.ev(`Number((document.querySelector('.left .lfoot .browsen') || {}).textContent) >= 1`));
    t.ok('…and not the Tools tab\'s dot, which is for what agents have (the maintainer\'s test of 10e)', await p.ev(`(renderLeft(), !document.querySelector('.ltabs .dot') || state.tools.pending.length + state.tools.skillPending.length + heldTools().length > 0)`));
    await p.ev(`openTool('sec:catalogue:kit-sounds')`); await t.sleep(300);
    t.ok('its page: a path back, the status line with its mark and word', await p.ev(`!!$('#toolView .catback')`) && /says cannot use\. Waiting for your yes/.test(await view()));
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Agree: cannot use').click(); true`);
    t.ok('agreeing marks it "can\'t use", with Check again (no longer "Reset approval")', await waitFor(() => (saved().entries.find((e) => e.id === 'kit-sounds') || {}).status === 'unusable') && await waitFor(async () => /Check again/.test(await view()) && !/Reset approval/.test(await view())));

    // an agent reports a change on it: noted for you, not refused
    r = await ag.call('catalogue_report', { id: 'kit-sounds', may_have_changed: 'Its terms page now allows commercial use.' });
    t.ok('an agent can report that a "can\'t use" entry may have changed; it is noted, not refused', !r.error && /may have changed/.test(r.text) && (saved().entries.find((e) => e.id === 'kit-sounds') || {}).changed.note === 'Its terms page now allows commercial use.', r.text);
    await p.ev(`openTool('sec:catalogue:')`); await t.sleep(400); await tab('To review');
    t.ok('it waits in To review under "may have changed"', await waitFor(async () => /may have changed[\s\S]*Kit Sounds/i.test(await view())));
    await p.ev(`openTool('sec:catalogue:kit-sounds')`); await t.sleep(300);
    t.ok('its page shows what the agent saw, with "Have it checked again" and "Not now"', /says this may have changed/.test(await view()) && /allows commercial use/.test(await view()) && /Have it checked again/.test(await view()) && /Not now/.test(await view()));
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Have it checked again').click(); true`);
    await ui.waitDlg('again?'); await ui.press('Check again');
    t.ok('…which sends it back for a new check, and clears the report', await waitFor(() => { const e = saved().entries.find((x) => x.id === 'kit-sounds'); return e && e.status === 'unchecked' && !e.changed; }));

    // the download test is the useful part (a regression test): "no" and "not tested" need a reason,
    // and approved sources still to test wait in their own group in To review
    r = await ag.call('catalogue_report', { id: 'poly-haven', agents_download: 'not tested' });
    t.ok('"not tested" without saying what failed is refused', r.error && /download_note/.test(r.text), r.text);
    r = await ag.call('catalogue_report', { id: 'poly-haven', agents_download: 'not tested', download_note: 'My connection closed before the file arrived' });
    t.ok('…with a reason it is noted', !r.error, r.text);
    await p.ev(`openTool('sec:catalogue:')`); await t.sleep(400); await tab('To review');
    t.ok('To review lists approved sources whose download is not tested yet, with one request for all', await waitFor(async () => /Download not tested yet[\s\S]*Poly Haven/i.test(await view())) && /Copy a request for all/.test(await view()));
    t.ok('…marked with a question mark there, not the approved tick (the maintainer\'s test)', await p.ev(`(() => { const g = [...document.querySelectorAll('#toolView .catgrp')].find((x) => /Download not tested yet/.test(x.textContent)), rows = g ? [...g.nextElementSibling.querySelectorAll('.catrow')] : []; return rows.length > 0 && rows.every((r) => r.querySelector('.catmark.q')); })()`));
    await tab('Sources');
    t.ok('in Sources it keeps its tick, with "download not tested" beside it', await p.ev(`(() => { const r = [...document.querySelectorAll('#toolView .catrow')].find((x) => /Poly Haven/.test(x.textContent)); return !!r && !!r.querySelector('.catmark.ok') && /download not tested/.test(r.textContent); })()`));
    await p.ev(`openTool('sec:catalogue:poly-haven')`); await t.sleep(400);
    t.ok('an entry\'s short tiles are all one size, one line each', await p.ev(`(() => { const h = [...document.querySelectorAll('#toolView .tgrid .tt:not(.wide)')].map((x) => x.offsetHeight); return h.length >= 3 && h.every((x) => x === h[0]); })()`));
    // the maintainer's second test of 10e: Codex sent a download with a whole re-check, was refused, then sent results only as "may have changed"
    r = await ag.call('catalogue_report', { id: 'poly-haven', verdict: 'usable', agents_download: 'yes', download_note: 'Its API gave the file' });
    t.ok('on an approved source, a download sent with a whole new check is still taken, saying only that was', !r.error && /download from Poly Haven: yes/.test(r.text) && /only the download result/.test(r.text) && saved().entries.find((e) => e.id === 'poly-haven').download.can === 'yes', r.text);
    r = await ag.call('catalogue_report', { id: 'poly-haven', may_have_changed: 'Its front page looks different.' });
    t.ok('a "may have changed" note on an asset source reminds the agent that a download is reported with agents_download', !r.error && /agents_download and download_note/.test(r.text), r.text);
    await p.ev(`openTool('sec:catalogue:poly-haven').then(() => { $('#toolView .tclose').click(); return true; })`); await t.sleep(300);
    t.ok('the entry\'s × goes back to the Catalogue list, not out of it', await p.ev(`String(state.toolId)`) === 'sec:catalogue:');
    await p.ev(`openTool('sec:catalogue:kit-sounds')`); await t.sleep(300);
    await p.ev(`[...$('#toolView').querySelectorAll('button')].find((b) => b.textContent === 'Remove').click(); true`);
    await ui.waitDlg('Remove Kit Sounds?'); await ui.press('Remove'); await t.sleep(300);
    t.ok('removing an entry also goes back to the list', await p.ev(`String(state.toolId)`) === 'sec:catalogue:' && !saved().entries.some((e) => e.id === 'kit-sounds'));

    // an agent suggests a server and takes the person to its entry (the maintainer, 2026-11-16)
    r = await ag.call('show_in_app', { catalogue: 'Poly Haven' });
    t.ok('an agent can open a Catalogue entry on screen with show_in_app (no project needed)', !r.error && /Catalogue entry "Poly Haven"/.test(r.text) && await waitFor(() => p.ev(`String(state.toolId) === 'sec:catalogue:poly-haven' || /Take me there/.test(document.body.innerText)`)), r.text);
    r = await ag.call('show_in_app', { catalogue: 'no such thing' });
    t.ok('…and is told when no entry matches', r.error && /No Catalogue entry matches/.test(r.text), r.text);
    const tg = fs.readFileSync(path.join(t.ROOT, 'Agent files', 'Guides', 'Tools and skills.md'), 'utf8');
    t.ok('the Tools and skills guide says when to suggest an approved server, to open its entry, and to suggest the fewest', /approved MCP server in the Catalogue that is not set up yet/.test(tg) && /show_in_app \(catalogue/.test(tg) && /fewest servers/.test(tg));

    // an MCP server's page: tiles, a ×, the agents in a fold, no "Space on C:" when it cannot tell
    await p.ev(`(state.tools.tools.push({ name: 'kit-mcp-page', label: 'Kit MCP page test', on: false, found: false, command: 'node', args: ['kit-mcp-page.js'], env: {}, agents: [], projects: [], about: 'A test-only server.' }), openTool('kit-mcp-page'))`); await t.sleep(400);
    t.ok('an MCP server\'s page: facts as tiles, a × to close', await p.ev(`document.querySelectorAll('#toolView .tgrid .tt').length >= 3 && !!$('#toolView .tclose') && ![...$('#toolView').querySelectorAll('button')].some((b) => b.textContent === 'Close')`));
    t.ok('its agents sit in a row that folds, saying how many have it', await p.ev(`!!$('#toolView .tfold .tfoldhead') && /\\d+ of \\d+/.test($('#toolView .tfoldn').textContent) && !$('#toolView .tfold .tticks')`));
    await p.ev(`$('#toolView .tfoldhead').click(); true`); await t.sleep(200);
    t.ok('…which opens to a switch per agent', await p.ev(`document.querySelectorAll('#toolView .tfold .tticks input').length >= 2`));
    t.ok('no "Space on C:" when the app cannot tell (the maintainer\'s note)', !/Space on C:/i.test(await view()));
    await p.ev(`(openTool('__new', true), 1)`); await t.sleep(300);
    t.ok('adding says "MCP server", with a neutral example', await p.ev(`/Add an MCP server/.test($('#toolView').textContent) && [...$('#toolView').querySelectorAll('input')].some((i) => i.placeholder === 'e.g. My server')`));
  } finally {
    ag.end(); await ui.closeAll();
    const d = saved(); d.entries = d.entries.filter((e) => e.id !== 'kit-sounds'); fs.writeFileSync(file, J(d));
    await p.ev(`(closeTool(), state.leftTab = 'files', renderLeft(), 1)`);
  }
};
