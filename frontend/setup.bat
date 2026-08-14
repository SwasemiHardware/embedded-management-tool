@echo off
cd /d "%~dp0"
title Frontend Setup

echo ====================================
echo  Frontend Setup - Embedded Management Tool
echo ====================================
echo.

REM --- 1. Install npm dependencies ---
echo [1/2] Installing npm dependencies...
call npm install
if %errorlevel% neq 0 (
    echo ERROR: npm install failed. Make sure Node.js is installed.
    pause
    exit /b 1
)
echo.

REM --- 2. Check wasm file ---
echo [2/2] Checking occt-import-js.wasm...
if exist "public\wasm\occt-import-js.wasm" (
    echo 3D viewer WASM file found.
) else (
    echo WARNING: public\wasm\occt-import-js.wasm not found!
    echo 3D model preview will not work without it.
    echo Re-run: copy node_modules\occt-import-js\dist\occt-import-js.wasm public\wasm\
)
echo.

echo ====================================
echo  Setup complete!
echo ====================================
echo.
echo To start the frontend dev server:
echo   cd frontend
echo   npm run dev
echo.

pause
