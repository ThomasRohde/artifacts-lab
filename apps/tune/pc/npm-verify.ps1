# One explicit npm maintenance operation. No blanket cache cleaning and no
# fallback to manual removal. Require the system Node.js distribution.
if ($LabInput.confirmation -cne 'VERIFY') { throw 'Confirm this npm maintenance operation separately.' }
$path=[string]$LabInput.path
Write-LabProgress 0 'Checking cache layout and file identities'
Add-Type -Path (Join-Path $PSScriptRoot 'Storage.cs') -ReferencedAssemblies 'System.Web.Extensions.dll','System.Core.dll','System.dll'
$drive=[IO.Path]::GetPathRoot($path)
$free=[ordered]@{drive=$drive;before=[Tune.Storage]::Free($path);after=-1}
$result=[ordered]@{path=$path;local=[long]$LabInput.local;ok=$false;state='Kept';detail='';key='';token='';collected=0}
Write-LabProgress 5 'Rechecking npm cache' @{drives=@($free)}
try {
    $bin=Join-Path $env:ProgramFiles 'nodejs'
    $node=Join-Path $bin 'node.exe'
    $cli=Join-Path $bin 'node_modules\npm\bin\npm-cli.js'
    if (-not [Tune.Storage]::Plain($node) -or -not [Tune.Storage]::Plain($cli)) {
        throw 'Requires a local Node.js installation with npm under Program Files. The cache was kept.'
    }
    [Tune.Storage]::new().CheckCache($path,[string]$LabInput.signature,$result.local)
    . (Join-Path $PSScriptRoot 'cleanup.ps1')
    $null=Confirm-ProjectState $path
    $cache=[IO.Path]::GetDirectoryName($path)
    $userConfig=Join-Path $PSScriptRoot 'empty-user.txt'
    $globalConfig=Join-Path $PSScriptRoot 'empty-global.txt'
    Write-LabProgress 48 'Running npm cache verify offline'
    $result.state='Unconfirmed'
    $lines=@(& $node $cli cache verify "--cache=$cache" "--userconfig=$userConfig" "--globalconfig=$globalConfig" "--prefix=$PSScriptRoot" --logs-max=0 --offline --no-audit --no-fund --ignore-scripts --no-update-notifier --no-color --no-progress 2>$null)
    if ($LASTEXITCODE -ne 0) { throw 'npm reported an error. Recheck the cache before retrying.' }
    $message='Offline verification completed. No size was reported for discarded data.'
    foreach ($line in $lines) {
        if ($line -match '^Content garbage-collected:\s*(\d+)\s*\((\d+) bytes\)') {
            $result.collected=[long]$Matches[2]
            $message="npm reported $($Matches[1]) discarded entries. Actual drive change is shown separately."
        }
    }
    $result.state='Verified by npm'
    $result.detail=$message
    $result.ok=$true
} catch {
    $result.detail=$_.Exception.GetBaseException().Message
}
$free.after=[Tune.Storage]::Free($path)
Write-LabResult @{rows=@($result);drives=@($free);action='npm-verify'}
