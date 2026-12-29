param([string]$NpmCandidate,[switch]$Registry,[string]$Cirro,[string]$Resume,[switch]$VerifyOnly,[ValidateRange(1,12)][int]$ColdStarts=3)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\.local","$PSScriptRoot\..\evidence" | Out-Null
$repo=Split-Path $PSScriptRoot -Parent
$build=Get-Content "$repo\out\build.json" -Raw | ConvertFrom-Json
$tgz=Join-Path $repo "release\$($build.version)\artifacts-lab-$($build.version).tgz"
$setup=(Resolve-Path "$repo\release\$($build.version)\Artifacts-Lab-$($build.version)-Setup-x64.exe").Path
if ($Registry -and !$NpmCandidate) {throw 'Provide a tested package candidate for registry comparison'}
$transport='offline'
if ($NpmCandidate) {
 if ($NpmCandidate -cnotmatch '^candidate-[a-zA-Z0-9_-]+$') {throw 'Expected a package:npm candidate folder name'}
 $candidate=Join-Path $repo "release\$($build.version)\npm\$NpmCandidate"
 $tgz=(Resolve-Path -LiteralPath (Join-Path $candidate "artifacts-lab-$($build.version).tgz")).Path
 $receipt=Get-Content -LiteralPath (Join-Path $candidate 'receipt.json') -Raw | ConvertFrom-Json
 $integrity='sha512-'+[Convert]::ToBase64String([Security.Cryptography.SHA512]::HashData([IO.File]::ReadAllBytes($tgz)))
 if ($receipt.launcher.integrity -cne $integrity -or $receipt.build -cne $build.build -or $receipt.sha256 -ne (Get-FileHash -LiteralPath $setup).Hash) {throw 'Candidate receipt mismatch'}
 $win=(Resolve-Path -LiteralPath (Join-Path $candidate "trohde-artifacts-lab-win32-x64-$($build.version).tgz")).Path
 $winDigest='sha512-'+[Convert]::ToBase64String([Convert]::FromHexString((Get-FileHash -LiteralPath $win -Algorithm SHA512).Hash))
 if ($receipt.payload.integrity -cne $winDigest){throw 'Windows package receipt mismatch'}
 $transport=if ($Registry){'registry'}else{'candidate'}
}
if ($Resume) {$root=Get-LabTestPath $Resume} else {
 $root=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-switch-$([guid]::NewGuid().ToString('N'))")
 New-Item $root -ItemType Directory | Out-Null
 $root | Add-Content -LiteralPath "$repo\.local\packaging.paths"
}
$env:ARTIFACTS_LAB_TEST_ROOT=$root
$program=Join-Path $root 'Programs\Artifacts Lab'
$exe=Join-Path $program "Versions\$($build.build)\Artifacts Lab.exe"
$env:npm_config_cache=Join-Path $root 'tool-cache'
$results=[ordered]@{transport=$transport;build=$build.build;windows=[Environment]::OSVersion.Version.ToString();node=(& node --version);npm=(& npm.cmd --version);events=@()}
$env:npm_config_userconfig=Join-Path $root 'blank.npmrc'
$env:npm_config_update_notifier='false'
New-Item $env:npm_config_userconfig -ItemType File -Force | Out-Null
if($Registry) {
 $published=& npm.cmd view artifacts-lab@latest dist.integrity --registry=https://registry.npmjs.org/ --prefer-online
 if($LASTEXITCODE -ne 0 -or $published -cne $integrity){throw 'Registry latest differs from the tested candidate'}
 $current=& npm.cmd view "@trohde/artifacts-lab-win32-x64@$($build.version)" dist.integrity --registry=https://registry.npmjs.org/ --prefer-online
 if($LASTEXITCODE -ne 0 -or $current -cne $winDigest){throw 'Windows dependency differs from the tested candidate'}
}
function Add-Proof([string]$Event){
 Write-Host $Event
 $results.events+=$Event
 $results | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$repo\evidence\package-switch-$($build.version)-$transport.json" -Encoding utf8
}
function Get-TestHost([string]$Profile='Personal'){
 $deadline=(Get-Date).AddSeconds(35)
 do{
 Show-LabShortcut $exe "Artifacts Lab · $Profile"
 $found=@(Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -and $_.MainWindowTitle -eq "Artifacts Lab · $Profile" })
 if ($found.Count -eq 1){ $w=$found[0];$null=Get-LabElement $w 'Library';return $w }
 Start-Sleep -Milliseconds 250
 }while((Get-Date) -lt $deadline)
 throw 'No verified Lab Library window found for this test build'
}
function Confirm-Work([System.Diagnostics.Process]$Client,[switch]$Initialize){
 Invoke-LabControl $Client 'Settings'
 Invoke-LabControl $Client 'Switch profile'
 Invoke-LabControl $Client 'Open Work profile'
 $work=Get-TestHost 'Work'
 if($work.Id -eq $Client.Id){throw 'Expected dedicated Work instance'}
 $null=Get-LabElement $work 'Build your first app'
 Invoke-LabControl $work 'Settings'
 $dark=Get-LabElement $work 'Dark'
 $toggle=$dark.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
 if($Initialize -and $toggle.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On){$toggle.Toggle()}
 Start-Sleep -Milliseconds 500
 if($toggle.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On){throw 'Work appearance did not survive the change in launch path'}
 Invoke-LabControl $work 'Quit Work'
 if(!$work.WaitForExit(15000)){throw 'Work did not quit'}
 Add-Proof 'Separate Work process showed an empty library and persisted its own dark theme, independent of Personal.'
}
function Start-FromNpm([string]$Label,[string]$ExpectedFailure){
 $cache=Join-Path $root "cache $Label"
 $dir=Join-Path $root "clean $Label"
 New-Item -ItemType Directory -Path $cache,$dir | Out-Null
 Push-Location $dir
 try{
 if ($Registry) {
  $env:npm_config_registry='https://registry.npmjs.org/'
  $env:npm_config_cache=$cache
  $env:npm_config_yes='true'
  $env:npm_config_ignore_scripts='true'
  $output=& npx.cmd artifacts-lab 2>&1
 } elseif($NpmCandidate) {
  $output=& npx.cmd --yes --offline --ignore-scripts --cache "$cache" "--package=$win" "--package=$tgz" artifacts-lab 2>&1
 } else {
  $output=& npx.cmd --yes --offline --ignore-scripts --cache "$cache" "--package=$tgz" artifacts-lab 2>&1
 }
 if($ExpectedFailure){
  if(!$LASTEXITCODE -or ($output -join ' ') -notmatch $ExpectedFailure){throw "Unexpected npm status $LASTEXITCODE. $output"}
  if((Get-ChildItem -Force).Count){throw 'npx modified the launch directory'}
  return
 }
 $output | ForEach-Object { Write-Host $_ }
 if($LASTEXITCODE -ne 0){throw "npx failed with code $LASTEXITCODE"}
 if($NpmCandidate){
  $bins=@(Get-ChildItem -LiteralPath (Join-Path $cache '_npx') -Directory | ForEach-Object {Join-Path $_.FullName 'node_modules\artifacts-lab'} | Where-Object {Test-Path -LiteralPath $_})
  if($bins.Count -ne 1){throw 'Expected an isolated npx package'}
  $meta=Get-Content -LiteralPath (Join-Path $bins[0] 'package.json') -Raw|ConvertFrom-Json
  if($meta.version -ne $build.version -or $meta.private -or $meta.scripts -or $meta.dependencies.'@trohde/artifacts-lab-win32-x64' -cne $build.version){throw 'Wrong launcher'}
  if($Label -eq 'a' -and ($output -join ' ') -notmatch 'Preparing Artifacts Lab'){throw 'Expected first-use extraction'}
  if($Label -ne 'a' -and ($output -join ' ') -match 'Preparing Artifacts Lab'){throw 'Expected reuse of verified files'}
 }
 if((Get-ChildItem -Force).Count){throw 'npx modified the launch directory'}
 }finally{Pop-Location}
 return Get-TestHost
}
function Get-SharedApp([System.Diagnostics.Process]$Client,[string]$Label){
 $library=[System.Windows.Automation.AutomationElement]::FromHandle($Client.MainWindowHandle)
 Invoke-LabControl $Client 'Daybreak'
 $deadline=(Get-Date).AddSeconds(15)
 $proof=$null
 $clientCondition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$Client.Id)
 $nameCondition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'Reuse Continuity roast')
 do{
 $top=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$clientCondition)
 foreach($element in $top){
 if($element.Current.Name -ne 'Daybreak'){continue}
 $proof=$element.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$nameCondition)
 if($proof){break}
 }
 if($proof){break}
 Start-Sleep -Milliseconds 300
 }while((Get-Date) -lt $deadline)
 if(!$proof){throw 'The installed app did not show its saved brew in Windows'}
 if($Cirro) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo ".local\$Label.png") -WindowId $element.Current.NativeWindowHandle -Title 'Daybreak' | Out-Host }
 Add-Proof "$Label rendered Daybreak and the same saved brew."
 $element.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
 Start-Sleep -Milliseconds 400
 $Client.Refresh()
 if($Client.MainWindowHandle -ne $library.Current.NativeWindowHandle){throw 'Library window was unexpectedly replaced'}
}
function Confirm-Continuity{
 & node --import tsx tests/seed.ts verify
 if($LASTEXITCODE -ne 0){throw 'State check failed'}
}
if(!$Resume){
 if(Test-Path $program){throw 'Expected no prior installation in the test profile'}
 $w=Start-FromNpm 'a'
 Add-Proof "First $transport npx launch from an empty directory, empty cache and blank profile. Accessible Library window."
 if(Test-Path "$program\Uninstall.exe"){throw 'Launcher registered an installer'}
 Confirm-Work $w -Initialize
 $again=Start-FromNpm 'b'
 if($again.Id -ne $w.Id){throw 'Second launch did not reuse the active host'}
 Add-Proof 'Second npx launch with a new cache focused the same process.'
 Invoke-LabControl $again 'Library'
 Start-Sleep -Milliseconds 600
 if($Cirro) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo .local\npx-first.png) -WindowId $w.MainWindowHandle.ToInt64() }
 Stop-LabTest $w
 & node --import tsx tests/seed.ts create
 if($LASTEXITCODE -ne 0){throw 'Could not load generated example'}
 Add-Proof 'Loaded a Studio-generated Daybreak export, test brew and preference into the closed test registry.'
}
if(!$VerifyOnly){
 $w=Start-FromNpm ('c'+[guid]::NewGuid().ToString('N').Substring(0,6))
 Get-SharedApp $w 'npx-before-setup'
 Invoke-LabControl $w 'Manage Daybreak'
 Invoke-LabControl $w 'Edit in Studio'
 Invoke-LabControl $w 'Edit source'
 $null=Get-LabElement $w 'Source code'
 Invoke-LabControl $w 'Build draft'
 $null=Get-LabElement $w 'Build and preview checks passed.'
 Add-Proof 'Packaged compiler and sandboxed preview rebuilt Daybreak through Studio.'
 Invoke-LabControl $w 'Library'
 Invoke-LabControl $w 'Manage Daybreak'
 Invoke-LabControl $w 'App settings'
 $shortcut=Get-LabElement $w 'Desktop shortcut'
 $toggle=$shortcut.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
 if($toggle.Current.ToggleState -eq [System.Windows.Automation.ToggleState]::Off){$toggle.Toggle()}
 $appLink=Join-Path $root 'Desktop\Daybreak.lnk'
 $deadline=(Get-Date).AddSeconds(20)
 while(!(Test-Path -LiteralPath $appLink -PathType Leaf)){
   if((Get-Date) -ge $deadline){throw 'Desktop shortcut was not created'}
   Start-Sleep -Milliseconds 200
 }
 # A profile refresh can already have dismissed App settings. Never invoke
 # the native overlay's Close control. Stop-LabTest requires unobstructed Settings.
 $ui=[System.Windows.Automation.AutomationElement]::FromHandle($w.MainWindowHandle)
 $dialog=$ui.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'Desktop shortcut'))
 if($dialog){Invoke-LabControl $w 'Close'}
 $shell=New-Object -ComObject WScript.Shell
 $appShort=$shell.CreateShortcut($appLink)
 if($appShort.TargetPath -ne $exe -or $appShort.Arguments -notmatch '^--lab-profile=Personal --lab-app='){ throw 'App shortcut not bound to version and profile' }
 Add-Proof 'App shortcut points to durable verified runtime and Personal profile outside every npm cache.'
 Stop-LabTest $w
 Confirm-Continuity
 $run=Start-Process -FilePath $setup -ArgumentList '/S' -WorkingDirectory $root -WindowStyle Hidden -PassThru
 if(!$run.WaitForExit(240000) -or $run.ExitCode -ne 0){throw "Installer failed $($run.ExitCode)"}
 Add-Proof 'Per-user setup completed in the isolated root without modifying the real Start menu or registry.'
}
$labLink=Join-Path $root 'Start Menu\Artifacts Lab\Artifacts Lab.lnk'
if(!(Test-Path $labLink)){throw 'Installer shortcut missing'}
$shell=New-Object -ComObject WScript.Shell
if($shell.CreateShortcut($labLink).TargetPath -ne $exe){throw 'Unexpected installed executable'}
Start-Sleep -Milliseconds 750
Start-Process -FilePath $labLink -WindowStyle Hidden
$w=Get-TestHost
Invoke-LabControl $w 'Settings'
$null=Get-LabElement $w 'Check for updates'
Invoke-LabControl $w 'Library'
Get-SharedApp $w 'installer-launch'
Confirm-Work $w
Start-Process -FilePath $labLink -WindowStyle Hidden
$w=Get-TestHost
Stop-LabTest $w
Confirm-Continuity
$appLink=Join-Path $root 'Desktop\Daybreak.lnk'
$desktopShortcut=$shell.CreateShortcut($appLink)
if($desktopShortcut.TargetPath -ne $exe -or $desktopShortcut.Arguments -notmatch '^--lab-profile=Personal --lab-app='){ throw 'Wrong shortcut' }
for($trial=1;$trial -le $ColdStarts;$trial++){
 Start-Process -FilePath $appLink -WindowStyle Hidden
 $delayed=$trial % 2 -eq 0
 if($delayed){
  # Delay from creation of the actual hidden window, independent of process startup time.
  $deadline=(Get-Date).AddSeconds(30)
  do {
   $hidden=Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object {
    $_.Path -eq $exe -and [LabInteractiveFixture]::FindHidden($_.Id,'Daybreak',$false)
   } | Select-Object -First 1
   if($hidden){break}
   Start-Sleep -Milliseconds 100
  }while((Get-Date) -lt $deadline)
  if(!$hidden){throw 'Expected a hidden Daybreak window for the delayed reveal test'}
  $delayMs=if($trial % 4 -eq 0){5000}else{1900}
  Start-Sleep -Milliseconds $delayMs
  if(![LabInteractiveFixture]::FindHidden($hidden.Id,'Daybreak',$false)){throw 'Daybreak became visible before the delayed reveal'}
 }
 $deadline=(Get-Date).AddSeconds(30)
 do {
  Show-LabShortcut $exe 'Daybreak'
  $appHost=Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -and $_.MainWindowTitle -eq 'Daybreak' } | Select-Object -first 1
  if($appHost){break}
  Start-Sleep -Milliseconds 250
 }while((Get-Date) -lt $deadline)
 if(!$appHost){throw 'Could not open independent Daybreak shortcut'}
 if($delayed -and $appHost.Id -ne $hidden.Id){throw 'The hidden process was replaced'}
 $null=Get-LabElement $appHost 'Reuse Continuity roast'
 if($delayed){Add-Proof "Revealed the hidden shortcut window after $delayMs ms. The saved brew rendered without resizing or relaunching."}
 if($Cirro -and $delayed) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo ".local\revealed-$trial.png") -WindowId $appHost.MainWindowHandle.ToInt64() -Title 'Daybreak' | Out-Host }
 Add-Proof 'Started Daybreak directly from its Windows desktop shortcut with no running Lab or Studio window. Saved brew still present.'
 if($Cirro -and $trial -eq 1) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo .local\independent.png) -WindowId $appHost.MainWindowHandle.ToInt64() -Title 'Daybreak' | Out-Host }
 $appHost.CloseMainWindow() | Out-Null
 Start-Sleep -Milliseconds 700
 Start-Process -FilePath $labLink -WindowStyle Hidden
 $again=Get-TestHost
 if($again.Id -ne $appHost.Id){throw 'Tray host was not reused.'}
 Stop-LabTest $again
 Confirm-Continuity
}
Add-Proof 'Tray host reused by installer shortcut. Closed and verified data.'
$w=Start-FromNpm ('d'+[guid]::NewGuid().ToString('N').Substring(0,6))
Invoke-LabControl $w 'Settings'
$null=Get-LabElement $w 'Update with npm'
Invoke-LabControl $w 'Library'
Get-SharedApp $w 'npx-after-setup'
Stop-LabTest $w
Confirm-Continuity
Add-Proof 'Settings, app ID, source hash and stored data survived both directions and process restarts.'
$marker=Join-Path $root 'Profiles\Personal\host-version.txt'
$runtime=Split-Path $exe -Parent
if(!$runtime.StartsWith("$root\Programs\Artifacts Lab\Versions\") -or (Get-Content $marker -Raw) -ne $build.version){throw 'Expected isolated runtime and version'}
$stamp=(Get-FileHash -LiteralPath $exe).Hash
try{
  Set-Content -LiteralPath $marker -Value '99.0.0' -NoNewline
  Start-FromNpm ('future'+[guid]::NewGuid().ToString('N').Substring(0,6)) 'requires Artifacts Lab 99\.0\.0'
}finally{
  Set-Content -LiteralPath $marker -Value $build.version -NoNewline
}
$extra=Join-Path $runtime 'unexpected.fixture'
New-Item -ItemType File -Path $extra | Out-Null
Start-FromNpm ('tampered'+[guid]::NewGuid().ToString('N').Substring(0,6)) 'Incomplete or unexpected build'
if(!(Test-Path -LiteralPath $extra) -or $stamp -ne (Get-FileHash -LiteralPath $exe).Hash){throw 'Unexpected file replacement'}
if(Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $exe -and $_.MainWindowHandle -ne 0}){throw 'Unexpected app launch'}
Confirm-Continuity
Add-Proof 'PASS. A newer profile and then an unexpected payload file each stopped the launcher without overwriting the test application or runtime.'
