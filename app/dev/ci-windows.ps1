# Run the existing app checks on a clean GitHub-hosted Windows runner.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP) { throw 'This script is for GitHub Actions.' }

# Only the media checks use these binaries. They stay outside the packaged app.
$zip = Join-Path $env:RUNNER_TEMP 'ffmpeg.zip'
$tools = Join-Path $env:RUNNER_TEMP 'doughnut-check-tools'
Invoke-WebRequest -Uri 'https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip' -OutFile $zip
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd') {
    throw 'Unexpected FFmpeg archive digest.'
}
Expand-Archive -LiteralPath $zip -DestinationPath $tools
$bin = New-Item -ItemType Directory -Path 'Doughnut Tools/ffmpeg/bin'
foreach ($file in 'ffmpeg.exe', 'ffprobe.exe') {
    Copy-Item -LiteralPath (Join-Path $tools "ffmpeg-9.1-essentials_build/bin/$file") -Destination $bin.FullName
}

# Exercise detection, version checks and tab restarts without real agents or accounts.
$agents = New-Item -ItemType Directory -Path (Join-Path $tools 'agents')
foreach ($cmd in 'claude', 'codex', 'opencode', 'agy') {
    Set-Content -LiteralPath (Join-Path $agents.FullName "$cmd.cmd") -Encoding ascii -Value @(
        '@echo off'
        'if "%~1"=="--version" echo 1.0.0'
        'if "%~1"=="auth" echo {"loggedIn":true}'
        'exit /b 0'
    )
}
$env:Path = $agents.FullName + ';' + $env:Path
npm test
exit $LASTEXITCODE
