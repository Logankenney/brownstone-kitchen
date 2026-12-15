# PyInstaller spec for Brownstone Kitchen (Windows). From apps/desktop:  pyinstaller --noconfirm packaging/brownstone.spec
# Output: dist/Brownstone Kitchen/Brownstone Kitchen.exe (one folder). Nothing is uploaded or published.
import sys
from pathlib import Path

ROOT = Path(SPECPATH).parent

a = Analysis(
    [str(ROOT / "packaging" / "launch.py")],
    pathex=[str(ROOT)],
    datas=[(str(ROOT / "brownstone" / "ui"), "brownstone/ui")],
    hiddenimports=["brownstone.app", "brownstone.server", "brownstone.demo", "webview"],
    excludes=["tkinter", "numpy", "pytest"],
)
pyz = PYZ(a.pure, a.zipped_data)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="Brownstone Kitchen", console=False,
          icon=str(ROOT / "packaging" / "icon.ico") if sys.platform.startswith("win") else None)
coll = COLLECT(exe, a.binaries, a.zipfiles, a.datas, name="Brownstone Kitchen")
