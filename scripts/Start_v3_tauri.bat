@echo off
title AutaKimi v3 — Tauri Dev
cd /d "%~dp0\..\apps\desktop-tauri"

echo ========================================
echo   AutaKimi v3: Launching Tauri v2 Dev
echo ========================================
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
