"""Tiny address book (backend/config/contacts.json) so you can say 'message Rahul' or 'call Mom'."""
from __future__ import annotations

import difflib
import json
import re
import threading

from .config import CONFIG_DIR, settings

FILE = CONFIG_DIR / "contacts.json"
_lock = threading.Lock()


def load() -> dict[str, dict]:
    try:
        data = json.loads(FILE.read_text(encoding="utf-8"))
        return {k: v for k, v in data.items() if not k.startswith("_") and isinstance(v, dict)}
    except Exception:  # noqa: BLE001
        return {}


def save_contact(name: str, phone: str = "", email: str = "", aliases: list[str] | None = None) -> dict:
    with _lock:
        try:
            data = json.loads(FILE.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            data = {}
        cur = data.get(name, {})
        if phone:
            cur["phone"] = normalize_phone(phone) or phone
        if email:
            cur["email"] = email
        if aliases:
            cur["aliases"] = sorted(set(cur.get("aliases", []) + aliases))
        data[name] = cur
        FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        return {name: cur}


def find(name: str) -> tuple[str, dict] | None:
    n = name.strip().lower()
    book = load()
    for k, v in book.items():
        if k.lower() == n or n in [a.lower() for a in v.get("aliases", [])]:
            return k, v
    keys = {k.lower(): k for k in book}
    for a_k, v in book.items():
        for a in v.get("aliases", []):
            keys[a.lower()] = a_k
    m = difflib.get_close_matches(n, list(keys), n=1, cutoff=0.75)
    if m:
        k = keys[m[0]]
        return k, book[k]
    return None


def normalize_phone(p: str) -> str:
    digits = re.sub(r"[^\d+]", "", p or "")
    if not digits:
        return ""
    if digits.startswith("+"):
        return digits
    if digits.startswith("00"):
        return "+" + digits[2:]
    if len(digits) == 10:
        return "+" + settings.default_country_code + digits
    if len(digits) == 11 and digits.startswith("0"):
        return "+" + settings.default_country_code + digits[1:]
    return "+" + digits


def resolve_phone(who: str) -> tuple[str, str]:
    """Return (display name, E.164 phone) for a contact name or a phone number."""
    if re.search(r"\d{6,}", who.replace(" ", "")):
        return who, normalize_phone(who)
    hit = find(who)
    if hit and hit[1].get("phone"):
        return hit[0], normalize_phone(hit[1]["phone"])
    raise LookupError(f"I don't have a phone number for {who}. Tell me the number, or say 'save {who}'s number as …'.")


def resolve_email(who: str) -> str:
    if "@" in who:
        return who.strip()
    hit = find(who)
    if hit and hit[1].get("email"):
        return hit[1]["email"]
    raise LookupError(f"I don't have an email address for {who}. Tell me their email, or save it as a contact.")
