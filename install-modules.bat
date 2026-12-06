@echo off
setlocal
cd /d "%~dp0"

where npm >nul 2>&1
if errorlevel 1 (
    echo [Error] npm was not found in PATH.
    echo Please install Node.js from https://nodejs.org/ and try again.
    pause
    exit /b 1
)

echo Installing Node.js modules for OpenPublisher Conversion Server...
call npm install
if errorlevel 1 (
    echo.
    echo [Error] npm install failed.
    pause
    exit /b 1
)

echo.
echo Modules installed successfully.
pause
