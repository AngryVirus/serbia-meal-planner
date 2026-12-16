@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PATH=%ProgramFiles%\GitHub CLI;%ProgramFiles%\nodejs;%LocalAppData%\Programs\Python\Python312;%PATH%"
where gh.exe >nul 2>&1 || call :install GitHub.cli
where node.exe >nul 2>&1 || call :install OpenJS.NodeJS.LTS
python -c "import sys; assert sys.version_info >= (3,10)" >nul 2>&1 || call :install Python.Python.3.12
python -c "from zoneinfo import ZoneInfo; ZoneInfo('Europe/Belgrade')" >nul 2>&1 || python -m pip install tzdata
if errorlevel 1 goto failed
gh auth status -h github.com >nul 2>&1 || gh auth login --hostname github.com --git-protocol https --web
if errorlevel 1 goto failed
python windows\update.py
if errorlevel 1 goto failed
pause
exit /b 0
:install
echo Для обновления нужен %1. Windows предложит установку.
winget install --id %1 --exact --source winget
exit /b
:failed
echo Обновление не подтверждено. Если установка только завершилась, откройте Update.cmd повторно.
pause
exit /b 1
