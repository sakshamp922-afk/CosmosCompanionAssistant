"""The hub connects everything: the robot window(s), the voice loop, the brain and the scheduler.

Any thread can call hub.say(), hub.set_state(), hub.confirm() or hub.ask_user().
"""
from __future__ import annotations

import asyncio
import datetime as dt
import logging
import re
import threading
import time
import uuid
from typing import Any

from . import state
from .config import settings
from .tts import TTS, clean_for_speech

log = logging.getLogger("cosmos.hub")

YES = re.compile(r"\b(yes|yeah|yep|yup|haan|han|haa|ha|ji|sure|ok|okay|okey|theek|thik|kar do|karo|send|go ahead|confirm|do it|bilkul|please do|correct)\b", re.I)
NO = re.compile(r"\b(no|nope|nah|nahi|nahin|mat|cancel|stop|ruko|don'?t|wait|abort|never)\b", re.I)
EMOTION_TAG = re.compile(r"^\s*\[(happy|dance|wave|love|sad|surprised|think|celebrate|wink|sleep|run|sit)\]\s*", re.I)


def parse_yes_no(text: str | None) -> bool | None:
    if not text:
        return None
    n, y = NO.search(text), YES.search(text)
    if n and not y:
        return False
    if y and not n:
        return True
    if y and n:
        return None  # mixed answer -> unclear
    return None


def in_quiet_hours(now: dt.datetime | None = None) -> bool:
    try:
        a, b = settings.quiet_hours.split("-")
        now = now or dt.datetime.now()
        t = now.strftime("%H:%M")
        return (a <= t or t < b) if a > b else (a <= t < b)
    except Exception:  # noqa: BLE001
        return False


class Hub:
    def __init__(self) -> None:
        self.loop: asyncio.AbstractEventLoop | None = None
        self.clients: set = set()
        self.state = "idle"
        self.detail = ""
        self.tts = TTS()
        self.tts.design = state.get("design", "pip")
        self.voice_replies = True
        self.voice = None       # VoiceLoop
        self.brain = None       # Brain
        self._pending: dict[str, dict[str, Any]] = {}
        self._speech: dict[str, threading.Event] = {}
        self.speaking = False
        self.last_activity = time.time()
        self.mail_badge = state.get("mail_badge", {"count": 0, "items": []})

    # ------------------------------------------------------------------ transport
    @property
    def has_ui(self) -> bool:
        return bool(self.clients)

    def emit(self, msg: dict) -> None:
        if not self.loop or not self.clients:
            return
        try:
            asyncio.run_coroutine_threadsafe(self._broadcast(msg), self.loop)
        except RuntimeError:
            pass

    async def _broadcast(self, msg: dict) -> None:
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_json(msg)
            except Exception:  # noqa: BLE001
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)

    def hello(self) -> dict:
        return {"type": "hello", "state": self.state, "design": self.tts.design, "mail": self.mail_badge,
                "user": settings.user_name, "voice": self.voice.status() if self.voice else {"available": False}}

    # ------------------------------------------------------------------ state + speech
    def set_state(self, st: str, detail: str = "") -> None:
        self.state, self.detail = st, detail
        self.last_activity = time.time()
        self.emit({"type": "state", "state": st, "detail": detail})

    def emotion(self, name: str) -> None:
        self.emit({"type": "emotion", "name": name})

    def say(self, text: str, emotion: str | None = None, kind: str = "answer", speak: bool = True,
            header: str | None = None, wait: bool = False, announce: bool = False, bubble: bool = True) -> None:
        """Show text in the robot's bubble and speak it.

        announce=True marks unprompted announcements (mail, news): those stay silent in quiet hours.
        """
        m = EMOTION_TAG.match(text or "")
        if m:
            emotion = emotion or m.group(1).lower()
            text = text[m.end():]
        text = (text or "").strip()
        if not text:
            return
        log.info("SAY: %s", text[:300].replace("\n", " "))
        speech = clean_for_speech(text)
        speak = speak and self.voice_replies and settings.tts_engine != "off"
        if announce and in_quiet_hours():
            speak = False
        if not self.has_ui:
            if speak:
                self._mark_speaking(True, 4 + len(speech) / 9)
                self.tts.speak_local(speech, wait=True)
                self._mark_speaking(False)
            return
        msg_id = uuid.uuid4().hex[:12]
        audio = self.tts.synthesize(speech) if speak else None
        ev = threading.Event()
        if speak:
            self._speech[msg_id] = ev
            self._mark_speaking(True, 4 + len(speech) / 11)
        self.emit({"type": "say", "id": msg_id, "text": text, "speech": speech, "kind": kind, "header": header,
                   "emotion": emotion, "speak": speak, "bubble": bubble,
                   "audio": f"/tts/{audio}" if audio else None})
        if speak and wait:
            ev.wait(timeout=min(90, 4 + len(speech) / 11))
            self._speech.pop(msg_id, None)
            self._mark_speaking(False)

    def _mark_speaking(self, on: bool, seconds: float = 30) -> None:
        # the deadline makes sure the mic never stays muted if the robot window closes mid-sentence
        self.speaking = on
        if self.voice:
            self.voice.speaking_until = time.time() + seconds if on else 0.0

    def on_spoken(self, msg_id: str) -> None:
        ev = self._speech.pop(msg_id, None)
        if ev:
            ev.set()
        if not self._speech:
            self._mark_speaking(False)

    def stop_speaking(self) -> None:
        for ev in list(self._speech.values()):
            ev.set()
        self._speech.clear()
        self._mark_speaking(False)
        self.emit({"type": "stop_speaking"})

    # ------------------------------------------------------------------ confirmations & questions
    def confirm(self, title: str, details: str = "", yes: str = "Yes, do it", no: str = "No", timeout: float = 150) -> bool:
        """Ask the user to approve an action (click Yes/No on the robot, or say yes/no). Returns True only on a clear yes."""
        pid = uuid.uuid4().hex[:12]
        ev = threading.Event()
        self._pending[pid] = {"ev": ev, "value": None, "kind": "confirm"}
        log.info("CONFIRM? %s | %s", title, details[:200])
        if self.has_ui:
            self.emit({"type": "confirm", "id": pid, "title": title, "details": details, "yes": yes, "no": no})
        self.set_state("idle")
        self.say(f"{title}. Should I go ahead? Say yes or no.", speak=True, wait=True, bubble=False if self.has_ui else True)
        if self.voice and self.voice.available and not ev.is_set():
            threading.Thread(target=self._voice_answer, args=(pid, "confirm"), daemon=True).start()
        ev.wait(timeout)
        value = self._pending.pop(pid, {}).get("value")
        self.emit({"type": "resolved", "id": pid})
        ok = value is True
        log.info("CONFIRM %s -> %s", title, ok)
        return ok

    def ask_user(self, question: str, timeout: float = 240) -> str | None:
        """Ask the user a free-text question (typed in the bubble or spoken)."""
        pid = uuid.uuid4().hex[:12]
        ev = threading.Event()
        self._pending[pid] = {"ev": ev, "value": None, "kind": "ask"}
        if self.has_ui:
            self.emit({"type": "ask", "id": pid, "question": question})
        self.set_state("idle")
        self.say(question, wait=True, bubble=not self.has_ui)
        if self.voice and self.voice.available and not ev.is_set():
            threading.Thread(target=self._voice_answer, args=(pid, "ask"), daemon=True).start()
        ev.wait(timeout)
        value = self._pending.pop(pid, {}).get("value")
        self.emit({"type": "resolved", "id": pid})
        return value if isinstance(value, str) and value.strip() else None

    def _voice_answer(self, pid: str, kind: str) -> None:
        for attempt in range(2):
            p = self._pending.get(pid)
            if not p or p["ev"].is_set():
                return
            heard = self.voice.listen_once(timeout=8, phrase_limit=12 if kind == "confirm" else 25)
            p = self._pending.get(pid)
            if not p or p["ev"].is_set():
                return
            if heard:
                self.emit({"type": "heard", "text": heard})
                if kind == "ask":
                    self.resolve(pid, heard)
                    return
                yn = parse_yes_no(heard)
                if yn is not None:
                    self.resolve(pid, yn)
                    return
            if attempt == 0:
                self.say("Sorry, yes ya no? You can also tap the button.", wait=True, bubble=False)
        self.set_state("idle")

    def resolve(self, pid: str, value: Any) -> None:
        p = self._pending.get(pid)
        if p and not p["ev"].is_set():
            p["value"] = value
            p["ev"].set()
            self.emit({"type": "resolved", "id": pid})

    def cancel_pending(self) -> None:
        for pid in list(self._pending):
            self.resolve(pid, None)

    # ------------------------------------------------------------------ input from the user
    def handle_text(self, text: str, source: str = "typed") -> None:
        self.last_activity = time.time()
        if self.brain:
            self.brain.submit(text, source)

    def request_listen(self) -> None:
        if self.voice and self.voice.available:
            self.voice.request_listen()
        else:
            reason = self.voice.unavailable_reason if self.voice else "voice is not set up"
            self.say(f"Mic abhi kaam nahi kar raha ({reason}). Ctrl+Alt+Space dabake type kar do!", kind="notice", speak=False)

    def set_design(self, key: str) -> None:
        if key in ("pip", "rusty", "mochi", "orbit"):
            self.tts.design = key
            state.set("design", key)

    def set_mail_badge(self, count: int, items: list[dict]) -> None:
        self.mail_badge = {"count": count, "items": items[:12]}
        state.set("mail_badge", self.mail_badge)
        self.emit({"type": "mail", **self.mail_badge})


hub = Hub()
