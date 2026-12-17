@echo off
cd /d "%~dp0"
schtasks /create /f /tn "TCGF Sermon Library Weekly" /tr "\"%~dp0weekly.bat\"" /sc weekly /d MON /st 06:30
if errorlevel 1 (echo Could not create the task. Try right-click, Run as administrator.) else (echo Done. It will run every Monday at 6:30 AM. Your PC must be on and signed in.)
pause
