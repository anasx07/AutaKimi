; AutaKimi v3 (Tauri) NSIS Installer Hooks
; Silently removes legacy Electron v1.x / v2.x installations before installing v3.
; User data in %APPDATA%\AutaKimi is NOT touched.
;
; "_?=<dir>" makes the NSIS uninstaller run in place so ExecWait really waits
; for it to finish (otherwise it copies itself to %TEMP% and returns at once).

!macro AutaKimiRemoveLegacy LEGACY_DIR
  IfFileExists "${LEGACY_DIR}\Uninstall AutaKimi.exe" 0 +4
    ExecWait '"${LEGACY_DIR}\Uninstall AutaKimi.exe" /currentuser /S _?=${LEGACY_DIR}'
    Delete "${LEGACY_DIR}\Uninstall AutaKimi.exe"
    RMDir /r "${LEGACY_DIR}"
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Electron v2.x
  !insertmacro AutaKimiRemoveLegacy "$LOCALAPPDATA\Programs\@autakimidesktop"
  ; Electron v1.x
  !insertmacro AutaKimiRemoveLegacy "$LOCALAPPDATA\Programs\autakimi"
!macroend
