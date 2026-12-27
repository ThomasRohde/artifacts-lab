Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
function Get-LabElement([System.Diagnostics.Process]$Process,[string]$Name,[int]$Seconds=20) {
 $deadline=(Get-Date).AddSeconds($Seconds)
 do {
 $Process.Refresh()
 if($Process.HasExited){throw "Lab closed with code $($Process.ExitCode)"}
 if($Process.MainWindowHandle -ne 0){
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($Process.MainWindowHandle)
 if($root){
 $condition=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$Name)
 # The native overlay also exposes a "Close" button. Limit dialog actions to
 # web content so the test cannot send the host to the tray by accident.
 if($Name -eq 'Close'){
 $document=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Document)
 $root=$root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$document)
 if(!$root){Start-Sleep -Milliseconds 250;continue}
 }
 $found=$root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$condition)
 if($found){return $found}
 }
 }
 Start-Sleep -Milliseconds 250
 }while((Get-Date) -lt $deadline)
 throw "No control named $Name appeared in test app $($Process.Id)"
}
function Invoke-LabControl([System.Diagnostics.Process]$Process,[string]$Name){
 $el=Get-LabElement $Process $Name
 if(!$el.Current.IsEnabled){throw "$Name is disabled"}
 $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Stop-LabTest([System.Diagnostics.Process]$Process,[string]$Profile='Personal'){
 Invoke-LabControl $Process 'Settings'
 Invoke-LabControl $Process "Quit $Profile"
 if(!$Process.WaitForExit(15000)){throw 'Lab did not quit'}
}
function Get-LabTestPath([string]$TestRoot) {
 $dir=[System.IO.Path]::GetFullPath($TestRoot)
 $tmp=[System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd('\')
 if(([System.IO.Path]::GetDirectoryName($dir) -ne $tmp) -or ((Split-Path $dir -Leaf) -notmatch '^ArtifactsLab-test-[\w-]+$')){throw 'Expected isolated profile path'}
 return $dir
}
