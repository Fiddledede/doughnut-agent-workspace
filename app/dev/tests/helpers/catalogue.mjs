// Catalogue entries are empty on a fresh install, so checks that need approved sources create their own test entries.
import fs from 'node:fs';
import path from 'node:path';

const fileOf = (root) => path.join(root, 'Plugin data', 'resources.json');
const read = (root) => JSON.parse(fs.readFileSync(fileOf(root), 'utf8'));
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'resource';

export async function ensureCatalogueEntry(t, agent, { name, kind, approved = false, purpose = 'A stand-in entry created by the test kit.' }) {
  const { page: p, ui } = t, id = slug(name);
  let entry = read(t.ROOT).entries.find((x) => x.id === id);
  const waitFor = async (fn, ms = 8000) => { for (let i = 0; i < ms / 200; i++) { if (await fn()) return true; await t.sleep(200); } return false; };
  if (!entry) {
    const created = await agent.call('catalogue_report', { name, url: `https://kit.invalid/catalogue/${id}`, kind, purpose });
    if (created.error) throw new Error(created.text);
    if (!await waitFor(() => read(t.ROOT).entries.some((x) => x.id === id))) throw new Error(`The Catalogue did not add ${name}.`);
    entry = read(t.ROOT).entries.find((x) => x.id === id);
  }
  if (entry.kind !== kind) throw new Error(`${name} was in the Catalogue as ${entry.kind}, expected ${kind}.`);
  if (!approved || entry.status === 'approved') return id;
  if (entry.status !== 'checked') {
    const checked = await agent.call('catalogue_report', { id, verdict: 'usable', licence: 'MIT', cost: 'free', windows: 'Windows',
      how_to_use: 'A stand-in for a test.', ai_use: 'not stated', how_checked: 'Opened the stand-in source page.',
      ...(kind === 'assets' ? { agents_download: 'not tested', download_note: 'The test fixture does not download from its stand-in URL.' } : {}) });
    if (checked.error) throw new Error(checked.text);
    if (!await waitFor(() => (read(t.ROOT).entries.find((x) => x.id === id) || {}).status === 'checked')) throw new Error(`${name} was not marked as checked.`);
  }
  await p.ev(`openTool('sec:catalogue:')`);
  await p.ev(`openTool('sec:catalogue:${id}')`);
  if (!await waitFor(() => p.ev(`$('#toolView').textContent.includes('Approve')`))) throw new Error(`The Catalogue did not open ${name} for approval.`);
  const clicked = await p.ev(`(() => { const b = [...document.querySelectorAll('#toolView button')].find((x) => x.textContent.trim() === 'Approve'); if (!b) return false; b.click(); return true; })()`);
  if (!clicked) throw new Error(`The Catalogue did not offer approval for ${name}.`);
  if (kind === 'mcp' || kind === 'program') {
    if (!await ui.waitDlg('is approved. Set it up now?')) throw new Error(`The expected set-up question for ${name} did not appear.`);
    await ui.press('Cancel');
  }
  if (!await waitFor(() => (read(t.ROOT).entries.find((x) => x.id === id) || {}).status === 'approved')) throw new Error(`${name} was not approved.`);
  return id;
}
