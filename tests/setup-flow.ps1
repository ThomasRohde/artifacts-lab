# Windows setup UX tests. Only the test-root launch paths and profiles are changed.
param([string]$Candidate,[string]$Cirro,[string]$Previous)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
$repo=Split-Path $PSScriptRoot -Parent
$build=Get-Content "$repo\out\build.json" -Raw | ConvertFrom-Json
$preview=!!$Candidate
if(!$Candidate){$Candidate="$repo\release\Artifacts-Lab-$($build.version)-Setup.exe"}
$setup=(Resolve-Path -LiteralPath $Candidate).Path
if(!$Previous){$Previous="$repo\release\Artifacts-Lab-1.0.1-Setup.exe"}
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
 $client=Start-Process -FilePath $setup -PassThru -WindowStyle Normal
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
 $folder=if($preview){'.local'}else{'evidence'}
 $Client.Refresh()
 & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo "$folder\setup-$Name.png") -WindowId $Client.MainWindowHandle.ToInt64() | Out-Null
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
 Set-Content -LiteralPath $marker -Value '1.0.1' -NoNewline
 # While an older Lab owns the profile, never stop it or start an upgrade.
 $old=Start-Process -FilePath $prior -ArgumentList '--lab-profile=Personal' -WindowStyle Normal -PassThru
 try {
  $null=Get-LabElement $old 'Library'
  $wizard=Start-SetupTest 'Update Artifacts Lab'
  Invoke-SetupButton $wizard 'Update'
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
 Invoke-SetupButton $wizard 'Update'
 $null=Get-LabElement $wizard 'Artifacts Lab is ready' 90
 Invoke-SetupButton $wizard 'Close'
 Wait-SetupExit $wizard
 Test-Shortcut
 if(!(Test-Path -LiteralPath $prior) -or (Get-Content -LiteralPath $marker -Raw) -ne '1.0.1'){throw 'Upgrade changed the prior version or personal profile'}
 Confirm-Step 'Cancelled upgrade and silent mode retained 1.0.1. Explicit Update switched Start to the new version and kept the old files and profile.'
 if(!$preview){$report | ConvertTo-Json | Set-Content -LiteralPath "$repo\evidence\setup-flow.json" -Encoding utf8}
}finally{
 if($wizard -and !$wizard.HasExited){$null=$wizard.CloseMainWindow()}
 if($app -and !$app.HasExited -and $app.Path -eq $exe){Stop-LabTest $app}
}
