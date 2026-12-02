"""Small persistent JSON store (survives restarts so Cosmos never forgets reminders, etc.)."""
from __future__ import annotations

import json
import os
import threading
from typing import Any

from .config import DATA_DIR

STATE_FILE = DATA_DIR / "state.json"
_lock = threading.RLock()
_cache: dict[str, Any] | None = None


def _load() -> dict[str, Any]:
    global _cache
    if _cache is None:
        try:
            _cache = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            _cache = {}
    return _cache


def _save() -> None:
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(_cache, indent=1, ensure_ascii=False, default=str), encoding="utf-8")
    os.replace(tmp, STATE_FILE)


def get(key: str, default: Any = None) -> Any:
    with _lock:
        v = _load().get(key, default)
        return json.loads(json.dumps(v, default=str)) if v is not None else default


def set(key: str, value: Any) -> None:  # noqa: A001 - simple API
    with _lock:
        _load()[key] = value
        _save()


def update(key: str, fn, default: Any = None) -> Any:
    """Atomically read-modify-write one key. fn receives the current value and returns the new one."""
    with _lock:
        data = _load()
        cur = data.get(key, default)
        new = fn(json.loads(json.dumps(cur, default=str)) if cur is not None else default)
        data[key] = new
        _save()
        return new
