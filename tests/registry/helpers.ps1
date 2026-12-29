# Run in a dedicated pwsh process. All app state and npm settings are disposable.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\ui-automation.ps1"
$node = (Get-Command node.exe).Source
$npx = (Get-Command npx.cmd).Source
$npm = (Get-Command npm.cmd).Source
$state = Get-LabTestPath (Join-Path ([IO.Path]::GetTempPath()) "ArtifactsLab-test-npm-$([guid]::NewGuid().ToString('N'))")
New-Item $state -ItemType Directory | Out-Null
Write-Host "Test state: $state"
$reports = Join-Path $state 'report'
New-Item $reports -ItemType Directory | Out-Null
if (Test-Path "$PSScriptRoot\..\..\.local") { Add-Content -LiteralPath "$PSScriptRoot\..\..\.local\packaging.paths" -Value $state }
$env:ARTIFACTS_LAB_TEST_ROOT = $state
# Do not discover real local agents, git settings, npm login or user keys.
Get-ChildItem Env: | Where-Object Name -Match '^(?:npm_|node_options|node_path|electron_|GH_|GITHUB_TOKEN|CODEX_|CLAUDE_|COPILOT_)|API_?KEY|PASSWORD|SECRET|TOKEN' | ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name,$null,'Process') }
$env:USERPROFILE = Join-Path $state 'Home'
$env:HOME = $env:USERPROFILE
$env:APPDATA = Join-Path $state 'Roaming'
$env:LOCALAPPDATA = Join-Path $state 'Local'
$env:Path = ((Split-Path $node -Parent),(Split-Path $npx -Parent),"$env:SystemRoot\System32",$env:SystemRoot) -join ';'
New-Item -ItemType Directory -Path $env:USERPROFILE,$env:APPDATA,$env:LOCALAPPDATA | Out-Null
$env:npm_config_userconfig = Join-Path $state 'user.npmrc'
$env:npm_config_globalconfig = Join-Path $state 'system.npmrc'
$env:npm_config_cache = Join-Path $state 'cache'
$env:npm_config_yes = 'true'
$env:npm_config_ignore_scripts = 'true'
$env:npm_config_fetch_retries = '0'
$env:npm_config_audit = 'false'
$env:npm_config_update_notifier = 'false'
$env:npm_config_fund = 'false'
New-Item -ItemType File -Path $env:npm_config_userconfig,$env:npm_config_globalconfig | Out-Null
$wsh = New-Object -ComObject WScript.Shell
function Write-Check([string]$Label) {
  $line = "$(Get-Date -Format o) $Label"
  Write-Host $line
  Add-Content -LiteralPath "$reports\checks.txt" -Value $line
}
function Set-RegistryMode([string]$Mode) { Set-Content -LiteralPath "$state\mode" -Value $Mode -NoNewline }
function Start-Registry([string[]]$Archives) {
  Set-RegistryMode 'latest'
  $params = @("$PSScriptRoot\mirror.mjs",$state) + $Archives | ForEach-Object {'"' + $_ + '"'}
  $script:mirror = Start-Process -FilePath $node -ArgumentList $params -WorkingDirectory $state -WindowStyle Hidden -PassThru -RedirectStandardError "$state\mirror.err"
  $limit = (Get-Date).AddSeconds(35)
  do {
    if($mirror.HasExited -or (Get-Date) -gt $limit){throw "Mirror did not start. $(Get-Content $state\mirror.err -Raw)"}
    Start-Sleep -Milliseconds 100
  } until(Test-Path -LiteralPath "$state\registry.url")
  $script:registry = Get-Content -LiteralPath "$state\registry.url" -Raw
  if ($registry -notmatch '^http://127\.0\.0\.1:\d+/repository/approved/$') {throw 'Expected loopback mirror'}
  $env:npm_config_registry = $null
  Set-Content -LiteralPath $env:npm_config_userconfig -Value "registry=$registry"
  Write-Check "Only configured registry $registry. npm scripts disabled."
}
function Stop-Registry {
  if($mirror -and !$mirror.HasExited){
    $mirror.Kill()
    if (!$mirror.WaitForExit(10000)) {throw 'Test registry is still running'}
  }
}
function Set-LabBuild($Receipt) {
  $script:build=$Receipt
  $script:program=Join-Path $env:ARTIFACTS_LAB_TEST_ROOT 'Programs\Artifacts Lab'
  $script:runtime=Join-Path $program ("Versions\"+$build.build)
  $script:exe=Join-Path $runtime 'Artifacts Lab.exe'
  $script:startDir=Join-Path $env:ARTIFACTS_LAB_TEST_ROOT 'Start Menu\Artifacts Lab'
}
function Get-Desktop([string]$Profile) {
  $title="Artifacts Lab · $Profile"
  $deadline=(Get-Date).AddSeconds(40)
  do {
    Show-LabShortcut $exe $title
    $found=@(Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -and $_.MainWindowTitle -eq $title })
    if ($found.Count -eq 1) {
      $client=$found[0]
      $null=Get-LabElement $client 'Library'
      if ((Get-Content -LiteralPath "$env:ARTIFACTS_LAB_TEST_ROOT\Profiles\$Profile\host-version.txt" -Raw).Trim() -ne $build.version) {throw 'Wrong profile version'}
      if ($client.MainModule.FileVersionInfo.ProductName -ne 'Artifacts Lab') {throw 'Generic desktop identity'}
      return $client
    }
    Start-Sleep -Milliseconds 200
  } while((Get-Date) -lt $deadline)
  throw "No $title Library window"
}
function Invoke-Package([string[]]$Arguments,[string]$Cache='main',[string]$Failure='') {
  $env:npm_config_cache=Join-Path $state "cache $Cache"
  $dir=Join-Path $state "empty $([guid]::NewGuid().ToString('N'))"
  New-Item -ItemType Directory -Path $dir | Out-Null
  $time=[Diagnostics.Stopwatch]::StartNew()
  Push-Location $dir
  try {
    $out=& $npx @Arguments 2>&1
    $exitCode=$LASTEXITCODE
    if((Get-ChildItem -Force).Count){throw 'Working directory changed'}
    $script:timing=$time.ElapsedMilliseconds
    $script:terminal=($out -join ' ')
    if($Failure){
      if(!$exitCode -or $terminal -notmatch $Failure){throw "Expected $Failure from npx, got $exitCode. $terminal"}
      Write-Check "Rejected npx $Arguments ($Failure)"
    } else {
      if($exitCode){throw "npx $Arguments exited $exitCode. $terminal"}
      Write-Check "npx $Arguments ($Cache cache, $timing ms). $terminal"
    }
  } finally {Pop-Location}
}
function Assert-Channel($Client,[string]$Profile,[string]$Channel='npm') {
  Invoke-LabControl $Client 'Settings'
  if ($Channel -eq 'npm'){
    $box = Get-LabElement $Client 'Update with npm'
    $value=$box.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
    if($value -cne "npx artifacts-lab@latest --profile $($Profile.ToLowerInvariant())"){throw "Wrong update command $value"}
  } else {
    $null=Get-LabElement $Client 'Check for updates'
  }
  $null=Get-LabElement $Client "Quit $Profile"
  Invoke-LabControl $Client 'Library'
  Write-Check "$Profile $($build.version) $Channel channel · PID $($Client.Id)"
}
function Assert-Link([string]$Profile,[string]$AppId) {
  $link=if($AppId){"$startDir\$Profile\Daybreak.lnk"}else{"$startDir\Artifacts Lab · $Profile (npm).lnk"}
  if(!(Test-Path -LiteralPath $link)){throw "Missing $link"}
  $details=$wsh.CreateShortcut($link)
  $argsExpected="--lab-profile=$Profile" + $(if($AppId){" --lab-app=$AppId"}) + ' --lab-source=npm'
  if ($details.TargetPath -ne $exe -or $details.Arguments -cne $argsExpected -or $details.WorkingDirectory -ne $runtime -or $details.IconLocation -match '_npx|electron.exe') {
    throw "Invalid $Profile link. $($details.Arguments) $($details.TargetPath)"
  }
  return $link
}
function Stop-TestDesktops {
  $base=$env:ARTIFACTS_LAB_TEST_ROOT
  if (!(Get-LabTestPath $base)) {throw 'Unrecognized test root'}
  foreach ($client in @(Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith("$base\Programs\Artifacts Lab\Versions\") -and $_.MainWindowTitle -match '^Artifacts Lab · (Work|Personal)$' })){
    $profile=$client.MainWindowTitle.Split(' ')[-1]
    try{Stop-LabTest $client $profile}catch{Write-Warning 'Close the isolated test desktop before removing the test folder.'}
  }
}
