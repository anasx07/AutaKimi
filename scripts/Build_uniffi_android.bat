@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0\.."

echo ========================================
echo   AutaKimi v3: Build Android UniFFI
echo ========================================

if "%ANDROID_NDK_HOME%"=="" (
    if "%ANDROID_HOME%"=="" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
    for /f "delims=" %%D in ('dir /b /ad /on "%ANDROID_HOME%\ndk" 2^>nul') do (
        set "ANDROID_NDK_HOME=%ANDROID_HOME%\ndk\%%D"
    )
)

if "%ANDROID_NDK_HOME%"=="" (
    echo [ERROR] ANDROID_NDK_HOME not found! Install an NDK via Android Studio SDK Manager.
    pause
    exit /b 1
)

echo [INFO] Using NDK: %ANDROID_NDK_HOME%

set "MODULE_ANDROID=apps\mobile\modules\autakimi-core\android\src\main"
set "JNILIBS_DIR=%MODULE_ANDROID%\jniLibs"
set "JAVA_DIR=%MODULE_ANDROID%\java"

echo [INFO] Building libautakimi_uniffi.so (arm64-v8a, x86_64)...
cargo ndk -t arm64-v8a -t x86_64 -o "%JNILIBS_DIR%" build -p autakimi-uniffi --release
if errorlevel 1 (
    echo [ERROR] cargo-ndk build failed!
    pause
    exit /b 1
)

echo [INFO] Generating UniFFI Kotlin bindings...
cargo run -p autakimi-uniffi --features bindgen --bin uniffi-bindgen -- generate ^
    --library "%JNILIBS_DIR%\arm64-v8a\libautakimi_uniffi.so" ^
    --language kotlin ^
    --out-dir "%JAVA_DIR%"
if errorlevel 1 (
    echo [ERROR] uniffi-bindgen failed!
    pause
    exit /b 1
)

echo.
echo [SUCCESS] Android UniFFI bindings and .so libraries generated!
echo   - Kotlin: %JAVA_DIR%\uniffi\autakimi_uniffi\autakimi_uniffi.kt
echo   - arm64:  %JNILIBS_DIR%\arm64-v8a\libautakimi_uniffi.so
echo   - x86_64: %JNILIBS_DIR%\x86_64\libautakimi_uniffi.so
echo.
if not "%CI%"=="true" pause
