# Build Brownstone Kitchen for Windows (PowerShell, from apps\desktop):
#   powershell -ExecutionPolicy Bypass -File packaging\build-windows.ps1
# Runs the tests first; builds nothing if any fail. Output: dist\Brownstone Kitchen\Brownstone Kitchen.exe
# Local only: nothing is uploaded, installed for other users or published.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
python -m venv .venv-build
if ($LASTEXITCODE) { exit 1 }
.\.venv-build\Scripts\python -m pip install -q -r packaging\requirements-desktop.txt
if ($LASTEXITCODE) { Write-Host "FAIL: pip install" -ForegroundColor Red; exit 1 }
.\.venv-build\Scripts\python -m unittest discover -s tests
if ($LASTEXITCODE) { Write-Host "FAIL: the tests (above); nothing was built" -ForegroundColor Red; exit 1 }
.\.venv-build\Scripts\pyinstaller --noconfirm packaging\brownstone.spec
if ($LASTEXITCODE) { Write-Host "FAIL: PyInstaller" -ForegroundColor Red; exit 1 }
$t = Start-Process -FilePath ".\dist\Brownstone Kitchen\Brownstone Kitchen.exe" -ArgumentList "selftest" -Wait -PassThru
if ($t.ExitCode) { Write-Host "FAIL: the built app's self-test" -ForegroundColor Red; exit 1 }
Write-Host "Built: dist\Brownstone Kitchen\Brownstone Kitchen.exe  (try it on sample data: `"Brownstone Kitchen.exe`" demo)"
