# Called only by the four named operations. The action comes from the reviewed
# selection of the entry point, never from an untrusted target parameter.
function Confirm-ProjectState([string] $Path) {
    $base = [IO.Path]::GetDirectoryName($Path)
    $repo = $base
    while ($repo -and -not [IO.Directory]::Exists((Join-Path $repo '.git')) -and -not [IO.File]::Exists((Join-Path $repo '.git'))) {
        $repo = [IO.Path]::GetDirectoryName($repo)
    }
    if (-not $repo) { return 'No parent Git checkout found.' }
    $git = Join-Path $env:ProgramFiles 'Git\cmd\git.exe'
    if (-not [IO.File]::Exists($git)) { throw 'Git is unavailable to verify this checkout. Kept.' }
    if ([IO.File]::GetAttributes((Join-Path $repo '.git')) -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected Git metadata. Kept.' }
    # Avoid hooks, fsmonitor, network and optional index writes. Do not execute
    # a build, parse a script or ask a filter driver to inspect the worktree.
    $name = [IO.Path]::GetFileName($Path)
    $common = @('--no-optional-locks','-c','core.hooksPath=NUL','-c','core.fsmonitor=false','-c','core.untrackedCache=false','-C',$base)
    $env:GIT_TERMINAL_PROMPT = '0'
    $env:GIT_NO_LAZY_FETCH = '1'
    $tracked = @(& $git @common --literal-pathspecs ls-files --cached --others --exclude-standard -- $name 2>$null)
    if ($LASTEXITCODE -ne 0 -or $tracked.Count -gt 0) { throw 'Git found tracked or unignored files, or could not verify the checkout. Kept.' }
    & $git @common check-ignore --quiet -- ('./'+$name) 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'This checkout does not ignore the target. Kept.' }
    return 'Git ignores the target and lists no tracked or unignored files in it.'
}
function Restore-RecycledItem($target) {
    $path = [string]$target.path
    if (-not [Tune.Disposal]::EmptyDestination($path)) { throw 'Original destination is unavailable or already occupied. Nothing overwritten.' }
    if ($target.token -notmatch '^\$R[^\\/:]+$' -or $target.key -notmatch '^[A-F0-9]{24}$') { throw 'No verified Recycle Bin receipt. Use Windows Recycle Bin.' }
    $folder = (New-Object -ComObject Shell.Application).NameSpace(10)
    if ($null -eq $folder) { throw 'Windows Recycle Bin is unavailable.' }
    $parent = [IO.Path]::GetDirectoryName($path)
    foreach ($item in $folder.Items()) {
        $stored = [string]$item.Path
        if ([IO.Path]::GetFileName($stored) -ne $target.token) { continue }
        if ([Tune.Disposal]::Key($stored) -ne $target.key) { continue }
        if ([string]$item.ExtendedProperty('System.Recycle.DeletedFrom') -ne $parent) { continue }
        $oldName = [string]$item.Name
        if ($oldName -ne [IO.Path]::GetFileName($path) -and $oldName -ne [IO.Path]::GetFileNameWithoutExtension($path)) { continue }
        if (-not [Tune.Disposal]::EmptyDestination($path)) { throw 'The target now exists. Nothing overwritten.' }
        $item.InvokeVerb('undelete')
        for ($i=0; $i -lt 100; $i++) {
            if ([IO.File]::Exists($path) -or [IO.Directory]::Exists($path)) {
                if ([Tune.Disposal]::Key($path) -eq $target.key) { return }
                break
            }
            Start-Sleep -Milliseconds 75
        }
        throw 'Restore is unconfirmed. Check the original location and Windows Recycle Bin.'
    }
    throw 'The original Recycle Bin item is gone or changed. No match restored.'
}
function Invoke-Selection([ValidateSet('review','recycle','permanent','restore')][string]$Action) {
    $items = @($LabInput.items)
    if ($items.Count -lt 1 -or $items.Count -gt 40) { throw 'Select 1–40 entries for one review.' }
    if ($Action -eq 'permanent' -and $LabInput.confirmation -cne 'DELETE') { throw 'Permanent deletion requires a separate confirmation.' }
    Write-LabProgress 0 'Checking selection'
    Add-Type -Path @((Join-Path $PSScriptRoot 'Storage.cs'), (Join-Path $PSScriptRoot 'Recycle.cs')) -ReferencedAssemblies 'System.Web.Extensions.dll','System.Core.dll','System.dll'
    $rows = [Collections.Generic.List[object]]::new()
    $drives = @{}
    $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($item in $items) {
        $path = [string]$item.path
        if (-not $paths.Add($path)) { throw 'Repeated selection. Refresh the review.' }
        foreach ($other in $items) {
            if ($other.path.StartsWith($path+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Nested selection. Review only the parent or its contents.' }
        }
        $drive = [IO.Path]::GetPathRoot($path)
        if (-not $drives.ContainsKey($drive)) { $drives[$drive] = [ordered]@{drive=$drive;before=[Tune.Disposal]::Free($path);after=-1} }
    }
    $n = 0
    foreach ($item in $items) {
        $path = [string]$item.path
        $result = [ordered]@{path=$path;local=[long]$item.local;ok=$false;state='Kept';detail='';key='';token=''}
        try {
            Write-LabProgress (100*$n/$items.Count) $path @{drives=@($drives.Values);current=$path}
            if ($Action -eq 'restore') {
                Restore-RecycledItem $item
                $result.state='Restored'
                $result.detail='Verified the original file identity.'
                $result.ok=$true
            } else {
                $project = Confirm-ProjectState $path
                $identity = [Tune.Disposal]::Key($path)
                if ($Action -ne 'permanent') {
                    $checker = [Tune.Storage]::new()
                    $evidence = $checker.Verify($path,[string]$item.signature,[string]$item.original,[long]$item.local,$true)
                    $result['recycleOnly'] = $checker.RecycleOnly
                }
                if ($Action -eq 'review') {
                    $result.state='Ready'
                    $result.detail=$evidence+'. '+$project
                    $result.ok=$true
                } else {
                    $permanent = $Action -eq 'permanent'
                    $result.key=$identity
                    if (-not $permanent) { $result.token=[Tune.Disposal]::Recycle($path,$identity) }
                    if ($permanent) {
                        [Tune.Storage]::new().DeleteReviewed($path,[string]$item.signature,[string]$item.original,[long]$item.local)
                        $result.state='Deleted'
                        $result.detail='Permanent deletion confirmed.'
                        $result.ok=$true
                    } elseif ($result.token) {
                        $result.state='Recycled'
                        $result.detail='Windows returned the matching Recycle Bin item.'
                        $result.ok=$true
                    } else {
                        $result.state='Check Recycle Bin'
                        $result.detail='Source removed. Recovery receipt unavailable. Verify in Windows.'
                    }
                }
            }
        } catch {
            $result.detail=$_.Exception.GetBaseException().Message
            if ($Action -eq 'restore') { $result.state='Not restored' }
            if ($Action -eq 'permanent') { $result.state='Stopped · rescan' }
        }
        $rows.Add($result)
        $n++
        $drive = [IO.Path]::GetPathRoot($path)
        $drives[$drive].after = [Tune.Disposal]::Free($path)
        Write-LabProgress (100*$n/$items.Count) $result.state @{row=$result;drives=@($drives.Values)}
    }
    Write-LabResult @{rows=@($rows.ToArray());drives=@($drives.Values);action=$Action}
}
