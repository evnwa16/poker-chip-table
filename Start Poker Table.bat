@echo off
rem Windows: double-click to start the poker table. The table screen opens in your browser.
rem Keep this window open while you play; close it to stop.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo The poker table needs Node.js 18 or newer ^(free^). Opening the download page...
  start "" "https://nodejs.org/en/download"
  echo Install it, then double-click "Start Poker Table" again.
  pause
  exit /b 1
)
node server.js
echo.
echo The table has stopped.
pause
