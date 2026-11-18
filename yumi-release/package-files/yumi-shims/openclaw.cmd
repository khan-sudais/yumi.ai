@echo off
rem YUMI AI: inside YUMI, this command always runs this YUMI installation.
setlocal
set "_YUMI_NODE=%YUMI_NODE%"
if not defined _YUMI_NODE set "_YUMI_NODE=node"
"%_YUMI_NODE%" "%~dp0..\yumi.mjs" %*
exit /b %ERRORLEVEL%
