$clock=[Diagnostics.Stopwatch]::StartNew()
$at=[DateTime]::UtcNow.ToString('o')
$interval=if($LabInput.window -eq 'watch'){10000}else{1000}
$count=switch ($LabInput.window) { 'quick' {8} 'focus' {30} 'watch' {12} default {throw 'Choose a supported window.'} }
$worker=[Diagnostics.Process]::GetCurrentProcess()
$startCpu=$worker.TotalProcessorTime.TotalMilliseconds
Write-LabProgress 2 'Preparing local Windows counters'
Add-Type -Path (Join-Path $PSScriptRoot 'Counters.cs') -ReferencedAssemblies 'System.dll','System.Core.dll'
$power=[Tune.Counters]::Supply()
$disk=$null
try {
    $d=[IO.DriveInfo]::new([IO.Path]::GetPathRoot([Environment]::SystemDirectory))
    if ($d.IsReady) {$disk=@{total=$d.TotalSize;free=$d.TotalFreeSpace;available=$d.AvailableFreeSpace}}
} catch {}
$c=[Tune.Counters]::new()
try {
    $points=@(
        for ($i=1;$i -le $count;$i++) {
            [Threading.Thread]::Sleep($interval)
            $sample=$c.Sample()
            $note='Local sample '+$i+' of '+$count
            if ($null -ne $sample.cpu){$note+='   /   CPU '+$sample.cpu+'%'}
            if ($null -ne $sample.available){$note+='   /   '+[Math]::Round($sample.available/1024,1)+' GiB available'}
            Write-LabProgress (5+($i/$count)*87) $note
            $sample
        }
    )
    Write-LabProgress 94 'Matching contributors across the sample window'
    $costs=@($c.ProcessCosts())
    $endPower=[Tune.Counters]::Supply()
    $worker.Refresh()
    $result=@{
        at=$at;window=$LabInput.window;elapsed=$clock.ElapsedMilliseconds;points=$points;tasks=$costs
        cores=[Environment]::ProcessorCount;ramMB=[Math]::Round($c.installed/1048576,1)
        power=$power;endPower=$endPower;disk=$disk;seen=$c.seen;limited=$c.unreadable
        cpuMs=[Math]::Round($worker.TotalProcessorTime.TotalMilliseconds-$startCpu);peakMB=[Math]::Round($worker.PeakWorkingSet64/1048576,1)
    }
    Write-LabResult $result
} finally {$c.Dispose()}
