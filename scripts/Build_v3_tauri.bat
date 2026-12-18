@echo off
title AutaKimi v3 — Build Tauri Installer
cd /d "%~dp0\.."

echo ========================================
echo   AutaKimi v3: Building Desktop Renderer
echo ========================================
call npm run build:desktop
if errorlevel 1 (
  echo [ERROR] Frontend build failed!
  pause
  exit /b 1
)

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

echo.
echo [OK] Tauri release installer ready in apps\desktop-tauri\src-tauri\target\release\bundle
pause
