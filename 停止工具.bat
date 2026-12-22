@echo off
title Stop Lottery Tool
echo [INFO] Stopping local service...
for /f "tokens=5" %%a in ('%SystemRoot%\System32\netstat.exe -ano ^| %SystemRoot%\System32\findstr.exe ":8787" ^| %SystemRoot%\System32\findstr.exe "LISTENING"') do (
  %SystemRoot%\System32\taskkill.exe /PID %%a /F >nul 2>&1
  echo [OK] Stopped process %%a
)
echo [DONE] Service stopped. Oracle database keeps running (PB9 etc. unaffected).
%SystemRoot%\System32\ping.exe -n 4 127.0.0.1 >nul
