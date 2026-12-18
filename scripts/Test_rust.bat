@echo off
title AutaKimi v3 — Rust Core Tests & Clippy
cd /d "%~dp0\.."

echo ========================================
echo   AutaKimi v3: Running Cargo Checks
echo ========================================
cargo test --workspace
if errorlevel 1 (
  echo [ERROR] cargo test failed!
  pause
  exit /b 1
)

cargo clippy --workspace -- -D warnings
if errorlevel 1 (
  echo [ERROR] cargo clippy failed!
  pause
  exit /b 1
)

echo.
echo [OK] All Rust tests and clippy checks passed!
pause
