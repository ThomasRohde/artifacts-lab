# No caller-provided URI or executable is evaluated.
$uri=switch ($LabInput.page) {
    'startup' { 'ms-settings:startupapps' }
    'apps' { 'ms-settings:appsfeatures' }
    'update' { 'ms-settings:windowsupdate' }
    'network' { 'ms-settings:network-status' }
    default { throw 'Choose a supported Windows settings page.' }
}
Start-Process -FilePath $uri
Write-LabResult @{requested=$true}
