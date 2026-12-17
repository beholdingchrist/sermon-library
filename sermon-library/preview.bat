@echo off
cd /d "%~dp0"
python build.py
echo.
echo Preview at http://localhost:8000  (Ctrl+C to stop)
start http://localhost:8000
python -m http.server 8000 --directory docs
