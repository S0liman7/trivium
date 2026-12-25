@echo off
rem Double-click to run the automated tests. They use their own temporary databases,
rem so your bookings are not touched and the site may keep running.
setlocal
title Trivium tests
cd /d "%~dp0"
where node >nul 2>nul || if exist "C:\Dev\tools\node\node.exe" set "PATH=C:\Dev\tools\node;%PATH%"
call npm test
pause
