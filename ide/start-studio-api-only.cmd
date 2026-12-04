@echo off
setlocal
set ROOT=%~dp0..
if "%DIT_API_TOKEN%"=="" (
  for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "[Guid]::NewGuid().ToString('N')"`) do set DIT_API_TOKEN=%%T
)
if "%DIT_API_PORT%"=="" set DIT_API_PORT=9123
echo Starting DIT pure API server on ws://127.0.0.1:%DIT_API_PORT%/ws
echo Auth token: %DIT_API_TOKEN%
echo Open ide\web\index.html via a local static HTTP server with ?api=ws://127.0.0.1:%DIT_API_PORT%/ws^&token=%DIT_API_TOKEN%
"%ROOT%\bin\dit.exe" serve --port %DIT_API_PORT% --token "%DIT_API_TOKEN%" --workspace "%ROOT%\example" %*
