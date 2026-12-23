@echo off
title AutaKimi v3 — Tauri Dev
cd /d "%~dp0\..\apps\desktop-tauri"

echo ========================================
echo   AutaKimi v3: Launching Tauri v2 Dev
echo ========================================
if exist "%USERPROFILE%\.cargo\bin\cargo.exe" (
  set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
)
where cargo >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Cargo was not found in PATH or %USERPROFILE%\.cargo\bin
  pause
  exit /b 1
)
if not exist "..\..\node_modules\@tauri-apps\cli" (
  echo [INFO] Installing Tauri CLI dependencies...
  call npm install
)

call npm run dev
if errorlevel 1 (
  echo [ERROR] Tauri dev failed!
  pause
  exit /b 1
)
