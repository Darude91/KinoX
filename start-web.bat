@echo off
cd /d "%~dp0"
start "" http://localhost:8090/
python proxy.py
if errorlevel 1 py proxy.py
pause
