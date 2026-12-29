Write-LabProgress 10 'Reading Windows and memory counters'
$os=Get-CimInstance -ClassName Win32_OperatingSystem -Property Caption,Version,BuildNumber,TotalVisibleMemorySize,FreePhysicalMemory,LastBootUpTime,OSArchitecture
$cpu=Get-CimInstance -ClassName Win32_Processor -Property Name,NumberOfLogicalProcessors,LoadPercentage | Select-Object -First 1
$read=[ordered]@{
  at=[DateTime]::UtcNow.ToString('o')
  totalMB=[Math]::Round($os.TotalVisibleMemorySize/1024)
  freeMB=[Math]::Round($os.FreePhysicalMemory/1024)
  cores=[Environment]::ProcessorCount
  uptimeHours=[Math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours,1)
  loadPercent=$null
}
Write-LabProgress 40 'Measuring active processes'
$all=@(
    foreach ($p in (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property Name,IDProcess,PercentProcessorTime,WorkingSet)) {
        if (-not $p.IDProcess -or $p.IDProcess -eq $PID -or $p.Name -eq '_Total') { continue }
        $use=$null
        if ($null -ne $p.PercentProcessorTime) { $use=[Math]::Min(100.0,[Math]::Round($p.PercentProcessorTime/$read.cores,1)) }
        [ordered]@{name=($p.Name -replace '#\d+$','');id=$p.IDProcess;memory=$p.WorkingSet;cpu=$use}
    }
)
try {
    $counter=Get-CimInstance -ClassName Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -Property PercentProcessorTime
    if ($null -ne $counter.PercentProcessorTime) { $read.loadPercent=[int]$counter.PercentProcessorTime }
} catch {}
if ($null -eq $read.loadPercent -and $null -ne $cpu.LoadPercentage) { $read.loadPercent=[int]$cpu.LoadPercentage }
$top=@($all | Sort-Object -Property { $_.memory } -Descending | Select-Object -First 25)
$busy=@($all | Sort-Object -Property { $_.cpu } -Descending | Select-Object -First 12)
$processes=@($top + @($busy | Where-Object { $_.id -notin $top.id }))
Write-LabProgress 75 'Checking local update history'
$reboot=$null
$update=$null
try { $reboot=(New-Object -ComObject Microsoft.Update.SystemInfo).RebootRequired } catch {}
try {
  $search=(New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
  $search.Online=$false
  if ($search.GetTotalHistoryCount() -gt 0) {
      $row=$search.QueryHistory(0,1).Item(0)
      $update=@{at=$row.Date.ToUniversalTime().ToString('o');title=[string]$row.Title;result=[int]$row.ResultCode}
  }
} catch {}
Write-LabResult @{
  reading=$read
  processor=$cpu.Name.Trim()
  os=$os.Caption
  build=$os.BuildNumber
  architecture=$os.OSArchitecture
  processes=$processes
  observed=$all.Count
  restart=$reboot
  update=$update
}
