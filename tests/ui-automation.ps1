Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
function Get-LabElement([System.Diagnostics.Process]$Process,[string]$Name,[int]$Seconds=20) {
 $deadline=(Get-Date).AddSeconds($Seconds)
 do {
 $Process.Refresh()
 if($Process.HasExited){throw "Lab closed with code $($Process.ExitCode)"}
 if($Process.MainWindowHandle -eq [IntPtr]::Zero){
   Show-LabFixture $Process 'Artifacts Lab · Personal'
   Show-LabFixture $Process 'Artifacts Lab Setup'
   Show-LabFixture $Process 'Upgrade Personal to Artifacts Lab 2.0?'
 }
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

# Only expose the interactive fixture under test. Background helpers always stay hidden.
if(!('LabInteractiveFixture' -as [type])){
 Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class LabInteractiveFixture {
 public delegate bool Visit(IntPtr hwnd, IntPtr extra);
 [DllImport("user32.dll")] static extern bool EnumWindows(Visit fn, IntPtr extra);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder title, int size);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int how);
 public static void Show(uint pid, string title) { FindHidden(pid,title,true); }
 public static bool FindHidden(uint pid, string title, bool reveal) {
   bool found=false;
   EnumWindows(delegate(IntPtr hwnd,IntPtr extra) {
      uint owner;
      GetWindowThreadProcessId(hwnd,out owner);
      if(owner!=pid) return true;
      var name = new StringBuilder(240);
      if(GetWindowText(hwnd,name,name.Capacity)==0) return true;
      if(title!=null && name.ToString()==title && !IsWindowVisible(hwnd)) {
         found=true;
         if(reveal) ShowWindowAsync(hwnd,5);
         return false;
      }
      return true;
   }, IntPtr.Zero);
   return found;
 }
}
"@
}
function Show-LabFixture([System.Diagnostics.Process]$Client,[string]$Title) {
 if(!$env:ARTIFACTS_LAB_TEST_ROOT -or $Client.HasExited){return}
 $dir=Get-LabTestPath $env:ARTIFACTS_LAB_TEST_ROOT
 $builds=[System.IO.Path]::GetFullPath("$PSScriptRoot\..\release\")
 if($Client.Path -and ($Client.Path.StartsWith("$dir\Programs\Artifacts Lab\") -or $Client.Path.StartsWith($builds))){
   [LabInteractiveFixture]::Show($Client.Id, $Title)
 }
}
function Show-LabShortcut([string]$Exe,[string]$Title='Artifacts Lab · Personal'){
 Get-Process -Name 'Artifacts Lab' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Exe -and [IntPtr]::Zero -eq $_.MainWindowHandle } | ForEach-Object { Show-LabFixture $_ $Title }
}
