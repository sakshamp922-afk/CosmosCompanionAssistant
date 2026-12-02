"""Reminders that survive restarts."""
from __future__ import annotations

import datetime as dt
import re
import uuid

from .. import state
from . import P, tool

FORMATS = ["%H:%M", "%I:%M %p", "%I %p", "%I:%M%p", "%I%p", "%Y-%m-%d %H:%M", "%Y-%m-%d %I:%M %p", "%d-%m-%Y %H:%M", "%d/%m/%Y %H:%M", "%d %b %Y %H:%M", "%d %B %Y %H:%M"]


def _parse_at(at: str, now: dt.datetime) -> dt.datetime | None:
    s = re.sub(r"\s+", " ", at.strip().replace(".", ""))
    for f in FORMATS:
        try:
            t = dt.datetime.strptime(s, f)
        except ValueError:
            continue
        if t.year == 1900:
            t = now.replace(hour=t.hour, minute=t.minute, second=0, microsecond=0)
            if t <= now:
                t += dt.timedelta(days=1)
        return t
    try:
        return dt.datetime.fromisoformat(at.strip())
    except ValueError:
        return None


@tool("set_reminder", "Set a reminder. Give minutes_from_now OR at (a time like 18:30, '6:30 PM' or '2026-11-02 09:00'). Optionally repeat daily.",
      {"text": P("string", "What to remind about"), "minutes_from_now": P("integer", "Minutes from now"),
       "at": P("string", "Clock time or date-time"), "repeat": P("string", "none or daily", enum=["none", "daily"])}, ["text"], status="Setting a reminder…")
def set_reminder(text: str, minutes_from_now: int = 0, at: str = "", repeat: str = "none"):
    now = dt.datetime.now()
    if minutes_from_now and int(minutes_from_now) > 0:
        due = now + dt.timedelta(minutes=int(minutes_from_now))
    elif at:
        due = _parse_at(at, now)
        if not due:
            return {"ok": False, "error": f"I couldn't understand the time '{at}'."}
    else:
        return {"ok": False, "error": "When should I remind you?"}
    rid = uuid.uuid4().hex[:6]
    state.update("reminders", lambda r: (r or []) + [{"id": rid, "text": text, "due": due.isoformat(timespec="minutes"), "repeat": repeat or "none"}], [])
    return {"id": rid, "text": text, "when": due.strftime("%a %d %b, %I:%M %p"), "repeat": repeat}


@tool("list_reminders", "List upcoming reminders.", status="Checking reminders…")
def list_reminders():
    r = sorted(state.get("reminders", []) or [], key=lambda x: x["due"])
    return {"reminders": [{"id": x["id"], "text": x["text"], "when": dt.datetime.fromisoformat(x["due"]).strftime("%a %d %b, %I:%M %p"), "repeat": x.get("repeat", "none")} for x in r]}


@tool("cancel_reminder", "Cancel a reminder by its id or by words in its text.", {"which": P("string", "Reminder id or text")}, ["which"], status="Cancelling reminder…")
def cancel_reminder(which: str):
    w = which.lower().strip()
    removed = []

    def fn(r):
        keep = []
        for x in r or []:
            if x["id"] == w or (w and w in x["text"].lower()):
                removed.append(x["text"])
            else:
                keep.append(x)
        return keep
    state.update("reminders", fn, [])
    return {"cancelled": removed} if removed else {"ok": False, "error": "No matching reminder."}


def pop_due(now: dt.datetime | None = None) -> list[dict]:
    now = now or dt.datetime.now()
    fired: list[dict] = []

    def fn(r):
        keep = []
        for x in r or []:
            due = dt.datetime.fromisoformat(x["due"])
            if due <= now:
                fired.append(x)
                if x.get("repeat") == "daily":
                    while due <= now:
                        due += dt.timedelta(days=1)
                    keep.append({**x, "due": due.isoformat(timespec="minutes")})
            else:
                keep.append(x)
        return keep
    state.update("reminders", fn, [])
    return fired
