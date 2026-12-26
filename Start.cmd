@echo off
setlocal
cd /d "%~dp0"
set "PATH=%~dp0node_modules\node-win-x64\bin;%PATH%"
if not exist "node_modules\node-win-x64\bin\node.exe" (
  echo Local Node.js is missing. See README.md for installation.
  pause
  exit /b 1
)
"node_modules\node-win-x64\bin\node.exe" launcher.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
if /i "%~1"=="--no-browser" exit /b 0
start "" "http://127.0.0.1:3217/"

