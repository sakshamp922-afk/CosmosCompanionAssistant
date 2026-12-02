"""Gemini helpers shared by the brain, mail triage, news and the browser agent."""
from __future__ import annotations

import json
import logging
import threading
from typing import Any

from .config import settings

log = logging.getLogger("cosmos.llm")
_client = None
_client_key = None
_lock = threading.Lock()
_working_model: str | None = None


class LLMNotConfigured(RuntimeError):
    pass


def client():
    global _client, _client_key
    from google import genai
    key = settings.gemini_key
    if not key:
        raise LLMNotConfigured("I need my Gemini API key first! Run `python cosmos.py keys` (or add GEMINI_API_KEY to backend/.env). Get one free at https://aistudio.google.com/apikey")
    with _lock:
        if _client is None or _client_key != key:
            _client = genai.Client(api_key=key)
            _client_key = key
    return _client


def models_to_try() -> list[str]:
    ms = list(dict.fromkeys(settings.models))
    if _working_model and _working_model in ms:
        ms.remove(_working_model)
        ms.insert(0, _working_model)
    return ms


def _is_model_error(exc: Exception) -> bool:
    s = str(exc).lower()
    return any(x in s for x in ("not found", "404", "is not supported", "not available", "unsupported model", "permission_denied", "deprecated"))


def generate(contents, config=None, model: str | None = None):
    """Call generate_content, falling back through the configured model list if a model is unavailable."""
    global _working_model
    c = client()
    last: Exception | None = None
    for m in ([model] if model else models_to_try()):
        cfg = config
        if cfg is not None and getattr(cfg, "thinking_config", None) is not None and not m.startswith("gemini-3"):
            cfg = cfg.model_copy(update={"thinking_config": None})  # thinking levels are a Gemini 3+ feature
        try:
            try:
                resp = c.models.generate_content(model=m, contents=contents, config=cfg)
            except Exception as exc:  # noqa: BLE001
                if cfg is not None and getattr(cfg, "thinking_config", None) is not None and "think" in str(exc).lower():
                    cfg = cfg.model_copy(update={"thinking_config": None})
                    resp = c.models.generate_content(model=m, contents=contents, config=cfg)
                else:
                    raise
            if _working_model != m:
                log.info("Using Gemini model %s", m)
            _working_model = m
            return resp
        except Exception as exc:  # noqa: BLE001
            last = exc
            if _is_model_error(exc) and not model:
                log.warning("Model %s unavailable (%s); trying next", m, str(exc)[:160])
                continue
            raise
    raise last or RuntimeError("No Gemini model available")


def thinking(level: str = "low"):
    """A light thinking config for Gemini 3.x models (ignored when unsupported)."""
    from google.genai import types
    try:
        return types.ThinkingConfig(thinking_level=level.upper())
    except Exception:  # noqa: BLE001
        return None


def text(prompt: str | list, system: str | None = None, temperature: float = 0.4) -> str:
    from google.genai import types
    cfg = types.GenerateContentConfig(system_instruction=system, temperature=temperature, thinking_config=thinking("low"))
    resp = generate(prompt, cfg)
    return (resp.text or "").strip()


def json_call(prompt: str | list, schema: dict[str, Any], system: str | None = None, temperature: float = 0.2) -> Any:
    """Ask Gemini for JSON that follows a JSON schema."""
    from google.genai import types
    cfg = types.GenerateContentConfig(
        system_instruction=system, temperature=temperature,
        response_mime_type="application/json", response_json_schema=schema,
        thinking_config=thinking("low"),
    )
    resp = generate(prompt, cfg)
    raw = (resp.text or "").strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        raw = raw[raw.find("{"):] if "{" in raw else raw
    return json.loads(raw)
