// Make the expected Authenticode publisher part of the installed app's app-update.yml.
// SignPath supplies this exact certificate subject after accepting the project; keep it in a GitHub Actions variable.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const subject = String(process.env.DOUGHNUT_SIGNPATH_PUBLISHER_NAME || '').trim();
if (!/^CN=.+,/i.test(subject) || /[\r\n]/.test(subject)) throw new Error('Set DOUGHNUT_SIGNPATH_PUBLISHER_NAME to the full SignPath certificate subject.');

const pkg = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8'));
const config = structuredClone(pkg.build || {});
config.win.verifyUpdateCodeSignature = true;
config.win.signtoolOptions = { ...config.win.signtoolOptions, publisherName: [subject] };

const outDir = path.join(APP, 'dist');
if (process.argv.includes('--verify-packed')) {
  const packed = yaml.load(fs.readFileSync(path.join(outDir, 'win-unpacked', 'resources', 'app-update.yml'), 'utf8'));
  if (JSON.stringify([].concat(packed.publisherName)) !== JSON.stringify([subject])) {
    throw new Error('The packaged updater does not have the expected publisher.');
  }
  console.log('Verified the publisher in the packaged updater configuration.');
  process.exit(0);
}
fs.mkdirSync(outDir, { recursive: true });
const output = path.join(outDir, 'signpath-build.json');
fs.writeFileSync(output, JSON.stringify(config, null, 2) + '\n', 'utf8');
console.log('Prepared the signed Windows build configuration.');
