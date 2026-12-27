@echo off
chcp 65001 >nul
setlocal
set "PRISM_APP=%~dp0app.py"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^pythonw?\.exe$' -and $_.CommandLine -like ('*' + $env:PRISM_APP + '*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo Prism Studio stopped.
exit /b 0
