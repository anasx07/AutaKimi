; AutaKimi v3 (Tauri) NSIS Installer Hooks
; Automatically removes legacy Electron v1.x / v2.x installations before installing v3,
; while preserving all user data in %APPDATA%\AutaKimi.

!macro NSIS_HOOK_PREINSTALL
  ; 1. Remove Electron v2.x (@autakimidesktop) if present
  IfFileExists "$LOCALAPPDATA\Programs\@autakimidesktop\Uninstall AutaKimi.exe" 0 +2
    ExecWait '"$LOCALAPPDATA\Programs\@autakimidesktop\Uninstall AutaKimi.exe" /currentuser /S'

  ; 2. Remove legacy Electron v1.x (autakimi) if present
  IfFileExists "$LOCALAPPDATA\Programs\autakimi\Uninstall AutaKimi.exe" 0 +2
    ExecWait '"$LOCALAPPDATA\Programs\autakimi\Uninstall AutaKimi.exe" /currentuser /S'

  ; 3. Remove any generic Programs\AutaKimi Electron install if present
  IfFileExists "$LOCALAPPDATA\Programs\AutaKimi\Uninstall AutaKimi.exe" 0 +2
    ExecWait '"$LOCALAPPDATA\Programs\AutaKimi\Uninstall AutaKimi.exe" /currentuser /S'
!macroend
