function Get-ShortcutTag([IO.FileInfo] $File) {
    # Fingerprint only the local shortcut file. Never resolve or launch its target.
    if (-not $File.Exists -or $File.Extension -ne '.lnk' -or ($File.Attributes -band 0x5C1407) -ne 0 -or $File.Length -gt 1048576) {throw 'Inspect this shortcut in Windows.'}
    $h=[Security.Cryptography.SHA256]::Create()
    try {
        $fs=[IO.File]::Open($File.FullName,'Open','Read','Read')
        try {
            if ($fs.Length -ne $File.Length) { throw 'Shortcut changed. Refresh first.' }
            $digest=[BitConverter]::ToString($h.ComputeHash($fs)).Replace('-','')
        } finally { $fs.Dispose() }
    } finally { $h.Dispose() }
    return ($File.Length.ToString() + '-' + $File.LastWriteTimeUtc.Ticks.ToString() + '-' + $digest)
}
function Confirm-LocalFolder([string] $Folder) {
    if ($Folder -notmatch '^[A-Za-z]:\\' -or [IO.DriveInfo]::new($Folder.Substring(0,3)).DriveType -ne 'Fixed') { throw 'Use Windows Settings for redirected startup folders.' }
    $dir=[IO.DirectoryInfo]::new($Folder)
    while ($null -ne $dir) {
        if (-not $dir.Exists -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'A startup location is unavailable or redirected.' }
        $dir=$dir.Parent
    }
}
function Move-ReviewedShortcut([string] $Startup, [string] $Inactive, $Selection) {
    $fileName=[string]$Selection.name
    if ($fileName -notmatch '(?i)^.+\.lnk$' -or $fileName.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0 -or $fileName -ne [IO.Path]::GetFileName($fileName)) { throw 'Select an individual shortcut.' }
    if ($Selection.mode -notin 'disable','restore') { throw 'Choose disable or restore.' }
    if ($Startup -ne $Selection.startup -or $Inactive -ne $Selection.inactive) { throw 'The target folder changed. Refresh first.' }
    Confirm-LocalFolder $Startup
    Confirm-LocalFolder ([IO.Path]::GetDirectoryName($Inactive))
    if ($Selection.mode -eq 'disable') {
        $from=Join-Path $Startup $fileName
        $to=Join-Path $Inactive $fileName
    } else {
        $from=Join-Path $Inactive $fileName
        $to=Join-Path $Startup $fileName
    }
    $f=[IO.FileInfo]::new($from)
    if (-not $f.Exists -or ([int]$f.Attributes -band 0x441407) -ne 0 -or $Selection.stamp -cne (Get-ShortcutTag $f)) { throw 'Shortcut missing, managed, protected, or changed. Refresh first.' }
    if ([IO.File]::Exists($to) -or [IO.Directory]::Exists($to)) { throw 'A shortcut already exists at the destination. Nothing overwritten.' }
    if ($Selection.mode -eq 'disable') { [void][IO.Directory]::CreateDirectory($Inactive) }
    Confirm-LocalFolder $Inactive
    $f.Refresh()
    if ($Selection.stamp -cne (Get-ShortcutTag $f)) { throw 'Shortcut changed. Refresh first.' }
    [IO.File]::Move($from,$to)
    if (-not [IO.File]::Exists($to) -or [IO.File]::Exists($from)) { throw 'Verify the startup shortcut in Windows.' }
    return @{moved=$true;stamp=(Get-ShortcutTag ([IO.FileInfo]::new($to)))}
}
