@echo off
title ClariScope AI - Deploy to GitHub and Vercel
cd /d "%~dp0"

echo ========================================================
echo   ClariScope AI - Direct GitHub + Vercel Deployment
echo ========================================================
echo.

echo [1/5] Running production build & verification tests...
call npm.cmd run build
if errorlevel 1 (
  echo [ERROR] Frontend build failed. Fix errors before deploying.
  pause
  exit /b 1
)

call npm.cmd run build:server
if errorlevel 1 (
  echo [ERROR] Backend TypeScript check failed.
  pause
  exit /b 1
)

call npm.cmd test
if errorlevel 1 (
  echo [ERROR] Vitest suite failed.
  pause
  exit /b 1
)

echo.
echo [2/5] Checking Git installation...
where git >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Git is not installed or not in PATH. Install Git for Windows from https://git-scm.com/download/win
  pause
  exit /b 1
)

if not exist ".git" (
  git init
  git branch -M main
)

git add .
git status

set /p COMMIT_MSG="Enter commit message (default: Deploy ClariScope AI): "
if "%COMMIT_MSG%"=="" set COMMIT_MSG=Deploy ClariScope AI
git commit -m "%COMMIT_MSG%"

set /p GH_URL="Enter GitHub repo URL (leave blank to use existing origin or https://github.com/SharvariAB/briefready.git): "
if not "%GH_URL%"=="" (
  git remote remove origin >nul 2>nul
  git remote add origin "%GH_URL%"
) else (
  git remote get-url origin >nul 2>nul
  if errorlevel 1 (
    git remote add origin https://github.com/SharvariAB/briefready.git
  )
)

echo.
echo [3/5] Pushing to GitHub...
git push -u origin main
if errorlevel 1 (
  echo [WARN] GitHub push failed or requires authentication. Run 'gh auth login' or sign in to Git Credential Manager.
  pause
  exit /b 1
)

echo.
echo [4/5] Permanent API Environment Sync & Vercel Deployment...
set /p SYNC_ENV="Sync configured .env API keys into Vercel once so APIs stay permanently active? (Y/N): "
if /I "%SYNC_ENV%"=="Y" (
  node server\scripts\sync-vercel-env.mjs
)

set /p VER_CONFIRM="Deploy production bundle to Vercel now? (Y/N): "
if /I "%VER_CONFIRM%"=="Y" (
  call npx.cmd vercel --prod
) else (
  echo Skipped Vercel deployment. Run 'npx vercel --prod' anytime.
)

echo.
echo [5/5] Done! Configured APIs stay active permanently on Vercel; only Owners/CEOs see API analytics inside Owner Control Center.
pause
