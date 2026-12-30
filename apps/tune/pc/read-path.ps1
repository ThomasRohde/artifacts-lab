# Windows values stay in this process. No content or network names in the result.
# Local inventory never resolves a hostname or sends any packets.
$since=[Diagnostics.Stopwatch]::StartNew()
$started=[DateTime]::UtcNow.ToString('o')
$service=if ($External) { [string]$LabInput.service } else { 'local' }
if ($External -and $service -notin 'github','learn') { throw 'Choose a listed comparison.' }
Write-LabProgress 6 'Finding active routes and adapters'
function Get-RouteSet {
    $items=@(Get-NetRoute -PolicyStore ActiveStore -ErrorAction Stop)
    $v4=@($items | Where-Object DestinationPrefix -EQ '0.0.0.0/0' | Sort-Object -Property @{Expression={ [int]$_.RouteMetric + [int]$_.InterfaceMetric }})
    $v6=@($items | Where-Object DestinationPrefix -EQ '::/0' | Sort-Object -Property @{Expression={ [int]$_.RouteMetric + [int]$_.InterfaceMetric }})
    $split=@($items | Where-Object { $_.DestinationPrefix -in '0.0.0.0/1','128.0.0.0/1','::/1','8000::/1' }).Count -gt 0
    return @{four=$v4;six=$v6;split=$split}
}
function Get-Source {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        $status=[System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus
        if ([int]$status -eq 1) {return 'AC'}
        if ([int]$status -eq 0) {return 'Battery'}
    } catch {}
    return 'Unknown'
}
function Get-Load {
    try {
        $c=Get-CimInstance -ClassName Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -Property PercentProcessorTime -ErrorAction Stop
        if ($null -ne $c.PercentProcessorTime) {return [int]$c.PercentProcessorTime}
    } catch {}
    return $null
}
function Test-Proxy {
    try {
        $proxy=Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction Stop
        if ($proxy.ProxyEnable -or $proxy.AutoConfigURL -or $env:HTTP_PROXY -or $env:HTTPS_PROXY -or $env:ALL_PROXY) {return 'Configured'}
        if ($External) {return [Tune.PathCheck]::Proxy($service)}
        return 'No explicit proxy'
    } catch {return 'Unknown'}
}
function Get-LinkType($adapter) {
    if (-not $adapter) {return 'Unknown'}
    if ($adapter.Virtual -or -not $adapter.HardwareInterface) { return 'Virtual' }
    if ([int]$adapter.NdisPhysicalMedium -in 1,9 -or [int]$adapter.ifType -eq 71) {return 'Wi-Fi'}
    if ([int]$adapter.NdisPhysicalMedium -eq 14 -or [int]$adapter.ifType -eq 6) {return 'Ethernet'}
    return 'Other'
}
function Get-Rate($n) { if ($n -gt 0 -and $n -le 1000000000000) { return [Math]::Round($n/1000000.0,1) } return $null }
function Get-Fingerprint($s) {
    $hash=[Security.Cryptography.SHA256]::Create()
    try {return [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($s)),0,10).Replace('-','')}
    finally {$hash.Dispose()}
}
$load=Get-Load
$power=Get-Source
$known=$true
try { $set=Get-RouteSet } catch { $known=$false; $set=@{four=@();six=@();split=$false} }
$four=$set.four; $six=$set.six
$routes=@($four + $six)
$active=$routes | Select-Object -First 1
$iface=$active.InterfaceIndex
$physical=@()
try { $physical=@(Get-NetAdapter -ErrorAction Stop | Where-Object { [int]$_.MediaConnectionState -eq 1 }) } catch { $known=$false }
$adapter=$physical | Where-Object InterfaceIndex -EQ $iface | Select-Object -First 1
if (-not $adapter) { $adapter=$physical | Where-Object ifIndex -EQ $iface | Select-Object -First 1 }
$type=Get-LinkType $adapter
$adapters=@(
    foreach ($a in $physical | Select-Object -First 20) {
        [ordered]@{
            kind=Get-LinkType $a
            index=[int]$a.ifIndex
            ipv4=($four.Count -gt 0 -and $a.ifIndex -eq $four[0].InterfaceIndex)
            ipv6=($six.Count -gt 0 -and $a.ifIndex -eq $six[0].InterfaceIndex)
            physical=[bool]$a.HardwareInterface
            rx=Get-Rate $a.ReceiveLinkSpeed
            tx=Get-Rate $a.TransmitLinkSpeed
        }
    }
)
$tunnel=[bool]$set.split -or $type -eq 'Virtual'
try {
    foreach ($a in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ([int]$a.OperationalStatus -eq 1 -and ([int]$a.NetworkInterfaceType -in 23,131 -or ($a.Description + ' ' + $a.Name) -match 'VPN|WireGuard|Tailscale|AnyConnect|GlobalProtect|Zscaler|Tunnel|Wintun|TAP-Windows|FortiClient|ZeroTier')) { $tunnel=$true }
    }
} catch { $known=$false }
$multiple=@($routes | Select-Object -ExpandProperty InterfaceIndex -Unique).Count -gt 1
$context=$null
$dnsCount=$null
$profile=$null
try { $profile=Get-NetConnectionProfile -InterfaceIndex $iface -ErrorAction Stop | Select-Object -First 1 } catch {}
try { $dnsCount=@(Get-DnsClientServerAddress -InterfaceIndex $iface -ErrorAction Stop | ForEach-Object { $_.ServerAddresses } | Where-Object {$_}).Count } catch {}
if ($adapter) {
    $context=Get-Fingerprint ($adapter.InterfaceGuid.ToString()+'|'+[string]$profile.Name+'|'+($routes.NextHop -join ','))
}
Write-LabProgress 20 'Reading link quality without scanning nearby networks'
$radio=$null
$native=$false
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'PathCheck.cs') -ReferencedAssemblies 'System.dll','System.Core.dll'
    $native=$true
    if ($type -eq 'Wi-Fi') { $radio=[Tune.PathCheck]::Radio([Guid]$adapter.InterfaceGuid) }
} catch { if($External) {throw 'Windows could not load the link diagnostics. Try a local check or review PC Access policy.'} }
$proxy=Test-Proxy
$reason=if(-not $known){'unknown'}elseif (-not $routes.Count) {'offline'}elseif($tunnel){'tunnel'}elseif($multiple){'multiple'}elseif($type -notin 'Wi-Fi','Ethernet'){'unknown'}elseif($proxy -ne 'Direct' -and $External){'proxy'}elseif(-not $native){'unavailable'}else{''}
$result=[ordered]@{
    at=$started;ms=0;service=$service;kind=$type;index=$iface
    ipv4=($four.Count -gt 0);ipv6=($six.Count -gt 0)
    defaults=$routes.Count;multiple=$multiple;route=$context;power=$power;load=$load
    vpn=$tunnel;proxy=$proxy;known=$known;dnsCount=$dnsCount
    adapters=$adapters;radio=$radio
    rx=Get-Rate $adapter.ReceiveLinkSpeed
    tx=Get-Rate $adapter.TransmitLinkSpeed
    reason=$reason;gateway=@();reference=$null;target=$null
}
function Confirm-Path {
    try {
        $now=Get-RouteSet
        $live=@($now.four + $now.six)
        return (-not $now.split -and $live.Count -eq $routes.Count -and ($live.InterfaceIndex -join ',') -eq ($routes.InterfaceIndex -join ',') -and ($live.NextHop -join ',') -eq ($routes.NextHop -join ',') -and (Test-Proxy) -eq 'Direct')
    } catch {return $false}
}
if ($External -and -not $reason) {
    Write-LabProgress 33 'Sampling only the current default gateway'
    if (Confirm-Path) { $result.gateway=[Tune.PathCheck]::Router([string]$active.NextHop) } else { $result.reason='changed' }
    if (-not $result.reason) {
        Write-LabProgress 50 'Timing Windows DNS, ICMP and HTTPS for www.microsoft.com'
        if (Confirm-Path) { $result.reference=[Tune.PathCheck]::Check('reference',$result.ipv4,$result.ipv6) } else { $result.reason='changed' }
    }
    if (-not $result.reason) {
        Write-LabProgress 75 'Checking the selected service through Windows'
        if (Confirm-Path) { $result.target=[Tune.PathCheck]::Check($service,$result.ipv4,$result.ipv6) } else { $result.reason='changed' }
    }
    if (-not (Confirm-Path)) { $result.reason='changed' }
}
Write-LabProgress 96 'Checking the measurement window'
$result.endLoad=Get-Load
$result.ms=$since.ElapsedMilliseconds
Write-LabResult $result
