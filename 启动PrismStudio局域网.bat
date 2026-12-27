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
  echo [ERROR] 找不到 pythonw.exe。
  pause
  exit /b 1
)
if not exist "%APP_PY%" (
  echo [ERROR] 找不到 app.py：%APP_PY%
  pause
  exit /b 1
)
echo 正在启动 Prism Studio（局域网共享模式，仅建议在家庭/可信私有网络使用）...
echo 本机访问：http://127.0.0.1:8765
echo 其他电脑请访问：http://本机IP:8765 （本机IP保存在 data\lan_url.txt，或用 ipconfig 查看 IPv4）
start "" "%PYW%" "%APP_PY%" --lan --open-browser %*
exit /b 0
