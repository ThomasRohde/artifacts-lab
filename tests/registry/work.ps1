# This harness belongs exclusively to a disposable runner. It is not in the npm package.
$ErrorActionPreference='Stop'
. "$PSScriptRoot\isolation.ps1"
Assert-DisposableRunner
function Write-Check([string]$Message) {
  Write-Host $Message
  Add-Content -LiteralPath "$reports\result.txt" -Value $Message
}
$node=(Get-Command node.exe).Source
$reports=Join-Path $env:RUNNER_TEMP 'lab-network-evidence'
$env:LOCALAPPDATA=Join-Path $env:RUNNER_TEMP 'ArtifactsLab-test-work-registry'
$state=Join-Path $env:LOCALAPPDATA 'Artifacts Lab'
$personal=Join-Path $state 'Profiles\Personal'
New-Item -ItemType Directory -Path $reports,$personal | Out-Null
Set-Content -LiteralPath "$personal\host-version.txt" -Value '3.1.1'
$env:LAB_WORK_EVIDENCE=$reports
$env:LAB_WORK_TARBALL=(Resolve-Path -LiteralPath 'candidate.tgz').Path
$env:ARTIFACTS_LAB_TEST_ROOT=$state
$env:npm_config_update_notifier='false'
$env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD='1'
try {
  Start-BlockedNetwork
  Watch-PersonalFolder $personal
  & $node tests/work-package.mjs --browser
  if ($LASTEXITCODE) {throw 'Work npx/browser journey failed'}
  Confirm-WorkOnly
  $details=Get-Content -Raw -LiteralPath "$reports\mirror.json" | ConvertFrom-Json
  $registry=$details.registry
  $mirror=[pscustomobject]@{Id=[int]$details.pid}
  Complete-NetworkAudit -BrowserWork
}finally{
  Restore-RunnerNetwork
}
