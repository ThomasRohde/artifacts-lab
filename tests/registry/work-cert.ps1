# Generate an ephemeral, untrusted test certificate. Nothing is imported into a trust store.
$rsa=[System.Security.Cryptography.RSA]::Create(2048)
try {
  $request=[System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
    'CN=localhost', $rsa, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
    [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
  $cert=$request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-2),[DateTimeOffset]::UtcNow.AddHours(1))
  try {
    $env:WORK_TEST_PFX=Join-Path ([System.IO.Path]::GetTempPath()) ([System.IO.Path]::GetRandomFileName())
    [System.IO.File]::WriteAllBytes($env:WORK_TEST_PFX,$cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx))
    & node tests/work-package.mjs --browser --upgrade --failures
    if($LASTEXITCODE){throw 'Work enterprise checks failed'}
  } finally {
    $cert.Dispose()
    if($env:WORK_TEST_PFX){Remove-Item -LiteralPath $env:WORK_TEST_PFX -Force;Remove-Item Env:WORK_TEST_PFX}
  }
} finally {$rsa.Dispose()}
