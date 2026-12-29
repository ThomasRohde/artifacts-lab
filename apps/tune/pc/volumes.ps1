Write-LabProgress 10 'Finding drives and known folders'
$bus=@{}
try {
    # Query the local storage provider. A volume can span multiple disks.
    $devices = Get-CimInstance -Namespace root\Microsoft\Windows\Storage -ClassName MSFT_Disk -Property Number,BusType -ErrorAction Stop
    $partitions = Get-CimInstance -Namespace root\Microsoft\Windows\Storage -ClassName MSFT_Partition -Property DiskNumber,DriveLetter -ErrorAction Stop
    foreach ($part in $partitions) {
        $device=$devices | Where-Object Number -EQ $part.DiskNumber | Select-Object -First 1
        if ($part.DriveLetter -and $device) { $bus[[string]$part.DriveLetter]=[int]$device.BusType }
    }
} catch { }
$volumes = @(
    foreach ($d in [IO.DriveInfo]::GetDrives()) {
        if ($d.DriveType -notin 'Fixed','Removable' -or -not $d.IsReady) { continue }
        try {
            $type = switch ($bus[[string]$d.Name[0]]) {
              7 { 'USB' }
              12 { 'SD' }
              13 { 'MMC' }
              17 { 'NVMe' }
              11 { 'SATA' }
              15 { 'Virtual' }
              default { [string]$d.DriveType }
            }
            [ordered]@{path=$d.Name;name=$d.VolumeLabel;format=$d.DriveFormat;kind=$type;system=($d.Name -eq [IO.Path]::GetPathRoot([Environment]::SystemDirectory));capacity=$d.TotalSize;free=$d.TotalFreeSpace;available=$d.AvailableFreeSpace}
        } catch { }
    }
)
Write-LabProgress 70 'Locating common scan targets'
$profilePath=[Environment]::GetFolderPath('UserProfile')
$downloads=Join-Path $profilePath 'Downloads'
try {
    $shell='HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders'
    $value=Get-ItemPropertyValue -LiteralPath $shell -Name '{374DE290-123F-4565-9164-39C4925E467B}' -ErrorAction Stop
    if ($value) { $downloads=[Environment]::ExpandEnvironmentVariables($value) }
} catch { }
$folders=[ordered]@{
  'Home'=$profilePath
  'Downloads'=$downloads
  'Documents'=[Environment]::GetFolderPath('MyDocuments')
  'Desktop'=[Environment]::GetFolderPath('DesktopDirectory')
  'Projects'=Join-Path $profilePath 'Projects'
  'Source'=Join-Path $profilePath 'source\repos'
  'Development'=Join-Path $profilePath 'dev'
  'Videos'=[Environment]::GetFolderPath('MyVideos')
  'Local apps'=[Environment]::GetFolderPath('LocalApplicationData')
  'Temp'=$env:TEMP
}
$places=@(foreach($row in $folders.GetEnumerator()) {
    if ($row.Value -and $row.Value -match '^[a-zA-Z]:\\' -and [IO.Directory]::Exists($row.Value)) {
        [ordered]@{name=$row.Key;path=$row.Value}
    }
})
Write-LabResult @{drives=$volumes;places=$places}
