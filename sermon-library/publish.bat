@echo off
cd /d "%~dp0"
python build.py
if errorlevel 1 goto end
git add -A
git commit -m "Update sermon library"
git push
:end
pause
