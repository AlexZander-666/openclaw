@echo off
setlocal

set "ROOT=%~dp0.."
set "PYW=%USERPROFILE%\miniconda3\pythonw.exe"
set "SCRIPT=%ROOT%\tools\orangepi_proxy_forwarder.py"
set "LOGDIR=%LOCALAPPDATA%\OpenClaw"
set "LOGFILE=%LOGDIR%\orangepi_proxy_forwarder.log"

if not exist "%LOGDIR%" mkdir "%LOGDIR%"

if not exist "%PYW%" (
  echo Missing pythonw.exe at "%PYW%"
  exit /b 1
)

if not exist "%SCRIPT%" (
  echo Missing forwarder script at "%SCRIPT%"
  exit /b 1
)

start "" "%PYW%" "%SCRIPT%" --listen-host 0.0.0.0 --listen-port 17897 --target-host 127.0.0.1 --target-port 7897 --log-file "%LOGFILE%"
