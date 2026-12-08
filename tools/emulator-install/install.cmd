@echo off
rem Girl Cafe Gun Re:make on MuMu Player 12: double-click with MuMu running.
rem With no arguments it uses the one .apk in this folder and the .gcgupdate files in the "packages" folder here.
rem Other uses: install.cmd --dry-run   install.cmd status   install.cmd --device 127.0.0.1:16416 --apk game.apk
title Girl Cafe Gun on MuMu
setlocal
set "HERE=%~dp0"
set "PYEXE="
py -3 -c "import sys;sys.exit(sys.version_info<(3,8))" >nul 2>nul && set "PYEXE=py -3"
if not defined PYEXE python -c "import sys;sys.exit(sys.version_info<(3,8))" >nul 2>nul && set "PYEXE=python"
if not defined PYEXE (echo Python 3.8 or newer was not found: install it from https://www.python.org/downloads/ & goto :end)
set "ARGS=%*"
if not "%ARGS%"=="" goto :run
for %%f in ("%HERE%*.apk") do set "ARGS=--apk "%%~ff""
if exist "%HERE%packages\*.gcgupdate" set "ARGS=%ARGS% --packages "%HERE%packages""
:run
%PYEXE% "%HERE%emulator_install.py" %ARGS%
:end
echo.
echo (press any key to close)
pause >nul
