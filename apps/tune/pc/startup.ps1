. (Join-Path $PSScriptRoot 'startup-tools.ps1')
$startup=[Environment]::GetFolderPath('Startup')
$inactive=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Tune my PC - Paused shortcuts'
$rows=@(
    foreach ($where in @(
        @{path=$startup;scope='My Startup folder';mode='disable'},
        @{path=$inactive;scope='Paused by Tune';mode='restore'},
        @{path=[Environment]::GetFolderPath('CommonStartup');scope='Shared Startup folder';mode=''}
    )){
        try {
            Confirm-LocalFolder $where.path
            foreach($f in (Get-ChildItem -LiteralPath $where.path -File -ErrorAction Stop)){
                if ($f.Name -eq 'desktop.ini') { continue }
                $mode=''
                $stamp=''
                if ($where.mode -and $f.Extension -eq '.lnk') {
                    try { $stamp=Get-ShortcutTag $f; $mode=$where.mode } catch { $stamp='' }
                }
                @{name=$f.Name;scope=$where.scope;mode=$mode;stamp=$stamp;location=$where.path}
            }
        } catch { }
    }
    foreach ($scope in 'HKCU','HKLM'){
        foreach ($area in 'Software\Microsoft\Windows\CurrentVersion\Run','SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'){
            try {
                $key=Get-Item -LiteralPath ($scope+':\'+$area) -ErrorAction Stop
                foreach($name in $key.GetValueNames()){
                    if($name){ @{name=$name;scope=if($scope -eq 'HKCU'){'My sign-in'}else{'All users'};location=$scope+'\'+$area;mode='';stamp=''} }
                }
            } catch {}
        }
    }
)
. (Join-Path $PSScriptRoot 'event-summary.ps1')
Write-LabProgress 80 'Reading recorded boot timings where Windows allows it'
$boot=Get-BootSamples
Write-LabResult @{boot=$boot;entries=$rows;startup=$startup;inactive=$inactive}
