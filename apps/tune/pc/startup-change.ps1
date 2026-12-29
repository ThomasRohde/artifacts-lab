. (Join-Path $PSScriptRoot 'startup-tools.ps1')
$startup=[Environment]::GetFolderPath('Startup')
$inactive=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Tune my PC - Paused shortcuts'
Write-LabResult (Move-ReviewedShortcut $startup $inactive $LabInput)
