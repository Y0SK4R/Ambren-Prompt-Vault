; Versions up to 1.2.0 were built with Electron and installed somewhere else. Remove that copy first,
; so there is one app and one set of shortcuts. The library in %APPDATA%\Prompt Vault is not touched:
; the old uninstaller only deletes it when asked to, and it isn't asked here.
!define OLD_APP_ID "58f59138-6ca6-5267-99fd-b0148280d325"

!macro NSIS_HOOK_PREINSTALL
  Push $R0
  Push $R1
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_APP_ID}" "UninstallString"
  ReadRegStr $R1 HKCU "Software\${OLD_APP_ID}" "InstallLocation"
  ${If} $R0 != ""
  ${AndIf} $R1 != ""
  ${AndIf} ${FileExists} "$R1\Uninstall Prompt Vault.exe"
    DetailPrint "Removing the previous version..."
    InitPluginsDir
    ; Run from a copy so that the uninstaller can delete itself and be waited for.
    CopyFiles /SILENT "$R1\Uninstall Prompt Vault.exe" "$PLUGINSDIR\old-uninstaller.exe"
    ExecWait '"$PLUGINSDIR\old-uninstaller.exe" /S /currentuser _?=$R1'
    RMDir "$R1"
  ${EndIf}
  Pop $R1
  Pop $R0
!macroend

; The speech model for voice typing is large and can be downloaded again. The library stays.
; An update also runs the uninstaller; then the model stays too.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    RMDir /r "$APPDATA\Prompt Vault\voice"
  ${EndIf}
!macroend
