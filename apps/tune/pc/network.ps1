Write-LabProgress 15 'Reading Windows connection status'
$profiles=@()
try { $profiles=@(Get-NetConnectionProfile -ErrorAction Stop) } catch {}
$adapters=@(
    foreach ($a in (Get-NetAdapter -Physical -ErrorAction SilentlyContinue)) {
        $profile=$profiles | Where-Object InterfaceIndex -EQ $a.ifIndex | Select-Object -First 1
        [ordered]@{
            name=$a.Name
            device=$a.InterfaceDescription
            status=[string]$a.Status
            rate=[string]$a.LinkSpeed
            connection=[string]$profile.Name
            ipv4=[string]$profile.IPv4Connectivity
            ipv6=[string]$profile.IPv6Connectivity
            wireless=([int]$a.NdisPhysicalMedium -in 1,9 -or [string]$a.InterfaceDescription -match 'Wi-Fi|Wireless|802.11')
        }
    }
)
Write-LabProgress 60 'Checking active Wi-Fi signal'
$signal=$null
$ssid=$null
# Read current interfaces only. Never enumerate or request saved profiles.
try {
    $lines=@(& (Join-Path ([Environment]::SystemDirectory) 'netsh.exe') wlan show interfaces 2>$null)
    foreach($line in $lines) {
        if ($line -match '^\s*SSID\s*:\s*(.+?)\s*$') { $ssid=$Matches[1] }
        if ($line -match '^\s*(Signal|Signal strength|Signalstyrke)\s*:\s*(\d{1,3})\s*%') {
            if ([int]$Matches[2] -le 100) { $signal=[int]$Matches[2];break }
        }
    }
} catch {}
Write-LabResult @{adapters=$adapters;ssid=$ssid;signal=$signal;at=[DateTime]::UtcNow.ToString('o')}
