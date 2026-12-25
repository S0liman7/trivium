@echo off
rem Double-click to start Trivium so that a phone on the same Wi-Fi can open it too.
rem Everybody on that Wi-Fi can open it then, so use this at home and not in a cafe.
set TRIVIUM_PHONE=1
call "%~dp0start-trivium.cmd"
