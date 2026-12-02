"""Local web server the robot window talks to (127.0.0.1 only, protected by a random token)."""
from __future__ import annotations

import asyncio
import logging
import os
import re
import secrets
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .config import DATA_DIR
from .hub import hub
from .tts import TTS_DIR

log = logging.getLogger("cosmos.server")
TOKEN_FILE = DATA_DIR / "ui_token.txt"
STOP_FLAG = DATA_DIR / "stop.flag"


def _token() -> str:
    try:
        t = TOKEN_FILE.read_text(encoding="utf-8").strip()
        if len(t) >= 32:
            return t
    except OSError:
        pass
    t = secrets.token_urlsafe(32)
    TOKEN_FILE.write_text(t, encoding="utf-8")
    return t


TOKEN = _token()


@asynccontextmanager
async def _lifespan(_app):
    hub.loop = asyncio.get_running_loop()
    log.info("Cosmos brain listening")
    yield


app = FastAPI(title="Cosmos brain", docs_url=None, redoc_url=None, openapi_url=None, lifespan=_lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"])
QUICK = {
    "news": "Tell me the top world news headlines right now, briefly.",
    "mail": "Check my email: what's important and what do I need to review?",
    "news_email": "Email me the full news briefing now.",
}


def _ok(token: str | None) -> bool:
    return bool(token) and secrets.compare_digest(token, TOKEN)


@app.get("/health")
async def health():
    return {"ok": True, "name": "cosmos", "state": hub.state, "ui_clients": len(hub.clients)}


@app.get("/tts/{name}")
async def tts(name: str, token: str = ""):
    if not _ok(token) or not re.fullmatch(r"[a-f0-9]{32}\.mp3", name):
        raise HTTPException(403)
    p = TTS_DIR / name
    if not p.exists():
        raise HTTPException(404)
    return FileResponse(p, media_type="audio/mpeg")


@app.post("/api/ask")
async def api_ask(request: Request, x_cosmos_token: str = Header("")):
    if not _ok(x_cosmos_token):
        raise HTTPException(403)
    body = await request.json()
    text = str(body.get("text", ""))[:2000]
    threading.Thread(target=hub.handle_text, args=(text, "api"), daemon=True).start()
    return {"ok": True}


def _exit_soon(code: int) -> None:
    threading.Timer(0.6, lambda: os._exit(code)).start()


@app.post("/api/shutdown")
async def api_shutdown(x_cosmos_token: str = Header("")):
    if not _ok(x_cosmos_token):
        raise HTTPException(403)
    STOP_FLAG.write_text("stop", encoding="utf-8")
    _exit_soon(0)
    return {"ok": True}


@app.post("/api/restart")
async def api_restart(x_cosmos_token: str = Header("")):
    if not _ok(x_cosmos_token):
        raise HTTPException(403)
    _exit_soon(1)  # the supervisor starts us again
    return {"ok": True}


def _origin_ok(origin: str | None) -> bool:
    return origin in (None, "", "null", "file://") or origin.startswith(("http://127.0.0.1", "http://localhost"))


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    if not _ok(ws.query_params.get("token")) or not _origin_ok(ws.headers.get("origin")):
        await ws.close(code=4403)
        return
    await ws.accept()
    hub.clients.add(ws)
    await ws.send_json(hub.hello())
    loop = asyncio.get_running_loop()
    try:
        while True:
            msg = await ws.receive_json()
            if isinstance(msg, dict):
                loop.run_in_executor(None, handle_client, msg)
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # noqa: BLE001
        log.info("Socket closed: %s", exc)
    finally:
        hub.clients.discard(ws)
        if not hub.clients:
            hub.stop_speaking()  # nobody left to play the voice


def handle_client(msg: dict) -> None:
    t = msg.get("type")
    try:
        if t == "ask":
            hub.handle_text(str(msg.get("text", ""))[:2000], "typed")
        elif t == "listen":
            hub.request_listen()
        elif t == "confirm_reply":
            hub.resolve(str(msg.get("id")), bool(msg.get("ok")))
        elif t == "ask_reply":
            hub.resolve(str(msg.get("id")), msg.get("text"))
        elif t == "spoken":
            hub.on_spoken(str(msg.get("id")))
        elif t == "set_design":
            hub.set_design(str(msg.get("key")))
        elif t == "voice_replies":
            hub.voice_replies = bool(msg.get("enabled", True))
        elif t == "mic":
            if hub.voice:
                hub.voice.muted = not bool(msg.get("enabled", True))
        elif t == "quick":
            q = QUICK.get(str(msg.get("name")))
            if q:
                hub.handle_text(q, "quick")
        elif t == "cancel":
            if hub.brain:
                hub.brain.stop_everything()
        elif t == "cancel_speech":
            hub.stop_speaking()
    except Exception:  # noqa: BLE001
        log.exception("Bad client message %s", t)
