@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Tabulous Preview - keep this window open
cd /d "%~dp0"
set "arch=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "arch=arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "arch=arm64"
set "release=node-v24.24.0-win-%arch%"
set "runtime=%CD%\%release%"
set "archive=%CD%\%release%.zip"
set "digest=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
if "%arch%"=="arm64" set "digest=e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"
set "chosen="
call :probe "%runtime%"
call :probe "%ProgramW6432%\nodejs"
call :probe "%ProgramFiles%\nodejs"
call :probe "%LOCALAPPDATA%\Programs\nodejs"
call :probe "%LOCALAPPDATA%\nodejs"
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do call :probe "%%~dpN."
if defined chosen goto launch
echo Preparing a private copy of Node.js for Tabulous only.
if exist "%archive%" goto verify
curl.exe --fail --location --retry 2 -o "%archive%.part" "https://nodejs.org/dist/v24.24.0/%release%.zip" || goto failed
move /y "%archive%.part" "%archive%" >nul || goto failed
:verify
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; if ((Get-FileHash -LiteralPath $env:archive -Algorithm SHA256).Hash -ne $env:digest) {throw 'Node download checksum mismatch'}" || goto failed
tar.exe -xf "%archive%" || goto failed
call :probe "%runtime%"
if not defined chosen goto failed
:launch
set "PATH=%chosen%;%PATH%"
echo Using "%chosen%\node.exe"
"%chosen%\node.exe" -v
echo Local preview only. Use any name and passcode jam123.
echo Leave this window open while testing. Close it to stop the preview.
"%chosen%\node.exe" preview.mjs
if errorlevel 1 pause
exit /b
:probe
if defined chosen exit /b
if not exist "%~1\node.exe" exit /b
if not exist "%~1\npm.cmd" exit /b
"%~1\node.exe" -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1
if not errorlevel 1 set "chosen=%~1"
exit /b
:failed
echo Tabulous could not prepare Node.js. Please share the error above.
pause
exit /b 1
