// Update discovery is quiet and checks no more than once a day. Downloads start only after the person chooses Install update.
// The downloaded NSIS installer is installed on the next normal app quit, preserving the separate AppData workspace.
const { app, ipcMain, net } = require('electron');
const fs = require('fs');
const yaml = require('js-yaml');
const { createHash } = require('crypto');
const runFile = require('util').promisify(require('child_process').execFile);
const path = require('path');
const { autoUpdater } = require('electron-updater');
const { readJson, writeJson, toWin } = require('./util');
const { newer } = require('./agent-programs');

const RELEASES = 'Fiddledede/doughnut-agent-workspace';
const DAY = 24 * 3600 * 1000;
const stateFile = () => path.join(app.getPath('userData'), 'update-check.json');
const clean = (v) => String(v || '').replace(/^v/i, '').trim();
const releaseTag = (v) => /^v?\d+\.\d+\.\d+$/.test(String(v || ''));

autoUpdater.autoDownload = false;
autoUpdater.disableWebInstaller = true;
let verified = null;
autoUpdater.autoInstallOnAppQuit = true;

let updaterState = { status: 'idle' };
let requestedVersion = '';
let installPromise = null;

function setUpdaterState(next) {
  updaterState = { ...next, at: Date.now() };
  toWin('update-state', updaterState);
  return updaterState;
}

function configuredPublishers() {
  try {
    const config = yaml.load(fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8'));
    const names = [].concat(config.publisherName);
    return names.length === 1 && typeof names[0] === 'string' && /^CN=.+,/i.test(names[0]) ? names : [];
  } catch { return []; }
}

// The updater may reuse a cached installer. Check the actual file even on a cache hit.
// Pass file and subject as data, so PowerShell never interprets them as commands.
async function verifyInstaller(file, subject, sha512) {
  const command = [
    "$ErrorActionPreference = 'Stop'",
    '$signature = Get-AuthenticodeSignature -LiteralPath $env:DOUGHNUT_INSTALLER',
    "if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -cne $env:DOUGHNUT_SUBJECT) { exit 1 }",
    "if ((Get-FileHash -LiteralPath $env:DOUGHNUT_INSTALLER -Algorithm SHA512).Hash -ne $env:DOUGHNUT_HASH) { exit 1 }",
  ].join('; ');
  const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await runFile(shell, ['-NoProfile', '-NonInteractive', '-Command', command], {
    windowsHide: true, timeout: 60000,
    env: { ...process.env, DOUGHNUT_INSTALLER: file, DOUGHNUT_SUBJECT: subject, DOUGHNUT_HASH: Buffer.from(sha512, 'base64').toString('hex') },
  });
}

// Run before electron-updater's quit handler. A failed or unfinished check must
// never schedule an install. Recheck the verified bytes in case the cache changed.
app.on('quit', () => {
  autoUpdater.autoInstallOnAppQuit = false;
  if (!verified || updaterState.status !== 'downloaded') return;
  let fd;
  try {
    fd = fs.openSync(verified.file, 'r');
    const hash = createHash('sha512'), buffer = Buffer.alloc(1024 * 1024);
    let size;
    while ((size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, size));
    autoUpdater.autoInstallOnAppQuit = hash.digest('base64') === verified.sha512;
  } catch { /* Missing or unreadable installer: leave installation disabled. */ }
  finally { if (fd !== undefined) fs.closeSync(fd); }
});

function installAvailability() {
  if (process.platform !== 'win32') return { installReady: false, installMessage: 'In-app updates are available in the installed Windows app.' };
  if (!app.isPackaged) return { installReady: false, installMessage: 'Install the signed Windows app to use in-app updates.' };
  if (!configuredPublishers().length) return { installReady: false, installMessage: 'In-app installation requires an Authenticode-signed release. Download the installer from the release page for now.' };
  return { installReady: true, installMessage: '' };
}

async function check(force) {
  const st = readJson(stateFile(), {}) || {}, mine = app.getVersion();
  if (!force && st.at && Date.now() - st.at < DAY) return { ...st, mine, ...installAvailability() };
  if (globalThis.__kit && !globalThis.__kit.updates) return { ...st, mine, ...installAvailability() }; // the test kit never reaches the internet
  let latest = null, error = '';
  try {
    // The public release list also contains add-on releases. Only a stable numeric app tag is accepted.
    const r = globalThis.__kit && globalThis.__kit.updates ? globalThis.__kit.updates : await net.fetch(`https://api.github.com/repos/${RELEASES}/releases?per_page=100`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Doughnut-Workspace' } });
    if (r.status === 404) latest = null;
    else if (!r.ok) error = 'GitHub answered ' + r.status;
    else {
      const got = await r.json(), j = (Array.isArray(got) ? got : [got]).find((x) => x && !x.draft && !x.prerelease && releaseTag(x.tag_name));
      if (j) {
        const tag = String(j.tag_name), url = String(j.html_url || ''), notes = String(j.body || '').slice(0, 4000);
        latest = { version: clean(tag), tag, url: /^https:\/\/github\.com\//.test(url) ? url : `https://github.com/${RELEASES}/releases/latest`, notes, date: String(j.published_at || '') };
      }
    }
  } catch (err) { error = 'No connection (' + String(err && err.message || err).slice(0, 120) + ')'; }
  const next = { at: Date.now(), latest: error ? st.latest || null : latest, error };
  writeJson(stateFile(), next);
  return { ...next, mine, newer: !!(next.latest && newer(next.latest.version, mine)), ...installAvailability() };
}

const withNewer = (s) => ({ ...s, newer: !!(s.latest && newer(s.latest.version, s.mine)), ...installAvailability() });
ipcMain.handle('update-check', async (e, force) => withNewer(await check(!!force)));
ipcMain.handle('update-state', async () => updaterState);

// Startup discovery never contacts electron-updater and cannot download. It only reports the new release to the UI.
ipcMain.handle('update-start', async (e, on) => { if (!on) return null; const s = withNewer(await check(false)); if (s.newer) toWin('update-available', s); return s; });

async function installUpdate() {
  if (installPromise) return installPromise;
  if (verified) return updaterState;
  installPromise = (async () => {
    try {
      const availability = installAvailability();
      if (!availability.installReady) return setUpdaterState({ status: 'blocked', message: availability.installMessage });
      setUpdaterState({ status: 'checking', message: 'Checking the signed release…' });
      const s = withNewer(await check(true));
      if (s.error) return setUpdaterState({ status: 'error', message: 'Could not check the release: ' + s.error });
      if (!s.newer || !s.latest || !releaseTag(s.latest.tag)) return setUpdaterState({ status: 'idle', message: 'There is no newer app release to install.' });
      const publishers = configuredPublishers();
      const url = `https://github.com/${RELEASES}/releases/download/${encodeURIComponent(s.latest.tag)}/`;
      requestedVersion = s.latest.version;
      // Pin this request to the app's exact numeric release tag; add-on releases share this GitHub repository.
      if (!publishers.length) throw new Error('Missing publisher configuration.');
      autoUpdater.setFeedURL({ provider: 'generic', url, useMultipleRangeRequest: false });
      const result = await autoUpdater.checkForUpdates();
      const info = result && result.updateInfo;
      if (!info || clean(info.version) !== requestedVersion) return setUpdaterState({ status: 'error', version: requestedVersion, message: 'The release metadata did not match the selected app version.' });
      const name = 'Doughnut-Workspace-Setup-' + requestedVersion + '.exe';
      const asset = Array.isArray(info.files) && info.files.length === 1 && info.files[0];
      if (!asset || asset.url !== name || !/^[A-Za-z0-9+/]{86}==$/.test(asset.sha512) || info.packages) {
        throw new Error('Unexpected installer metadata for this version.');
      }
      setUpdaterState({ status: 'downloading', version: requestedVersion, percent: 0, message: `Downloading version ${requestedVersion}…` });
      const [file] = await autoUpdater.downloadUpdate();
      if (!file || path.basename(file) !== name) throw new Error('Unexpected installer file.');
      setUpdaterState({ status: 'checking', message: 'Verifying the Windows installer…' });
      try { await verifyInstaller(file, publishers[0], asset.sha512); }
      catch { throw new Error('Windows could not confirm the installer signature, publisher and file hash.'); }
      verified = { file, sha512: asset.sha512 };
      return setUpdaterState({ status: 'downloaded', version: requestedVersion, percent: 100,
        message: `Version ${requestedVersion} is ready. It will install when you close Doughnut.` });
    } catch (err) {
      const message = String(err && err.message || err).replace(/[\r\n]+/g, ' ').slice(0, 300);
      return setUpdaterState({ status: 'error', version: requestedVersion, message: 'The update could not be downloaded or its signature could not be verified: ' + message });
    } finally { installPromise = null; }
  })();
  return installPromise;
}

ipcMain.handle('update-install', installUpdate);

autoUpdater.on('download-progress', (progress) => setUpdaterState({
  status: 'downloading', version: requestedVersion,
  percent: Math.max(0, Math.min(100, Math.round(Number(progress && progress.percent) || 0))),
  message: `Downloading version ${requestedVersion}…`,
}));
autoUpdater.on('error', (err) => {
  if (updaterState.status === 'idle') return;
  const message = String(err && err.message || err).replace(/[\r\n]+/g, ' ').slice(0, 300);
  setUpdaterState({ status: 'error', version: requestedVersion, message: 'The update could not be downloaded or its signature could not be verified: ' + message });
});

module.exports = { check, RELEASES, configuredPublishers, installAvailability };
