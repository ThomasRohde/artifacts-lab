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
                if ($f.Extension -eq '.lnk' -and ([int]$f.Attributes -band 0x441407) -eq 0) { $mode=$where.mode }
                @{name=$f.Name;scope=$where.scope;mode=$mode;stamp=(Get-ShortcutTag $f);location=$where.path}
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
Write-LabResult @{entries=$rows;startup=$startup;inactive=$inactive}
