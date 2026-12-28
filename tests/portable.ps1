param([string]$Cirro)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\.local","$PSScriptRoot\..\evidence" | Out-Null
$dir=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-portable-$([guid]::NewGuid().ToString('N'))")
New-Item $dir -ItemType Directory | Out-Null
$env:ARTIFACTS_LAB_TEST_ROOT=$dir
$dir | Add-Content -LiteralPath .local\packaging.paths
$timer=[System.Diagnostics.Stopwatch]::StartNew()
$app=Start-Process -FilePath (Resolve-Path "$PSScriptRoot\..\release\$((Get-Content -Raw out\build.json | ConvertFrom-Json).version)\Windows\Artifacts Lab.exe").Path -WindowStyle Hidden -PassThru
Write-Output "Running $($app.Id)"
$label=Get-LabElement $app 'Library'
$timer.Stop()
Write-Output "Time to Library in a new profile including UI Automation polling: $($timer.ElapsedMilliseconds) ms"
Write-Output "Standalone window $($app.MainWindowTitle) includes $($label.Current.Name)"
if ($Cirro) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $PWD .local\standalone.png) -WindowId $app.MainWindowHandle.ToInt64() }
Stop-LabTest $app
Write-Output "Exited $($app.ExitCode)"
