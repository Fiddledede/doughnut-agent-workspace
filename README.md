# Doughnut Workspace

Doughnut Workspace is a free, open-source Windows desktop workspace for projects, boards, pages, and AI-agent sessions. Project data stays in a workspace folder chosen by the person using the app, outside the application install folder.

## Download

**The Windows installer for 1.0 is pending code signing.** [Releases](https://github.com/Fiddledede/doughnut-agent-workspace/releases) currently contains add-ons only. When 1.0 is available, open the **Doughnut Workspace 1.0.0** release and choose **Doughnut-Workspace-Setup-1.0.0.exe** under Assets.

Close Doughnut before running the installer. If you use 0.9, install over it once to keep your existing workspace. Later signed updates can be installed from **Settings → About**. To uninstall, use Windows **Settings → Apps → Installed apps**. Your workspace remains on disk.

## Source

The Electron application source is in [`app/`](app/). To run it, see [`app/README.md`](app/README.md). The app is licensed under MIT; see [`LICENSE`](LICENSE).

## Code signing policy

See the [Code signing policy](CODE_SIGNING_POLICY.md). In-app installation is offered only for releases whose Authenticode signature matches the publisher built into the app.
