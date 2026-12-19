@echo off
setlocal enabledelayedexpansion
title AutaKimi v3 — Build Tauri Installer
cd /d "%~dp0\..\apps\desktop-tauri"

if not exist "..\..\node_modules\@tauri-apps\cli" (
  echo [INFO] Installing Tauri CLI dependencies...
  call npm install
)

echo ========================================
echo   AutaKimi v3: Building Tauri Release
echo ========================================
call npm run build
if errorlevel 1 (
  echo [ERROR] Tauri release build failed!
  pause
  exit /b 1
)

set "NSIS_DIR=%~dp0\..\target\release\bundle\nsis"
for %%F in ("%NSIS_DIR%\AutaKimi_*_x64-setup.exe") do (
  copy /Y "%%F" "%NSIS_DIR%\AutaKimi-Desktop-Windows-x64.exe" >nul
)

echo.
echo [OK] Tauri release installer ready:
echo      target\release\bundle\nsis\AutaKimi-Desktop-Windows-x64.exe
pause
