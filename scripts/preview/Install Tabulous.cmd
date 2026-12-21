@echo off
setlocal
cd /d "%~dp0"
set "dest=%LOCALAPPDATA%\TabulousPreview"
if not exist "%dest%" mkdir "%dest%"
for %%F in ("Tabulous Preview.cmd" "preview.mjs" "resolve.mjs") do (
 copy /y "%%~F" "%dest%\" >nul || goto fail
)
for %%Z in (node-v24.24.0-win-*.zip) do if exist "%%Z" copy /y "%%Z" "%dest%\" >nul || goto fail
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'Tabulous Preview.lnk')); $s.TargetPath=[IO.Path]::Combine($env:dest,'Tabulous Preview.cmd'); $s.WorkingDirectory=$env:dest; $s.Description='Local Tabulous preview from GitHub main'; $s.Save()"
if errorlevel 1 goto fail
start "" "%dest%\Tabulous Preview.cmd"
exit /b
:fail
echo Could not install. Extract the whole ZIP into a folder before running this file.
pause
