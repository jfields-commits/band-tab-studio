@echo off
setlocal
title Tabulous Preview - keep this window open
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1
if errorlevel 1 (
 echo Install Node.js 24 LTS or newer with npm, then open Tabulous Preview again.
 start "" "https://nodejs.org/en/download"
 pause
 exit /b 1
)
echo Local preview only. Use any name and passcode jam123.
echo Leave this window open while testing. Close it to stop the preview.
node preview.mjs
if errorlevel 1 pause
