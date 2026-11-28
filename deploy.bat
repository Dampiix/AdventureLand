@echo off
rem Uploads the bot (bot/*.js, config.js included) to the viz account's CODE slots.
rem Running code does not change: reload each character afterwards (CODE button off/on, or ask Claude).
rem Usage: double-click, or "deploy.bat" from a terminal; extra arguments go to deploy-bot.mjs.
setlocal
cd /d "%~dp0"

rem The token is a user environment variable; a window opened before it was set does not have it yet.
if not defined ADVENTURELAND_TOKEN_VIZ (
    for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('ADVENTURELAND_TOKEN_VIZ','User')"`) do set "ADVENTURELAND_TOKEN_VIZ=%%T"
)
if not defined ADVENTURELAND_TOKEN_VIZ (
    echo ADVENTURELAND_TOKEN_VIZ is not set - deploy not possible.
    goto end
)

rem A syntax error in config.js stops here, before anything is uploaded.
node -e "require('./bot/config.js')" || (echo config.js does not load - nothing uploaded. & goto end)

node scripts/deploy-bot.mjs --account viz %*

:end
echo.
pause
endlocal
