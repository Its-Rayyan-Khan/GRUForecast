"""Set up Hybrid GRU-Attention: install the backend, add the data key, check that it works.

Usage: python setup_project.py
run.bat and run.sh call it on the first start. It is safe to run again at any time.
"""
import os
import subprocess
import sys
import venv
from pathlib import Path

BACKEND = Path(__file__).resolve().parent / "backend"
VENV = BACKEND / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
SETTINGS = BACKEND / ".env"
KEY = "TWELVE_API_SECRET_KEY="

# One offline forecast through the real model.
CHECK = """
from pathlib import Path
from data_providers.local_csv import LocalDataProvider
from models.gru_forecaster import GRUForecaster
models = Path("models")
forecaster = GRUForecaster(
    models / "gru_attention_model.keras",
    LocalDataProvider(Path("data_cache")),
    models / "calibration.json",
)
result = forecaster.forecast("NVDA", 30)
print(f"  NVDA: ${result['current_price']:.2f} now, ${result['quantiles']['q50'][-1]:.2f} expected in 30 days")
"""


def install() -> None:
    if not PYTHON.exists():
        print("1/3 Creating a private Python environment in backend/.venv")
        venv.create(VENV, with_pip=True, clear=VENV.exists())
    print("2/3 Installing the packages. The first time takes a few minutes.")
    command = [PYTHON, "-m", "pip", "install", "-q", "--disable-pip-version-check"]
    if subprocess.run([*command, "-r", BACKEND / "requirements.txt"]).returncode:
        sys.exit(
            "\nThe packages could not be installed. Check your internet connection.\n"
            f"You use Python {sys.version_info.major}.{sys.version_info.minor}. If the message above "
            "names tensorflow, install Python 3.12\nfrom python.org, delete backend/.venv "
            "and run this again."
        )


def add_key() -> None:
    if SETTINGS.exists() or not sys.stdin.isatty():
        return
    print("\nLive prices need a free key from https://twelvedata.com")
    key = input("Paste your key, or press Enter to use the saved prices: ").strip()
    example = (BACKEND / ".env.example").read_text(encoding="utf-8")
    SETTINGS.write_text(example.replace(KEY, KEY + key, 1), encoding="utf-8")
    print("Saved in backend/.env. You can change it there. Never share this file.\n")


def check() -> None:
    print("3/3 Making a test forecast")
    environment = os.environ | {"TF_CPP_MIN_LOG_LEVEL": "3"}
    if subprocess.run([PYTHON, "-c", CHECK], cwd=BACKEND, env=environment).returncode:
        sys.exit("\nThe test forecast failed. SETUP.md lists common problems.")


if __name__ == "__main__":
    if sys.version_info < (3, 10):
        sys.exit("Python 3.10 or newer is needed. Get it from python.org.")
    install()
    add_key()
    check()
    print("\nReady. Start the app with run.bat (Windows) or ./run.sh (macOS, Linux).")
