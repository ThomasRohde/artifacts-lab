# Verify the delivered desktop with installed examples, without granting permissions.
$ErrorActionPreference='Stop'
. "$PSScriptRoot\ui-automation.ps1"
$repo=Split-Path $PSScriptRoot -Parent
$build=Get-Content "$repo\out\build.json" -Raw | ConvertFrom-Json
$dir=Get-LabTestPath (Join-Path ([System.IO.Path]::GetTempPath()) "ArtifactsLab-test-shipped-$([guid]::NewGuid().ToString('N'))")
New-Item $dir -ItemType Directory | Out-Null
New-Item -ItemType Directory -Force -Path "$repo\.local","$repo\evidence" | Out-Null
$dir | Add-Content -LiteralPath "$repo\.local\packaging.paths"
$env:ARTIFACTS_LAB_TEST_ROOT=$dir
$exe=Join-Path $repo "release\$($build.version)\Windows\Artifacts Lab.exe"
if((Get-FileHash -LiteralPath $exe).Hash -ne $build.files.'Artifacts Lab.exe'){throw 'Unverified executable'}
# Let the real executable create the profile and version guard before opening SQLite.
$fresh=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe -Parent) -WindowStyle Hidden -PassThru
$null=Get-LabElement $fresh 'Library'
Stop-LabTest $fresh
if((Get-Content -LiteralPath "$dir\Profiles\Personal\host-version.txt" -Raw) -ne $build.version){throw 'Missing host version'}
& node --import tsx tests/packaged-apps.mjs
if($LASTEXITCODE){throw 'Could not load examples'}
$hostProcess=Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe -Parent) -WindowStyle Hidden -PassThru
$tests=@(
 @('Morning Brief','Morning Brief','Today'),
 @('Document Intelligence','Document Intelligence','Search library'),
 @('Personal Dashboard','Personal Dashboard','Customize'),
 @('Quota','Quota','Compare'),
 @('Developer Pulse','Developer Pulse','Integrations'),
 @('Build Journal','Build Journal','Find sources'),
 @('Lab Guide','Lab Guide · Personal','Lessons')
)
$results=[ordered]@{build=$build.build;opened=@()}
try {
 $null=Get-LabElement $hostProcess 'Library'
 $owner=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$hostProcess.Id)
 foreach($test in $tests) {
  $goal,$title,$name=$test
  Invoke-LabControl $hostProcess $goal
  $deadline=(Get-Date).AddSeconds(18)
  $proof=$null
  $control=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$name)
  do {
    $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$owner)
    foreach($window in $windows){
      if($window.Current.Name -ne $title){continue}
      $proof=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$control)
      if($proof){break}
    }
    if($proof){break}
    Start-Sleep -Milliseconds 250
  } while((Get-Date) -lt $deadline)
  if(!$proof){throw "Missing $name in packaged $goal"}
  Write-Host "Verified $goal via $name"
  $results.opened+=$goal
  $window.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
  Start-Sleep -Milliseconds 400
 }
 $results | ConvertTo-Json | Set-Content -LiteralPath "$repo\evidence\shipped-$($build.version).json"
} finally {
 if(!$hostProcess.HasExited){
   $hostProcess.Refresh()
   if($hostProcess.MainWindowTitle -eq 'Artifacts Lab · Personal'){Stop-LabTest $hostProcess}
 }
}
