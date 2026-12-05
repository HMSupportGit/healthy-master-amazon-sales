@echo off
cd /d "%~dp0"
node scripts/load-local-config.mjs
if errorlevel 1 exit /b 1
call npm.cmd run dev
