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

Installers and official add-ons are published in the [Doughnut Workspace releases repository](https://github.com/Fiddledede/doughnut-agent-workspace). In-app installation is available only in a packaged Windows build configured to verify the release's Authenticode publisher. The app checks quietly when update checks are enabled; it downloads only after someone chooses **Install update**, then installs on the next normal app quit.

Version 0.9 has no updater, so the first updater-enabled 1.0.0 release needs one manual install. Later signed releases can update in the app.

The project is licensed under MIT; see [LICENSE](LICENSE). Signing details are in the repository root's [Code signing policy](../CODE_SIGNING_POLICY.md).
