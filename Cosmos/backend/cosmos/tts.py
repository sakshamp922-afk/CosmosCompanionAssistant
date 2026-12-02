"""Text-to-speech: cute neural voices via edge-tts (online), pyttsx3 as offline fallback."""
from __future__ import annotations

import asyncio
import logging
import queue
import re
import subprocess
import sys
import threading
import time
import uuid

from .config import DATA_DIR, settings

log = logging.getLogger("cosmos.tts")
TTS_DIR = DATA_DIR / "tts"
TTS_DIR.mkdir(parents=True, exist_ok=True)

# voice, rate, pitch for each robot design
VOICES = {
    "pip": ("en-IN-NeerjaNeural", "+6%", "+22Hz"),
    "rusty": ("en-IN-PrabhatNeural", "-2%", "-6Hz"),
    "mochi": ("en-IN-NeerjaNeural", "+8%", "+45Hz"),
    "orbit": ("en-IN-PrabhatNeural", "+4%", "+14Hz"),
}

_EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍]+")


def clean_for_speech(text: str, max_chars: int = 420) -> str:
    """Strip markdown, links and emoji; shorten long answers (the bubble shows the full text)."""
    t = text or ""
    t = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", t)
    t = re.sub(r"https?://\S+", "", t)
    t = re.sub(r"[*_`#>]+", "", t)
    t = _EMOJI.sub("", t)
    t = re.sub(r"^\s*[-•]\s*", "", t, flags=re.M)
    t = re.sub(r"\s+", " ", t).strip()
    if len(t) > max_chars:
        parts = re.split(r"(?<=[.!?।])\s+", t)
        out = ""
        for p in parts:
            if len(out) + len(p) > max_chars:
                break
            out += p + " "
        t = (out.strip() or t[:max_chars]) + " Baaki details screen par hain."
    return t


class TTS:
    def __init__(self) -> None:
        self.design = "pip"
        self._local_q: queue.Queue = queue.Queue()
        self._local_thread: threading.Thread | None = None

    # ---------------- edge-tts (file for the robot window to play)
    def synthesize(self, text: str) -> str | None:
        if settings.tts_engine != "edge" or not text.strip():
            return None
        try:
            asyncio.get_running_loop()
            return None  # never block the server loop; the robot window will use its own voice
        except RuntimeError:
            pass
        try:
            import edge_tts
        except ImportError:
            return None
        voice, rate, pitch = VOICES.get(self.design, VOICES["pip"])
        if settings.tts_voice:
            voice = settings.tts_voice
        name = f"{uuid.uuid4().hex}.mp3"
        path = TTS_DIR / name
        try:
            async def run():
                comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
                await comm.save(str(path))
            asyncio.run(asyncio.wait_for(run(), timeout=15))
            self._cleanup()
            return name if path.exists() and path.stat().st_size > 0 else None
        except Exception as exc:  # noqa: BLE001
            log.warning("edge-tts failed (%s); robot will use the system voice", str(exc)[:120])
            return None

    def _cleanup(self) -> None:
        files = sorted(TTS_DIR.glob("*.mp3"), key=lambda p: p.stat().st_mtime)
        cutoff = time.time() - 3600
        for p in files[:-40]:
            if p.stat().st_mtime < cutoff or len(files) > 200:
                try:
                    p.unlink()
                except OSError:
                    pass

    # ---------------- local (no robot window open)
    def speak_local(self, text: str, wait: bool = False) -> None:
        if settings.tts_engine == "off" or not text.strip():
            return
        done = threading.Event()
        self._local_q.put((text, done))
        if self._local_thread is None or not self._local_thread.is_alive():
            self._local_thread = threading.Thread(target=self._local_worker, daemon=True, name="tts-local")
            self._local_thread.start()
        if wait:
            done.wait(timeout=60)

    def _local_worker(self) -> None:
        if sys.platform == "darwin":
            while True:  # macOS has a built-in voice
                text, done = self._local_q.get()
                try:
                    subprocess.run(["say", text], timeout=120)
                except Exception as exc:  # noqa: BLE001
                    log.warning("say failed: %s", exc)
                finally:
                    done.set()
        try:
            import pyttsx3
            engine = pyttsx3.init()
            engine.setProperty("rate", 178)
        except Exception as exc:  # noqa: BLE001
            log.warning("Local TTS unavailable: %s", exc)
            engine = None
        while True:
            text, done = self._local_q.get()
            try:
                if engine is not None:
                    engine.say(text)
                    engine.runAndWait()
            except Exception as exc:  # noqa: BLE001
                log.warning("Local TTS error: %s", exc)
            finally:
                done.set()
