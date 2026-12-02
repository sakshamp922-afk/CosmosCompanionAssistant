"""Starts the Cosmos brain: web server for the robot window, voice listener, brain and scheduler.

Normally started by cosmos_supervisor.py (which restarts it if it ever stops).
"""
import os
import socket
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.chdir(HERE)

if sys.stdout is None or sys.stderr is None:  # started with pythonw (no console)
    (HERE / "data" / "logs").mkdir(parents=True, exist_ok=True)
    _out = open(HERE / "data" / "logs" / "console.log", "a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stdout or _out
    sys.stderr = sys.stderr or _out

from cosmos.config import settings, setup_logging  # noqa: E402

log = setup_logging("cosmos")


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def main() -> int:
    if port_in_use(settings.port):
        log.info("Cosmos is already running on port %s", settings.port)
        return 3
    import uvicorn

    from cosmos import tools
    from cosmos.brain import Brain
    from cosmos.hub import hub
    from cosmos.scheduler import Scheduler
    from cosmos.server import app
    from cosmos.voice import VoiceLoop

    tools.load_all()
    log.info("Starting Cosmos for %s with %d tools", settings.user_name, len(tools.REGISTRY))
    if not settings.gemini_key:
        log.warning("GEMINI_API_KEY is empty - add it to backend/.env")
    hub.brain = Brain(hub)
    hub.brain.start()
    hub.voice = VoiceLoop(hub)
    hub.voice.start()
    Scheduler(hub).start()
    uvicorn.run(app, host="127.0.0.1", port=settings.port, log_config=None, log_level="warning", access_log=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
