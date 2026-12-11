@echo off
setlocal EnableDelayedExpansion
rem Double-click to clean the project folder: removes everything that is
rem downloaded or built (node_modules, the built _site, logs, clutter), so the
rem folder is a clean copy ready to share or upload. It asks before deleting.
rem Your timeline, documents, images and editor backups are never touched.
title Clean project folder
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Double-click 0.Prequisites.bat first, then run this again.
  pause
  exit /b 1
)

echo ==================================================
echo   Clean project folder
echo   Removes downloaded and built files only.
echo ==================================================
echo.
echo [1/2] Looking for downloaded and built files...
call node scripts\clean.js --list
set "RC=!errorlevel!"
if "!RC!"=="10" goto CLEAN_ALREADY
if not "!RC!"=="0" goto FAILED

echo.
echo   Kept: your timeline, documents, images, editor backups,
echo         package-lock.json, and _site\CNAME if you have one.
set /a TRIES=0

:ASK
echo.
echo WARNING: This will delete everything listed above, and you will need to
echo rebuild afterwards^^! Continue?
echo   0 = No, leave everything as it is
echo   1 = Yes, delete them
set "CLEAN_NOW="
set /p "CLEAN_NOW=Enter your choice (0 or 1): "
if "!CLEAN_NOW!"=="1" goto CLEAN
if "!CLEAN_NOW!"=="0" goto DECLINED
set /a TRIES+=1
if !TRIES! GEQ 5 goto DECLINED
echo   That wasn't 0 or 1. Please enter 0 or 1 only.
goto ASK

:CLEAN
echo.
echo [2/2] Cleaning...
call node scripts\clean.js
if errorlevel 1 goto FAILED
echo.
echo All clean^^!
echo.
echo ==================================================
echo   To get going again, just double-click:
echo     1.Open Editor.bat   to edit your timeline
echo     2.Build Site.bat    to rebuild the website
echo   Either one reinstalls the packages by itself the
echo   first time ^(this takes a minute^). You don't need
echo   to run 0.Prequisites.bat again.
echo ==================================================
goto END

:DECLINED
echo.
echo   No problem. Nothing was deleted.
goto END

:CLEAN_ALREADY
echo.
echo Everything is already clean^^!
goto END

:FAILED
echo.
echo Something went wrong. See the messages above.
pause
exit /b 1

:END
pause
exit /b 0
