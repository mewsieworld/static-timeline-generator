@echo off
setlocal EnableDelayedExpansion
rem Double-click this once, before anything else (and again any time to check for updates).
rem 1. Checks what is already installed: Node.js (with npm), this project's packages, your
rem    starting files, Git (optional, only for GitHub Pages) and Python (optional).
rem 2. Downloads anything new or missing, checking every installer against its official checksum.
rem 3. Asks before installing anything:
rem      - what's needed (missing or too old), plus Git: 0 = No, 1 = Yes
rem      - newer Node.js / Python than this project needs: 0 = Update, 1 = Leave my installs alone
rem The work is done by scripts\prereqs.ps1.
title Timeline prerequisites
cd /d "%~dp0"
set "STAGE=%TEMP%\timeline-prerequisites"
set "PREREQS=%~dp0scripts\prereqs.ps1"

echo ==================================================
echo   Timeline prerequisites
echo   Check first, download second, ask before installing.
echo ==================================================
echo.

:CHECK
powershell -NoProfile -ExecutionPolicy Bypass -File "!PREREQS!" -Mode Check -Stage "!STAGE!"
set "RC=!errorlevel!"
if "!RC!"=="10" goto UP_TO_DATE
if not "!RC!"=="0" goto FAILED
set "UPDATES="
set "OPTIONAL="
if exist "!STAGE!\updates.txt" set /p "UPDATES=" < "!STAGE!\updates.txt"
if exist "!STAGE!\optional.txt" set /p "OPTIONAL=" < "!STAGE!\optional.txt"
set "WANT_MAIN=0"
set "WANT_OPTIONAL=0"
if not defined UPDATES goto ASK_OPTIONAL
set "TRIES=0"

:ASK
echo.
echo Updates found for !UPDATES!^^! Update now?
echo   0 = No, leave everything as it is
echo   1 = Yes, install them now
set "UPDATE_NOW="
set /p "UPDATE_NOW=Enter choice here (0 or 1 only): "
if "!UPDATE_NOW!"=="1" set "WANT_MAIN=1" & goto ASK_OPTIONAL
if "!UPDATE_NOW!"=="0" goto ASK_OPTIONAL
set /a TRIES+=1
if !TRIES! GEQ 5 goto ASK_OPTIONAL
echo   That wasn't 0 or 1. Please enter 0 or 1 only.
goto ASK

:ASK_OPTIONAL
if not defined OPTIONAL goto DECIDE
set "TRIES=0"

:ASK_OPTIONAL_AGAIN
echo.
echo Updates found for !OPTIONAL!^^! Update now?
echo This project does not require this high of a version.
echo   0 = Update
echo   1 = Leave my installs alone
set "OPTIONAL_NOW="
set /p "OPTIONAL_NOW=Enter choice here (0 or 1 only): "
if "!OPTIONAL_NOW!"=="0" set "WANT_OPTIONAL=1" & goto DECIDE
if "!OPTIONAL_NOW!"=="1" goto DECIDE
set /a TRIES+=1
if !TRIES! GEQ 5 goto DECIDE
echo   That wasn't 0 or 1. Please enter 0 or 1 only.
goto ASK_OPTIONAL_AGAIN

:DECIDE
set "GROUPS="
if "!WANT_MAIN!"=="1" set "GROUPS=Main"
if "!WANT_OPTIONAL!"=="1" (
  if defined GROUPS (set "GROUPS=!GROUPS!,Optional") else set "GROUPS=Optional"
)
if not defined GROUPS goto DECLINED

:INSTALL
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "!PREREQS!" -Mode Install -Stage "!STAGE!" -Groups "!GROUPS!"
if errorlevel 1 goto FAILED
echo.
echo All done^^! Everything you chose is installed.
goto NEXT

:DECLINED
echo.
echo   No problem. Nothing was installed or changed.
powershell -NoProfile -ExecutionPolicy Bypass -File "!PREREQS!" -Mode Discard -Stage "!STAGE!" >nul
echo   Run 0.Prequisites.bat again whenever you're ready.
goto END

:UP_TO_DATE
echo.
echo Everything is already installed and up to date^^!
goto NEXT

:FAILED
echo.
echo Something went wrong, see the messages above. Nothing else was changed.
echo If it keeps happening, install the LTS version of Node.js from https://nodejs.org yourself.
pause
exit /b 1

:NEXT
echo.
echo ==================================================
echo   Next, double-click:
echo     1.Open Editor.bat   to edit your timeline
echo     2.Build Site.bat    to make the website
echo ==================================================

:END
pause
exit /b 0
