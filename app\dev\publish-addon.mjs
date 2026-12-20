// Publishes an official add-on to the public releases repository (with the maintainer's yes each time): a release tagged addon-<id>-v<version>,
// never "latest", with the zip attached (and, for Local AI, its shelf list at local-ai/models.json). The key comes from Git's own saved
// sign-in and is never printed. Run from the app folder: node "<this file>" <id> <version> "<what it is, one line>"
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const id = process.argv[2], v = process.argv[3], what = process.argv[4] || "", REPO = 'Fiddledede/doughnut-agent-workspace';
const zip = `dist/addons/${id}-${v}.zip`, list = JSON.parse(fs.readFileSync('main/official-addons.json', 'utf8')).addons.find((a) => a.id === id);
if (!fs.existsSync(zip) || list.version !== v) throw new Error('the zip or the list does not match ' + v);
const cred = spawnSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' }).stdout;
const token = (/^password=(.*)$/m.exec(cred) || [])[1]; if (!token) throw new Error('no saved GitHub sign-in');
const gh = async (url, opts = {}) => { const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'Doughnut-Workspace', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${url.replace(/\?.*/, '')}: ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null; };
const body = [`${list.name} for Doughnut Workspace: ${list.description}`, '', what ? `What changed in ${v}: ${what}` : '', '',
  `Install it from the app: Settings > Add-ons > Get add-ons. SHA-256 of the zip: ${list.sha256}`].filter((x, i, a) => x || (a[i - 1] && i < a.length - 1)).join('\n');
const rel = await gh(`https://api.github.com/repos/${REPO}/releases`, { method: 'POST', body: JSON.stringify({ tag_name: `addon-${id}-v${v}`, target_commitish: 'main', name: `${list.name} ${v}`, body, draft: false, prerelease: false, make_latest: 'false' }) });
const asset = await gh(`https://uploads.github.com/repos/${REPO}/releases/${rel.id}/assets?name=${id}-${v}.zip`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: fs.readFileSync(zip) });
console.log('release:', rel.html_url); console.log('asset:', asset.browser_download_url, asset.size, 'bytes');
// Local AI only: the shelf list the add-on reads once a day (LIST_URL in its background.js)
if (id !== 'local-ai') process.exit(0);
let sha; try { sha = (await gh(`https://api.github.com/repos/${REPO}/contents/local-ai/models.json`)).sha; } catch { sha = undefined; }
const put = await gh(`https://api.github.com/repos/${REPO}/contents/local-ai/models.json`, { method: 'PUT', body: JSON.stringify({ message: `${list.name} ${v}: the model list`, content: fs.readFileSync('addons/local-ai/models.json').toString('base64'), branch: 'main', ...(sha ? { sha } : {}) }) });
console.log('models.json:', put.content.html_url);
