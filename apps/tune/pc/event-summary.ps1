# Local counts only. Avoid event messages, paths, command arguments and report bodies.
function Get-EventWindow([hashtable]$Filter,[int]$Limit) {
    $rows=@()
    $readable=$true
    try {
        $rows=@(Get-WinEvent -FilterHashtable $Filter -MaxEvents ($Limit+1) -ErrorAction Stop)
    } catch {
        if ($_.FullyQualifiedErrorId -notmatch 'NoMatchingEventsFound') { $readable=$false }
    }
    return @{ok=$readable;more=($rows.Count -gt $Limit);rows=@($rows|Select-Object -First $Limit)}
}
function Get-BootSamples {
    $source='Microsoft-Windows-Diagnostics-Performance/Operational'
    try { $log=Get-WinEvent -ListLog $source -ErrorAction Stop; if (-not $log.IsEnabled) {return @{ok=$false;samples=@()}} } catch {return @{ok=$false;samples=@()}}
    $history=Get-EventWindow @{LogName=$source;Id=100;StartTime=(Get-Date).AddDays(-30)} 8
    $samples=@(
        foreach($row in $history.rows) {
            try {
                [xml]$xml=$row.ToXml()
                $fields=@{}
                foreach ($item in $xml.Event.EventData.Data) {
                    $field=$item.GetAttribute('Name')
                    if ($field -in 'BootTime','MainPathBootTime','BootPostBootTime','BootNumStartupApps') { $fields[$field]=[int]$item.InnerText }
                }
                if($fields.BootTime -gt 0) {
                    @{at=$row.TimeCreated.ToUniversalTime().ToString('o');total=$fields.BootTime;main=$fields.MainPathBootTime;post=$fields.BootPostBootTime;apps=$fields.BootNumStartupApps}
                }
            } catch {}
        }
    )
    return @{ok=$history.ok;samples=$samples}
}
function Get-EventCount([string]$Log,[string]$Provider,[int]$Id,[int]$Days) {
    $history=Get-EventWindow @{LogName=$Log;ProviderName=$Provider;Id=$Id;StartTime=(Get-Date).AddDays(-$Days)} 150
    if(-not $history.ok) {return $null}
    $rows=$history.rows
    $last=$null
    if ($rows.Count) {$last=$rows[0].TimeCreated.ToUniversalTime().ToString('o')}
    $daily=@($rows|Group-Object -Property {$_.TimeCreated.Date} | ForEach-Object {$_.Count})
    return @{count=$rows.Count;last=$last;days=$daily.Count;more=$history.more}
}
