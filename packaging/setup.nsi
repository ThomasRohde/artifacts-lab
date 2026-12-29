Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
Name "Artifacts Lab"
OutFile "${OUTPUT}"
Icon "..\dist\icons\lab.ico"
UninstallIcon "..\dist\icons\lab.ico"
SetCompressor /SOLID lzma
SetCompressorDictSize 32
ShowInstDetails nevershow
InstallDir "$LOCALAPPDATA\Programs\Artifacts Lab"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "Artifacts Lab"
VIAddVersionKey /LANG=1033 "FileDescription" "Artifacts Lab installer"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Artifacts Lab - local build"
VIAddVersionKey /LANG=1033 "ProductVersion" "${VERSION}"
!define MUI_ICON "..\dist\icons\lab.ico"
!define MUI_UNICON "..\dist\icons\lab.ico"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!include "WordFunc.nsh"
!include "nsDialogs.nsh"
!define REGROOT "Software\Microsoft\Windows\CurrentVersion\Uninstall\ArtifactsLab"
!define RUNTIME "$INSTDIR\Versions\${BUILD}"
!define APP "${RUNTIME}\Artifacts Lab.exe"
!define LINK "$StartFolder\Artifacts Lab.lnk"
!define PROFILE "--lab-profile=Personal"

Var TestRoot
Var StartFolder
Var Only
Var Stage
Var State
Var Choice
Var Target
Var Installed
Var ProfileVersion
Var TitleText
Var ActionText
Var Description
Var Note
Var Sheet
Var Logo
Var Detail
Var Integrity
Var SavedBuild
Var Migration
Var FromVersion

ManifestDPIAware true
BrandingText " "
!insertmacro MUI_PAGE_INIT
!insertmacro MUI_PAGE_FUNCTION_FULLWINDOW
Page custom Welcome ContinueSetup
!define MUI_PAGE_CUSTOMFUNCTION_SHOW Progress
!insertmacro MUI_PAGE_INSTFILES
Page custom Finish OpenLab
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Stamp the staged link before registration. Windows groups Start, Search and
; the running Personal window by this identity, even before the first toast.
Function StampStartLink
  StrCpy $9 "failed"
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Load} $1 '("$StartFolder\Lab-${BUILD}.lnk",${STGM_READWRITE}).r2'
      ${If} $2 = 0
        ${IUnknown::QueryInterface} $0 '("${IID_IPropertyStore}",.r3)'
        ${If} $3 P<> 0
          System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r4'
          System::Call '*(&w64 "ArtifactsLab.Personal")p.r6'
          ; VT_LPWSTR borrows the string until SetValue has copied it.
          System::Call '*(&i2 ${VT_LPWSTR},&i6,p r6,p 0)p.r5'
          ${IPropertyStore::SetValue} $3 '($4,$5).r2'
          System::Free $5
          System::Free $6
          System::Free $4
          ${If} $2 = 0
            ${IPropertyStore::Commit} $3 '().r2'
            ${If} $2 = 0
              ${IPersistFile::Save} $1 '("$StartFolder\Lab-${BUILD}.lnk",1).r2'
              ${If} $2 = 0
                StrCpy $9 "ok"
              ${EndIf}
            ${EndIf}
          ${EndIf}
          ${IUnknown::Release} $3 ""
        ${EndIf}
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
FunctionEnd

; Read the shell link without executing it or asking Windows to resolve a missing file.
Function InspectLink
  StrCpy $Target ""
  StrCpy $3 ""
  StrCpy $4 ""
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Load} $1 '("${LINK}",0).r2'
      ${If} $2 = 0
        ${IShellLink::GetPath} $0 '(.r3,${NSIS_MAX_STRLEN},0,4).r2'
        ${If} $2 = 0
          ${IShellLink::GetArguments} $0 '(.r4,${NSIS_MAX_STRLEN}).r2'
          ${If} $2 = 0
          ${AndIf} $4 == "${PROFILE}"
            StrCpy $Target $3
          ${EndIf}
        ${EndIf}
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
FunctionEnd

; A filename alone is never permission to replace a shortcut or uninstaller.
Function Detect
  StrCpy $State "conflict"
  StrCpy $Target ""
  StrCpy $Installed ""
  StrCpy $Migration "no"
  StrCpy $Integrity "absent"
  IfFileExists "$INSTDIR\Artifacts Lab.exe" done
  IfFileExists "${RUNTIME}\*.*" 0 inspectStart
  nsExec::Exec /TIMEOUT=60000 '"$PLUGINSDIR\VerifyRuntime.exe" "${RUNTIME}"'
  Pop $Integrity
  StrCmp $Integrity "0" inspectStart
  StrCmp $Integrity "10" inspectStart done
inspectStart:
  IfFileExists "${LINK}" owned
  IfFileExists "$INSTDIR\Uninstall.exe" done
  ${If} $TestRoot == ""
    ReadRegStr $0 HKCU "${REGROOT}" "UninstallString"
    StrCmp $0 "" +2
    Return
  ${EndIf}
  StrCmp $Integrity "10" done
  StrCpy $State "install"
  IfFileExists "${APP}" 0 checkProfile
  StrCpy $State "register"
  Goto checkProfile
owned:
  IfFileExists "$INSTDIR\Uninstall.exe" 0 done
  ${If} $TestRoot == ""
    ReadRegStr $0 HKCU "${REGROOT}" "InstallLocation"
    StrCmp $0 "$INSTDIR" 0 done
    ReadRegStr $0 HKCU "${REGROOT}" "UninstallString"
    StrCmp $0 '"$INSTDIR\Uninstall.exe"' 0 done
  ${EndIf}
  ClearErrors
  Call InspectLink
  StrCmp $Target "" done
  ${If} $Target == "${APP}"
    StrCpy $Installed "${VERSION}"
    ${If} $Integrity == "10"
      StrCpy $State "repair"
    ${ElseIf} $Integrity == "0"
      StrCpy $State "current"
    ${EndIf}
    Goto checkProfile
  ${EndIf}
  StrCmp $Integrity "10" done
  ${GetParent} "$Target" $0
  ${GetFileName} "$0" $1
  StrCmp $Target "$INSTDIR\Versions\$1\Artifacts Lab.exe" 0 done
  IfFileExists "$0\resources\app.asar" 0 done
  ClearErrors
  FileOpen $2 "$0\.lab-build" r
  IfErrors done
  FileRead $2 $3 13
  FileClose $2
  StrCmp $3 "Artifacts Lab" 0 done
  ClearErrors
  GetDLLVersion "$Target" $2 $3
  IfErrors done
  IntOp $4 $2 >> 16
  IntOp $5 $2 & 65535
  IntOp $6 $3 >> 16
  StrCpy $Installed "$4.$5.$6"
  StrCpy $4 $1 -13
  StrCmp $4 "$Installed" 0 done
  ${VersionCompare} "$Installed" "${VERSION}" $2
  ${If} $2 == 1
    StrCpy $State "newer"
  ${ElseIf} $2 == 2
    StrCpy $State "upgrade"
    StrCpy $3 $Installed 2
    ${If} $3 == "1."
      StrCpy $Migration "yes"
    ${EndIf}
  ${EndIf}
checkProfile:
  ; Even a portable or npm launch may have moved Personal past this installer.
  ClearErrors
  FileOpen $0 "$ProfileVersion" r
  IfErrors done
  FileRead $0 $1 32
  FileClose $0
  StrCpy $3 $1 2
  ${If} $3 == "1."
    StrCpy $Migration "yes"
  ${EndIf}
  ${VersionCompare} "$1" "${VERSION}" $2
  ${If} $2 == 1
    ${VersionCompare} "$1" "$Installed" $2
    ${If} $2 == 1
      StrCpy $State "protected"
    ${EndIf}
  ${EndIf}
done:
  ClearErrors
FunctionEnd

Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This build requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Artifacts Lab"
  StrCpy $StartFolder "$SMPROGRAMS\Artifacts Lab"
  StrCpy $ProfileVersion "$LOCALAPPDATA\Artifacts Lab\Profiles\Personal\host-version.txt"
  ReadEnvStr $TestRoot "ARTIFACTS_LAB_TEST_ROOT"
  ${If} $TestRoot != ""
    GetFullPathName $TestRoot "$TestRoot"
    ${GetParent} "$TestRoot" $1
    GetFullPathName $2 "$TEMP"
    ${GetFileName} "$TestRoot" $0
    StrCpy $0 $0 18
    ${If} $1 != $2
    ${OrIf} $0 != "ArtifactsLab-test-"
      SetErrorLevel 3
      Abort
    ${EndIf}
    StrCpy $INSTDIR "$TestRoot\Programs\Artifacts Lab"
    StrCpy $StartFolder "$TestRoot\Start Menu\Artifacts Lab"
    StrCpy $ProfileVersion "$TestRoot\Profiles\Personal\host-version.txt"
  ${EndIf}
  InitPluginsDir
  File /oname=$PLUGINSDIR\VerifyRuntime.exe "..\out\VerifyRuntime.exe"
  StrCpy $Only "no"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/ProvisionOnly" $R1
  ${IfNot} ${Errors}
    StrCpy $Only "yes"
    ; Serialize first extraction for this build across npx and profiles.
    ; Windows releases the mutex automatically on exit or interruption.
    System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\ArtifactsLab-${BUILD}") p.r7'
    StrCmp $7 0 lockFailed
    System::Call 'kernel32::WaitForSingleObject(p r7, i 180000) i.r8'
    StrCmp $8 0 locked
    StrCmp $8 128 locked
lockFailed:
    SetErrorLevel 2
    Abort
locked:
    Return
  ${EndIf}
  Call Detect
  StrCpy $Choice $State
  ; The registered Lab already asked the user to Update & restart, verified
  ; the package and launched this exact installer from its private update cache.
  ; Other launches, including silent setup, keep the full confirmation path.
  StrCpy $FromVersion ""
  IfSilent normalSetup
  StrCmp $Choice "upgrade" 0 normalSetup
  StrCmp $Migration "no" 0 normalSetup
  ; Lab 2.0 introduced Update & restart. Later versions also confirm in Lab.
  ${VersionCompare} "$Installed" "2.0.0" $0
  StrCmp $0 "2" normalSetup
  StrCmp $R0 "/LabUpdateFrom=$Installed" 0 normalSetup
  ${GetParent} "$ProfileVersion" $0
  StrCmp $EXEDIR "$0\Updates" 0 normalSetup
  StrCmp $EXEFILE "Artifacts-Lab-${VERSION}-Setup-x64.exe" 0 normalSetup
  StrCpy $FromVersion "$Installed"
normalSetup:
FunctionEnd

Function RenderPage
  nsDialogs::Create 1044
  Pop $Sheet
  SetCtlColors $Sheet "" "FFFFFF"
  ${NSD_CreateIcon} 20u 18u 26u 26u ""
  Pop $0
  SetCtlColors $0 "" "FFFFFF"
  ${NSD_SetIconFromInstaller} $0 $Logo
  ${NSD_CreateLabel} 48u 21u 245u 18u "Artifacts Lab"
  Pop $0
  CreateFont $1 "Segoe UI" 12 600
  SendMessage $0 ${WM_SETFONT} $1 0
  SetCtlColors $0 "192337" "FFFFFF"
  ${NSD_CreateLabel} 20u 59u 282u 27u "$TitleText"
  Pop $0
  CreateFont $1 "Segoe UI" 17 600
  SendMessage $0 ${WM_SETFONT} $1 0
  SetCtlColors $0 "182137" "FFFFFF"
  ${NSD_CreateLabel} 21u 92u 274u 46u "$Description"
  Pop $0
  CreateFont $1 "Segoe UI" 10 400
  SendMessage $0 ${WM_SETFONT} $1 0
  SetCtlColors $0 "414E65" "FFFFFF"
  ${NSD_CreateLabel} 21u 148u 274u 34u "$Note"
  Pop $Detail
  CreateFont $1 "Segoe UI" 9 500
  SendMessage $Detail ${WM_SETFONT} $1 0
  SetCtlColors $Detail "335FC1" "FFFFFF"
  Call muiPageLoadFullWindow
  GetDlgItem $0 $HWNDPARENT 3
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$ActionText"
  GetDlgItem $0 $HWNDPARENT 2
  ${If} $ActionText == "Open Lab"
    EnableWindow $0 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Close"
  ${ElseIf} $ActionText == "Close"
    ShowWindow $0 ${SW_HIDE}
  ${EndIf}
  nsDialogs::Show
  Call muiPageUnloadFullWindow
  ${NSD_FreeIcon} $Logo
FunctionEnd

Function Welcome
  ${If} $FromVersion != ""
    ; Wait briefly for the previous Lab to finish closing, including its
    ; renderer processes. Never stop applications or switch a busy target.
    StrCpy $R2 50
waitForLab:
    Call TargetIdle
    ${If} $0 == "yes"
      Abort
    ${EndIf}
    Sleep 200
    IntOp $R2 $R2 - 1
    IntCmp $R2 0 showWizard showWizard waitForLab
showWizard:
    StrCpy $FromVersion ""
  ${EndIf}
  StrCpy $ActionText "Open Lab"
  StrCpy $Note "Version $Installed for Windows"
  ${If} $Choice == "current"
    StrCpy $TitleText "You're up to date"
    StrCpy $Description "Open your library now, or find Artifacts Lab in the Start menu when you're ready."
  ${ElseIf} $Choice == "newer"
    StrCpy $TitleText "You have a newer version"
    StrCpy $Description "This installer is for ${VERSION}. Open your installed copy to continue."
  ${ElseIf} $Choice == "repair"
    StrCpy $TitleText "Repair Artifacts Lab"
    StrCpy $Description "Some program files are missing or have changed. Quit Lab from the system tray to replace this build with a verified copy."
    StrCpy $Note "Your apps and settings stay in place. Setup keeps the damaged folder for recovery."
    StrCpy $ActionText "Repair"
  ${ElseIf} $Choice == "upgrade"
    StrCpy $TitleText "Update Artifacts Lab"
    StrCpy $Description "Your apps, data and settings stay in place. If Lab is open, quit it from the system tray before updating."
    StrCpy $Note "From version $Installed to ${VERSION}"
    StrCpy $ActionText "Update"
  ${ElseIf} $Choice == "register"
    StrCpy $TitleText "Add Lab to Start"
    StrCpy $Description "Setup found Artifacts Lab ${VERSION} on this PC. Use the existing copy and add a shortcut to the Start menu."
    StrCpy $Note "Your library and settings stay in place."
    StrCpy $ActionText "Add to Start"
  ${ElseIf} $Choice == "install"
    StrCpy $TitleText "Install Artifacts Lab"
    StrCpy $Description "Create and run your own Windows apps. Setup adds Artifacts Lab to the Start menu for this Windows account."
    StrCpy $Note "Version ${VERSION} for Windows x64"
    StrCpy $ActionText "Install"
  ${Else}
    StrCpy $ActionText "Close"
    StrCpy $Note "Setup hasn't changed any files."
    ${If} $Choice == "protected"
      StrCpy $TitleText "Your library needs a newer Lab"
      StrCpy $Description "Reopen the copy you used most recently, or run its installer. This version is too old for your Personal library."
    ${Else}
      StrCpy $TitleText "Check your installation"
      StrCpy $Description "Setup couldn't verify an existing shortcut or program file. Check Artifacts Lab in Windows Settings under Apps before trying again."
    ${EndIf}
  ${EndIf}
  ${If} $Migration == "yes"
  ${AndIf} $Choice != "conflict"
  ${AndIf} $Choice != "protected"
  ${AndIf} $Choice != "newer"
  ${AndIf} $Choice != "repair"
    StrCpy $Description "Your 1.x apps pause for review. Lab asks before backing up and upgrading each library. Older versions cannot open upgraded libraries."
    StrCpy $Note "Version ${VERSION}  -  Quit Lab from the tray first. Review permissions and schedules again after upgrading."
    ${If} $Choice == "upgrade"
      StrCpy $ActionText "Update to 2.0"
    ${EndIf}
  ${EndIf}
  Call RenderPage
FunctionEnd

Function OpenLab
  ClearErrors
  ${GetParent} "$Target" $0
  SetOutPath "$0"
  Exec '"$Target" ${PROFILE}'
  IfErrors 0 opened
  MessageBox MB_ICONEXCLAMATION "Windows couldn't open Artifacts Lab. Try opening it from the Start menu."
  Abort
opened:
  SetErrorLevel 0
  Quit
FunctionEnd

Function ContinueSetup
  ${If} $ActionText == "Close"
    SetErrorLevel 3
    Quit
  ${EndIf}
  Call Detect
  ${If} $Choice != $State
    MessageBox MB_ICONINFORMATION "The installation changed while setup was open. Reopen setup to check the new version."
    Quit
  ${EndIf}
  ${If} $ActionText == "Open Lab"
    Call OpenLab
  ${EndIf}
  ${If} $Choice == "upgrade"
  ${OrIf} $Choice == "repair"
    Call TargetIdle
    ${If} $0 != "yes"
      MessageBox MB_ICONINFORMATION "Quit Artifacts Lab from the system tray, then try again. If Lab is closed, check access to the install folder."
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd

Function TargetIdle
  ; OPEN_EXISTING, no writes. Windows denies write access to an active image.
  IfFileExists "$Target" 0 missing
  System::Call 'kernel32::CreateFileW(w "$Target",i 0x40000000,i 7,p 0,i 3,i 0,p 0)p.r0'
  ${If} $0 P= -1
    StrCpy $0 "no"
    Return
  ${EndIf}
  System::Call 'kernel32::CloseHandle(p r0)'
missing:
  StrCpy $0 "yes"
FunctionEnd

Function Progress
  SetAutoClose true
  ${If} $Choice == "upgrade"
    !insertmacro MUI_HEADER_TEXT "Updating Artifacts Lab" "Preparing version ${VERSION} for your Windows account."
  ${ElseIf} $Choice == "repair"
    !insertmacro MUI_HEADER_TEXT "Repairing Artifacts Lab" "Checking and restoring the program files."
  ${Else}
    !insertmacro MUI_HEADER_TEXT "Installing Artifacts Lab" "Preparing version ${VERSION} for your Windows account."
  ${EndIf}
  ShowWindow $mui.InstFilesPage.Text ${SW_HIDE}
FunctionEnd

Function Finish
  StrCpy $Target "${APP}"
  ${If} $FromVersion != ""
    Call OpenLab
  ${EndIf}
  StrCpy $TitleText "Artifacts Lab is ready"
  StrCpy $Description "Open your library now or find Artifacts Lab in the Start menu whenever you're ready."
  StrCpy $Note "Version ${VERSION} for Windows"
  ${If} $Choice == "repair"
    StrCpy $Note "Your original files are in the Versions folder, marked before-repair."
  ${ElseIf} $Migration == "yes"
    StrCpy $Note "Open Lab to review a private backup and upgrade. Choose Later to keep the current library unchanged."
  ${EndIf}
  StrCpy $ActionText "Open Lab"
  Call RenderPage
FunctionEnd

Section "Windows application"
  SetShellVarContext current
  ${If} $Only != "yes"
    Call Detect
    StrCmp $State $Choice 0 occupied
    ${If} $FromVersion != ""
      StrCmp $Installed $FromVersion 0 occupied
      StrCmp $Migration "no" 0 occupied
    ${EndIf}
    StrCmp $State "current" success
    StrCmp $State "newer" success
    StrCmp $State "protected" occupied
    StrCmp $State "conflict" occupied
    ${If} $State == "upgrade"
    ${OrIf} $State == "repair"
      ; Both operations require explicit confirmation.
      IfSilent occupied
    ${EndIf}
  ${EndIf}
  SetDetailsPrint none
  CreateDirectory "$INSTDIR\Versions"
  StrCmp $Choice "repair" extract
  IfFileExists "${APP}" provisioned
extract:
  GetTempFileName $Stage "$INSTDIR\Versions"
  Delete "$Stage"
  CreateDirectory "$Stage"
  SetOutPath "$Stage"
  SetOverwrite off
  ClearErrors
  File /r "${PAYLOAD}\*"
  IfErrors failed
  SetOutPath "$INSTDIR"
  nsExec::Exec /TIMEOUT=60000 '"$PLUGINSDIR\VerifyRuntime.exe" "$Stage"'
  Pop $0
  StrCmp $0 "0" 0 failed
  ${If} $Choice == "repair"
    Call Detect
    StrCmp $State "repair" 0 occupied
    Call TargetIdle
    StrCmp $0 "yes" 0 occupied
    ClearErrors
    GetTempFileName $SavedBuild "$INSTDIR\Versions"
    IfErrors failed
    Delete "$SavedBuild"
    StrCpy $SavedBuild "$SavedBuild.before-repair"
    ClearErrors
    Rename "${RUNTIME}" "$SavedBuild"
    IfErrors failed
    Rename "$Stage" "${RUNTIME}"
    IfErrors restoreBuild
    Goto success
restoreBuild:
    Rename "$SavedBuild" "${RUNTIME}"
    Goto failed
  ${EndIf}
  ClearErrors
  Rename "$Stage" "${RUNTIME}"
  IfErrors race
  Goto provisioned
race:
  IfFileExists "${APP}" provisioned failed
provisioned:
  ${If} $Only == "yes"
    Goto success
  ${EndIf}
  Call Detect
  StrCmp $State "current" success
  ${If} $Choice == "upgrade"
    StrCmp $State "upgrade" 0 occupied
    ${If} $FromVersion != ""
      StrCmp $Installed $FromVersion 0 occupied
      StrCmp $Migration "no" 0 occupied
    ${EndIf}
    Call TargetIdle
    StrCmp $0 "yes" 0 occupied
  ${Else}
    StrCmp $State "register" 0 occupied
  ${EndIf}
  SetOutPath "${RUNTIME}"
  CreateDirectory "$StartFolder"
  ; Stage both entries before switching. Never overwrite another setup's backups.
  IfFileExists "${LINK}.previous" occupied
  IfFileExists "$INSTDIR\Uninstall.exe.previous" occupied
  IfFileExists "$StartFolder\Lab-${BUILD}.lnk" occupied
  IfFileExists "$INSTDIR\Uninstall-${BUILD}.exe" occupied
  ClearErrors
  CreateShortcut "$StartFolder\Lab-${BUILD}.lnk" "${APP}" "${PROFILE}" "${APP}" 0 SW_SHOWNORMAL "" "Artifacts Lab"
  IfErrors failed
  Call StampStartLink
  StrCmp $9 "ok" 0 cleanup
  WriteUninstaller "$INSTDIR\Uninstall-${BUILD}.exe"
  IfErrors cleanup
  ${If} $Choice == "upgrade"
    Rename "${LINK}" "${LINK}.previous"
    IfErrors cleanup
    Rename "$INSTDIR\Uninstall.exe" "$INSTDIR\Uninstall.exe.previous"
    IfErrors undoLink
  ${EndIf}
  Rename "$INSTDIR\Uninstall-${BUILD}.exe" "$INSTDIR\Uninstall.exe"
  IfErrors undo
  Rename "$StartFolder\Lab-${BUILD}.lnk" "${LINK}"
  IfErrors undoNew
  ${If} $TestRoot == ""
    SetRegView 64
    WriteRegStr HKCU "${REGROOT}" "DisplayName" "Artifacts Lab"
    WriteRegStr HKCU "${REGROOT}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${REGROOT}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${REGROOT}" "DisplayIcon" "${APP}"
    WriteRegStr HKCU "${REGROOT}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKCU "${REGROOT}" "NoModify" 1
    WriteRegDWORD HKCU "${REGROOT}" "NoRepair" 1
  ${EndIf}
  ${If} $Choice == "upgrade"
    Delete "${LINK}.previous"
    Delete "$INSTDIR\Uninstall.exe.previous"
  ${EndIf}
  Goto success
undoNew:
  Delete "$INSTDIR\Uninstall.exe"
undo:
  ${If} $Choice == "upgrade"
    Rename "$INSTDIR\Uninstall.exe.previous" "$INSTDIR\Uninstall.exe"
undoLink:
    Rename "${LINK}.previous" "${LINK}"
  ${EndIf}
cleanup:
  Delete "$StartFolder\Lab-${BUILD}.lnk"
  Delete "$INSTDIR\Uninstall-${BUILD}.exe"
  Goto failed
occupied:
  MessageBox MB_ICONINFORMATION "Setup couldn't verify this installation. Reopen setup to review your options." /SD IDOK
  SetErrorLevel 3
  Abort
failed:
  MessageBox MB_ICONSTOP "Setup could not verify or install the program files. Check disk space, Windows restrictions and access to your local Programs folder." /SD IDOK
  SetErrorLevel 2
  Abort
success:
  SetErrorLevel 0
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCpy $StartFolder "$SMPROGRAMS\Artifacts Lab"
  ReadEnvStr $TestRoot "ARTIFACTS_LAB_TEST_ROOT"
  ${If} $TestRoot != ""
    GetFullPathName $TestRoot "$TestRoot"
    ${GetParent} "$TestRoot" $1
    GetFullPathName $2 "$TEMP"
    ${GetFileName} "$TestRoot" $0
    StrCpy $0 $0 18
    StrCmp $1 $2 0 unstop
    StrCmp $0 "ArtifactsLab-test-" 0 unstop
    StrCpy $StartFolder "$TestRoot\Start Menu\Artifacts Lab"
    StrCmp $INSTDIR "$TestRoot\Programs\Artifacts Lab" unvalid unstop
  ${EndIf}
  StrCmp $INSTDIR "$LOCALAPPDATA\Programs\Artifacts Lab" unvalid unstop
unstop:
  Abort
unvalid:
  ; Keep user data, npm-owned runtimes and other versions intact.
  IfFileExists "$INSTDIR\npm\${BUILD}" unregister
  ClearErrors
  Delete "$INSTDIR\Versions\${BUILD}\Artifacts Lab.exe"
  ${If} ${Errors}
    MessageBox MB_ICONSTOP "Quit Artifacts Lab and all of its apps from the tray first." /SD IDOK
    Abort
  ${EndIf}
  !include "..\out\uninstall-files.nsh"
unregister:
  Delete "$StartFolder\Artifacts Lab.lnk"
  RMDir "$StartFolder"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR\Versions"
  RMDir "$INSTDIR"
  ${If} $TestRoot == ""
    SetRegView 64
    DeleteRegKey HKCU "${REGROOT}"
  ${EndIf}
SectionEnd
