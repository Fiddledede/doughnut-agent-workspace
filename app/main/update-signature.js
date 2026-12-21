// Shared by the app and the release tools. Trust only the public key shipped with this build.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, createPublicKey, verify } = require('node:crypto');

function publicKey() {
  const key = createPublicKey(fs.readFileSync(path.join(__dirname, 'update-key.pem')));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Invalid update key.');
  return key;
}

const installerName = (version) => 'Doughnut-Workspace-Setup-' + version + '.exe';
const only = (obj, names) => Object.keys(obj).every((key) => names.includes(key));
function message(info, version) {
  const file = info && Array.isArray(info.files) && info.files.length === 1 && info.files[0];
  if (!file || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) || info.version !== version ||
      !only(info, ['version', 'files', 'path', 'sha512', 'doughnutSignature']) ||
      !only(file, ['url', 'size', 'sha512']) || file.url !== installerName(version) || info.path !== file.url ||
      !Number.isSafeInteger(file.size) || file.size <= 0 || typeof file.sha512 !== 'string' ||
      !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) || info.sha512 !== file.sha512) {
    throw new Error('Unexpected Windows update metadata.');
  }
  return Buffer.from(JSON.stringify(['Doughnut Workspace Windows NSIS v1', version, file.url, file.size, file.sha512]));
}

function verifyManifest(info, version) {
  const data = message(info, version);
  const signature = info.doughnutSignature;
  if (typeof signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(signature) ||
      !verify(null, data, publicKey(), Buffer.from(signature, 'base64'))) {
    throw new Error('The update was not signed with the expected Doughnut key.');
  }
  return Object.freeze({ ...info.files[0] });
}

function digest(file) {
  const hash = createHash('sha512'), buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  let size = 0;
  try {
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!n) break;
      hash.update(buffer.subarray(0, n));
      size += n;
    }
  } finally { fs.closeSync(fd); }
  return { size, sha512: hash.digest('base64') };
}

function verifyFile(file, asset) {
  if (path.basename(file) !== asset.url || !fs.lstatSync(file).isFile()) throw new Error('Unexpected installer file.');
  const actual = digest(file);
  if (actual.size !== asset.size || actual.sha512 !== asset.sha512) throw new Error('Installer differs from the signed release.');
}

module.exports = { digest, installerName, message, publicKey, verifyFile, verifyManifest };
