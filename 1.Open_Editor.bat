@echo off
rem Double-click to open the timeline editor in your browser.
rem Close this window (or press Ctrl+C) to stop the editor.
title Timeline editor
cd /d "%~dp0"
rem Hide a harmless "browser data is outdated" warning from the CSS tools.
set BROWSERSLIST_IGNORE_OLD_DATA=1

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Double-click 0.Prequisites.bat first, then run this again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo First run: installing packages. This can take a minute...
  call npm install
  if errorlevel 1 (
    echo.
    echo Installing packages failed. See the messages above.
    pause
    exit /b 1
  )
)

rem Open the browser once the editor has had a moment to start.
start "" /b cmd /c "ping -n 4 127.0.0.1 >nul & start "" http://localhost:3030/"

echo Starting the editor. Keep this window open while you work; close it to stop.
call npm run editor --silent
echo.
echo The editor has stopped.
pause
