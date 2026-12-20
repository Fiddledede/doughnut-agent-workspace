# Doughnut Workspace: an agent's own hook runs this when it finishes a reply or needs you (feature area, 2026-10-23).
# It only passes the agent's message on to the app over this PC's loopback (the key is in the connection file), and it
# never fails loudly: with no app, no session or no message it simply ends. The app decides what the message means.
param([string]$Agent = '', [Parameter(ValueFromRemainingArguments = $true)] $Rest)
try {
  $conn = $env:DOUGHNUT_CONNECT; $sess = $env:DOUGHNUT_SESSION
  if (-not $conn -or -not $sess -or -not (Test-Path -LiteralPath $conn)) { exit 0 }
  $payload = ''
  if ($Rest -and $Rest.Count) { $payload = [string]$Rest[-1] }   # Codex gives its message as the last argument
  elseif ([Console]::IsInputRedirected) { $payload = [Console]::In.ReadToEnd() }   # Claude Code sends it on standard input
  $c = Get-Content -LiteralPath $conn -Raw | ConvertFrom-Json
  if (-not $c.running) { exit 0 }
  $body = @{ session = $sess; agent = $Agent; payload = $payload } | ConvertTo-Json -Compress
  $wait = 3; if ($Agent -in @('claude-ask', 'claude-question')) { $wait = 590 }   # questions wait for the person's answer in the app
  $reply = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $c.port + '/notify') -Method Post -Headers @{ 'x-doughnut-key' = $c.key } -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec $wait
  if ($Agent -eq 'claude-ask') {
    # Claude Code's permission question (feature area): the person's answer in the app, in the words its hook expects.
    # No answer (they answered in the terminal, or time ran out) prints nothing, and Claude Code's own question stands.
    if ($reply.decision -eq 'allow') { [Console]::Out.Write('{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}') }
    elseif ($reply.decision -eq 'deny') { [Console]::Out.Write('{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":"The person chose \"Don''t allow\" in the app. Do not try another way round; ask them what they would like instead."}}}') }
  }
  if ($Agent -eq 'claude-question' -and $reply.hookSpecificOutput) {
    # AskUserQuestion: the app returns the original questions and the selected answers through PreToolUse.updatedInput.
    [Console]::Out.Write(($reply.hookSpecificOutput | ConvertTo-Json -Depth 20 -Compress))
  }
  if ($Agent -eq 'agy-status') {
    # Antigravity's status line (the maintainer's yes, 2026-11-14): the conversation's fullness, shown under its own line
    $j = $payload | ConvertFrom-Json
    if ($null -ne $j.context_window.used_percentage) { [Console]::Out.Write('Context ' + [math]::Round($j.context_window.used_percentage) + '%') }
  }
  if ($Agent -eq 'claude-status') {
    # Claude Code's status line (feature area): the same facts the app was just sent, as one short line under the prompt
    $j = $payload | ConvertFrom-Json; $parts = @()
    if ($null -ne $j.context_window.used_percentage) { $parts += ('Context ' + [math]::Round($j.context_window.used_percentage) + '%') }
    if ($null -ne $j.rate_limits.five_hour.used_percentage) { $parts += ('5-hour limit ' + [math]::Round($j.rate_limits.five_hour.used_percentage) + '%') }
    if ($null -ne $j.rate_limits.seven_day.used_percentage) { $parts += ('7-day limit ' + [math]::Round($j.rate_limits.seven_day.used_percentage) + '%') }
    if ($parts.Count) { [Console]::Out.Write(($parts -join '  |  ')) }
  }
} catch { }
exit 0
