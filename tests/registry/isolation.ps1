# Only an ephemeral GitHub-hosted Windows VM may enter this scope. Never
# install rules, change audit settings or change firewall defaults locally.
function Assert-DisposableRunner {
  if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or
      $env:GITHUB_REPOSITORY -cne 'ThomasRohde/artifacts-lab' -or $env:RUNNER_OS -cne 'Windows' -or
      !$env:ImageVersion -or !$env:RUNNER_TEMP -or !(Get-Process 'Runner.Worker' -ErrorAction SilentlyContinue) -or
      (Test-Path -LiteralPath "$env:GITHUB_WORKSPACE\.git")) { throw 'Network isolation requires a fresh hosted Windows job without a checkout.' }
}
function Start-BlockedNetwork {
  Assert-DisposableRunner
  & $node "$PSScriptRoot\controls.mjs" before "$reports\controls.json"
  if($LASTEXITCODE){throw 'External connectivity baseline failed'}
  $script:profiles = @(Get-NetFirewallProfile -PolicyStore PersistentStore)
  $script:oldAllows = @(Get-NetFirewallRule -PolicyStore PersistentStore -Enabled True -Direction Outbound -Action Allow)
  $script:ruleGroup = 'ArtifactsLab-test-' + [guid]::NewGuid().ToString('N')
  $script:changedFirewall=$true
  # Only the Actions control plane and DNS client remain reachable externally.
  # The test's npm/Node, Setup, Electron, helpers and subprocesses get no
  # outbound allow rule. The sole registry is an in-VM loopback listener.
  foreach($bin in @(Get-Process -Name Runner.Listener,Runner.Worker -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Path -Unique)){
    if (!$bin -or (Split-Path $bin -Leaf) -notin 'Runner.Listener.exe','Runner.Worker.exe') {throw 'Expected runner service'}
    New-NetFirewallRule -DisplayName "$ruleGroup runner" -Group $ruleGroup -Program $bin -Direction Outbound -Action Allow -Protocol TCP -RemotePort 443 | Out-Null
  }
  foreach($transport in 'UDP','TCP'){
    New-NetFirewallRule -DisplayName "$ruleGroup DNS" -Group $ruleGroup -Program "$env:SystemRoot\System32\svchost.exe" -Service Dnscache -Direction Outbound -Action Allow -Protocol $transport -RemotePort 53 | Out-Null
  }
  if($oldAllows.Count){$oldAllows | Disable-NetFirewallRule | Out-Null}
  Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True -DefaultOutboundAction Block
  $actual=@(Get-NetFirewallProfile -PolicyStore ActiveStore | Select-Object Name,Enabled,DefaultOutboundAction)
  $actual | ConvertTo-Json | Set-Content -LiteralPath "$reports\firewall.json"
  if($actual.Count -ne 3 -or ($actual | Where-Object { !$_.Enabled -or $_.DefaultOutboundAction -ne 'Block' })){throw 'Outbound default deny is not active.'}
  $remaining=@(Get-NetFirewallRule -PolicyStore ActiveStore -Enabled True -Direction Outbound -Action Allow | Where-Object Group -ne $ruleGroup)
  if($remaining.Count){throw "Unexpected allow rules on disposable VM: $($remaining.Count)"}
  & auditpol.exe /set '/subcategory:Filtering Platform Connection' /success:enable /failure:enable
  if ($LASTEXITCODE){throw 'Cannot audit connections'}
  & auditpol.exe /set '/subcategory:File System' /success:enable /failure:enable
  if ($LASTEXITCODE){throw 'Cannot audit file reads'}
  & auditpol.exe /set '/subcategory:Process Creation' /success:enable
  if ($LASTEXITCODE){throw 'Cannot audit process tree'}
  & wevtutil.exe sl Microsoft-Windows-DNS-Client/Operational /e:true
  if ($LASTEXITCODE){throw 'Cannot audit DNS'}
  $script:controlStart=Get-Date
  & $node "$PSScriptRoot\controls.mjs" blocked "$reports\controls.json"
  if ($LASTEXITCODE){throw 'External addresses still reachable'}
  Start-Sleep -Seconds 1
  $events=@(Get-ConnectionEvidence $controlStart | Where-Object { $_.event -eq 5157 -and $_.process -eq 'node.exe' -and $_.port -eq '443' })
  $events | ConvertTo-Json | Set-Content -LiteralPath "$reports\denied-controls.json"
  if ($events.Count -lt 7){throw "Only $($events.Count) policy denials were independently observed."}
  Write-Check "Outbound default deny. $($events.Count) negative controls confirmed by Windows Filtering Platform."
  $script:auditStart=Get-Date
}
function Restore-RunnerNetwork {
  if(!$script:changedFirewall){return}
  Assert-DisposableRunner
  foreach($item in $profiles){
    Set-NetFirewallProfile -Profile $item.Name -DefaultOutboundAction $item.DefaultOutboundAction
  }
  if($oldAllows.Count){$oldAllows | Enable-NetFirewallRule | Out-Null}
  Get-NetFirewallRule -Group $ruleGroup | Remove-NetFirewallRule
  $script:changedFirewall=$false
}
function Get-EventFields($Event) {
  $fields=@{}
  foreach ($value in ([xml]$Event.ToXml()).Event.EventData.Data) { $fields[$value.Name]=$value.'#text' }
  return $fields
}
function Get-ConnectionEvidence([datetime]$From) {
  $events=Get-WinEvent -FilterHashtable @{LogName='Security';Id=5156,5157;StartTime=$From} -ErrorAction SilentlyContinue
  foreach($entry in $events){
    $fields=Get-EventFields $entry
    $binary=[IO.Path]::GetFileName($fields.Application)
    if($binary -notmatch '^(node|Artifacts Lab|setup|VerifyRuntime|LabDevices|LabPlayer|LabAudio|LabGateway|esbuild|copilot|codex|claude|agy|Artifacts-Lab-[0-9.]+-Setup-x64)\.exe$'){continue}
    [pscustomobject]@{time=$entry.TimeCreated.ToString('o');event=$entry.Id;process=$binary;address=$fields.DestAddress;port=$fields.DestPort}
  }
}
function Watch-PersonalFolder([string]$Path) {
  if(!$script:changedFirewall){return}
  Assert-DisposableRunner
  if($Path -ne "$state\Profiles\Personal"){throw 'Expected synthetic Personal folder'}
  $marker=Join-Path $Path 'host-version.txt'
  $who=[Security.Principal.WindowsIdentity]::GetCurrent().User
  # Apply the SACL explicitly on the existing marker too. Inheritable
  # directory rules alone may not reach files already present on disk.
  foreach($target in $Path,$marker){
    $acl=Get-Acl -Audit -LiteralPath $target
    $inherit=if($target -eq $Path){'ContainerInherit,ObjectInherit'}else{'None'}
    $acl.AddAuditRule([Security.AccessControl.FileSystemAuditRule]::new($who,'FullControl',$inherit,'None','Success,Failure'))
    Set-Acl -LiteralPath $target -AclObject $acl
    $applied=Get-Acl -Audit -LiteralPath $target
    if(!$applied.GetAuditRules($true,$true,[Security.Principal.SecurityIdentifier]).Count){throw 'Missing test SACL'}
  }
  # Use an event ID boundary, not a second timestamp. Get-WinEvent can
  # include earlier events from the same second in a StartTime filter.
  $script:readStart=(Get-Date).AddSeconds(-1)
  $script:controlEvents=@(Invoke-FileControl)
  $script:beforeWork=(Get-WinEvent -LogName Security -MaxEvents 1).RecordId
  Write-Check "Windows file audit confirmed Node opened the synthetic marker. Control records $($controlEvents.record -join ', '), boundary $beforeWork."
}
function Invoke-FileControl {
  $marker=Join-Path $state 'Profiles\Personal\host-version.txt'
  $controlProcess=& $node -e "require('node:fs').readFileSync(process.argv[1]); console.log(process.pid)" "$marker"
  if($LASTEXITCODE -or $controlProcess -notmatch '^\d+$'){throw 'Cannot exercise synthetic marker'}
  $deadline=(Get-Date).AddSeconds(12)
  do {
    Start-Sleep -Milliseconds 500
    $control=@(Get-PersonalReads $readStart | Where-Object { $_.process -ieq 'node.exe' -and $_.marker -and $_.pid -eq [int]$controlProcess })
  } until(4663 -in $control.event -or (Get-Date) -ge $deadline)
  if(4663 -notin $control.event){throw "File audit missed the canary read by test PID $controlProcess"}
  return $control
}
function Get-PersonalReads([datetime]$From) {
  $events=Get-WinEvent -FilterHashtable @{LogName='Security';Id=4663,4656;StartTime=$From} -ErrorAction SilentlyContinue
  # Object names can use the NT device path instead of a drive letter.
  $suffix='\'+[IO.Path]::GetFileName($state)+'\Profiles\Personal'
  foreach($entry in $events){
    $fields=Get-EventFields $entry
    $binary=[IO.Path]::GetFileName($fields.ProcessName)
    if($fields.ObjectName -like "*$suffix*" -and $binary -match '^(node|Artifacts Lab|setup|VerifyRuntime)\.exe$'){
      [pscustomobject]@{
        record=$entry.RecordId; time=$entry.TimeCreated.ToString('o'); event=$entry.Id
        process=$binary; pid=[int]$fields.ProcessId; marker=$fields.ObjectName -like '*\host-version.txt'
        mask=$fields.AccessMask
      }
    }
  }
}
function Confirm-WorkOnly {
  if(!$script:changedFirewall){return}
  Start-Sleep -Seconds 2
  $afterWork=(Get-WinEvent -LogName Security -MaxEvents 1).RecordId
  $endControl=@(Invoke-FileControl)
  $all=@(Get-PersonalReads $readStart)
  $all | ConvertTo-Json | Set-Content -LiteralPath "$reports\file-events.json"
  if($beforeWork -ge $afterWork -or $endControl[0].record -le $afterWork -or
      @($controlEvents | Where-Object { $_.record -notin $all.record }).Count){throw 'File audit coverage incomplete'}
  $reads=@($all | Where-Object { $_.record -gt $beforeWork -and $_.record -le $afterWork })
  Write-Check "Work launch between security records $beforeWork and $afterWork. Second control records $($endControl.record -join ', ')."
  if($reads.Count){throw "Work accessed protected Personal profile resources: $($reads | ConvertTo-Json -Compress)"}
  Write-Check 'File audit detected the deliberate Node marker read and zero Personal accesses by Work.'
}
function Complete-NetworkAudit {
  param([switch]$BrowserWork)
  Start-Sleep -Milliseconds 900
  $events=@(Get-ConnectionEvidence $auditStart)
  $events | ConvertTo-Json | Set-Content -LiteralPath "$reports\connections.json"
  $outside=@($events | Where-Object { $_.address -notmatch '^(127\.|::1$|::ffff:127\.|0\.0\.0\.0$|::$)' })
  if ($outside.Count) {throw "Unexpected external network activity from product or npm: $($outside.Count) events"}
  if(!($events | Where-Object { $_.event -eq 5156 -and $_.process -eq 'node.exe' -and $_.port -eq ([uri]$registry).Port })) {throw 'Connection audit did not see the registry'}
  $processes=@{}
  $processes[$mirror.Id]='node.exe'
  # Correlate DNS ETW events to tested processes. Exclude runner.ts and
  # control-plane queries from unrelated Windows services on the same VM.
  foreach($entry in @(Get-WinEvent -FilterHashtable @{LogName='Security';Id=4688;StartTime=$auditStart} -Oldest -ErrorAction SilentlyContinue)){
    $fields=Get-EventFields $entry
    $binary=[IO.Path]::GetFileName($fields.NewProcessName)
    if($binary -match '^(node|Artifacts Lab|setup|VerifyRuntime|LabDevices|LabPlayer|LabAudio|LabGateway|esbuild|copilot|codex|claude|agy)\.exe$' -or $processes.ContainsKey([int]$fields.ProcessId)){
      $processes[[int]$fields.NewProcessId]=$binary
    }
  }
  $processes.Values | Sort-Object -Unique | Set-Content -LiteralPath "$reports\programs.txt"
  if($BrowserWork){
    if('node.exe' -notin $processes.Values -or 'chrome.exe' -notin $processes.Values -or 'msedge.exe' -notin $processes.Values){throw 'Missing Node or existing browser process evidence'}
    $unexpectedPrograms=@($processes.Values | Where-Object {$_ -match '^(Artifacts Lab|setup|VerifyRuntime|LabDevices|LabPlayer|LabAudio|LabGateway|esbuild|copilot|codex|claude|agy|powershell|pwsh|csc|msbuild|python|dotnet|electron)\.exe$'})
    if($unexpectedPrograms.Count){throw "Unexpected programs: $unexpectedPrograms"}
  }elseif('Artifacts Lab.exe' -notin $processes.Values -or 'setup.exe' -notin $processes.Values){throw 'Process audit did not see both setup and Lab'}
  $dns=Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-DNS-Client/Operational';StartTime=$auditStart;Id=3006,3008,3010} -ErrorAction SilentlyContinue
  $unexpected=@(foreach($row in $dns){
    if(!$processes.ContainsKey([int]$row.ProcessId)){continue}
    $data=Get-EventFields $row
    if($data.QueryName -match '(^|\.)(github\.com|githubusercontent\.com|npmjs\.org)\.?$'){ $data.QueryName }
  })
  if($unexpected.Count){throw "Unexpected DNS queries: $($unexpected | Sort-Object -Unique)"}
  Write-Check "Recorded $($events.Count) scoped WFP events. Zero external product or npm connection attempts. Zero GitHub or public npm lookups."
  & $node "$PSScriptRoot\controls.mjs" after "$reports\controls.json"
  if($LASTEXITCODE){throw 'Deny controls failed at test end'}
}
