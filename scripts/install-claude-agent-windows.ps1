# Adds Claude Opus background tasks to this computer's LocalFlow profile.
# The tasks run through the Claude Code that is installed and signed in here, so they use that account.
# The Claude Agent SDK goes into the profile and stays across app updates; LocalFlow builds do not contain it.
# Anthropic does not allow apps to offer their users Claude plan sign-in, so this stays a personal, local add-on.
# Remove it by deleting runtime\claude-agent in the profile.
$ErrorActionPreference = 'Stop'
$Npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $Npm) { throw 'Install Node.js 24 or add it to PATH, then run this script again.' }
$Profile_ = if ($env:LOCALFLOW_USER_DATA) { $env:LOCALFLOW_USER_DATA } else { Join-Path $env:APPDATA 'localflow' }
$Target = Join-Path $Profile_ 'runtime\claude-agent'
New-Item -ItemType Directory -Force -Path $Target | Out-Null
foreach ($Name in 'package.json', 'package-lock.json') {
    Copy-Item -Force -LiteralPath (Join-Path $PSScriptRoot "claude-agent\$Name") -Destination $Target
}
# The SDK's own copy of Claude Code is optional and left out: LocalFlow runs the installed one.
& $Npm.Source ci --prefix $Target --omit=optional --omit=peer --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm could not install the Claude Agent SDK (exit code $LASTEXITCODE)." }
Write-Host "Installed in $Target. Restart LocalFlow, then choose Claude Opus 5.6 as the coding model."
