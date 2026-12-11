@echo off
rem Double-click to switch git ignoring of the _site folder (the built website) off or on.
rem Off: you can commit and push _site, e.g. to GitHub Pages. On (the default): _site stays private.
title Toggle _site in .gitignore
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Double-click 0.Prequisites.bat first, then run this again.
  pause
  exit /b 1
)

echo ==================================================
echo   Toggling the _site folder in .gitignore
echo ==================================================
call node scripts\toggle-site-ignore.js
if errorlevel 1 (
  echo.
  echo Something went wrong. See the messages above.
  pause
  exit /b 1
)
pause
