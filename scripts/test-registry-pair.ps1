# Online test preparation only. The restricted desktop VM receives the files, never this downloader.
[CmdletBinding(DefaultParameterSetName='Previous')]
param(
  [Parameter(Mandatory,ParameterSetName='Previous')][switch]$Previous,
  [Parameter(Mandatory,ParameterSetName='Current')][string]$Candidate
)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$current=(Get-Content -LiteralPath "$root/package.json" -Raw | ConvertFrom-Json).version
if($Previous){
  $folder=Join-Path $root 'out/previous-npm'
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  Copy-Item -LiteralPath "$root/tests/previous-npm.json" -Destination "$folder/receipt.json"
}else{
  $folder=(Resolve-Path -LiteralPath $Candidate).Path
  if((Split-Path $folder -Parent) -ine (Join-Path $root "release\$current\npm") -or
      (Split-Path $folder -Leaf) -cnotmatch '^candidate-[a-zA-Z0-9_-]+$'){throw 'Unexpected candidate directory'}
}
$receipt=Get-Content -LiteralPath "$folder/receipt.json" -Raw | ConvertFrom-Json
$v=$receipt.version
if($v -cnotmatch '^\d+\.\d+\.\d+$' -or ($Previous -and [version]$v -ge [version]$current) -or
   (!$Previous -and $v -cne $current)){throw 'Invalid test version'}
foreach($kind in 'payload','launcher'){
  $name=if($kind -eq 'payload'){'@trohde/artifacts-lab-win32-x64'}else{'artifacts-lab'}
  $pkg=$receipt.$kind
  $localName=$name.TrimStart('@').Replace('/','-')+"-$v.tgz"
  if($pkg.name -cne $name -or $pkg.version -cne $v -or $pkg.filename -cne $localName){throw 'Unexpected package'}
  $remoteName=$name.Split('/')[-1]+"-$v.tgz"
  $file=Join-Path $folder $localName
  Invoke-WebRequest "https://registry.npmjs.org/$name/-/$remoteName" -OutFile $file -MaximumRedirection 0 -TimeoutSec 240
  $sri='sha512-'+[Convert]::ToBase64String([Convert]::FromHexString((Get-FileHash -LiteralPath $file -Algorithm SHA512).Hash))
  if($sri -cne $pkg.integrity -or (Get-Item -LiteralPath $file).Length -ne $pkg.bytes){throw 'Published package differs from the signed candidate'}
  Write-Host "$name verified from the public registry $sri"
}
Write-Host "Verified npm release $v for the isolated upgrade check."
