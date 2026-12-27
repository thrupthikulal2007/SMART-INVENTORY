@echo off
title Smart Inventory Management System
cd /d "%~dp0"
echo Starting Smart Inventory Management System on http://localhost:3000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
node server.js
pause

