"""Entry point for the packaged app (PyInstaller).
`Brownstone Kitchen.exe` opens the app; `Brownstone Kitchen.exe demo` opens it on sample data;
`Brownstone Kitchen.exe selftest` checks the build."""
import sys

from brownstone.__main__ import main

if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
