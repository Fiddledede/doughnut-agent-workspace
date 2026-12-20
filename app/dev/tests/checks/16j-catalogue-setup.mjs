// The Catalogue's set-up (2026-10-22): approved says safe; agents only get an MCP server or a program once it is set up.
// "Set it up" opens the New session pop-up with the request written; an MCP server the agent adds to Agent files/.mcp.json
// is held for review, now saying which entry it came from, and can be approved switched off; the lists say what they are.
import fs from 'node:fs';
import path from 'node:path';
import { ensureCatalogueEntry } from '../helpers/catalogue.mjs';
export const title = 'Catalogue: from approved to set up';
export const needsApp = true;
export default async (t) => {
  const { page: p, ui } = t, J = JSON.stringify;
  const file = path.join(t.ROOT, 'Plugin data', 'resources.json'), saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const mcpFile = path.join(t.ROOT, 'Agent files', '.mcp.json'), mcp0 = fs.readFileSync(mcpFile, 'utf8');
  const waitFor = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  // since stage 10e the Catalogue is its own view; its entries are the section's rows (the Tools tab lists only what agents have)
  const rowsJs = `((TOOL_SECTIONS.find((s) => s.id === 'catalogue') || { rows: () => [] }).rows(SECTION_UI))`;
  const left = () => p.ev(`document.querySelector('.left').innerText + ' | ' + ${rowsJs}.map((r) => r.label).join(' | ')`);
  const view = () => p.ev(`$('#toolView').classList.contains('hidden') ? '' : $('#toolView').textContent`);
  const clickRow = (label) => p.ev(`(() => { const r = ${rowsJs}.find((x) => x.label === ${J(label)}); if (!r) { const t = [...document.querySelectorAll('.left .tw .tn')].reverse().find((x) => x.querySelector('.tl')?.textContent === ${J(label)}); if (!t) return false; t.click(); return true; } openTool('sec:catalogue:' + r.key); return true; })()`);
  const press = (label) => p.ev(`(() => { const b = [...$('#toolView').querySelectorAll('button')].find((x) => x.textContent === ${J(label)}); if (!b) return false; b.click(); return true; })()`);
  const tag = (label) => p.ev(`(() => { const r = ${rowsJs}.find((x) => x.label === ${J(label)}); return r ? r.tag || '' : 'no row'; })()`);
  const ag = t.agent();
  try {
    await ui.closeAll(); await p.ev(`goHome().then(() => { state.leftTab = 'tools'; renderLeft(); }); true`); await t.sleep(500);
    await ensureCatalogueEntry(t, ag, { name: 'Playwright MCP', kind: 'mcp', approved: true });
    await ensureCatalogueEntry(t, ag, { name: 'Material Maker', kind: 'program', approved: true });
    await ensureCatalogueEntry(t, ag, { name: 'Kenney', kind: 'assets' });
    await waitFor(async () => (await left()).includes('Playwright MCP'));
    const l = await left();
    await p.ev(`openTool('sec:catalogue:').then(() => { [...document.querySelectorAll('#toolView .cattabs button')].find((x) => x.textContent.startsWith('Tools')).click(); return true; })`); await t.sleep(300);
    t.ok('the Tools tab says what agents have (MCP servers), and the Catalogue its own view, its Tools tab grouped as MCP servers and Programs (stage 10e)', /MCP servers/i.test(l) && /Browse the Catalogue/.test(l) && /MCP servers[\s\S]*Programs/i.test(await view()), (await view()).slice(0, 600));

    // an approved MCP server, not set up
    await clickRow('Playwright MCP'); await t.sleep(300);
    t.ok('an approved MCP server says it is not set up yet, with "Set it up…"', /Not set up yet, so agents do not have it/.test(await view()) && /Set it up…/.test(await view()), (await view()).slice(0, 400));
    await press('Set it up…');
    const ch = await waitFor(() => p.ev(`$('#dlg').open && $('#dlg').classList.contains('chooser')`)) && await p.ev(`({ first: ($('#dlg .cfirst textarea') || {}).value || '', name: $('#dlg .cfields input').value })`);
    t.ok('Set it up opens the New session pop-up with the request written: Doughnut Tools, .mcp.json under its id, report with set_up', !!ch && /Doughnut Tools/.test(ch.first) && /\.mcp\.json[\s\S]*"playwright-mcp"/.test(ch.first) && /catalogue_report[\s\S]*set_up/.test(ch.first) && ch.name === 'Set up: Playwright MCP', J(ch));
    await ui.closeAll();
    t.ok('and the entry says it is being set up', await waitFor(async () => (await tag('Playwright MCP')) === 'setting up') && !!saved().entries.find((e) => e.id === 'playwright-mcp').setUpAsked);

    // the agent adds it: held for review, saying where it came from
    const m = JSON.parse(mcp0); m.mcpServers = { ...(m.mcpServers || {}), 'playwright-mcp': { command: 'node', args: ['playwright-mcp-stand-in.js'] } };
    fs.writeFileSync(mcpFile, JSON.stringify(m, null, 2));
    t.ok('the server the agent added waits for review, and the entry says so', await waitFor(() => p.ev(`state.tools.pending.some((x) => x.name === 'playwright-mcp')`)) && await waitFor(async () => (await tag('Playwright MCP')) === 'waiting for you'));
    await p.ev(`reviewTool(state.tools.pending.find((x) => x.name === 'playwright-mcp')); true`); await ui.waitDlg('A new MCP server');
    t.ok('the review says which Catalogue entry it came from, and offers Approve, keep off', /From: Catalogue: Playwright MCP, approved by you/.test(await ui.dlg()) && /Approve, keep off/.test(await ui.dlg()) && /Approve and switch on/.test(await ui.dlg()), await ui.dlg());
    await ui.press('Approve, keep off');
    const tool = await waitFor(() => p.ev(`state.tools.tools.some((x) => x.name === 'playwright-mcp')`)) && await p.ev(`state.tools.tools.find((x) => x.name === 'playwright-mcp')`);
    const mcpAgents = await p.ev(`state.tools.agents.map((a) => a.id)`);
    t.ok('approved switched off, for every agent that takes MCP servers, named as in the Catalogue', !!tool && !tool.on && mcpAgents.every((a) => tool.agents.includes(a)) && /Playwright MCP/.test(tool.label), J({ tool, mcpAgents }));
    const inCat = () => p.ev(`${rowsJs}.map((r) => r.label).join(' | ')`);   // the Catalogue's entries (stage 10e: its own view)
    t.ok('once set up it leaves the Catalogue (it lives in Installed MCP servers now)', await waitFor(async () => !(await inCat()).includes('Playwright MCP')) && (await left()).includes('Playwright MCP'), await inCat());
    t.ok('a review queued for a tool already decided does not open again', !(await ui.dlg()), await ui.dlg());
    await p.ev(`toolsAct(window.api.toolRemove('playwright-mcp')).then(() => true)`);
    t.ok('and comes back if it is removed there', await waitFor(async () => (await inCat()).includes('Playwright MCP')), await inCat());

    // approving a checked MCP server asks whether to set it up now
    await ag.call('catalogue_report', { name: 'Kit MCP', url: 'https://kit-mcp.invalid/', kind: 'mcp', purpose: 'A stand-in MCP server.' });
    let r = await ag.call('catalogue_report', { id: 'kit-mcp', verdict: 'usable', licence: 'MPL-2.0', cost: 'free', windows: 'Yes', how_to_use: 'x', ai_use: 'not stated', how_checked: 'Opened its page' });
    t.ok('(a stand-in agent checks an MCP server)', !r.error, r.text);
    await waitFor(async () => (await left()).includes('Kit MCP')); await clickRow('Kit MCP'); await t.sleep(300); await press('Approve');
    t.ok('approving it asks "Set it up now?", saying nothing goes live until you say so', await ui.waitDlg('is approved. Set it up now?') && /nothing goes live until you say so/.test(await ui.dlg()), await ui.dlg());
    await ui.press('Cancel');
    t.ok('Later leaves it approved, with Set it up… on its entry', saved().entries.find((e) => e.id === 'kit-mcp').status === 'approved' && await waitFor(async () => /Set it up…/.test(await view())));

    // a program: the agent reports where it put it
    r = await ag.call('catalogue_report', { id: 'material-maker', set_up: 'Doughnut Tools\\material-maker, start material_maker.exe' });
    t.ok('an agent reports a program it set up; the entry says set up and where', !r.error && await waitFor(async () => (await tag('Material Maker')) === 'set up') && (await clickRow('Material Maker'), await t.sleep(300), /Doughnut Tools\\material-maker/.test(await view())), r.text);
    r = await ag.call('catalogue_report', { id: 'kenney', set_up: 'somewhere' });
    t.ok('set_up is refused for something that is not an MCP server or program', r.error && /nothing to set up/.test(r.text), r.text);
  } finally {
    ag.end(); fs.writeFileSync(mcpFile, mcp0);
    await p.ev(`(async () => { const x = (state.tools.pending || []).find((y) => y.name === 'playwright-mcp'); if (x) await window.api.toolReject(x.id); if (state.tools.tools.some((y) => y.name === 'playwright-mcp')) await window.api.toolRemove('playwright-mcp'); return true; })()`);
    await ui.closeAll(); await p.ev(`state.leftTab = 'files'; closeTool(); renderLeft(); true`);
  }
};
