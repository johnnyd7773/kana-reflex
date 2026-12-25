@echo off
rem Keep this file ASCII-only: cmd.exe can misparse UTF-8 text in batch files.
title Kana Reflex
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install it from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo First run: installing packages...
  call npm install
  if errorlevel 1 (
    echo Package installation failed. See the messages above.
    pause
    exit /b 1
  )
)

echo.
echo On your phone (same Wi-Fi), scan the QR code below.
echo Close this window to stop the server.
echo.
call npm run dev:phone
pause
