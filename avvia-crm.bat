@echo off
setlocal
title DIMO CRM
cd /d "%~dp0"

echo.
echo  ==========================================
echo    DIMO CRM - avvio in corso
echo  ==========================================
echo.

where docker >nul 2>&1
if errorlevel 1 goto nodocker

docker info >nul 2>&1
if not errorlevel 1 goto dockerok

echo  Docker Desktop non e' attivo: lo avvio...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:waitdocker
timeout /t 3 /nobreak >nul
docker info >nul 2>&1
if not errorlevel 1 goto dockerok
set /a tries+=1
if %tries% geq 60 goto dockertimeout
goto waitdocker

:dockerok
echo  Avvio del CRM (al primo avvio puo' richiedere qualche minuto)...
docker compose up -d --build
if errorlevel 1 goto composefail

echo  Attendo che il CRM sia pronto...
set /a tries=0
:waitapp
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:8080/api/health; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto ready
set /a tries+=1
if %tries% geq 60 goto apptimeout
timeout /t 1 /nobreak >nul
goto waitapp

:ready
start "" http://localhost:8080
echo.
echo  CRM avviato: http://localhost:8080
echo  Il CRM resta attivo anche chiudendo questa finestra.
echo  Per fermarlo usa "ferma-crm.bat".
echo.
timeout /t 8
exit /b 0

:nodocker
echo  [ERRORE] Docker non e' installato.
echo  Installa Docker Desktop da https://www.docker.com/products/docker-desktop/
echo  poi riavvia il PC e rilancia questo file.
pause
exit /b 1

:dockertimeout
echo  [ERRORE] Docker Desktop non risponde. Aprilo manualmente, attendi che sia pronto e riprova.
pause
exit /b 1

:composefail
echo  [ERRORE] Impossibile avviare il container. Controlla i messaggi qui sopra
echo  (serve la connessione internet al primo avvio; la porta 8080 deve essere libera).
pause
exit /b 1

:apptimeout
echo  [ERRORE] Il CRM non risponde. Ultimi log:
docker compose logs --tail 30 crm
pause
exit /b 1
