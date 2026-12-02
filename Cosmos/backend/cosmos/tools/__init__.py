"""Tool registry: every action Cosmos can take is a decorated Python function.

The brain shows these tools to Gemini; Gemini picks one, the registry runs it.
"""
from __future__ import annotations

import inspect
import logging
import traceback
from dataclasses import dataclass, field
from typing import Any, Callable

log = logging.getLogger("cosmos.tools")


@dataclass
class Tool:
    name: str
    description: str
    params: dict[str, dict[str, Any]]
    required: list[str]
    func: Callable[..., Any]
    status: str = ""                 # shown on the robot while running, may use {arg} placeholders
    background: bool = False          # long-running; reply immediately and report later
    tags: set[str] = field(default_factory=set)

    def schema(self) -> dict:
        return {"type": "object", "properties": self.params, "required": self.required}

    def status_text(self, args: dict) -> str:
        try:
            return self.status.format(**{k: (str(v)[:40] if v is not None else "") for k, v in args.items()}) if self.status else f"Running {self.name}…"
        except (KeyError, IndexError):
            return self.status.split("{")[0].strip() or f"Running {self.name}…"


REGISTRY: dict[str, Tool] = {}


def P(type_: str = "string", description: str = "", enum: list[str] | None = None, items: dict | None = None, default: Any = None) -> dict:
    d: dict[str, Any] = {"type": type_, "description": description}
    if enum:
        d["enum"] = enum
    if items:
        d["items"] = items
    if default is not None:
        d["description"] = (description + f" (default: {default})").strip()
    return d


def tool(name: str, description: str, params: dict[str, dict] | None = None, required: list[str] | None = None,
         status: str = "", background: bool = False, tags: set[str] | None = None):
    def deco(fn):
        REGISTRY[name] = Tool(name, description, params or {}, required or [], fn, status, background, tags or set())
        return fn
    return deco


def declarations():
    from google.genai import types
    return [types.FunctionDeclaration(name=t.name, description=t.description, parameters_json_schema=t.schema())
            for t in REGISTRY.values()]


def run(name: str, args: dict[str, Any]) -> dict[str, Any]:
    t = REGISTRY.get(name)
    if not t:
        return {"ok": False, "error": f"Unknown tool {name}"}
    sig = inspect.signature(t.func)
    clean = {k: v for k, v in (args or {}).items() if k in sig.parameters}
    try:
        out = t.func(**clean)
        if isinstance(out, dict):
            return out if "ok" in out else {"ok": True, **out}
        return {"ok": True, "result": out}
    except PermissionError as exc:
        return {"ok": False, "error": str(exc), "user_declined": True}
    except Exception as exc:  # noqa: BLE001
        log.error("Tool %s failed: %s\n%s", name, exc, traceback.format_exc())
        return {"ok": False, "error": f"{exc.__class__.__name__}: {exc}"}


def load_all() -> None:
    # importing the modules registers their tools
    from . import desktop, files, mail_tools, news_tools, web, messaging, phone, browser_agent, reminders, robot  # noqa: F401
