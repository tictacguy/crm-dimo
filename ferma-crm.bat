@echo off
title DIMO CRM - arresto
cd /d "%~dp0"
echo  Arresto di DIMO CRM...
docker compose stop
echo  Fatto. I dati restano salvati: rilancia "avvia-crm.bat" per riaprirlo.
timeout /t 5
