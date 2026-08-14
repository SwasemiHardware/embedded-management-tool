@echo off
cd /d "%~dp0"
title Backend Setup

echo ====================================
echo  Backend Setup - Embedded Management Tool
echo ====================================
echo.

REM --- 1. Create virtual environment ---
if exist "venv" (
    echo [1/5] Virtual environment already exists, skipping...
) else (
    echo [1/5] Creating virtual environment...
    python -m venv venv
    if %errorlevel% neq 0 (
        echo ERROR: Failed to create virtual environment. Make sure Python is installed.
        pause
        exit /b 1
    )
)
echo.

REM --- 2. Activate and upgrade pip ---
echo [2/5] Activating virtual environment and upgrading pip...
call venv\Scripts\activate.bat
python -m pip install --upgrade pip >nul 2>&1
echo.

REM --- 3. Install dependencies ---
echo [3/5] Installing Python dependencies...
pip install -r requirements.txt
if %errorlevel% neq 0 (
    echo WARNING: Some packages failed to install. Trying altium-monkey with --ignore-requires-python...
)
pip install altium-monkey --ignore-requires-python 2>nul
echo.

REM --- 4. Install Playwright browsers ---
echo [4/5] Installing Playwright browsers (Chromium)...
playwright install chromium 2>nul
echo.

REM --- 5. Setup .env if not exists ---
if not exist ".env" (
    echo [5/5] Creating .env from template... Please edit .env with your database credentials.
    copy .env.example .env >nul
    echo IMPORTANT: Open backend\.env and set your DATABASE_URL and JWT_SECRET.
) else (
    echo [5/5] .env already exists, skipping.
)
echo.

echo ====================================
echo  Setup complete!
echo ====================================
echo.
echo Before running, make sure to:
echo   1. Edit backend\.env with your PostgreSQL credentials
echo   2. Create the database: createdb internal
echo   3. Run: python init_db.py   (to initialize tables)
echo   4. Run: python run_migration.py   (to apply migrations)
echo.
echo To start the backend:
echo   cd backend
echo   venv\Scripts\activate
echo   uvicorn main:app --reload --port 8000
echo.

pause
