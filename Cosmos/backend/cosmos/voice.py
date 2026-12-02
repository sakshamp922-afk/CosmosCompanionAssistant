"""Always-on listening: offline wake word ("Cosmos") with Vosk, then speech-to-text for the command.

The microphone is read with `sounddevice` (works on Python 3.10-3.14, PortAudio is bundled on Windows).
Works without Vosk too (click the robot or press Ctrl+Alt+C to talk).
"""
from __future__ import annotations

import array
import collections
import difflib
import json
import logging
import math
import queue
import threading
import time

from .config import settings

log = logging.getLogger("cosmos.voice")
SOUNDALIKES = {"cosmos": {"cosmo", "kosmos", "kasmos", "cosmas", "cozmos", "cosmose", "kosmo", "cosmo's", "cosmoss"}}


class _Request:
    def __init__(self, timeout: float, phrase_limit: float) -> None:
        self.timeout = timeout
        self.phrase_limit = phrase_limit
        self.done = threading.Event()
        self.result: str | None = None


class VoiceLoop(threading.Thread):
    def __init__(self, hub) -> None:
        super().__init__(daemon=True, name="voice")
        self.hub = hub
        self.available = False
        self.unavailable_reason = ""
        self.wake_enabled = False
        self.muted = False          # user turned off "listen for Cosmos"
        self.speaking_until = 0.0   # robot is talking until then (don't wake on its own voice)
        self._requests: "queue.Queue[_Request]" = queue.Queue()
        self._listen_flag = threading.Event()
        self._model = None
        self._sd = None
        self._sr = None
        self._recognizer = None
        self._noise = 0.0
        self._levels: collections.deque = collections.deque(maxlen=60)  # recent mic loudness (~7 s)
        self.mic_index = int(settings.mic_index) if settings.mic_index.isdigit() else None
        self._probe()

    # ------------------------------------------------------------------ setup
    def _probe(self) -> None:
        try:
            import sounddevice as sd
            import speech_recognition as sr
        except Exception as exc:  # noqa: BLE001
            self.unavailable_reason = f"voice packages not installed ({exc.__class__.__name__}: {exc})"
            log.warning("Voice disabled: %s", self.unavailable_reason)
            return
        try:
            info = sd.query_devices(self.mic_index, "input") if self.mic_index is not None else sd.query_devices(kind="input")
            if not info or int(info.get("max_input_channels", 0)) < 1:
                raise OSError("no microphone found")
            log.info("Microphone: %s", info.get("name"))
        except Exception as exc:  # noqa: BLE001
            self.unavailable_reason = f"no microphone ({exc})"
            log.warning("Voice disabled: %s", self.unavailable_reason)
            return
        self._sd = sd
        self._sr = sr
        self._recognizer = sr.Recognizer()
        self.available = True
        if settings.wake_engine == "vosk":
            try:
                import vosk
                vosk.SetLogLevel(-1)
                if settings.vosk_model_dir.exists():
                    self._model = vosk.Model(str(settings.vosk_model_dir))
                    self.wake_enabled = True
                    log.info("Wake word ready: %s", settings.wake_words)
                else:
                    log.warning("Vosk model missing at %s - run scripts/download_vosk_model.py", settings.vosk_model_dir)
            except Exception as exc:  # noqa: BLE001
                log.warning("Vosk not available (%s); wake word off, click-to-talk still works", exc)

    def status(self) -> dict:
        return {"available": self.available, "wake": self.wake_enabled and not self.muted,
                "reason": self.unavailable_reason, "wake_words": settings.wake_words}

    # ------------------------------------------------------------------ public API (any thread)
    def request_listen(self) -> None:
        """Start listening for a command right now (robot clicked / hotkey)."""
        self._listen_flag.set()

    def listen_once(self, timeout: float = 8, phrase_limit: float = 15) -> str | None:
        """Record one utterance and return the text (used for yes/no answers and questions)."""
        if not self.available:
            return None
        req = _Request(timeout, phrase_limit)
        self._requests.put(req)
        req.done.wait(timeout + phrase_limit + 20)
        return req.result

    # ------------------------------------------------------------------ main loop
    def run(self) -> None:
        if not self.available:
            return
        while True:
            try:
                if self.wake_enabled:
                    self._wake_loop()
                else:
                    self._idle_loop()
            except Exception as exc:  # noqa: BLE001
                log.exception("Voice loop error: %s", exc)
                time.sleep(3)

    def _idle_loop(self) -> None:
        while True:
            if self._serve_requests():
                continue
            if self._listen_flag.wait(timeout=0.25):
                self._listen_flag.clear()
                self._command_turn()

    def _serve_requests(self) -> bool:
        served = False
        while True:
            try:
                req = self._requests.get_nowait()
            except queue.Empty:
                return served
            served = True
            self.hub.set_state("listening", "Listening for your answer…")
            req.result = self._capture(req.timeout, req.phrase_limit)
            self.hub.set_state("idle")
            req.done.set()

    def _open(self, blocksize: int):
        stream = self._sd.RawInputStream(samplerate=16000, blocksize=blocksize, dtype="int16", channels=1, device=self.mic_index)
        stream.start()
        return stream

    def _wake_loop(self) -> None:
        import vosk
        words = sorted({w.split()[-1] for w in settings.wake_words})
        known = [w for w in words if _in_vocab(self._model, w)]
        if known:
            # fast + accurate: only listen for the wake word itself
            phrases = [p for p in settings.wake_words if all(_in_vocab(self._model, t) for t in p.split())]
            grammar = json.dumps(list(dict.fromkeys(phrases + known)) + ["[unk]"])
            rec = vosk.KaldiRecognizer(self._model, 16000, grammar)
            self._fuzzy = False
        else:
            # wake word isn't in this model's dictionary: transcribe freely and match by sound-alike
            rec = vosk.KaldiRecognizer(self._model, 16000)
            self._fuzzy = True
            log.info("Wake word not in model vocabulary; using sound-alike matching")
        rec.SetWords(True)
        stream = None

        def close():
            nonlocal stream
            if stream is not None:
                try:
                    stream.stop(); stream.close()
                except Exception:  # noqa: BLE001
                    pass
            stream = None
        try:
            stream = self._open(2000)
            log.info("Listening for wake word…")
            while True:
                interrupt = self._listen_flag.is_set() or not self._requests.empty()
                if interrupt:
                    close()
                    if self._listen_flag.is_set():
                        self._listen_flag.clear()
                        self._command_turn()
                    self._serve_requests()
                    rec.Reset()
                    stream = self._open(2000)
                    continue
                data, _overflow = stream.read(2000)
                data = bytes(data)
                self._levels.append(_rms(data))
                if self.muted or time.time() < self.speaking_until:
                    continue
                if rec.AcceptWaveform(data):
                    res = json.loads(rec.Result() or "{}")
                    if self._is_wake(res, words):
                        close()
                        log.info("Wake word heard: %s", res.get("text"))
                        self._command_turn(woke=True)
                        self._serve_requests()
                        rec.Reset()
                        stream = self._open(2000)
        finally:
            close()

    def _is_wake(self, res: dict, words: list[str]) -> bool:
        if getattr(self, "_fuzzy", False):
            toks = (res.get("text") or "").split()
            cands = toks + [a + b for a, b in zip(toks, toks[1:])]
            if any(c in SOUNDALIKES.get(w, ()) for c in cands for w in words):
                return True
            return any(difflib.SequenceMatcher(None, c, w).ratio() >= 0.78 for c in cands for w in words)
        for w in res.get("result", []) or []:
            if w.get("word") in words and float(w.get("conf", 0)) >= settings.wake_threshold:
                return True
        return False

    # ------------------------------------------------------------------ one command
    def _command_turn(self, woke: bool = False) -> None:
        hub = self.hub
        if hub.speaking:
            hub.stop_speaking()
        hub.set_state("listening", "Listening…" if not woke else "Haan? Listening…")
        if not hub.has_ui:
            _beep()
        text = self._capture(timeout=6, phrase_limit=18)
        if not text:
            hub.set_state("idle")
            if woke:
                hub.say("Kuch suna nahi 🙈 — phir se bolo “Cosmos”, ya mujhe click karo!", speak=False, kind="notice")
            return
        hub.emit({"type": "heard", "text": text})
        hub.set_state("thinking")
        hub.handle_text(text, "voice")

    def _capture(self, timeout: float, phrase_limit: float) -> str | None:
        try:
            pcm = self._record(timeout, phrase_limit)
        except Exception as exc:  # noqa: BLE001
            log.warning("Mic error: %s", exc)
            return None
        if not pcm:
            return None
        return self._transcribe(self._sr.AudioData(pcm, 16000, 2))

    def _record(self, timeout: float, phrase_limit: float) -> bytes | None:
        """Wait up to `timeout` s for speech, then record until ~0.9 s of silence (max `phrase_limit` s)."""
        block = 480  # 30 ms at 16 kHz
        stream = self._open(block)
        try:
            first, levels = [], []
            for _ in range(8):  # ~0.25 s
                data, _ = stream.read(block)
                first.append(bytes(data))
                levels.append(_rms(first[-1]))
            # room noise = the quiet moments heard while waiting for "Cosmos" (or the quietest bits right now),
            # so speech that has already started isn't mistaken for background noise
            if len(self._levels) >= 8:
                noise = sorted(self._levels)[len(self._levels) // 5]
            else:
                noise = sorted(levels)[1]
            self._noise = noise
            start_thr = max(noise * 2.6, 260.0)
            stop_thr = max(noise * 1.8, 200.0)
            pre = collections.deque(first, maxlen=12)
            frames: list[bytes] = []
            started, silent, t0, t_speech = False, 0, time.time(), 0.0
            if any(lv > start_thr for lv in levels[-4:]):  # already talking ("Cosmos, open YouTube" in one go)
                started, t_speech = True, time.time()
                frames.extend(pre)
            while True:
                data, _ = stream.read(block)
                b = bytes(data)
                level = _rms(b)
                if not started:
                    pre.append(b)
                    if level > start_thr:
                        started, t_speech = True, time.time()
                        frames.extend(pre)
                    elif time.time() - t0 > timeout:
                        return None
                else:
                    frames.append(b)
                    silent = silent + 1 if level < stop_thr else 0
                    if silent >= 30 or time.time() - t_speech > phrase_limit:
                        break
        finally:
            try:
                stream.stop(); stream.close()
            except Exception:  # noqa: BLE001
                pass
        speech_frames = len(frames) - min(silent, len(frames))
        if speech_frames < 10:   # under ~0.3 s of sound: probably a click or a cough
            return None
        return b"".join(frames)

    def _transcribe(self, audio) -> str | None:
        engines = [settings.stt_engine] + [e for e in ("google", "gemini") if e != settings.stt_engine]
        for eng in engines:
            try:
                if eng == "google":
                    text = self._recognizer.recognize_google(audio, language=settings.stt_language)
                else:
                    text = _gemini_transcribe(audio.get_wav_data())
                text = (text or "").strip()
                if text:
                    log.info("Heard (%s): %s", eng, text)
                    return text
                return None
            except self._sr.UnknownValueError:
                return None
            except Exception as exc:  # noqa: BLE001
                log.warning("STT %s failed: %s", eng, exc)
        return None


def _rms(pcm: bytes) -> float:
    a = array.array("h")
    a.frombytes(pcm[: len(pcm) - (len(pcm) % 2)])
    if not a:
        return 0.0
    return math.sqrt(sum(x * x for x in a) / len(a))


def _in_vocab(model, word: str) -> bool:
    fn = getattr(model, "vosk_model_find_word", None) or getattr(model, "find_word", None)
    if fn is None:
        return True  # very old vosk: assume the word is known
    try:
        return fn(word) >= 0
    except Exception:  # noqa: BLE001
        return True


def _gemini_transcribe(wav: bytes) -> str:
    from google.genai import types
    from . import llm
    resp = llm.generate([
        types.Part.from_bytes(data=wav, mime_type="audio/wav"),
        "Transcribe this short voice command exactly. The speaker may use English, Hindi or Hinglish; "
        "write Hindi words in English (Latin) letters. Reply with only the transcript, or an empty reply if there is no speech.",
    ])
    return (resp.text or "").strip().strip('"')


def _beep() -> None:
    import sys
    if sys.platform == "darwin":
        import subprocess
        subprocess.Popen(["afplay", "/System/Library/Sounds/Tink.aiff"])
        return
    try:
        import winsound
        winsound.Beep(880, 90)
        winsound.Beep(1320, 90)
    except Exception:  # noqa: BLE001
        pass
