"""Google sign-in (Gmail + Drive) using your own OAuth client. Run scripts/setup_google.py once."""
from __future__ import annotations

import json
import os

from .config import BASE_DIR, DATA_DIR

SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",   # read, label and send mail (no permanent delete)
    "https://www.googleapis.com/auth/drive.file",      # only files Cosmos uploads
]
CREDENTIALS_FILE = BASE_DIR / "credentials.json"
TOKEN_FILE = DATA_DIR / "google_token.json"


class NotConfigured(RuntimeError):
    pass


def is_configured() -> bool:
    return bool(os.getenv("GOOGLE_TOKEN_JSON")) or TOKEN_FILE.exists()


def credentials(interactive: bool = False):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    creds = None
    env_token = os.getenv("GOOGLE_TOKEN_JSON", "").strip()
    if env_token:
        creds = Credentials.from_authorized_user_info(json.loads(env_token), SCOPES)
    elif TOKEN_FILE.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)
    if creds and not creds.valid and creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
            if not env_token:
                TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")
        except Exception as exc:  # noqa: BLE001
            if not interactive:
                raise NotConfigured(f"Google login expired ({exc}). Run scripts/setup_google.py again.") from exc
            creds = None
    if not creds or not creds.valid:
        if not interactive:
            raise NotConfigured("Google account not connected. Run: python scripts/setup_google.py")
        if not CREDENTIALS_FILE.exists():
            raise NotConfigured(f"Put your OAuth client file at {CREDENTIALS_FILE} first (see README, step 6).")
        from google_auth_oauthlib.flow import InstalledAppFlow
        flow = InstalledAppFlow.from_client_secrets_file(str(CREDENTIALS_FILE), SCOPES)
        creds = flow.run_local_server(port=0, prompt="consent", access_type="offline")
        TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")
    return creds


def service(name: str, version: str):
    from googleapiclient.discovery import build
    return build(name, version, credentials=credentials(), cache_discovery=False)
