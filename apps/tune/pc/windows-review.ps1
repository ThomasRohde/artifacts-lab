# Deliberately separate hardware review from the short performance sample.
. (Join-Path $PSScriptRoot 'event-summary.ps1')
$clock=[Diagnostics.Stopwatch]::StartNew()
$at=[DateTime]::UtcNow.ToString('o')
$since=(Get-Date).AddDays(-7)
if ($LabInput.area -eq 'power') {
    Write-LabProgress 10 'Checking the power source and effective mode'
    Add-Type -Path (Join-Path $PSScriptRoot 'Counters.cs') -ReferencedAssemblies 'System.dll','System.Core.dll'
    $state=[Tune.Counters]::Supply()
    $readable=$false
    $batteries=@()
    Write-LabProgress 37 'Reading firmware capacity, where available'
    try {
        $design=@(Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData -Property InstanceName,DesignedCapacity,Capabilities -ErrorAction Stop)
        $full=@(Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity -Property InstanceName,FullChargedCapacity -ErrorAction Stop)
        $cycles=@()
        try { $cycles=@(Get-CimInstance -Namespace root\wmi -ClassName BatteryCycleCount -Property InstanceName,CycleCount -ErrorAction Stop) } catch {}
        $batteries=@(
            foreach ($pack in $design|Select-Object -First 4) {
                $m=$full | Where-Object InstanceName -EQ $pack.InstanceName | Select-Object -First 1
                $c=$cycles | Where-Object InstanceName -EQ $pack.InstanceName | Select-Object -First 1
                if ($pack.DesignedCapacity -gt 0 -and $pack.DesignedCapacity -lt 4294967295 -and $m.FullChargedCapacity -gt 0 -and $m.FullChargedCapacity -lt 4294967295) {
                    @{design=[long]$pack.DesignedCapacity;full=[long]$m.FullChargedCapacity;relative=([bool]([long]$pack.Capabilities -band 1073741824));cycles=if ($c -and $c.CycleCount -gt 0 -and $c.CycleCount -lt 100000){[int]$c.CycleCount}else{$null}}
                }
            }
        )
        $readable=$true
    } catch {}
    $zones=@()
    try {
        $zones=@(Get-CimInstance -Namespace root\wmi -ClassName MSAcpi_ThermalZoneTemperature -Property CurrentTemperature -ErrorAction Stop |
            ForEach-Object { if($_.CurrentTemperature -ge 2732 -and $_.CurrentTemperature -le 4000){[Math]::Round($_.CurrentTemperature/10-273.15,1)} }|Select-Object -First 8)
    } catch {}
    Write-LabProgress 75 'Counting firmware speed-limit notices over seven days'
    $limited=Get-EventCount 'System' 'Microsoft-Windows-Kernel-Processor-Power' 37 7
    Write-LabResult @{area='power';at=$at;state=$state;batteries=$batteries;readable=$readable;zones=$zones;limited=$limited;elapsed=$clock.ElapsedMilliseconds}
    return
}
if ($LabInput.area -ne 'reliability') {throw 'Choose a supported review.'}
Write-LabProgress 6 'Counting application errors over seven days'
$crashes=Get-EventWindow @{LogName='Application';ProviderName='Application Error';Id=1000;StartTime=$since} 150
$groups=@()
if ($crashes.ok) {
    $labels=@(
        foreach($r in $crashes.rows) {
            $name='Unidentified app'
            try {
                $value=[string]$r.Properties[0].Value
                if ($value -match '^[\p{L}\d._() -]{1,70}\.exe$') { $name=$value }
            } catch {}
            @{name=$name;when=$r.TimeCreated}
        }
    )
    $groups=@($labels | Group-Object -Property {$_.name} | Sort-Object Count -Descending | Select-Object -First 8 | ForEach-Object {
        @{name=$_.Name;count=$_.Count;days=@($_.Group | Group-Object {$_.when.Date}).Count;last=$_.Group[0].when.ToUniversalTime().ToString('o')}
    })
}
Write-LabProgress 32 'Checking restart and device evidence'
$restarts=Get-EventCount 'System' 'Microsoft-Windows-Kernel-Power' 41 7
$hangs=Get-EventCount 'Application' 'Application Hang' 1002 7
$devices=$null
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'Audio.cs') -ReferencedAssemblies 'System.dll','System.Core.dll'
    $devices=[Tune.Hardware]::Inspect()
} catch {}
Write-LabProgress 76 'Reading the current Windows sound output'
$audio=$null
try {
    $audio=[Tune.Audio]::Inspect()
} catch {}
Write-LabResult @{area='reliability';at=$at;elapsed=$clock.ElapsedMilliseconds;audio=$audio;devices=$devices;hangs=$hangs;restarts=$restarts;groups=$groups;errors=if($crashes.ok){$crashes.rows.Count}else{$null};capped=$crashes.more}
