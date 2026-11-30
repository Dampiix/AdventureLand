@echo off
rem Starts the team headless under caracAL (docs/headless/PLAN.md, README "Headless with caracAL").
rem Close the Steam client first: a character logged in there and in caracAL keeps throwing the other one out.
rem Usage: double-click. Stop it again with headless-stop.bat.
setlocal
cd /d "%~dp0"

echo Starting the team headless (caracAL) ...
echo Is the Steam client closed and every character offline? Otherwise close this window now.
echo.
node scripts/caracal.mjs start || goto end

echo.
echo Waiting 30 s for the logins, then the report ...
ping -n 31 127.0.0.1 >nul
echo.
node scripts/caracal.mjs report

echo.
echo Every character should show a fresh "beat" (a few seconds) and no UNPLANNED restarts.
echo The team keeps running when this window is closed. Later: node scripts/caracal.mjs report

:end
echo.
pause
endlocal
