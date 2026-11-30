@echo off
rem Vérification générale du projet (voir tools/verify.js) : syntaxe,
rem vérifications, parité i18n, audit de la doc, rapport des exports sans
rem usage.
rem Double-cliquer ce fichier, ou le lancer depuis une console.

rem Console en UTF-8, sinon les accents s'affichent mal.
chcp 65001 >nul
cd /d "%~dp0"
node tools\verify.js
echo.
pause
