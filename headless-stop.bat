@echo off
rem Stops the headless team (caracAL and every node process it started), e.g. to play through Steam.
rem Usage: double-click. Start it again with headless-start.bat (Steam closed first).
setlocal
cd /d "%~dp0"

echo Stopping the headless team (caracAL) ...
node scripts/caracal.mjs stop

rem A second pass catches a process that was still starting.
node scripts/caracal.mjs stop >nul

echo.
node scripts/caracal.mjs status
echo.
echo When the line above says "caracAL is not running", every character is offline - log in through Steam now.

echo.
pause
endlocal
