# Inventory only. Never invoke registry uninstall strings, query Win32_Product,
# fetch icons from URLs or read serial numbers.
$roots=@(
    @{path='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall';scope='User'}
    @{path='HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall';scope='PC'}
    @{path='HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall';scope='PC · x86'}
)
$seen=@{}
$apps=[Collections.Generic.List[object]]::new()
$limited=$false
foreach($area in $roots) {
    Write-LabProgress (15 + $apps.Count % 70) ('Reading installed apps · ' + $area.scope)
    foreach($key in (Get-ChildItem -LiteralPath $area.path -ErrorAction SilentlyContinue)) {
        try {
            $name=[string]$key.GetValue('DisplayName')
            if (-not $name -or $key.GetValue('SystemComponent') -eq 1 -or $key.GetValue('ParentKeyName')) { continue }
            $version=[string]$key.GetValue('DisplayVersion')
            $id=$name+'|'+$version+'|'+$area.scope
            if ($seen[$id]) { continue }
            $seen[$id]=$true
            $size=$null
            $kb=$key.GetValue('EstimatedSize')
            if ($kb -and [string]$kb -match '^\d{1,12}$') { $size=[long]$kb*1024 }
            $installed=[string]$key.GetValue('InstallDate')
            if ($installed -notmatch '^\d{8}$') { $installed='' }
            $apps.Add([ordered]@{name=$name;version=$version;publisher=[string]$key.GetValue('Publisher');size=$size;scope=$area.scope;installed=$installed})
            if ($apps.Count -ge 1600) { $limited=$true;break }
        } catch {}
    }
    if ($limited) { break }
}
Write-LabResult @{apps=@($apps.ToArray());limited=$limited}
