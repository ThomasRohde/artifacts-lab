# Deliberate, single-item map selection. A separate remove approval is required
# for each call. There is no permanent deletion path in this operation.
$path = [string]$LabInput.path
$result = [ordered]@{path=$path;local=[long]$LabInput.local;ok=$false;state='Kept';detail='';key='';token=''}
$drives = @()
$changed = $null
Write-LabProgress 0 'Checking the selected item'
Add-Type -Path @((Join-Path $PSScriptRoot 'Storage.cs'), (Join-Path $PSScriptRoot 'Recycle.cs')) -ReferencedAssemblies 'System.Web.Extensions.dll','System.Core.dll','System.dll'
try {
    $item = [Tune.Storage]::new().ReadSelection($path)
    $drives = @([ordered]@{drive=$path.Substring(0,3);before=[Tune.Disposal]::Free($path);after=-1})
    if ($item.key -cne $LabInput.key -or $item.stamp -cne $LabInput.stamp -or
        $item.folder -ne ($LabInput.kind -eq 'folder') -or
        ($item.risks -band (-bnot [int]$LabInput.risks)) -ne 0 -or
        $item.skipped -gt [int]$LabInput.skipped) {
        $result.state='Changed'
        $result.detail='The item changed since this map was saved. Review the current item before trying again.'
        $changed=$item
    } else {
        $result.key=$item.key
        Write-LabProgress 90 'Moving the selected item to the Recycle Bin' @{drives=$drives;current=$path}
        $result.token=[Tune.Disposal]::RecycleSelection($path,$item.key)
        if ($result.token) {
            $result.state='Recycled'
            $result.ok=$true
            $result.detail='Windows returned the matching Recycle Bin item.'
        } else {
            $result.state='Check Recycle Bin'
            $result.detail='The item left its original location. Check Windows Recycle Bin for recovery.'
        }
    }
} catch {
    $result.detail=$_.Exception.GetBaseException().Message
}
if ($drives.Count) { $drives[0].after=[Tune.Disposal]::Free($path) }
Write-LabProgress 100 $result.state @{row=$result;drives=$drives}
Write-LabResult @{rows=@($result);drives=$drives;action='recycle';changed=$changed}
