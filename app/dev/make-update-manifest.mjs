// The JSON subset of YAML lets both electron-updater and Node read the same file.
import fs from 'node:fs';
import path from 'node:path';
import { sign } from 'node:crypto';
import { releaseKey } from './release-key.mjs';
import signature from '../main/update-signature.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
const dir = path.resolve(import.meta.dirname, '..', 'dist');
const name = signature.installerName(version);
const file = path.join(dir, name);
const metadata = path.join(dir, 'latest.yml');
const action = process.argv[2];

if (action === 'sign') {
  const asset = { url: name, ...signature.digest(file) };
  const info = { version, files: [asset], path: name, sha512: asset.sha512 };
  info.doughnutSignature = sign(null, signature.message(info, version), releaseKey()).toString('base64');
  signature.verifyManifest(info, version);
  fs.writeFileSync(metadata, JSON.stringify(info, null, 2) + '\n');
} else if (action !== 'verify') {
  throw new Error('Use sign on the release machine or verify on any machine.');
}

const saved = JSON.parse(fs.readFileSync(metadata, 'utf8'));
signature.verifyFile(file, signature.verifyManifest(saved, version));
console.log('Verified the Doughnut Ed25519 signature, version and SHA-512 digest of ' + name);
