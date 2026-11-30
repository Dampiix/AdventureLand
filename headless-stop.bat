@echo off
rem Stops the headless team: caracAL and the web app with every process they started (headless/run.mjs), e.g. to play through Steam.
rem Usage: double-click. Start it again with headless-start.bat (Steam closed first).
setlocal
cd /d "%~dp0"

echo Stopping the headless team (caracAL + web app) ...
node headless/run.mjs stop

echo.
node headless/run.mjs status
echo.
echo When the line above says "not running", every character is offline - log in through Steam now.

echo.
pause
endlocal
