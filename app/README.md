# Doughnut Workspace application source

Doughnut Workspace is a free, open-source Windows desktop workspace for projects, boards, pages, and AI-agent sessions. Project data stays outside the installation folder, in a workspace folder selected by the person using the app.

## Run from source

Requires Node.js and Windows for the full desktop app.

```powershell
npm ci
npm start
```

Use `npm test` for the app checks, `npm run lint` for ESLint, `npm run trial-pack` for an unpacked build, or `npm run dist` for a Windows installer.

The installer from `npm run dist` is in `app/dist/`. Build from a trusted checkout. Generating an installer locally leaves the update manifest unsigned.

## Releases and app updates

Version 1.0.0 is available as source. No public Windows installer is planned for this version. [Releases](https://github.com/Fiddledede/doughnut-agent-workspace/releases) currently lists official add-ons.

An installed copy can check for newer stable releases in **Settings → About → Check now**. A source commit, a draft or an installer on disk does not trigger an update. Choose **Install update** to download a published release. Doughnut verifies it against the public key in the installed app and installs it on normal quit.

Version 0.9 needs one manual install. Close Doughnut and run the new installer over your current copy. Your workspace is stored separately. Windows may show **Unknown publisher** because the installer has no Windows publisher certificate.

See the [update signing policy](../CODE_SIGNING_POLICY.md).
