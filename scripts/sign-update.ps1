# Run locally from a reviewed release checkout in PowerShell 7.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content -Raw -LiteralPath "$root\package.json" | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a stable version.' }
$name = "Artifacts-Lab-$version-Setup-x64.exe"
$channel = Get-Content -Raw -LiteralPath "$root\out\build.json" | ConvertFrom-Json
if (!$channel.githubRelease -or $channel.version -ne $version) { throw 'Expected a GitHub candidate build.' }
$releaseDir = Join-Path $root "release\$version"
$sumFile = Join-Path $releaseDir 'SHA256SUMS.txt'
$hash = (Get-FileHash -LiteralPath "$releaseDir\$name" -Algorithm SHA256).Hash.ToLowerInvariant()
$bytes = [IO.File]::ReadAllBytes($sumFile)
if ([Text.Encoding]::UTF8.GetString($bytes) -cne "$hash  $name`n") { throw 'Check the installer hash and release channel.' }
$keyFile = Join-Path $env:LOCALAPPDATA 'Artifacts Lab Publisher\updates-v1.dpapi'
$rsa = [Security.Cryptography.RSA]::Create()
try {
  $plain = [Security.Cryptography.ProtectedData]::Unprotect(
    [IO.File]::ReadAllBytes($keyFile), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
  $read = 0
  $rsa.ImportPkcs8PrivateKey($plain, [ref]$read)
  $source = [IO.File]::ReadAllText("$root\src\core\update-key.ts").Replace("`r", '')
  if (!$source.Contains($rsa.ExportSubjectPublicKeyInfoPem().Replace("`r", ''))) { throw 'Wrong publisher key.' }
  $signature = $rsa.SignData($bytes, [Security.Cryptography.HashAlgorithmName]::SHA256,
    [Security.Cryptography.RSASignaturePadding]::Pkcs1)
  [IO.File]::WriteAllBytes("$sumFile.sig", $signature)
  Write-Host "Signed checksum for $name"
} finally {
  if ($plain) { [Array]::Clear($plain, 0, $plain.Length) }
  $rsa.Dispose()
}
