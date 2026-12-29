# Run in a new pwsh process. Never uses the active Windows profile or the user's npm cache.
param([Parameter(Mandatory)][string]$Candidate)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path "$PSScriptRoot\..").Path
$Candidate=(Resolve-Path -LiteralPath $Candidate).Path
$b=Get-Content -LiteralPath "$Candidate\receipt.json" -Raw | ConvertFrom-Json
$setup=(Resolve-Path "$repo\release\$($b.version)\Artifacts-Lab-$($b.version)-Setup-x64.exe").Path
if((Get-FileHash $setup -Algorithm SHA256).Hash -ne $b.sha256){throw 'Installer mismatch'}
. "$PSScriptRoot\registry\helpers.ps1"
Set-LabBuild $b
$profileHelper=Join-Path $state 'Profiles\Personal\Gateway\LabGateway.exe'
$labLink=Join-Path $startDir 'Artifacts Lab.lnk'
function Invoke-DistributionFixture([string]$Step){
 & $node --import tsx "$PSScriptRoot\gateway-distribution.mjs" $Step (Join-Path (Split-Path $npx) 'node_modules\npm\bin\npx-cli.js')
 if($LASTEXITCODE){throw "Distribution check failed at $Step"}
}
function Test-DistributionQuery([string]$Role){
 $reply=& $profileHelper query developer-pulse development.summary --timeout 30000 --json
 if($LASTEXITCODE -or ($reply|ConvertFrom-Json).success -ne 1){throw "Bad $Role response. $reply"}
 Write-Check "$Role returned the original measurement."
}
function Test-DistributionProtocols {
 Invoke-Package @('artifacts-lab','--profile','personal','query','developer-pulse','development.summary','--json')
 if(($terminal|ConvertFrom-Json).success -ne 1){throw 'CLI response mismatch'}
 Invoke-Package @('artifacts-lab','query','developer-pulse','development.summary','--json','--http')
 if(($terminal|ConvertFrom-Json).success -ne 1){throw 'HTTP response mismatch'}
 Invoke-DistributionFixture mcp
}
Push-Location $repo
try{
 Start-Registry @($Candidate)
 Invoke-DistributionFixture seed
 Invoke-Package @('artifacts-lab')
 $w=Get-Desktop Personal
 $null=Get-LabElement $w 'Developer Pulse'
 Assert-Channel $w 'Personal' 'npm'
 Stop-Registry
 $env:npm_config_offline='true'
 Test-DistributionProtocols
 Stop-LabTest $w
 Invoke-DistributionFixture no-wake
 if(Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object Path -EQ $exe){throw 'npm host woke after Quit'}
 $x=Start-Process -FilePath $setup -ArgumentList '/S' -WorkingDirectory $state -PassThru -WindowStyle Hidden
 if(!$x.WaitForExit(240000) -or $x.ExitCode){throw 'Setup failed in the isolated root'}
 if(($wsh.CreateShortcut($labLink)).TargetPath -ne $exe){throw 'Setup shortcut mismatch'}
 Start-Process -FilePath $labLink -WindowStyle Hidden
 $w=Get-Desktop Personal
 $null=Get-LabElement $w 'Developer Pulse'
 Test-DistributionQuery 'Setup'
 Test-DistributionProtocols
 Stop-LabTest $w
 foreach($step in @('wake','mcp')){
   Invoke-DistributionFixture $step
   $running=@(Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue|Where-Object Path -EQ $exe)
   if(!$running.Count -or ($running|Where-Object MainWindowTitle)){throw 'Expected only a tray host'}
   Start-Process -FilePath $labLink -WindowStyle Hidden
   $w=Get-Desktop Personal
   if($w.Id -notin $running.Id){throw 'Opening Lab did not reuse the background host'}
   Stop-LabTest $w
   Write-Check "$step activated a tray host, reused it from Start, then quit."
 }
 Write-Check 'PASS Stable helper, offline npx, query, HTTP, MCP, profile continuity, Setup, background wake and single instance'
}finally{
 Stop-Registry
 Stop-TestDesktops
 Pop-Location
}
