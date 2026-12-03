@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo          Net-Radar - Full App
echo ==========================================

where node >nul 2>nul
if errorlevel 1 (
    echo ERROR: Node.js LTS is not installed. Install it from https://nodejs.org/
    pause
    exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
    echo ERROR: npm was not found. Reinstall Node.js LTS and reopen VS Code.
    pause
    exit /b 1
)
where py >nul 2>nul
if errorlevel 1 (
    echo ERROR: Python 3.11+ is not installed or the Python launcher is unavailable.
    pause
    exit /b 1
)

echo.
echo [1/4] Installing frontend packages...
call npm --prefix web install
if errorlevel 1 goto failed

echo.
echo [2/4] Building frontend...
call npm --prefix web run build
if errorlevel 1 goto failed

echo.
echo [3/4] Preparing backend environment...
if not exist "backend\.venv\Scripts\python.exe" (
    py -3.11 -m venv backend\.venv
    if errorlevel 1 goto failed
)
call backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
if errorlevel 1 goto failed

echo.
echo [4/4] Applying database migrations...
pushd backend
call .venv\Scripts\python.exe -m alembic upgrade head
if errorlevel 1 (
    popd
    goto failed
)

echo.
echo Net-Radar is starting at http://127.0.0.1:8000
echo API documentation: http://127.0.0.1:8000/docs
echo Keep this window open while using the application.
echo.
call .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
popd
goto end

:failed
echo.
echo STARTUP FAILED. Read the error above, fix it, and run run.bat again.
pause
exit /b 1

:end
endlocal
