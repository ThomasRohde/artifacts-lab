# A fixed, argument-free report. No path, label or account leaves this call.
$drives = @([IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -in 'Fixed','Removable' -and $_.IsReady })
$total=0L
$available=0L
foreach ($d in $drives) {
    $total += $d.TotalSize
    $available += $d.AvailableFreeSpace
}
Write-LabResult @{volumes=$drives.Count;capacity=$total;available=$available}
