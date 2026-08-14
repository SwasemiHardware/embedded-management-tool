@echo off
cd /d "%~dp0"
title Embedded Management Tool - Full Setup

echo ============================================
^|  Embedded Management Tool - Full Setup       ^|
^|  Make sure PostgreSQL and Node.js are ready.  ^|
============================================
echo.
echo This script will set up both backend and frontend.
echo.

REM --- Backend ---
echo ------------- Backend -------------
cd backend
if not exist "setup.bat" (
    echo ERROR: backend\setup.bat not found!
    pause
    exit /b 1
)
call setup.bat
cd ..

echo.
echo ------------- Frontend -------------
cd frontend
if not exist "setup.bat" (
    echo ERROR: frontend\setup.bat not found!
    pause
    exit /b 1
)
call setup.bat
cd ..

echo.
echo ============================================
echo  Full setup complete!
echo ============================================
echo.
echo Next steps:
echo   1. Edit backend\.env with your database credentials
echo   2. Create the PostgreSQL database: createdb internal
echo   3. Initialize the database: cd backend ^&^& venv\Scripts\activate ^&^& python init_db.py
echo   4. Start backend:  cd backend ^&^& venv\Scripts\activate ^&^& uvicorn main:app --reload --port 8000
echo   5. Start frontend: cd frontend ^&^& npm run dev
echo.
echo Default frontend: http://localhost:5173
echo Default backend:  http://localhost:8000
echo.

pause
