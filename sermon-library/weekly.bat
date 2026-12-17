@echo off
cd /d "%~dp0"
echo ==== %date% %time% ==== >> weekly.log
python import.py >> weekly.log 2>&1
python build.py >> weekly.log 2>&1
if errorlevel 1 goto end
git add -A >> weekly.log 2>&1
git commit -m "Weekly library update" >> weekly.log 2>&1
git push >> weekly.log 2>&1
:end
