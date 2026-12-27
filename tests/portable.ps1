param([string]$Cirro)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
$dir=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-portable-$([guid]::NewGuid().ToString('N'))")
New-Item $dir -ItemType Directory | Out-Null
$env:ARTIFACTS_LAB_TEST_ROOT=$dir
$dir | Add-Content -LiteralPath .local\packaging.paths
$app=Start-Process -FilePath (Resolve-Path '.\release\Windows\Artifacts Lab.exe').Path -WindowStyle Normal -PassThru
Write-Output "Running $($app.Id)"
$label=Get-LabElement $app 'Library'
Write-Output "Standalone window $($app.MainWindowTitle) includes $($label.Current.Name)"
if ($Cirro) { & "$PSScriptRoot\native.ps1" -Launcher $Cirro -OutputPath (Join-Path $PWD .local\standalone.png) -WindowId $app.MainWindowHandle.ToInt64() }
Stop-LabTest $app
Write-Output "Exited $($app.ExitCode)"
