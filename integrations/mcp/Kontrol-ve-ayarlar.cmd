@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 22.16 veya daha yeni bir LTS surumu gerekiyor. https://nodejs.org/
  pause
  exit /b 1
)
chcp 65001 >nul
node ucuzubul.mjs --check
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
node ucuzubul.mjs --config all
echo.
echo KURULUM.md dosyasindaki adimlarla ilgili istemciye ekleyin.
pause
