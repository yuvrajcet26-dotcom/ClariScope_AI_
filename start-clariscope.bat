@echo off
title ClariScope AI - Local Launcher
cd /d "%~dp0"

echo ========================================================
echo   ClariScope AI - Nothing Without a Quote.
echo   Starting ML Service (8000), Backend (4000), Web (5173)
echo ========================================================

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js / npm is not installed or not on PATH.
  pause
  exit /b 1
)

if not exist ".env" (
  echo [INFO] Copying .env.example to .env ...
  copy ".env.example" ".env" >nul
)

if not exist "node_modules" (
  echo [INFO] Installing npm dependencies...
  call npm.cmd install
)

if not exist "ml-service\artifacts\evaluation_report.json" (
  where python >nul 2>nul
  if not errorlevel 1 (
    echo [INFO] Training ML models ^(RNN, GRU, BiLSTM, Autoencoder^)...
    python ml-service\train_and_evaluate.py
  ) else (
    echo [WARN] Python not found on PATH; skipping ML training step.
  )
)

where python >nul 2>nul
if not errorlevel 1 (
  echo [1/3] Starting Python FastAPI ML Service on port 8000...
  start "ClariScope ML Service" /D "%~dp0ml-service" cmd /k "python -m uvicorn main:app --port 8000"
) else (
  echo [1/3] Python not found; skipping ML Service ^(rule + LLM fallbacks remain active^).
)

echo [2/3] Starting Express Backend API on port 4000...
start "ClariScope Backend API" /D "%~dp0" cmd /k "npm.cmd run dev:api"

echo [3/3] Starting Vite Web and PWA Frontend on port 5173...
start "ClariScope Web Frontend" /D "%~dp0" cmd /k "npm.cmd run dev:web"

ping -n 5 127.0.0.1 >nul
start "" "http://localhost:5173"

echo.
echo ClariScope AI is running at http://localhost:5173
echo Keep the three background terminal windows open while testing.
pause
