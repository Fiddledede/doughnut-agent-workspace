# Doughnut Workspace application source

Doughnut Workspace is a free, open-source Windows desktop workspace for projects, boards, pages, and AI-agent sessions. Project data stays outside the installation folder, in a workspace folder selected by the person using the app.

## Run from source

Requires Node.js and Windows for the full desktop app.

```powershell
npm ci
npm start
```

Use `npm test` for the app checks, `npm run lint` for ESLint, `npm run trial-pack` for an unpacked build, or `npm run dist` for a Windows installer.

The project is licensed under MIT; see [`LICENSE`](LICENSE). Signing and release details are in the repository root's [Code signing policy](../CODE_SIGNING_POLICY.md).
