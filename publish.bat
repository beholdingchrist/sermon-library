@echo off
cd /d "%~dp0"
python build.py
if errorlevel 1 goto end
git add -A
git commit -m "Update sermon library"
rem bring down anything changed on GitHub (such as the domain setting) before sending
git pull --rebase
if errorlevel 1 goto end
git push
:end
pause
