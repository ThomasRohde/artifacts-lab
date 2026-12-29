$paths = [string[]]@($LabInput.paths)
Write-LabProgress 0 "Preparing local metadata scan"
Add-Type -Path (Join-Path $PSScriptRoot 'Storage.cs') -ReferencedAssemblies 'System.Web.Extensions.dll','System.Core.dll','System.dll'
$result = [Tune.Storage]::new().Measure($paths)
[Console]::WriteLine('::lab::{"type":"result","data":' + $result + '}')
