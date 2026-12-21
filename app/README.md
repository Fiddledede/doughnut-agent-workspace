# Doughnut Workspace application source

Doughnut Workspace is a free, open-source Windows desktop workspace for projects, boards, pages, and AI-agent sessions. Project data stays outside the installation folder, in a workspace folder selected by the person using the app.

## Run from source

Requires Node.js and Windows for the full desktop app.

```powershell
npm ci
npm start
```

Use `npm test` for the app checks, `npm run lint` for ESLint, `npm run trial-pack` for an unpacked build, or `npm run dist` for a Windows installer.

## Releases and app updates

Open the [public releases page](https://github.com/Fiddledede/doughnut-agent-workspace/releases) and choose the versioned Windows setup executable. Windows may show **Unknown publisher**. The installer has no Windows publisher certificate. Doughnut verifies later updates with its own Ed25519 public key.

Version 0.9 needs one manual installation over the existing copy. Later versions can check for updates in **Settings → About**. Downloads start after you choose **Install update**. Doughnut verifies the installer and installs it on normal quit.

See the [update signing policy](../CODE_SIGNING_POLICY.md).
