@echo off
chcp 65001 >nul
setlocal
set "APP_DIR=%~dp0"
set "APP_PY=%APP_DIR%app.py"
set "PYW="
if exist "%APP_DIR%..\ComfyUI_windows_portable\python_embeded\pythonw.exe" set "PYW=%APP_DIR%..\ComfyUI_windows_portable\python_embeded\pythonw.exe"
if not defined PYW if exist "%APP_DIR%ComfyUI_windows_portable\python_embeded\pythonw.exe" set "PYW=%APP_DIR%ComfyUI_windows_portable\python_embeded\pythonw.exe"
if not defined PYW if exist "%APP_DIR%runtime\pythonw.exe" set "PYW=%APP_DIR%runtime\pythonw.exe"
if not defined PYW if exist "E:\AI\ComfyUI_windows_portable\python_embeded\pythonw.exe" set "PYW=E:\AI\ComfyUI_windows_portable\python_embeded\pythonw.exe"
if not defined PYW (
  for %%P in (pythonw.exe) do if not "%%~$PATH:P"=="" set "PYW=%%~$PATH:P"
)
if not defined PYW (
  echo [ERROR] 找不到 pythonw.exe。请把 ComfyUI_windows_portable 放到本目录同级，或在 prism.config.json 的 comfyPortable 指定位置。
  pause
  exit /b 1
)
if not exist "%APP_PY%" (
  echo [ERROR] 找不到 app.py：%APP_PY%
  pause
  exit /b 1
)
start "" "%PYW%" "%APP_PY%" --open-browser %*
exit /b 0
