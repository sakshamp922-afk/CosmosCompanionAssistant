"""Keeps the Cosmos brain running forever: starts cosmos_service.py and restarts it if it crashes.

Windows starts this at login (scripts/install_autostart.ps1) and the robot app also starts it if needed.
"""
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
LOGS = DATA / "logs"
LOGS.mkdir(parents=True, exist_ok=True)
STOP = DATA / "stop.flag"
NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def log(msg: str) -> None:
    with open(LOGS / "supervisor.log", "a", encoding="utf-8") as f:
        f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")


def main() -> None:
    if STOP.exists():
        STOP.unlink()
    backoff = 2
    while True:
        started = time.time()
        log("starting brain")
        try:
            code = subprocess.call([sys.executable, str(HERE / "cosmos_service.py")], cwd=str(HERE), creationflags=NO_WINDOW)
        except Exception as exc:  # noqa: BLE001
            log(f"could not start: {exc}")
            code = 1
        if STOP.exists():
            STOP.unlink()
            log("stopped by user")
            return
        if code == 3:
            log("already running elsewhere; supervisor exits")
            return
        backoff = 2 if time.time() - started > 120 else min(60, backoff * 2)
        log(f"brain exited with code {code}; restarting in {backoff}s")
        time.sleep(backoff)


if __name__ == "__main__":
    main()
