// Make the expected Authenticode publisher part of the installed app's app-update.yml.
// SignPath supplies this exact certificate subject after accepting the project; keep it in a GitHub Actions variable.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const subject = String(process.env.DOUGHNUT_SIGNPATH_PUBLISHER_NAME || '').trim();
if (!subject) throw new Error('Set DOUGHNUT_SIGNPATH_PUBLISHER_NAME to the exact SignPath certificate subject before making a signed release.');

const pkg = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8'));
const config = structuredClone(pkg.build || {});
config.win = { ...(config.win || {}), publisherName: [subject], verifyUpdateCodeSignature: true };

const outDir = path.join(APP, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const output = path.join(outDir, 'signpath-build.json');
fs.writeFileSync(output, JSON.stringify(config, null, 2) + '\n', 'utf8');
console.log('Prepared the signed Windows build configuration.');
