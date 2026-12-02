"""WhatsApp messages and the contact book."""
from __future__ import annotations

import os
import subprocess
import sys
import time
import webbrowser
from urllib.parse import quote

from .. import contacts
from ..config import settings
from ..hub import hub
from . import P, tool

WIN = sys.platform == "win32"


@tool("save_contact", "Save or update a contact's phone number / email so the user can say their name later.",
      {"name": P("string", "Contact name"), "phone": P("string", "Phone number"), "email": P("string", "Email address"),
       "aliases": P("array", "Other names like 'mom', 'bhai'", items={"type": "string"})}, ["name"], status="Saving contact…")
def save_contact(name: str, phone: str = "", email: str = "", aliases: list | None = None):
    return {"saved": contacts.save_contact(name, phone, email, aliases)}


@tool("find_contact", "Look up a saved contact's phone and email.", {"name": P("string", "Name")}, ["name"], status="Looking up {name}…")
def find_contact(name: str):
    hit = contacts.find(name)
    return {"contact": {hit[0]: hit[1]}} if hit else {"ok": False, "error": f"No contact named {name}."}


@tool("send_whatsapp", "Send a WhatsApp message to a contact or phone number using WhatsApp Desktop (or WhatsApp Web). The user approves before it's sent.",
      {"to": P("string", "Contact name or phone number"), "message": P("string", "Message text")}, ["to", "message"], status="Preparing WhatsApp message…")
def send_whatsapp(to: str, message: str):
    name, phone = contacts.resolve_phone(to)
    digits = phone.lstrip("+")
    if not hub.confirm(f"Send WhatsApp to {name}", f"To: {phone}\n“{message}”", yes="Send"):
        raise PermissionError("User said no.")
    hub.set_state("working", f"Sending WhatsApp to {name}…")
    import pyautogui
    url = f"whatsapp://send?phone={digits}&text={quote(message)}"
    try:
        if WIN:
            os.startfile(url)  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            if subprocess.run(["open", url], capture_output=True).returncode != 0:
                raise OSError("WhatsApp app not installed")
        else:
            raise OSError
        time.sleep(settings.whatsapp_send_delay)
        how = "WhatsApp Desktop"
    except OSError:
        webbrowser.open(f"https://web.whatsapp.com/send?phone={digits}&text={quote(message)}")
        time.sleep(max(18, settings.whatsapp_send_delay * 3))
        how = "WhatsApp Web"
    pyautogui.press("enter")
    return {"sent_via": how, "to": name, "note": "Pressed Send in WhatsApp. If WhatsApp wasn't logged in, the message is waiting there."}
