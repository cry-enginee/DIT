@echo off
setlocal
set ROOT=%~dp0..
if exist "%ROOT%\launcher.exe" (
  "%ROOT%\launcher.exe" --ide %*
) else (
  "%ROOT%\bin\dit.exe" run "%~dp0runtime\studio_host.aardio" %*
)
