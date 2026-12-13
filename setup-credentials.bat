@echo off
title ClariScope AI - OAuth & Email Credentials Setup
cd /d "%~dp0"

node server\scripts\setup-env.mjs
if errorlevel 1 (
  echo.
  echo [INFO] Opening .env directly in Notepad so you can paste your keys safely...
  notepad .env
)
pause
