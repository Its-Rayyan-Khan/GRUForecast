@echo off
echo Starting GRUForecast...
echo.
echo Starting Backend...
start "Backend" cmd /k "cd /d %~dp0backend && .venv\Scripts\python.exe main.py"
timeout /t 5 /nobreak >nul
echo.
echo Starting Frontend...
start "Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"
echo.
echo Servers starting...
echo Backend: http://localhost:8000
echo Frontend: http://localhost:5173
echo.
pause
