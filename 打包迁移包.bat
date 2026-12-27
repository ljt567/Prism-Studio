@echo off
chcp 65001 >nul
setlocal
set "APP_DIR=%~dp0"
set "PY="
if exist "%APP_DIR%..\ComfyUI_windows_portable\python_embeded\python.exe" set "PY=%APP_DIR%..\ComfyUI_windows_portable\python_embeded\python.exe"
if not defined PY if exist "%APP_DIR%ComfyUI_windows_portable\python_embeded\python.exe" set "PY=%APP_DIR%ComfyUI_windows_portable\python_embeded\python.exe"
if not defined PY if exist "%APP_DIR%runtime\python.exe" set "PY=%APP_DIR%runtime\python.exe"
if not defined PY if exist "E:\AI\ComfyUI_windows_portable\python_embeded\python.exe" set "PY=E:\AI\ComfyUI_windows_portable\python_embeded\python.exe"
if not defined PY (
  for %%P in (python.exe) do if not "%%~$PATH:P"=="" set "PY=%%~$PATH:P"
)
if not defined PY (
  echo [ERROR] 找不到 python.exe，无法打包。请先安装/拷贝 ComfyUI portable。
  pause
  exit /b 1
)
"%PY%" "%APP_DIR%app.py" --export-portable
if errorlevel 1 (
  echo 打包失败。
  pause
  exit /b 1
)
echo.
echo 迁移包位于 exports 文件夹：只包含应用代码、启动脚本、文档、我的风格（含参考图副本）与 LoRA 归类设置。
echo 不包含模型文件、历史输出、relay.json / llm_config.json / API Key。到新电脑后请重新填写 AI 接口设置。
start "" explorer "%APP_DIR%exports"
pause
