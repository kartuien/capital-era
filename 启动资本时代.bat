@echo off
chcp 65001 >nul
title Capital Era
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20+ is required.
  echo Install Node.js, then run this file again.
  pause
  exit /b 1
)
echo Starting Capital Era at http://127.0.0.1:4173
start "" /b cmd /c "timeout /t 1 >nul & start http://127.0.0.1:4173"
node tools/dev-server.mjs
pause
