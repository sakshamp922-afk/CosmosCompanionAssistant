"""Phone calls: AI voice calls that talk for you (Bland AI), message calls (Twilio), or dialing via Phone Link."""
from __future__ import annotations

import html
import logging
import os
import sys
import time

from .. import contacts, state
from ..config import settings
from ..hub import hub
from . import P, tool

log = logging.getLogger("cosmos.phone")
BLAND = "https://api.bland.ai/v1/calls"


def _modes() -> list[str]:
    m = []
    if settings.bland_key:
        m.append("ai")
    if settings.twilio_sid and settings.twilio_token and (settings.twilio_from or settings.my_phone):
        m.append("message")
    m.append("dial")
    return m


@tool("call_person",
      "Phone someone. mode 'ai' = Cosmos's AI voice calls them, has the conversation for the user and reports back what they said (needs BLAND_API_KEY). "
      "mode 'message' = calls and reads a message aloud (needs Twilio). mode 'dial' = dials on the user's own phone (Windows Phone Link, or iPhone via FaceTime on a Mac) so the user can talk. "
      "Leave mode empty to pick the best available.",
      {"to": P("string", "Contact name or phone number"), "goal": P("string", "What the call should achieve / the message to deliver"),
       "mode": P("string", "ai, message or dial", enum=["ai", "message", "dial"])}, ["to", "goal"], status="Getting the call ready…")
def call_person(to: str, goal: str, mode: str = ""):
    import requests
    name, phone = contacts.resolve_phone(to)
    available = _modes()
    mode = mode if mode in available else available[0]
    user = settings.user_full_name

    if mode == "dial":
        own = f" from your phone {settings.my_phone}" if settings.my_phone else ""
        via = "your iPhone (FaceTime)" if sys.platform == "darwin" else "Phone Link"
        if not hub.confirm(f"Call {name}", f"{phone}\nI'll dial it through {via}{own} — you do the talking."):
            raise PermissionError("User said no.")
        if sys.platform == "win32":
            os.startfile(f"tel:{phone}")  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            import subprocess
            subprocess.Popen(["open", f"tel:{phone}"])
        return {"dialing": phone, "how": "iPhone calling via FaceTime on the Mac" if sys.platform == "darwin" else "Windows Phone Link (your phone must be linked)",
                "note": "For Cosmos to talk by itself, add a BLAND_API_KEY in settings."}

    if mode == "ai":
        task = (f"You are Cosmos, a friendly and polite AI assistant making a phone call on behalf of {user}. "
                f"Start by greeting them and clearly saying you are {user}'s AI assistant. The goal of this call: {goal}. "
                "Speak naturally and briefly, in the language the other person uses (English or Hindi). "
                f"Do not share any personal information beyond what is needed for the goal. If they ask something you don't know, say {user} will get back to them. "
                "Do not agree to payments or commitments. When the goal is done, thank them warmly and end the call.")
        if not hub.confirm(f"Let Cosmos call {name}", f"{phone}\nGoal: {goal}\n(It will say it's your AI assistant.)", yes="Call"):
            raise PermissionError("User said no.")
        body = {"phone_number": phone, "task": task, "first_sentence": f"Hi! This is Cosmos, {user}'s AI assistant.",
                "max_duration": 8, "record": True, "wait_for_greeting": True,
                "summary_prompt": f"In 2-3 short sentences, tell {user} what the other person said, any answers, times or commitments."}
        if settings.bland_voice:
            body["voice"] = settings.bland_voice
        if settings.bland_language:
            body["language"] = settings.bland_language
        if settings.bland_from:
            body["from"] = settings.bland_from
        r = requests.post(BLAND, json=body, headers={"authorization": settings.bland_key}, timeout=30)
        data = r.json() if r.content else {}
        if r.status_code >= 300 or data.get("status") != "success":
            return {"ok": False, "error": f"Call service said: {data.get('message') or r.text[:200]}"}
        call_id = data["call_id"]
        state.update("calls", lambda c: (c or []) + [{"id": call_id, "name": name, "phone": phone, "goal": goal, "started": time.time(), "done": False}], [])
        return {"call_started": True, "call_id": call_id, "note": "Cosmos is on the call now. I'll tell you what they said when it ends."}

    # mode == "message" (Twilio)
    msg = html.escape(goal)
    if not hub.confirm(f"Call {name} and read a message", f"{phone}\n“{goal}”", yes="Call"):
        raise PermissionError("User said no.")
    twiml = (f'<Response><Say voice="Polly.Aditi" language="en-IN">Hello! This is a message from {html.escape(user)}, sent by an assistant. {msg}</Say>'
             f'<Pause length="1"/><Say voice="Polly.Aditi" language="en-IN">Again: {msg}. Thank you, bye!</Say></Response>')
    r = requests.post(f"https://api.twilio.com/2010-04-01/Accounts/{settings.twilio_sid}/Calls.json",
                      data={"To": phone, "From": settings.twilio_from or contacts.normalize_phone(settings.my_phone), "Twiml": twiml},
                      auth=(settings.twilio_sid, settings.twilio_token), timeout=30)
    if r.status_code >= 300:
        return {"ok": False, "error": f"Twilio error: {r.text[:200]}"}
    return {"calling": phone, "sid": r.json().get("sid"), "note": "It will read your message to them."}


def check_pending_calls() -> None:
    """Called by the scheduler: report finished AI calls."""
    calls = state.get("calls", []) or []
    pending = [c for c in calls if not c.get("done")]
    if not pending or not settings.bland_key:
        return
    import requests
    changed = False
    for c in pending:
        if time.time() - c.get("last_poll", 0) < 15:
            continue
        c["last_poll"] = time.time()
        changed = True
        try:
            d = requests.get(f"{BLAND}/{c['id']}", headers={"authorization": settings.bland_key}, timeout=20).json()
        except Exception as exc:  # noqa: BLE001
            log.info("Call poll failed: %s", exc)
            continue
        if d.get("completed") or (d.get("status") in ("completed", "failed", "busy", "no-answer", "canceled")):
            c["done"] = True
            st = d.get("status") or "completed"
            summary = d.get("summary") or (d.get("concatenated_transcript") or "")[:500]
            if st in ("busy", "no-answer", "failed", "canceled") or d.get("answered_by") == "voicemail":
                text = f"📞 Couldn't talk to {c['name']} ({d.get('answered_by') or st})."
            else:
                text = f"📞 Call with {c['name']} done! {summary}"
            hub.say(text, emotion="happy" if "done" in text else "sad", kind="answer", announce=False)
            if hub.brain:
                hub.brain.add_note(f"[Phone call with {c['name']} finished] {text}")
        elif time.time() - c.get("started", 0) > 3600:
            c["done"] = True
    if changed:
        keep = [c for c in calls if not c.get("done") or time.time() - c.get("started", 0) < 86400][-30:]
        state.set("calls", keep)
