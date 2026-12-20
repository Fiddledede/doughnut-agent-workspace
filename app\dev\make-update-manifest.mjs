// Rebuild NSIS update metadata after SignPath has signed the installer. The pre-sign hashes and block map are stale.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { buildBlockMap } from 'app-builder-lib/out/targets/blockmap/blockmap.js';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [installerArg, manifestArg] = process.argv.slice(2);
if (!installerArg || !manifestArg) throw new Error('Usage: node dev/make-update-manifest.mjs <signed-installer.exe> <latest.yml>');

const installer = path.resolve(APP, installerArg);
const manifestPath = path.resolve(APP, manifestArg);
const version = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version;
const expectedName = `Doughnut-Workspace-Setup-${version}.exe`;
if (path.basename(installer).toLowerCase() !== expectedName.toLowerCase()) throw new Error(`Installer must be named ${expectedName}.`);
if (!fs.statSync(installer).isFile()) throw new Error(`Installer not found: ${installer}`);

const previous = yaml.load(fs.readFileSync(manifestPath, 'utf8'));
if (!previous || String(previous.version || '') !== version) throw new Error('electron-builder metadata version does not match package.json.');

const blockmapPath = `${installer}.blockmap`;
const built = await buildBlockMap(installer, 'gzip', blockmapPath);
const blockMapSize = fs.statSync(blockmapPath).size;
const url = path.basename(installer);
const result = {
  ...previous,
  version,
  files: [{ url, sha512: built.sha512, size: built.size, blockMapSize }],
  path: url,
  sha512: built.sha512,
};
for (const key of Object.keys(result)) if (/block.?map/i.test(key)) delete result[key];
result.files[0].blockMapSize = blockMapSize;
fs.writeFileSync(manifestPath, yaml.dump(result, { lineWidth: 1000, noRefs: true, sortKeys: false }), 'utf8');

// Independently check the SHA-512 value written to latest.yml before the workflow publishes either file.
const hash = crypto.createHash('sha512');
await new Promise((resolve, reject) => {
  const stream = fs.createReadStream(installer);
  stream.on('data', (chunk) => hash.update(chunk));
  stream.on('end', resolve);
  stream.on('error', reject);
});
const localHash = hash.digest('base64');
if (localHash !== result.files[0].sha512) throw new Error('The generated update manifest hash does not match the signed installer.');
console.log(`Generated ${path.basename(manifestPath)} and ${path.basename(blockmapPath)} from the signed installer.`);
