// Packs an official add-on for Get add-ons (feature area): node dev/pack-addon.mjs voice
// Zips addons/<id>/ into dist/addons/<id>-<version>.zip with Windows' own tar.exe, works out its SHA-256 fingerprint and size,
// and writes them into main/official-addons.json with the address it will have once published: a release in the public
// repository tagged addon-<id>-v<version>, with that exact zip attached (design notes "How a release
// is made"). Pack once, publish that same file: packing again makes a new fingerprint (the zip keeps file times).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const id = process.argv[2];
if (!id || !fs.existsSync(path.join('addons', id, 'plugin.json'))) { console.log('Usage: node dev/pack-addon.mjs <id>   (a folder in addons/ with a plugin.json)'); process.exit(1); }
const label = JSON.parse(fs.readFileSync(path.join('addons', id, 'plugin.json'), 'utf8'));
const out = path.join('dist', 'addons'), zip = path.join(out, `${id}-${label.version}.zip`);
fs.mkdirSync(out, { recursive: true }); fs.rmSync(zip, { force: true });
execFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', 'addons', id]);
const buf = fs.readFileSync(zip), sha256 = crypto.createHash('sha256').update(buf).digest('hex');
const listFile = path.join('main', 'official-addons.json'), list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
const entry = list.addons.find((a) => a.id === id);
if (!entry) { console.log(`${id} is not in ${listFile}: add its entry (name, description, tags…) first.`); process.exit(1); }
Object.assign(entry, { version: label.version, licence: label.licence, tier: label.tier, size: buf.length, sha256,
  url: `https://github.com/Fiddledede/doughnut-agent-workspace/releases/download/addon-${id}-v${label.version}/${id}-${label.version}.zip` });
fs.writeFileSync(listFile, JSON.stringify(list, null, 2) + '\n');
console.log(`${zip}\n${buf.length} bytes\nSHA-256 ${sha256}\nWritten into ${listFile}. Publish this exact zip at:\n${entry.url}`);
