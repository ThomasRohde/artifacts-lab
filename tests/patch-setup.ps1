# Test the previous shipped setup, cached in-app update, relaunch, and shortcut continuity.
# Only temporary roots are accepted. No real pins, profiles or Windows registry entries.
param(
  [ValidatePattern('^\d+\.\d+\.\d+$')][string]$Previous='4.0.0',
  [switch]$Preprovision
)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
$repo=Split-Path $PSScriptRoot -Parent
$build=Get-Content -LiteralPath "$repo\out\build.json" -Raw | ConvertFrom-Json
if([version]$build.version -le [version]$Previous -or !$build.githubRelease){throw 'Build a GitHub patch first.'}
$fixture=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-patch-$([guid]::NewGuid().ToString('N'))")
$priorEnv=$env:ARTIFACTS_LAB_TEST_ROOT
$env:ARTIFACTS_LAB_TEST_ROOT=$fixture
$start=Join-Path $fixture 'Start Menu'
$primary=Join-Path $start 'Artifacts Lab\Artifacts Lab.lnk'
$hostLink=Join-Path $start 'Artifacts Lab.lnk'
$pin=Join-Path $fixture 'TaskBar\Artifacts Lab.lnk'
$other=Join-Path $fixture 'Desktop\Artifacts Lab.lnk'
$profile=Join-Path $fixture 'Profiles\Personal'
$work=Join-Path $fixture 'Profiles\Work'
$cache=Join-Path $profile 'Updates'
$exe=Join-Path $fixture "Programs\Artifacts Lab\Versions\$($build.build)\Artifacts Lab.exe"
$wsh=New-Object -ComObject 'WScript.Shell'
$shell=New-Object -ComObject 'Shell.Application'
function Assert-LabRegistration([string]$Path,[string]$Target){
  $file=Get-Item -LiteralPath $Path
  $details=$shell.NameSpace($file.DirectoryName).ParseName($file.Name)
  $link=$wsh.CreateShortcut($Path)
  if($details.ExtendedProperty('System.AppUserModel.ID') -cne 'ArtifactsLab.Personal'){throw "Wrong taskbar identity: $Path"}
  if($link.TargetPath -ne $Target -or $link.Arguments -ne '--lab-profile=Personal'){throw "Stale target: $Path"}
  if($link.IconLocation -ne "$Target,0"){throw "Wrong Windows icon: $Path"}
}
function Write-FixtureLink([string]$Path,[string]$Target,[string]$Arguments){
  $link=$wsh.CreateShortcut($Path)
  $link.TargetPath=$Target
  $link.WorkingDirectory=Split-Path $Target -Parent
  $link.Arguments=$Arguments
  $link.Save()
}
function Test-FixtureSetup([string]$Path,[string]$Arguments,[int]$Exit){
  $child=Start-Process -FilePath $Path -ArgumentList $Arguments -WorkingDirectory $fixture -WindowStyle Hidden -PassThru
  if(!$child.WaitForExit(150000) -or $child.ExitCode -ne $Exit){throw "Setup failed $($child.ExitCode)"}
}
try {
  New-Item -ItemType Directory -Path $fixture | Out-Null
  $fixture | Add-Content -LiteralPath "$repo\.local\patch-setup.paths"
  # Check the installer alone before Electron or any notification has run.
  $fresh=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-fresh-$([guid]::NewGuid().ToString('N'))")
  New-Item -ItemType Directory -Path $fresh | Out-Null
  $fresh | Add-Content -LiteralPath "$repo\.local\patch-setup.paths"
  $env:ARTIFACTS_LAB_TEST_ROOT=$fresh
  try {
    Test-FixtureSetup "$repo\release\$($build.version)\Artifacts-Lab-$($build.version)-Setup-x64.exe" '/S' 0
    Assert-LabRegistration "$fresh\Start Menu\Artifacts Lab\Artifacts Lab.lnk" "$fresh\Programs\Artifacts Lab\Versions\$($build.build)\Artifacts Lab.exe"
  } finally { $env:ARTIFACTS_LAB_TEST_ROOT=$fixture }
  Test-FixtureSetup "$repo\release\$previous\Artifacts-Lab-$previous-Setup-x64.exe" '/S' 0
  $old=$wsh.CreateShortcut($primary).TargetPath
  if(!$old.StartsWith("$fixture\Programs\Artifacts Lab\Versions\$previous-")){throw 'Wrong prior install'}
  New-Item -ItemType Directory -Force -Path $cache,$work,(Split-Path $pin),(Split-Path $other) | Out-Null
  Set-Content -LiteralPath "$profile\host-version.txt" -Value $previous -NoNewline
  Set-Content -LiteralPath "$work\host-version.txt" -Value $previous -NoNewline
  Write-FixtureLink $pin $old ''
  Write-FixtureLink $hostLink $old '--lab-profile=Personal'
  Write-FixtureLink $other $old '--lab-profile=Work'
  $unrelated=(Get-FileHash -LiteralPath $other).Hash
  & node --import tsx "$repo\tests\patch-library.mjs" seed
  if($LASTEXITCODE){throw 'Could not prepare fixture'}
  $name="Artifacts-Lab-$($build.version)-Setup-x64.exe"
  $candidate=Join-Path $cache $name
  Copy-Item -LiteralPath "$repo\release\$($build.version)\$name" -Destination $candidate
  $hash=(Get-FileHash -LiteralPath $candidate).Hash
  Test-FixtureSetup $candidate '/S' 3
  if($wsh.CreateShortcut($primary).TargetPath -ne $old){throw 'Silent upgrade changed registration'}
  if($Preprovision){
    # A previous npx launch can have provisioned this exact build already.
    Test-FixtureSetup $candidate '/S /ProvisionOnly' 0
    if(!(Test-Path -LiteralPath $exe) -or $wsh.CreateShortcut($primary).TargetPath -ne $old){throw 'Provision-only changed registration or failed to stage the new version'}
    Set-Content -LiteralPath "$profile\host-version.txt" -Value $build.version -NoNewline
  }
  $wizard=Start-Process -FilePath $candidate -ArgumentList "/LabUpdateFrom=$previous" -WorkingDirectory $cache -PassThru -WindowStyle Hidden
  $deadline=(Get-Date).AddSeconds(100)
  while(!$wizard.HasExited -and (Get-Date) -lt $deadline) {
    $wizard.Refresh()
    $handle=$wizard.MainWindowHandle
    if($handle -ne [IntPtr]::Zero){
      try {$window=[System.Windows.Automation.AutomationElement]::FromHandle($handle)}catch [System.Windows.Automation.ElementNotAvailableException] {continue}
      $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'Update')
      if($window -and $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$condition)){throw 'Update & restart asked for confirmation twice'}
    }
    Start-Sleep -Milliseconds 400
  }
  if(!$wizard.HasExited -or $wizard.ExitCode -ne 0){throw "Setup did not finish, exit $($wizard.ExitCode)"}
  $deadline=(Get-Date).AddSeconds(35)
  do {
    $app=Get-Process 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -and $_.MainWindowTitle -eq 'Artifacts Lab · Personal' } | Select-Object -First 1
    if(!$app){Start-Sleep -Milliseconds 250}
  }while(!$app -and (Get-Date) -lt $deadline)
  if(!$app){throw 'Update did not reopen Personal'}
  $null=Get-LabElement $app 'Library' 40
  $null=Get-LabElement $app 'Manage Daybreak'
  foreach($entry in @($primary,$pin,$hostLink)){
   Assert-LabRegistration $entry $exe
  }
  if((Get-FileHash -LiteralPath $other).Hash -ne $unrelated -or (Get-Content "$work\host-version.txt" -Raw) -ne $previous){throw 'Work shortcut or profile changed'}
  if((Get-Content -LiteralPath "$profile\host-version.txt" -Raw) -ne $build.version){throw 'Personal did not upgrade'}
  if(!(Test-Path -LiteralPath $old)){throw 'Old version removed'}
  Invoke-LabControl $app 'Manage Daybreak'
  Invoke-LabControl $app 'Edit in Studio'
  $null=Get-LabElement $app 'New session' 30
  $null=Get-LabElement $app 'Session history'
  Stop-LabTest $app
  & node --import tsx "$repo\tests\patch-library.mjs" verify
  if($LASTEXITCODE){throw 'Library did not survive update'}
  $report=[ordered]@{from=$previous;to=$build.version;build=$build.build;sha256=$hash;events=@('Branded Start identity present before first launch','Silent upgrade refused','In-app update without a second wizard or confirmation','Reopened Personal automatically','Retained previous runtime','Rebound Start and taskbar fixtures','Work untouched','App, data, draft and new Studio controls verified')}
  $report['preprovisioned']=[bool]$Preprovision
  $suffix=if($Preprovision){"-preprovisioned-from-$Previous"}elseif($PSBoundParameters.ContainsKey('Previous')){"-from-$Previous"}else{''}
  $report | ConvertTo-Json | Set-Content -LiteralPath "$repo\evidence\patch-setup-$($build.version)$suffix.json"
  $report.events
}finally{
  if($wizard -and !$wizard.HasExited -and $wizard.Path -eq $candidate -and $candidate.StartsWith("$fixture\Profiles\Personal\Updates\")){
    $null=$wizard.CloseMainWindow()
    if(!$wizard.WaitForExit(5000)){$wizard.Kill(); $null=$wizard.WaitForExit(5000)}
  }
  if($app -and !$app.HasExited -and $app.Path -eq $exe){Stop-LabTest $app}
  $env:ARTIFACTS_LAB_TEST_ROOT=$priorEnv
}
