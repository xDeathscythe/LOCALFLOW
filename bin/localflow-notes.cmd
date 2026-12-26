@echo off
rem localflow-notes for Windows: uses the Node that LocalFlow brings, else the one on the PATH.
setlocal
set "LOCALFLOW_NODE=%~dp0..\runtime\node\node.exe"
if not exist "%LOCALFLOW_NODE%" set "LOCALFLOW_NODE=node"
"%LOCALFLOW_NODE%" "%~dp0localflow-notes.mjs" %*
exit /b %ERRORLEVEL%
