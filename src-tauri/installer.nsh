; Versions up to 1.2.0 were built with Electron and installed somewhere else. Remove that copy first,
; so there is one app and one set of shortcuts. The library in %APPDATA%\Prompt Vault is not touched:
; the old uninstaller only deletes it when asked to, and it isn't asked here.
!define OLD_APP_ID "58f59138-6ca6-5267-99fd-b0148280d325"

; Versions 1.3 to 2.0 were called Prompt Vault, and Windows takes another name for another app. Their
; shortcuts are only replaced where they are, so that someone who removed one doesn't get it back.
!define OLD_NAME "Prompt Vault"
!define OLD_UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_NAME}"
!define RUNKEY "Software\Microsoft\Windows\CurrentVersion\Run"

; Uses $0 to $5 and $R0. $R1 is the old app's folder.
!macro MoveShortcut from to
  !insertmacro IsShortcutTarget "${from}" "$R1\${OLD_NAME}.exe"
  Pop $R0
  ${If} $R0 = 1
    Delete "${from}"
    CreateShortcut "${to}" "$INSTDIR\${MAINBINARYNAME}.exe"
    !insertmacro SetLnkAppUserModelId "${to}"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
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

  ReadRegStr $R1 HKCU "${OLD_UNINSTKEY}" "UninstallString"
  ${If} $R1 != ""
    StrCpy $R1 $R1 -1 1 ; without its quotes
    ${GetParent} $R1 $R1
    ${If} ${FileExists} "$R1\uninstall.exe"
      DetailPrint "Removing the version with the old name..."
      !insertmacro MoveShortcut "$SMPROGRAMS\${OLD_NAME}.lnk" "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      !insertmacro MoveShortcut "$DESKTOP\${OLD_NAME}.lnk" "$DESKTOP\${PRODUCTNAME}.lnk"
      !insertmacro MoveShortcut "$QUICKLAUNCH\User Pinned\TaskBar\${OLD_NAME}.lnk" "$QUICKLAUNCH\User Pinned\TaskBar\${OLD_NAME}.lnk"
      InitPluginsDir
      CopyFiles /SILENT "$R1\uninstall.exe" "$PLUGINSDIR\old-name-uninstaller.exe"
      ; As an update, so that the speech model stays.
      ExecWait '"$PLUGINSDIR\old-name-uninstaller.exe" /S /UPDATE _?=$R1'
      RMDir "$R1"
      DeleteRegKey HKCU "Software\${OLD_NAME}\${OLD_NAME}"
      DeleteRegKey /ifempty HKCU "Software\${OLD_NAME}"
    ${EndIf}
  ${EndIf}
  Pop $R1
  Pop $R0
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

; The app does this too, but not before someone opens it.
!macro NSIS_HOOK_POSTINSTALL
  Push $R0
  ReadRegStr $R0 HKCU "${RUNKEY}" "${BUNDLEID}"
  ${If} $R0 != ""
    WriteRegStr HKCU "${RUNKEY}" "${BUNDLEID}" '"$INSTDIR\${MAINBINARYNAME}.exe" --hidden'
  ${EndIf}
  Pop $R0
!macroend

; The speech model for voice typing is large and can be downloaded again. The library stays.
; An update also runs the uninstaller; then the model stays too.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    RMDir /r "$APPDATA\Prompt Vault\voice"
    DeleteRegValue HKCU "${RUNKEY}" "${BUNDLEID}"
  ${EndIf}
!macroend
