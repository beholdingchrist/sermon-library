@echo off
cd /d "%~dp0"
where git >nul 2>&1 && (echo Git is already installed. & git --version & goto done)
echo Installing Git for Windows...
winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements
:done
echo.
echo Finished. You can close this window.
pause
