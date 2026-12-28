Unicode true
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!ifndef PAYLOAD
!error "Define PAYLOAD"
!endif
!ifndef OUTPUT
!error "Define OUTPUT"
!endif
Name "Ultra Launcher 1.5.0"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Ultra Launcher Community 1.5.0"
RequestExecutionLevel user
SetCompressor /SOLID zlib
ShowInstDetails show
ShowUninstDetails show
Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Var QA
Function .onInit
  StrCpy $QA 0
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/NOINTEGRATION" $R1
  IfErrors done
  StrCpy $QA 1
done:
FunctionEnd
Section
  SetShellVarContext current
  IfFileExists "$INSTDIR\*.*" 0 empty_folder
    IfSilent +2
    MessageBox MB_ICONSTOP "Выберите новую пустую папку. Существующие файлы не будут заменены."
    SetErrorLevel 2
    Abort
  empty_folder:
  SetOutPath "$INSTDIR"
  SetOverwrite off
  File /r "${PAYLOAD}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  StrCmp $QA 1 done
  CreateDirectory "$SMPROGRAMS\Ultra Launcher Community"
  CreateShortcut "$SMPROGRAMS\Ultra Launcher Community\Ultra Launcher.lnk" "$INSTDIR\Ultra Launcher.exe"
  CreateShortcut "$SMPROGRAMS\Ultra Launcher Community\Install Microsoft Graphics.lnk" "$INSTDIR\Install-Microsoft-Graphics.cmd"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UltraLauncherCommunity150" "DisplayName" "Ultra Launcher 1.5.0 (Community)"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UltraLauncherCommunity150" "DisplayVersion" "1.5.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UltraLauncherCommunity150" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UltraLauncherCommunity150" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  done:
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UltraLauncherCommunity150" "InstallLocation"
  StrCmp $0 "$INSTDIR" 0 files
  Delete "$SMPROGRAMS\Ultra Launcher Community\Ultra Launcher.lnk"
  Delete "$SMPROGRAMS\Ultra Launcher Community\Install Microsoft Graphics.lnk"
  RMDir "$SMPROGRAMS\Ultra Launcher Community"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UltraLauncherCommunity150"
  files:
  !ifdef UNINSTALL_LIST
  !include "${UNINSTALL_LIST}"
  !else
  !include "payload-uninstall.nsh"
  !endif
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
