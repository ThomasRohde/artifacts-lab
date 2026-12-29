param(
  [Parameter(Mandatory)][string]$Candidate,
  [Parameter(Mandatory)][string]$Baseline,
  [Parameter(Mandatory)][string]$Fixtures,
  [switch]$HostedIsolation
)
$ErrorActionPreference='Stop'
$Candidate=(Resolve-Path -LiteralPath $Candidate).Path
$Baseline=(Resolve-Path -LiteralPath $Baseline).Path
$Fixtures=(Resolve-Path -LiteralPath $Fixtures).Path
$a=Get-Content -LiteralPath "$Baseline\receipt.json" -Raw | ConvertFrom-Json
$b=Get-Content -LiteralPath "$Candidate\receipt.json" -Raw | ConvertFrom-Json
if ([version]$b.version -le [version]$a.version) {throw 'Expected two ordered builds'}
. "$PSScriptRoot\helpers.ps1"
. "$PSScriptRoot\isolation.ps1"
$network='local (no network isolation claim)'
$timer=[ordered]@{}
$synthetic=Get-Content -LiteralPath "$Fixtures\Work.json" -Raw | ConvertFrom-Json
function Invoke-Data([string]$Command,[string]$Profile){
  $result=& $node "$PSScriptRoot\profile.mjs" $Command $Profile $Fixtures
  if ($LASTEXITCODE){throw "Profile data check failed for $Profile"}
  Write-Check "$Command $result"
}
function Assert-SavedApp($Client,[string]$Profile) {
  # Check the app content in the Library process before any resize or focus workaround.
  $title=if ($Profile -eq 'Work') {'Daybreak · Work'} else {'Daybreak'}
  $owner=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$Client.Id)
  $record=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,"Reuse $Profile roast")
  Invoke-LabControl $Client 'Daybreak'
  $deadline=(Get-Date).AddSeconds(15)
  do {
    $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$owner)
    foreach($window in $windows) {
      if($window.Current.Name -cne $title){continue}
      $saved=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$record)
      if(!$saved -or $window.Current.IsOffscreen){continue}
      $window.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
      if((Get-Desktop $Profile).Id -ne $Client.Id){throw 'Library host changed after opening the app'}
      Write-Check "$Profile Library rendered its saved Daybreak record without resizing."
      return
    }
    Start-Sleep -Milliseconds 250
  } while((Get-Date) -lt $deadline)
  throw "Missing $Profile app content after Library launch"
}
function New-AppLink($Client) {
  Invoke-LabControl $Client 'Manage Daybreak'
  Invoke-LabControl $Client 'App settings'
  $el=Get-LabElement $Client 'Desktop shortcut'
  $el.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle()
  Start-Sleep -Milliseconds 700
  Invoke-LabControl $Client 'Close'
  $null=Assert-Link Work $synthetic.id
}
function Open-Shortcut([string]$Link) {
  Start-Process -FilePath $Link -WindowStyle Hidden
}
function Assert-Identity([string]$Link,[string]$Profile){
  $folder=(New-Object -ComObject Shell.Application).NameSpace((Split-Path $Link -Parent))
  $id=$folder.ParseName((Split-Path $Link -Leaf)).ExtendedProperty('System.AppUserModel.ID')
  if($id -cnotmatch "^ArtifactsLab\.Sandbox\.[a-f0-9]{16}\.$Profile$"){throw "Wrong taskbar identity: $id"}
  Write-Check "$Profile shortcut identity $id"
}
function Assert-RuntimeUnchanged {
  $snapshot=Get-Item -LiteralPath $exe
  if($snapshot.CreationTimeUtc -ne $stamp -or $snapshot.LastWriteTimeUtc -ne $modified -or $terminal -like '*Preparing Artifacts Lab*'){throw 'Runtime unexpectedly re-extracted'}
}
function Test-Integrity {
  $cache=Join-Path $state 'cache main\_npx'
  $bin=@(Get-ChildItem -LiteralPath $cache -Directory | ForEach-Object {Join-Path $_.FullName 'node_modules\artifacts-lab'} | Where-Object {Test-Path -LiteralPath $_})
  if ($bin.Count -ne 1) {throw 'Expected exactly one npx install in the first cache'}
  $dir=Join-Path (Split-Path $bin[0] -Parent) '@trohde/artifacts-lab-win32-x64'
  $launcher=Join-Path $bin[0] 'launcher.cjs'
  function Assert-Fail([string]$Pattern) {
    $out=& $node $launcher --profile work 2>&1
    if(!$LASTEXITCODE -or ($out -join ' ') -notmatch $Pattern){throw "Unsafe runtime acceptance: $out"}
    Write-Check "Correctly refused $Pattern"
  }
  $signature=Join-Path $dir 'runtime.sig'
  $original=[IO.File]::ReadAllBytes($signature)
  try {
    [IO.File]::WriteAllBytes($signature,[byte[]]::new($original.Length))
    Assert-Fail 'verification failed'
  } finally { [IO.File]::WriteAllBytes($signature,$original) }
  $meta=Join-Path $dir 'package.json'
  $original=[IO.File]::ReadAllBytes($meta)
  try {
    [IO.File]::WriteAllText($meta,[Text.Encoding]::UTF8.GetString($original).Replace($b.version,'99.0.0'))
    Assert-Fail 'Mismatched launcher'
  } finally { [IO.File]::WriteAllBytes($meta,$original) }
  $broken=Get-LabTestPath (Join-Path ([IO.Path]::GetTempPath()) "ArtifactsLab-test-incomplete-$([guid]::NewGuid().ToString('N'))")
  New-Item -ItemType Directory -Path $broken | Out-Null
  $broken | Add-Content -LiteralPath "$reports\roots.txt"
  $env:ARTIFACTS_LAB_TEST_ROOT=$broken
  try {
    $payload=Join-Path $dir 'setup.exe'
    $file=[IO.File]::Open($payload,'Open','ReadWrite','None')
    $first=$file.ReadByte()
    $file.Position=0
    $file.WriteByte($first -bxor 1)
    $file.Dispose()
    try {
      Assert-Fail 'verification failed'
      if(Test-Path "$broken\Programs"){throw 'Bad installer executed'}
    } finally {
      $file=[IO.File]::Open($payload,'Open','ReadWrite','None')
      $file.WriteByte($first)
      $file.Dispose()
    }
    $partial=Join-Path $broken "Programs\Artifacts Lab\Versions\$($build.build)"
    New-Item -ItemType Directory -Path $partial -Force | Out-Null
    New-Item -ItemType File -Path "$partial\Artifacts Lab.exe" | Out-Null
    Assert-Fail 'Incomplete or unexpected build'
    if(Test-Path "$broken\Profiles"){throw 'Broken runtime created a profile'}
  } finally { $env:ARTIFACTS_LAB_TEST_ROOT=$state }
  $extra=Join-Path $runtime 'unexpected.fixture'
  try {
    New-Item -ItemType File -Path $extra | Out-Null
    Assert-Fail 'Incomplete or unexpected build'
  } finally { if(Test-Path -LiteralPath $extra){Remove-Item -LiteralPath $extra} }
  Assert-RuntimeUnchanged
}
function Test-Installers {
  $setup=@(Get-ChildItem -LiteralPath "$state\cache main\_npx" -Recurse -File -Filter setup.exe)
  if($setup.Count -ne 1 -or (Get-FileHash -LiteralPath $setup[0].FullName).Hash -ne $b.sha256){throw 'Missing verified installer'}
  $isolated=Get-LabTestPath (Join-Path ([IO.Path]::GetTempPath()) "ArtifactsLab-test-setup-$([guid]::NewGuid().ToString('N'))")
  $isolated | Add-Content -LiteralPath "$reports\roots.txt"
  New-Item -ItemType Directory -Path $isolated | Out-Null
  try {
    foreach ($test in $state,$isolated){
      $env:ARTIFACTS_LAB_TEST_ROOT=$test
      Set-LabBuild $b
      $setupOnly=($test -eq $isolated)
      $install=Start-Process -FilePath $setup[0].FullName -ArgumentList '/S' -WorkingDirectory $test -WindowStyle Hidden -PassThru
      if(!$install.WaitForExit(240000) -or $install.ExitCode){throw 'Isolated installer failed'}
      $registered=Join-Path $startDir 'Artifacts Lab.lnk'
      $before=(Get-FileHash -LiteralPath $registered).Hash
      Open-Shortcut $registered
      $personal=Get-Desktop Personal
      Assert-Channel $personal Personal 'GitHub'
      Stop-LabTest $personal
      if($setupOnly){Invoke-Data seed Personal}
      Invoke-Package @('artifacts-lab','--profile=personal')
      if($terminal -like '*Preparing Artifacts Lab*'){throw 'Re-extracted installer build'}
      $personal=Get-Desktop Personal
      Assert-Channel $personal Personal
      Assert-SavedApp $personal Personal
      Stop-LabTest $personal
      Invoke-Data check Personal
      Invoke-Package @('artifacts-lab','--profile=work')
      $work=Get-Desktop Work
      Assert-Channel $work Work
      Stop-LabTest $work Work
      if ((Get-FileHash -LiteralPath $registered).Hash -cne $before){throw 'npm took over installer registration'}
      Open-Shortcut $registered
      $personal=Get-Desktop Personal
      Assert-Channel $personal Personal 'GitHub'
      $null=Get-LabElement $personal 'Daybreak'
      Stop-LabTest $personal
      Invoke-Data check Personal
      Write-Check "Setup and npm share verified files, identity and data, with separate update channels (installer first = $setupOnly)."
    }
  } finally {Stop-TestDesktops; $env:ARTIFACTS_LAB_TEST_ROOT=$state; Set-LabBuild $b}
}
function Test-Upgrades {
  $isolated=Get-LabTestPath (Join-Path ([IO.Path]::GetTempPath()) "ArtifactsLab-test-upgrade-$([guid]::NewGuid().ToString('N'))")
  $isolated | Add-Content -LiteralPath "$reports\roots.txt"
  New-Item -ItemType Directory -Path $isolated | Out-Null
  $env:ARTIFACTS_LAB_TEST_ROOT=$isolated
  Set-RegistryMode 'baseline'
  Set-LabBuild $a
  try {
    # Two distinct empty caches race for the same previously absent runtime.
    $clients=foreach ($profile in 'Work','Personal') {
      $env:npm_config_cache="$state\concurrent $profile"
      $where=New-Item -ItemType Directory -Path "$state\empty-$profile"
      Start-Process -FilePath $npx -ArgumentList 'artifacts-lab','--profile',$profile.ToLowerInvariant() -WindowStyle Hidden -WorkingDirectory $where.FullName -PassThru -RedirectStandardOutput "$state\$profile.out" -RedirectStandardError "$state\$profile.err"
    }
    foreach ($client in $clients) {
      if(!$client.WaitForExit(260000) -or $client.ExitCode){throw "Concurrent launch failed: $(Get-Content $state\*.err)"}
    }
    if(@(Get-ChildItem -LiteralPath "$program\Versions" -Directory).Count -ne 1){throw 'Concurrent extraction left partial files'}
    # The two new windows share default bounds. Activate each profile before
    # asking UI Automation for the content of a completely occluded window.
    Open-Shortcut (Assert-Link Work)
    $work=Get-Desktop Work
    Stop-LabTest $work Work
    Open-Shortcut (Assert-Link Personal)
    $personal=Get-Desktop Personal
    if($work.Id -eq $personal.Id){throw 'Profiles share a host'}
    Stop-LabTest $personal
    Invoke-Data seed Work
    Invoke-Data seed Personal
    Invoke-Package @('artifacts-lab','--profile','work') 'baseline'
    $work=Get-Desktop Work
    New-AppLink $work
    Assert-Channel $work Work
    Invoke-Package @('artifacts-lab','--profile','personal') 'baseline'
    $personal=Get-Desktop Personal
    Assert-Channel $personal Personal
    # Close to the tray and target each running host separately.
    foreach($item in @($work,$personal)){
      $item.Refresh()
      if(!$item.CloseMainWindow()){throw 'Could not hide test window'}
    }
    Start-Sleep -Milliseconds 700
    Invoke-Package @('artifacts-lab','--profile=work') 'baseline'
    if((Get-Desktop Work).Id -ne $work.Id -or $personal.HasExited){throw 'Wrong Work tray host'}
    Invoke-Package @('artifacts-lab') 'baseline'
    if((Get-Desktop Personal).Id -ne $personal.Id){throw 'Wrong Personal tray host'}
    Stop-LabTest $personal
    Invoke-Data check Personal
    Set-RegistryMode 'latest'
    Invoke-Package @('artifacts-lab@latest','--profile','work') 'baseline' 'Quit Work from the tray'
    if($work.HasExited){throw 'The running program was replaced'}
    Open-Shortcut (Assert-Link Work)
    $work=Get-Desktop Work
    Stop-LabTest $work Work
    Invoke-Data check Work
    Set-LabBuild $b
    Invoke-Package @('artifacts-lab@latest','--profile','work') 'baseline'
    $work=Get-Desktop Work
    Assert-Channel $work Work
    $null=Assert-Link Work
    $app=Assert-Link Work $synthetic.id
    Assert-SavedApp $work Work
    Stop-LabTest $work Work
    Invoke-Data check Work
    if((Get-Content "$isolated\Profiles\Personal\host-version.txt" -Raw).Trim() -ne $a.version){throw 'Work upgrade changed Personal'}
    Invoke-Package @("artifacts-lab@$($a.version)",'--profile=work') 'baseline' 'requires Artifacts Lab'
    Open-Shortcut $app
    $title='Daybreak · Work'
    $deadline=(Get-Date).AddSeconds(30)
    do{
      Show-LabShortcut $exe $title
      $opened=Get-Process 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -and $_.MainWindowTitle -eq $title } | Select-Object -First 1
      if($opened){break}
      Start-Sleep -Milliseconds 250
    }while((Get-Date) -lt $deadline)
    if(!$opened){throw 'Upgraded application shortcut did not open'}
    $null=Get-LabElement $opened 'Reuse Work roast'
    $null=$opened.CloseMainWindow()
    Start-Sleep -Milliseconds 500
    Open-Shortcut (Assert-Link Work)
    $work=Get-Desktop Work
    Stop-LabTest $work Work
    Invoke-Data check Work
    Write-Check "Verified upgrade $($a.version) -> $($b.version), data, permissions, background policy, profiles and installed app shortcut."
  } finally {Stop-TestDesktops; $env:ARTIFACTS_LAB_TEST_ROOT=$state; Set-LabBuild $b; Set-RegistryMode 'latest'}
}

try {
  Start-Registry @($Baseline,$Candidate)
  Set-LabBuild $b
  if ($HostedIsolation) {
    Start-BlockedNetwork
    $network='GitHub-hosted disposable Windows VM, external egress blocked'
  }
  Write-Check "$network · Windows $([Environment]::OSVersion.Version) · $(& $node --version) · npm $(& $npm --version)"
  Write-Check "Upgrade baseline $($a.version): $($a.launcher.integrity) $($a.payload.integrity)"
  Write-Check "archived pair: $($b.launcher.integrity) $($b.payload.integrity)"
  if ((Test-Path $program) -or (Test-Path "$state\Profiles") -or (Test-Path "$state\cache main")){throw 'Dirty initial environment'}
  Invoke-Package @('artifacts-lab','--profile','work')
  $timer.first=$timing
  if($terminal -notmatch 'Preparing Artifacts Lab' -or $terminal -notmatch 'Starting Work profile'){throw 'Expected first use'}
  $work=Get-Desktop Work
  $stamp=(Get-Item -LiteralPath $exe).CreationTimeUtc
  $modified=(Get-Item -LiteralPath $exe).LastWriteTimeUtc
  $files=@(Get-ChildItem -LiteralPath $runtime -Recurse -File)
  $timer.runtimeBytes=($files | Measure-Object -Property Length -Sum).Sum
  $timer.runtimeFiles=$files.Count
  $timer.launcherBytes=$b.launcher.bytes
  $timer.payloadBytes=$b.payload.bytes
  Assert-Channel $work Work
  $workLink=Assert-Link Work
  Assert-Identity $workLink Work
  Invoke-LabControl $work 'Connections'
  $null=Get-LabElement $work 'GitHub Copilot'
  Invoke-LabControl $work 'Library'
  $null=Get-LabElement $work 'Build your first app'
  # Cover the full delayed update window and idle provider discovery.
  Start-Sleep -Seconds 16
  if((Test-Path "$state\Profiles\Personal") -or (Test-Path "$program\Uninstall.exe")){throw 'Work launch initialized Personal or registered Setup'}
  Stop-LabTest $work Work
  Write-Check 'Direct Work window with no Personal library, credentials or registered installation.'
  $canary=New-Item -ItemType Directory -Path "$state\Profiles\Personal"
  Set-Content -LiteralPath "$canary\host-version.txt" -Value '99.0.0' -NoNewline
  Watch-PersonalFolder $canary.FullName
  Invoke-Package @('artifacts-lab','--profile=work')
  $timer.relaunch=$timing
  Assert-RuntimeUnchanged
  $work=Get-Desktop Work
  Stop-LabTest $work Work
  Confirm-WorkOnly
  if(Test-Path "$canary\library.sqlite"){throw 'Work opened a Personal database'}
  Remove-Item -LiteralPath "$canary\host-version.txt"
  Invoke-Data seed Work
  Invoke-Package @('artifacts-lab','--profile','personal')
  $personal=Get-Desktop Personal
  Assert-Channel $personal Personal
  Assert-Identity (Assert-Link Personal) Personal
  Stop-LabTest $personal
  Invoke-Data seed Personal
  Invoke-Package @('artifacts-lab')
  $personal=Get-Desktop Personal
  $null=Get-LabElement $personal 'Daybreak'
  Start-Sleep -Seconds 2
  Stop-LabTest $personal
  Invoke-Data check Personal
  Invoke-Package @("artifacts-lab@$($b.version)",'--profile','work') 'fresh'
  $timer.fresh=$timing
  Assert-RuntimeUnchanged
  $work=Get-Desktop Work
  $null=Get-LabElement $work 'Daybreak'
  Stop-LabTest $work Work
  Invoke-Data check Work
  $requests=@(Get-Content "$state\registry.jsonl" | ConvertFrom-Json)
  $payloadCount=@($requests | Where-Object bytes -eq $b.payload.bytes).Count
  if ($payloadCount -ne 2){throw "Expected exactly two payload transfers from two empty caches, saw $payloadCount"}
  Write-Check 'Fresh cache fetched both archives again. Runtime timestamps unchanged.'
  Test-Integrity
  foreach ($case in @(
    @{mode='unauthorized';error='E401|401 Unauthorized'},
    @{mode='blocked';error='E403|403 Forbidden'},
    @{mode='missing';error='E404|404 Not Found'},
    @{mode='integrity';error='EINTEGRITY|integrity checksum failed'}
  )){
    Set-RegistryMode $case.mode
    Invoke-Package @('artifacts-lab','--profile','work') $case.mode $case.error
  }
  Set-RegistryMode 'latest'
  Invoke-Package @('artifacts-lab@99.99.99','--profile','work') 'absent' 'ETARGET|No matching version'
  Invoke-Package @('artifacts-lab','--profile=invalid') 'main' 'Choose one profile'
  Test-Upgrades
  Test-Installers
  Set-RegistryMode 'no-store'
  Invoke-Package @('artifacts-lab','--profile=work') 'nocache'
  $work=Get-Desktop Work
  Stop-LabTest $work Work
  Stop-Registry
  Write-Check 'Mirror stopped. No registry reachable.'
  Invoke-Package @('artifacts-lab','--profile','work') 'disconnected' 'ECONNREFUSED|ETIMEDOUT'
  Invoke-Package @('--offline','artifacts-lab','--profile','work') 'nocache' 'ENOTCACHED'
  Invoke-Package @('--offline','artifacts-lab','--profile','work')
  $timer.offline=$timing
  Assert-RuntimeUnchanged
  $work=Get-Desktop Work
  Stop-LabTest $work Work
  # Even a machine with no npm on PATH can use the installed Start link.
  $oldPath=$env:Path
  try {
    $env:Path="$env:SystemRoot\System32;$env:SystemRoot"
    Open-Shortcut $workLink
    $work=Get-Desktop Work
    Assert-Channel $work Work
    Stop-LabTest $work Work
  } finally {$env:Path=$oldPath}
  Invoke-Data check Work
  if ($HostedIsolation) {
    $networkChecked=$true
    Complete-NetworkAudit
  }
  $timer | ConvertTo-Json | Set-Content -LiteralPath "$reports\measurements.json"
  Write-Check "PASS $network · $($timer | ConvertTo-Json -Compress)"
} catch {
  # Keep the independent network trace even if an earlier assertion fails.
  $failure=$_
  if ($HostedIsolation -and $script:auditStart -and !$networkChecked) {
    try { Complete-NetworkAudit } catch { Write-Warning "Also failed network audit: $($_.Exception.Message)" }
  }
  throw $failure
} finally {
  try {
    Stop-Registry
    Stop-TestDesktops
  } finally {
    if($HostedIsolation){Restore-RunnerNetwork}
    if(Test-Path -LiteralPath "$state\registry.jsonl"){Copy-Item -LiteralPath "$state\registry.jsonl" -Destination $reports}
    if ($HostedIsolation -and $env:RUNNER_TEMP) {
      Copy-Item -LiteralPath $reports -Destination "$env:RUNNER_TEMP\lab-network-evidence" -Recurse
    }
  }
}
