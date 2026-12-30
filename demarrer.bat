@echo off
rem LeSacAG - Copyright (c) 2026 LESACA Julien. Tous droits reserves. Voir le fichier LICENSE.
chcp 65001 >nul
cd /d "%~dp0"
title LeSacAG
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe. Installez la version LTS depuis https://nodejs.org puis relancez ce fichier.
  pause
  exit /b 1
)
set OUVRIR=1
node server\index.js
pause
