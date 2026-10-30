@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
) else (
    py -3.12 -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
)
