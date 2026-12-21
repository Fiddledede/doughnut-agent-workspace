# Doughnut Workspace

Doughnut Workspace is a free, open-source Windows desktop workspace for projects, boards, pages, and AI-agent sessions. Project data stays in a workspace folder chosen by the person using the app, outside the application install folder.

## Download

Open [Releases](https://github.com/Fiddledede/doughnut-agent-workspace/releases) and look for **Doughnut Workspace 1.0.0**. Choose **Doughnut-Workspace-Setup-1.0.0.exe** under Assets. If you only see add-ons, the installer is still pending. The other files are for the updater or for building from source.

Windows may show **Unknown publisher**. This project uses its own update signing key and has no Windows publisher certificate. See [how to verify the download](CODE_SIGNING_POLICY.md).

Close Doughnut before running the installer. If you use 0.9, install over it once to keep your existing workspace. Later signed updates can be installed from **Settings → About**. To uninstall, use Windows **Settings → Apps → Installed apps**. Your workspace remains on disk.

## Source

The Electron application source is in [`app/`](app/). To run it, see [`app/README.md`](app/README.md). The app is licensed under MIT; see [`LICENSE`](LICENSE).

## Code signing policy

See the [Code signing policy](CODE_SIGNING_POLICY.md). Doughnut verifies signed update metadata and the installer against the public key in the installed app.
