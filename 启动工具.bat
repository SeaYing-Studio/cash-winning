@echo off
title Lottery Number Match Tool
cd /d "%~dp0"

echo ==========================================
echo   Lottery Number Match Tool
echo ==========================================
echo.

REM Ensure Oracle services; no-op when already running (avoids sc.exe dependency)
net start OracleServiceORACLE >nul 2>&1
net start OracleOraDb11g_home1TNSListener >nul 2>&1
echo [OK] Oracle services ready

echo.
cd /d "%~dp0app\server"

REM Idempotent: skip launch if service already responds
%SystemRoot%\System32\curl.exe -s -o nul http://127.0.0.1:8787/api/meta >nul 2>&1
if not errorlevel 1 (
  echo [OK] Service already running, skip launch
  goto ready
)

echo [INFO] Starting local service...
start "lotto-server" /min cmd /c "node src\index.js > ..\..\server.log 2>&1"

echo [INFO] Waiting for service...
set /a waitcnt=0
:wait
%SystemRoot%\System32\ping.exe -n 2 127.0.0.1 >nul
%SystemRoot%\System32\curl.exe -s -o nul http://127.0.0.1:8787/api/meta >nul 2>&1
if not errorlevel 1 goto ready
set /a waitcnt+=1
if %waitcnt% GEQ 15 goto failed
goto wait

:failed
echo [ERROR] Service start timeout (15s). Check log: %~dp0server.log
pause
exit /b 1

:ready
echo [OK] Service ready
echo [INFO] Opening browser...
start http://127.0.0.1:8787/
echo.
echo ==========================================
echo   Tool started, browser opened
echo   Closing this window will NOT stop the service
echo   To stop: run the "stop" batch file in this folder
echo ==========================================
%SystemRoot%\System32\ping.exe -n 6 127.0.0.1 >nul
