// Local Windows signing only. The private key never goes into the repository or build tree.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const publicFile = fileURLToPath(new URL('../main/update-key.pem', import.meta.url));
const keyPath = () => path.join(process.env.LOCALAPPDATA, 'Doughnut Release Signing', 'update-key.dpapi');

function dpapi(operation, bytes) {
  if (process.platform !== 'win32') throw new Error('Use the Windows account that owns the release key.');
  const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const command = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Security',
    '$data = [Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$result = [System.Security.Cryptography.ProtectedData]::' + operation + '($data, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Write([Convert]::ToBase64String($result))',
  ].join('; ');
  try {
    const out = execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command', command], {
      input: bytes.toString('base64'), windowsHide: true, timeout: 15000, stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (!out.length) throw new Error();
    return Buffer.from(out.toString('ascii'), 'base64');
  } catch { throw new Error('Windows could not protect or unlock the signing key for this account.'); }
}

function unlock(blob) {
  const der = dpapi('Unprotect', blob);
  try { return createPrivateKey({ key: der, type: 'pkcs8', format: 'der' }); }
  finally { der.fill(0); }
}

export function releaseKey() {
  if (!fs.existsSync(keyPath())) throw new Error('The release key is missing. Use the original signing account.');
  const key = unlock(fs.readFileSync(keyPath()));
  if (!createPublicKey(key).equals(createPublicKey(fs.readFileSync(publicFile)))) {
    throw new Error('This signing key does not match the public key embedded in Doughnut.');
  }
  return key;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== 'init') throw new Error('Use init once, before the first release.');
  const file = keyPath();
  if (fs.existsSync(publicFile)) throw new Error('A public key is already pinned. Refusing to replace it.');
  if (!fs.existsSync(file)) {
    const { privateKey } = generateKeyPairSync('ed25519');
    const der = privateKey.export({ type: 'pkcs8', format: 'der' });
    try {
      const protectedKey = dpapi('Protect', der);
      if (!privateKey.equals(unlock(protectedKey))) throw new Error('Key storage check failed.');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, protectedKey, { flag: 'wx' });
    } finally { der.fill(0); }
  }
  const pub = createPublicKey(unlock(fs.readFileSync(file)));
  fs.writeFileSync(publicFile, pub.export({ type: 'spki', format: 'pem' }), { flag: 'wx' });
  console.log('Pinned the public update key. Windows protects the private key under %LOCALAPPDATA%\\Doughnut Release Signing.');
}
