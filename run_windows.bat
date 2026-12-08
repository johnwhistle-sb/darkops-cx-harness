@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0"
if errorlevel 1 exit /b 1
set "PYTHONUTF8=1"
set "PYTHONDONTWRITEBYTECODE=1"
set "PIP_DISABLE_PIP_VERSION_CHECK=1"
set "VENV_PY=.venv\Scripts\python.exe"
set "STATUS=0"

if /i "%~1"=="--help" goto :help
echo ENSAPIA Dark-Ops CX Harness
if exist "%VENV_PY%" goto :dependencies
where py.exe >nul 2>nul
if errorlevel 1 goto :path_python
py -3 -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>nul
if errorlevel 1 goto :path_python
py -3 -m venv .venv
if errorlevel 1 goto :failed
goto :dependencies

:path_python
where python >nul 2>nul
if errorlevel 1 goto :no_python
call python -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>nul
if errorlevel 1 goto :no_python
call python -m venv .venv
if errorlevel 1 goto :failed

:dependencies
"%VENV_PY%" -B -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>nul
if errorlevel 1 goto :no_python
"%VENV_PY%" -B -c "import sys,flask,sqlite3; from importlib.metadata import version; sys.exit(version('Flask') != '3.1.3')" >nul 2>nul
if not errorlevel 1 goto :knowledge
echo Installing Flask and its dependencies for this project...
"%VENV_PY%" -m pip install -r requirements.txt
if errorlevel 1 goto :failed

:knowledge
if not exist "ensapia_cx.db" goto :rebuild
"%VENV_PY%" -B -c "from pathlib import Path; import sqlite3; c=sqlite3.connect(Path('ensapia_cx.db').resolve().as_uri()+'?mode=ro', uri=True); c.execute('SELECT source_kind,has_body,tenant FROM docs LIMIT 0'); c.execute('SELECT rowid FROM docs_fts LIMIT 0'); c.close()" >nul 2>nul
if errorlevel 1 goto :rebuild
if exist "fallback_index.js" goto :dispatch
"%VENV_PY%" -B -c "from build_db import write_public_catalog; write_public_catalog()"
if errorlevel 1 goto :failed
goto :dispatch

:rebuild
echo Rebuilding the local knowledge index from bundled sources...
"%VENV_PY%" -B build_db.py
if errorlevel 1 goto :failed

:dispatch
if /i "%~1"=="--check" goto :check
if "%~1"=="" goto :double_click
"%VENV_PY%" -B app.py %*
if errorlevel 1 goto :failed
goto :done

:double_click
echo Opening the local BPO desk on port 5050. Press Ctrl+C here to stop.
"%VENV_PY%" -B app.py --role bpo --open
if errorlevel 1 goto :failed
goto :done

:check
if not "%~2"=="" goto :invalid_check
"%VENV_PY%" -B -m unittest discover -s tests -p test_index.py -q
if errorlevel 1 goto :failed
"%VENV_PY%" -B ci_guard.py --golden-only
if errorlevel 1 goto :failed
echo Knowledge and golden checks passed.
goto :done

:help
echo run_windows.bat                        BPO desk, browser opens on port 5050
echo run_windows.bat --role ops --owner IP_LICENSE --open
echo run_windows.bat --role hq --open
echo run_windows.bat --check                Offline index and golden checks
echo app.py accepts --role, --owner, --port and --open.
goto :done

:invalid_check
echo [ERROR] Use --check without other arguments.
set "STATUS=2"
goto :done

:no_python
echo [ERROR] Install Python 3.10 or newer with SQLite FTS5, then run this file again.
set "STATUS=1"
goto :on_error

:failed
set "STATUS=%errorlevel%"
echo [ERROR] The preceding step failed. See the message above.
:on_error
if "%~1"=="" pause
:done
popd
endlocal & exit /b %STATUS%
