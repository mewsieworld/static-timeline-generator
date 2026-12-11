@echo off
rem Double-click to generate the finished website into the _site folder.
title Build timeline site
cd /d "%~dp0"
rem Hide a harmless "browser data is outdated" warning from the CSS tools.
set BROWSERSLIST_IGNORE_OLD_DATA=1

echo ==================================================
echo   Building your timeline site
echo   Started %date% %time:~0,8%
echo ==================================================
echo.
echo Checking for Node.js...
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Double-click 0.Prequisites.bat first, then run this again.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node --version') do echo       Found Node.js %%v

echo Checking installed packages...
if not exist "node_modules\" (
  echo       First run: installing packages. This can take a minute...
  call npm install
  if errorlevel 1 (
    echo.
    echo Installing packages failed. See the messages above.
    pause
    exit /b 1
  )
) else (
  echo       Packages already installed.
)

call node scripts\build.js
if errorlevel 1 (
  echo.
  echo The build failed. See the messages above.
  pause
  exit /b 1
)

echo.
echo ==================================================
echo   Done! Your site is in the _site folder.
echo   Opening that folder now...
echo ==================================================
start "" "%~dp0_site"
pause
