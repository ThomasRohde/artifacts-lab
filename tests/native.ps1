param([Parameter(Mandatory)][string]$Launcher,[Parameter(Mandatory)][string]$OutputPath,[int64]$WindowId=0,[string]$Title='Artifacts Lab · Personal')
$ErrorActionPreference='Stop'
for($n=0;$n -lt 6;$n++){
$sources=& $Launcher record --list --json | ConvertFrom-Json
$found=@($sources.sources | Where-Object { $_.kind -eq 'window' -and (($WindowId -and [int64]$_.id -eq $WindowId) -or (!$WindowId -and $_.name -eq $Title)) })
if($found.Length -eq 1){break}
Start-Sleep -Milliseconds 250
}
if($found.Length -ne 1){ throw "Expected one test window with the selected title and handle." }
if(Test-Path -LiteralPath $OutputPath){
 $OutputPath=Join-Path (Split-Path $OutputPath -Parent) (([System.IO.Path]::GetFileNameWithoutExtension($OutputPath))+'-'+(Get-Date -Format 'MMddHHmmss')+'.png')
}
& $Launcher screenshot --window $found[0].id -o $OutputPath --json
if($LASTEXITCODE -ne 0){throw 'Native capture did not complete.'}
