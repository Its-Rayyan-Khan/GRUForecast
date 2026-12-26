@echo off
setlocal
cd /d "%~dp0backend"
if not exist .venv\Scripts\python.exe (
  echo First start: installing the backend. This takes a few minutes...
  python ..\setup_project.py || goto :error
)
.venv\Scripts\python.exe -m pip install -q -r requirements.txt || goto :error
echo.
echo Hybrid GRU-Attention is starting on http://localhost:8000
start "" /b cmd /c "timeout /t 12 /nobreak >nul & start http://localhost:8000"
.venv\Scripts\python.exe main.py
pause
exit /b
:error
echo.
echo Setup failed. Install Python 3.10 or newer from python.org, then run this file again.
pause
