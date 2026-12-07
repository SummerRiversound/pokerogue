@echo off
rem Start PokeRogue in the terminal from this folder (Windows)
cd /d "%~dp0"
node game\play.js %*
