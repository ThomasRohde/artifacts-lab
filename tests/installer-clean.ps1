param([string]$Cirro)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\.local","$PSScriptRoot\..\evidence" | Out-Null
$repo=Split-Path $PSScriptRoot -Parent
$build=Get-Content "$repo\out\build.json" -Raw | ConvertFrom-Json
$setup=(Resolve-Path "$repo\release\$($build.version)\Artifacts-Lab-$($build.version)-Setup-x64.exe").Path
$dir=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-clean-$([guid]::NewGuid().ToString('N'))")
New-Item $dir -ItemType Directory | Out-Null
$env:ARTIFACTS_LAB_TEST_ROOT=$dir
$dir | Add-Content -LiteralPath "$repo\.local\packaging.paths"
$program=Join-Path $dir 'Programs\Artifacts Lab'
$runtime=Join-Path $program "Versions\$($build.build)"
$app=Join-Path $runtime 'Artifacts Lab.exe'
$shortcut=Join-Path $dir 'Start Menu\Artifacts Lab\Artifacts Lab.lnk'
function Invoke-TestSetup {
 $run=Start-Process -FilePath $setup -ArgumentList '/S' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
 if(!$run.WaitForExit(240000)){throw 'Installer timed out'}
 return $run.ExitCode
}
if(Test-Path $program){throw 'Expected empty program directory'}
if((Invoke-TestSetup) -ne 0){throw 'First setup failed'}
if(!(Test-Path $shortcut)){throw 'No Start shortcut'}
$link=(New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
if($link.TargetPath -ne $app){throw 'Unexpected Start shortcut destination'}
$items=$build.files.PSObject.Properties
$verified=0
foreach($item in $items){
 $file=Join-Path $runtime $item.Name
 if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $item.Value){throw "Installed payload mismatch for $($item.Name)"}
 $verified++
}
$before=(Get-FileHash -LiteralPath $shortcut -Algorithm SHA256).Hash
$repeat=Invoke-TestSetup
if($repeat -ne 0 -or $before -ne (Get-FileHash -LiteralPath $shortcut -Algorithm SHA256).Hash){throw 'Repeat setup must succeed and keep the shortcut intact'}
Start-Process -FilePath $shortcut -WindowStyle Hidden
$deadline=(Get-Date).AddSeconds(30)
do {
 Show-LabShortcut $app
 $client=Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $app -and $_.MainWindowTitle -eq 'Artifacts Lab · Personal' } | Select-Object -first 1
 if($client){break}
 Start-Sleep -Milliseconds 250
}while((Get-Date) -lt $deadline)
if(!$client){throw 'No independent installer launch'}
$null=Get-LabElement $client 'Build your first app'
Invoke-LabControl $client 'Connections'
$null=Get-LabElement $client 'GitHub Copilot'
$null=Get-LabElement $client 'Antigravity'
$null=Get-LabElement $client 'Claude Code'
$null=Get-LabElement $client 'Codex'
$null=Get-LabElement $client 'Add key'
Start-Sleep -Seconds 1
if($Cirro) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $repo .local\packaged-connections.png) -WindowId $client.MainWindowHandle.ToInt64() }
Stop-LabTest $client
$profile=Join-Path $dir 'Profiles\Personal'
$uninstall=Join-Path $program 'Uninstall.exe'
if(!(Test-Path $uninstall) -or !(Test-Path "$profile\library.sqlite")){throw 'Missing uninstaller or test registry'}
$uninstaller=Start-Process -FilePath $uninstall -ArgumentList '/S' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
if(!$uninstaller.WaitForExit(60000)){throw 'Uninstaller timed out'}
$deadline=(Get-Date).AddSeconds(30)
while(((Test-Path $app) -or (Test-Path $shortcut) -or (Test-Path $uninstall)) -and ((Get-Date) -lt $deadline)){Start-Sleep -Milliseconds 300}
if((Test-Path $app) -or (Test-Path $shortcut) -or (Test-Path $uninstall) -or !(Test-Path "$profile\library.sqlite")){throw 'Uninstallation did not preserve the expected files'}
$result=[ordered]@{build=$build.build;firstInstall='passed';filesVerified=$verified;duplicateSetupExit=$repeat;shortcutPreserved=$true;openedEmptyLibrary=$true;fourAgentConnections=$true;uninstall='cleared app and shortcut and retained test database';registryWrites='disabled in test mode'}
$result | ConvertTo-Json | Tee-Object -FilePath "$repo\evidence\installer-clean-2.json"
