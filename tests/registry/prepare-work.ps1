$ErrorActionPreference='Stop'
# Stage a test harness alongside, never inside, the actual tarball.
foreach($sub in 'tests/registry','work','guide','models','node_modules'){
  New-Item -ItemType Directory -Force -Path "kit/$sub" | Out-Null
}
Copy-Item -LiteralPath tests/registry/isolation.ps1,tests/registry/controls.mjs,tests/registry/work.ps1,tests/registry/work-cert.ps1,tests/registry/work-journey.mjs -Destination kit/tests/registry
Copy-Item -LiteralPath tests/work-package.mjs -Destination kit/tests
Copy-Item -LiteralPath work/package.mjs -Destination kit/work
Copy-Item -LiteralPath work/icons,work/previews -Destination kit/work -Recurse
Copy-Item -LiteralPath models/potion8.q8 -Destination kit/models
Copy-Item -LiteralPath guide/0.ogg,guide/5.ogg,guide/9.ogg -Destination kit/guide
# Locked Playwright driver is a development-only test instrument. No browsers are installed here.
Copy-Item -LiteralPath node_modules/playwright-core -Destination kit/node_modules -Recurse
if($env:WORK_REGISTRY_VERSION){
  if($env:WORK_REGISTRY_VERSION -notmatch '^4\.\d+\.\d+$'){throw 'Expected stable 4.x version'}
  $package='artifacts-lab@'+$env:WORK_REGISTRY_VERSION
}else{
  $package='./out/work'
}
$result=(& npm.cmd pack $package --json --ignore-scripts | Out-String | ConvertFrom-Json)[0]
if($LASTEXITCODE -or !$result.filename -or $result.name -ne 'artifacts-lab'){throw 'Invalid package'}
Copy-Item -LiteralPath $result.filename -Destination kit/candidate.tgz
Get-FileHash kit/candidate.tgz -Algorithm SHA512 | Format-List
