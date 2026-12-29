Write-LabProgress 10 'Reading process counters'
$cores=[Environment]::ProcessorCount
$entries=@(
  foreach($p in (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property Name,IDProcess,PercentProcessorTime,WorkingSet)){
    if (-not $p.IDProcess -or $p.IDProcess -eq $PID -or $p.Name -eq '_Total') { continue }
    $cpu=$null
    if ($null -ne $p.PercentProcessorTime) { $cpu=[Math]::Min(100.0,[Math]::Round($p.PercentProcessorTime/$cores,1)) }
    @{id=$p.IDProcess;name=($p.Name -replace '#\d+$','');memory=$p.WorkingSet;cpu=$cpu}
  }
)
Write-LabResult @{entries=$entries;at=[DateTime]::UtcNow.ToString('o')}
