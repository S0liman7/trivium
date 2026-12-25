@echo off
rem Double-click to start Trivium. The browser opens by itself once the site is ready.
rem Close this window to stop it.
setlocal
title Trivium - close this window to stop the site
cd /d "%~dp0"

where node >nul 2>nul || if exist "C:\Dev\tools\node\node.exe" set "PATH=C:\Dev\tools\node;%PATH%"
where node >nul 2>nul || (
  echo   Node.js was not found. Install version 22.22 or newer from https://nodejs.org
  pause
  exit /b 1
)

rem Started twice? Then only open the browser.
node scripts\open-when-ready.mjs --if-running && (
  if "%TRIVIUM_PHONE%"=="1" pause
  exit /b 0
)

if not exist "node_modules\.prisma\client\index.js" (
  echo   Installing packages. This happens once and takes about a minute...
  rem Prisma stays at version 6 on purpose, so its advice to update is not shown.
  set PRISMA_HIDE_UPDATE_MESSAGE=1
  call npm install --no-audit --no-fund || (
    echo   The installation failed. Read the messages above.
    pause
    exit /b 1
  )
)

start "" /b node scripts\open-when-ready.mjs
if "%TRIVIUM_PHONE%"=="1" (call npm start -- --host) else call npm start
echo.
echo   Trivium has stopped. If you did not expect that, read the messages above.
pause
