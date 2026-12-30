@echo off
cd /d "%~dp0"
where java >nul 2>nul
if errorlevel 1 (
  echo Java 11 or newer is required.
  pause
  exit /b 1
)
java -jar breakpoint.jar %*
pause
