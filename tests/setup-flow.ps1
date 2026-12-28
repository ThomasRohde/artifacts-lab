# Windows setup UX tests. Only the test-root launch paths and profiles are changed.
param([string]$Candidate,[string]$Cirro,[string]$Previous)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\.local","$PSScriptRoot\..\evidence" | Out-Null
$repo=Split-Path $PSScriptRoot -Parent
$build=Get-Content "$repo\out\build.json" -Raw | ConvertFrom-Json
$preview=!!$Candidate
if(!$Candidate){$Candidate="$repo\release\$($build.version)\Artifacts-Lab-$($build.version)-Setup-x64.exe"}
$setup=(Resolve-Path -LiteralPath $Candidate).Path
if(!$Previous){$Previous="$repo\release\Artifacts-Lab-1.2.2-Setup.exe"}
function New-SetupFixture {
 $script:fixture=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-setupux-$([guid]::NewGuid().ToString('N'))")
 New-Item $fixture -ItemType Directory | Out-Null
 $env:ARTIFACTS_LAB_TEST_ROOT=$fixture
 $fixture | Add-Content -LiteralPath "$repo\.local\setupux.paths"
 $script:program=Join-Path $fixture 'Programs\Artifacts Lab'
 $script:exe=Join-Path $program "Versions\$($build.build)\Artifacts Lab.exe"
 $script:link=Join-Path $fixture 'Start Menu\Artifacts Lab\Artifacts Lab.lnk'
 $script:uninstall=Join-Path $program 'Uninstall.exe'
 $script:wsh=New-Object -ComObject 'WScript.Shell'
}
New-SetupFixture
$report=[ordered]@{build=$build.build;setup=(Get-FileHash -LiteralPath $setup).Hash;events=@()}
function Confirm-Step([string]$Name){Write-Host $Name;$report.events+=$Name}
function Start-SetupTest([string]$Heading){
 $client=Start-Process -FilePath $setup -PassThru -WindowStyle Hidden
 try{
  $null=Get-LabElement $client $Heading 25
  return $client
 }catch{
  if(!$client.HasExited){$null=$client.CloseMainWindow()}
  throw
 }
}
function Save-SetupProof([System.Diagnostics.Process]$Client,[string]$Name){
 if(!$Cirro){return}
 $folder='.local'
 $Client.Refresh()
 & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo "$folder\setup2-$Name.png") -WindowId $Client.MainWindowHandle.ToInt64() | Out-Null
}
function Test-SilentSetup([string]$Path,[int]$Exit=0,[string]$Flags='/S'){
 $child=Start-Process -FilePath $Path -ArgumentList $Flags -WorkingDirectory $fixture -PassThru -WindowStyle Hidden
 if(!$child.WaitForExit(240000) -or $child.ExitCode -ne $Exit){throw "Unexpected setup status $($child.ExitCode) for $Path"}
}
function Test-Shortcut {
 if($wsh.CreateShortcut($link).TargetPath -ne $exe -or $wsh.CreateShortcut($link).Arguments -ne '--lab-profile=Personal'){throw 'Wrong target or profile'}
}
function Wait-SetupExit([System.Diagnostics.Process]$Client){
 if(!$Client.WaitForExit(10000)){throw "Setup stayed open"}
}
if(!('LabSetupButton' -as [type])){
 Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class LabSetupButton {
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam);
}
"@
}
function Invoke-ConsentButton([System.Diagnostics.Process]$Client,[string]$Label){
 $el=Get-LabElement $Client $Label
 if($Client.Path -ne $exe -or $el.Current.ProcessId -ne $Client.Id -or $Client.MainWindowTitle -ne 'Upgrade Personal to Artifacts Lab 2.0?' -or !$el.Current.NativeWindowHandle){throw 'Wrong test consent window'}
 if(![LabSetupButton]::PostMessage($el.Current.NativeWindowHandle,0xF5,0,0)){throw "Unable to choose $Label"}
}
function Invoke-SetupButton([System.Diagnostics.Process]$Client,[string]$Label){
 $Client.Refresh()
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($Client.MainWindowHandle)
 $deadline=(Get-Date).AddSeconds(6)
 do{
  $btn=$root.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -eq $Label -and $_.Current.IsEnabled -and $_.Current.AutomationId -in @('1','2') } | Select-Object -First 1
  if($btn){break}
  Start-Sleep -Milliseconds 100
 }while((Get-Date) -lt $deadline)
 if(!$btn){throw "No active setup button $Label"}
 if(!$btn.Current.NativeWindowHandle -or $btn.Current.ProcessId -ne $Client.Id){throw 'Wrong test window'}
 # BM_CLICK on this wizard's verified action button.
 if(![LabSetupButton]::PostMessage($btn.Current.NativeWindowHandle,0xF5,0,0)){throw "Unable to click $Label"}
}
try{
 $wizard=Start-SetupTest 'Install Artifacts Lab'
 if(Test-Path -LiteralPath $program){throw 'Fresh setup wrote files before confirmation'}
 Save-SetupProof $wizard 'welcome'
 Invoke-SetupButton $wizard 'Install'
 $null=Get-LabElement $wizard 'Artifacts Lab is ready' 90
 Save-SetupProof $wizard 'ready'
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-Shortcut
 Confirm-Step 'Install and Close on a new profile created the Personal shortcut.'
 $files=@($exe,$link,$uninstall)
 $before=@($files | ForEach-Object {(Get-FileHash -LiteralPath $_).Hash})
 $wizard=Start-SetupTest "You're up to date"
 Save-SetupProof $wizard 'current'
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-SilentSetup $setup
 $after=@($files | ForEach-Object {(Get-FileHash -LiteralPath $_).Hash})
 if(Compare-Object $before $after){throw 'Repeat setup changed existing files'}
 Confirm-Step 'Repeat setup went straight to Open Lab and Close. Silent repeat exited successfully without changing the shortcut, uninstaller or executable.'
 $wizard=Start-SetupTest "You're up to date"
 Invoke-SetupButton $wizard 'Open Lab'
 Wait-SetupExit $wizard
 $deadline=(Get-Date).AddSeconds(30)
 do{
  $app=Get-Process 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $exe -and $_.MainWindowTitle -eq 'Artifacts Lab · Personal'} | Select-Object -First 1
  if(!$app){Start-Sleep -Milliseconds 250}
 }while(!$app -and (Get-Date) -lt $deadline)
 if(!$app){throw 'Open Lab did not launch Personal'}
 $null=Get-LabElement $app 'Library'
 $wizard=Start-SetupTest "You're up to date"
 Invoke-SetupButton $wizard 'Open Lab'
 Wait-SetupExit $wizard
 Start-Sleep -Seconds 2
 $app.Refresh()
 if($app.HasExited -or @(Get-Process 'Artifacts Lab' | Where-Object {$_.Path -eq $exe -and $_.MainWindowTitle -eq 'Artifacts Lab · Personal'}).Count -ne 1){throw 'Did not reuse open Lab'}
 Stop-LabTest $app
 Confirm-Step 'Open Lab launched Personal and a second open reused the running host.'
 $runtime=Split-Path $exe -Parent
 $testFile=Join-Path $runtime 'version'
 if(!$runtime.StartsWith("$fixture\Programs\Artifacts Lab\Versions\") -or !(Test-Path -LiteralPath $testFile)){throw 'Invalid repair fixture'}
 $good=(Get-FileHash -LiteralPath $testFile).Hash
 [IO.File]::AppendAllText($testFile,'Changed for the repair test')
 $bad=(Get-FileHash -LiteralPath $testFile).Hash
 Test-SilentSetup $setup 3
 $wizard=Start-SetupTest 'Repair Artifacts Lab'
 Save-SetupProof $wizard 'repair'
 Invoke-SetupButton $wizard 'Cancel'
 Wait-SetupExit $wizard
 if($bad -ne (Get-FileHash -LiteralPath $testFile).Hash){throw 'Cancelled repair wrote a file'}
 $wizard=Start-SetupTest 'Repair Artifacts Lab'
 Invoke-SetupButton $wizard 'Repair'
 $null=Get-LabElement $wizard 'Artifacts Lab is ready' 120
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-Shortcut
 if($good -ne (Get-FileHash -LiteralPath $testFile).Hash){throw 'Repair did not restore original bytes'}
 $saved=@(Get-ChildItem -LiteralPath "$program\Versions" -Filter '*.before-repair' -Directory)
 if($saved.Count -ne 1 -or $bad -ne (Get-FileHash -LiteralPath (Join-Path $saved[0].FullName 'version')).Hash){throw 'Missing the previous copy'}
 & "$repo\out\VerifyRuntime.exe" "$runtime"
 if($LASTEXITCODE){throw 'Repaired build did not verify'}
 Confirm-Step 'Silent and cancelled repairs kept the damaged bytes. Interactive Repair restored the verified build and retained an untouched recovery copy.'
 $marker=Join-Path $fixture 'Profiles\Personal\host-version.txt'
 Set-Content -LiteralPath $marker -Value '99.0.0' -NoNewline
 $wizard=Start-SetupTest 'Your library needs a newer Lab'
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-SilentSetup $setup 3
 Confirm-Step 'A newer profile marker prevented a downgrade.'
 New-SetupFixture
 Test-SilentSetup $setup 0 '/S /ProvisionOnly'
 if(!(Test-Path -LiteralPath $exe) -or (Test-Path -LiteralPath $link) -or (Test-Path -LiteralPath $uninstall)){throw 'Provision-only registered a shortcut or uninstaller'}
 $stamp=(Get-Item -LiteralPath $exe).LastWriteTimeUtc
 $wizard=Start-SetupTest 'Add Lab to Start'
 Save-SetupProof $wizard 'register'
 Invoke-SetupButton $wizard 'Add to Start'
 $null=Get-LabElement $wizard 'Artifacts Lab is ready' 30
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-Shortcut
 if($stamp -ne (Get-Item -LiteralPath $exe).LastWriteTimeUtc -or !(Test-Path -LiteralPath $uninstall)){throw 'Registration changed the runtime or failed'}
 Confirm-Step 'Add to Start registered a provisioned npm runtime without extracting it again.'
 New-SetupFixture
 New-Item -ItemType Directory -Path (Split-Path $link -Parent) | Out-Null
 $other=$wsh.CreateShortcut($link)
 $other.TargetPath="$env:WINDIR\explorer.exe"
 $other.Save()
 $keep=(Get-FileHash -LiteralPath $link).Hash
 $wizard=Start-SetupTest 'Check your installation'
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-SilentSetup $setup 3
 if((Test-Path -LiteralPath $program) -or (Get-FileHash -LiteralPath $link).Hash -ne $keep){throw 'Conflict wrote application files'}
 Rename-Item -LiteralPath $link -NewName 'Unrelated.lnk'
 Confirm-Step 'An unrelated Start shortcut was left intact before extraction.'
 Test-SilentSetup $Previous
 $prior=$wsh.CreateShortcut($link).TargetPath
 if($prior -eq $exe -or !$prior.StartsWith("$program\Versions\")){throw 'Invalid previous installation'}
 $marker=Join-Path $fixture 'Profiles\Personal\host-version.txt'
 New-Item -ItemType Directory -Path (Split-Path $marker -Parent) | Out-Null
 Set-Content -LiteralPath $marker -Value '1.2.2' -NoNewline
 $legacy=(Resolve-Path -LiteralPath (Get-Content -LiteralPath "$repo\.local\legacy-host.path" -Raw).Trim()).Path
 if((Split-Path $legacy -Parent) -ne "$repo\.local" -or (Split-Path $legacy -Leaf) -notmatch '^host122-\w+$'){throw 'Create the pinned 1.2.2 source fixture first'}
 $legacySeed=Join-Path $legacy 'tests\seed.ts'
 & node --import tsx $legacySeed create
 if($LASTEXITCODE){throw 'Cannot create representative 1.2.2 data'}
 # While an older Lab owns the profile, never stop it or start an upgrade.
 $old=Start-Process -FilePath $prior -ArgumentList '--lab-profile=Personal' -WindowStyle Hidden -PassThru
 try {
  $null=Get-LabElement $old 'Library'
  $wizard=Start-SetupTest 'Update Artifacts Lab'
  $null=Get-LabElement $wizard 'Your 1.x apps pause for review. Lab asks before backing up and upgrading each library. Older versions cannot open upgraded libraries.'
  Invoke-SetupButton $wizard 'Update to 2.0'
  $until=(Get-Date).AddSeconds(8)
  $filter=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$wizard.Id)
  do{
   Start-Sleep -Milliseconds 180
   $all=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$filter)
   $dialog=$null
   foreach($window in $all){
    $items=$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
    if($items | Where-Object {$_.Current.Name -like 'Quit Artifacts Lab from the system tray*'}){
     $dialog=$items | Where-Object {$_.Current.Name -eq 'OK' -and $_.Current.ProcessId -eq $wizard.Id} | Select-Object -First 1
     break
    }
   }
  }while(!$dialog -and (Get-Date) -lt $until)
  if(!$dialog -or !$dialog.Current.NativeWindowHandle){throw 'No running-version guidance'}
  if(![LabSetupButton]::PostMessage($dialog.Current.NativeWindowHandle,0xF5,0,0)){throw 'Failed to dismiss guidance'}
  Start-Sleep -Milliseconds 400
  if($old.HasExited -or (Test-Path -LiteralPath $exe) -or $wsh.CreateShortcut($link).TargetPath -ne $prior){throw 'Upgrade changed an in-use installation'}
  Invoke-SetupButton $wizard 'Cancel'
  Wait-SetupExit $wizard
  Confirm-Step 'Update left a running older Lab untouched and showed the Quit instruction.'
 }finally{
  if(!$old.HasExited -and $old.Path -eq $prior){Stop-LabTest $old}
 }
 $wizard=Start-SetupTest 'Update Artifacts Lab'
 Save-SetupProof $wizard 'upgrade'
 Invoke-SetupButton $wizard 'Cancel'
 Wait-SetupExit $wizard
 if($wsh.CreateShortcut($link).TargetPath -ne $prior -or (Test-Path -LiteralPath $exe)){throw 'Cancel changed the current installation'}
 Test-SilentSetup $setup 3
 $wizard=Start-SetupTest 'Update Artifacts Lab'
 Invoke-SetupButton $wizard 'Update to 2.0'
 $null=Get-LabElement $wizard 'Artifacts Lab is ready' 90
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-Shortcut
 if(!(Test-Path -LiteralPath $prior) -or (Get-Content -LiteralPath $marker -Raw) -ne '1.2.2'){throw 'Upgrade changed the prior version or personal profile'}
 Confirm-Step 'Cancelled upgrade and silent mode retained 1.2.2. Explicit Update switched Start to the new version and kept the old files and profile.'
 $lib=Split-Path $marker -Parent
 $database=Join-Path $lib 'library.sqlite'
 $stamp=(Get-FileHash -LiteralPath $database).Hash
 $app=Start-Process -FilePath $exe -ArgumentList '--lab-profile=Personal' -WindowStyle Hidden -PassThru
 $null=Get-LabElement $app 'Back up and upgrade'
 Save-SetupProof $app 'consent'
 Invoke-ConsentButton $app 'Later'
 Wait-SetupExit $app
 if($stamp -ne (Get-FileHash -LiteralPath $database).Hash -or (Get-Content $marker -Raw) -ne '1.2.2' -or (Test-Path "$lib\Recovery")){throw 'Later must not change the previous database'}
 Confirm-Step 'Later preserved the original database and version marker without creating a backup.'
 $app=Start-Process -FilePath $exe -ArgumentList '--lab-profile=Personal' -WindowStyle Hidden -PassThru
 Invoke-ConsentButton $app 'Back up and upgrade'
 $null=Get-LabElement $app 'Library' 40
 Invoke-LabControl $app 'Manage Daybreak'
 Invoke-LabControl $app 'Edit in Studio'
 $null=Get-LabElement $app 'Original backed up'
 $null=Get-LabElement $app 'Ready to convert' 40
 Stop-LabTest $app
 $copies=@(Get-ChildItem -LiteralPath "$lib\Recovery" -Directory -Filter 'Before-2.0-*')
 if($copies.Count -ne 1 -or (Get-Content $marker -Raw) -ne '2.0.0'){throw 'Expected one backup and upgraded profile'}
 $copy=$copies[0].FullName
 $expected=(Get-FileHash -LiteralPath "$copy\library.sqlite").Hash.ToLowerInvariant()+'  library.sqlite'
 if((Get-Content -LiteralPath "$copy\host-version.txt" -Raw) -ne '1.2.2' -or (Get-Content -LiteralPath "$copy\SHA256SUMS.txt" -Raw).Trim() -cne $expected){throw 'Backup mismatch'}
 Confirm-Step 'Explicit per-library upgrade produced a verified, versioned 1.2.2 recovery copy and retained Daybreak.'
 $origin=$fixture
 New-SetupFixture
 Test-SilentSetup $Previous
 $legacyExe=$wsh.CreateShortcut($link).TargetPath
 if(!$legacyExe.StartsWith("$program\Versions\1.2.2-")){throw 'Wrong rollback host'}
 $restored=Join-Path $fixture 'Profiles\Personal'
 New-Item -ItemType Directory -Path $restored | Out-Null
 Copy-Item -LiteralPath "$copy\library.sqlite","$copy\host-version.txt" -Destination $restored
 Copy-Item -LiteralPath "$origin\fixture.json" -Destination $fixture
 # A real rollback uses an empty target with the original version guard and no 2.0 WAL.
 & node --import tsx $legacySeed verify
 if($LASTEXITCODE){throw 'Prior source or data did not survive rollback'}
 $old=Start-Process -FilePath $legacyExe -ArgumentList '--lab-profile=Personal' -WindowStyle Hidden -PassThru
 try {
   $null=Get-LabElement $old 'Daybreak'
 }finally{
   if(!$old.HasExited -and $old.Path -eq $legacyExe){Stop-LabTest $old}
 }
 Confirm-Step '1.2.2 opened an independently restored copy. The old SDK project, hash, saved brew, original permission and preference verified.'
 if(!$preview){$report | ConvertTo-Json | Set-Content -LiteralPath "$repo\evidence\setup-flow-2.json" -Encoding utf8}
}finally{
 if($wizard -and !$wizard.HasExited){$null=$wizard.CloseMainWindow()}
 if($app -and !$app.HasExited -and $app.Path -eq $exe){
  $app.Refresh()
  if($app.MainWindowTitle -eq 'Upgrade Personal to Artifacts Lab 2.0?'){Invoke-ConsentButton $app 'Later'}
  elseif($app.MainWindowTitle -eq 'Artifacts Lab · Personal'){Stop-LabTest $app}
 }
}
