"""Settings for Cosmos, read from backend/.env (see .env.example)."""
from __future__ import annotations

import logging
import os
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent          # backend/
DATA_DIR = Path(os.getenv("COSMOS_DATA_DIR", BASE_DIR / "data"))
LOG_DIR = DATA_DIR / "logs"
CONFIG_DIR = BASE_DIR / "config"
for d in (DATA_DIR, LOG_DIR):
    d.mkdir(parents=True, exist_ok=True)

load_dotenv(BASE_DIR / ".env")


def env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def env_bool(name: str, default: bool = False) -> bool:
    v = env(name, "")
    if not v:
        return default
    return v.lower() in {"1", "true", "yes", "on", "y"}


def env_int(name: str, default: int) -> int:
    try:
        return int(env(name, str(default)))
    except ValueError:
        return default


def env_list(name: str, default: str = "") -> list[str]:
    return [x.strip() for x in env(name, default).split(",") if x.strip()]


class Settings:
    def __init__(self) -> None:
        self.reload()

    def reload(self) -> None:
        # real environment variables (e.g. GitHub secrets) win over the .env file
        load_dotenv(BASE_DIR / ".env", override=False)
        self.user_name = env("USER_NAME", "friend")
        self.user_full_name = env("USER_FULL_NAME", self.user_name)
        self.my_phone = env("MY_PHONE", "")
        self.port = env_int("COSMOS_PORT", 8765)
        # --- AI
        self.gemini_key = env("GEMINI_API_KEY")
        self.models = env_list("GEMINI_MODEL", "gemini-3.8-flash") + env_list(
            "GEMINI_FALLBACK_MODELS", "gemini-3.6-flash,gemini-3.5-flash-lite,gemini-2.5-flash")
        self.language_style = env("REPLY_LANGUAGE", "Hinglish (Hindi + English, written in English letters), matching the user's language")
        # --- voice
        self.wake_words = [w.lower() for w in env_list("WAKE_WORDS", "cosmos,hey cosmos")]
        self.wake_engine = env("WAKE_ENGINE", "vosk").lower()       # vosk | off
        self.wake_threshold = float(env("WAKE_CONFIDENCE", "0.55") or 0.55)
        self.vosk_model_dir = Path(env("VOSK_MODEL_DIR", str(DATA_DIR / "vosk-model")))
        self.stt_engine = env("STT_ENGINE", "google").lower()        # google | gemini
        self.stt_language = env("STT_LANGUAGE", "en-IN")
        self.tts_engine = env("TTS_ENGINE", "edge").lower()          # edge | local | off
        self.tts_voice = env("TTS_VOICE", "")                         # blank = per-robot voice
        self.quiet_hours = env("QUIET_HOURS", "23:30-07:00")
        self.mic_index = env("MIC_DEVICE_INDEX", "")
        # --- schedule
        self.news_times = env_list("NEWS_TIMES", "08:00,14:00,20:00")
        self.news_mode = env("NEWS_MODE", "local").lower()             # local | cloud | off
        self.news_email_to = env("NEWS_EMAIL_TO", "")
        self.news_topics = env("NEWS_TOPICS", "World, India, Business & Markets, Technology & AI, Science")
        self.news_include_inbox = env_bool("NEWS_INCLUDE_INBOX", True)
        self.mail_check_minutes = env_int("MAIL_CHECK_MINUTES", 10)
        self.mail_apply_labels = env_bool("GMAIL_APPLY_LABELS", True)
        self.mail_announce = env_bool("MAIL_ANNOUNCE", True)
        # --- mail login (either Google OAuth files or an App Password)
        self.gmail_address = env("GMAIL_ADDRESS")
        self.gmail_app_password = env("GMAIL_APP_PASSWORD").replace(" ", "")
        # --- actions
        self.allow_shell = env_bool("ALLOW_SHELL_COMMANDS", True)
        self.default_country_code = env("DEFAULT_COUNTRY_CODE", "91").lstrip("+")
        self.whatsapp_send_delay = float(env("WHATSAPP_SEND_DELAY", "6") or 6)
        self.browser_channel = env("BROWSER_CHANNEL", "auto")           # auto | msedge | chrome | chromium
        self.browser_max_steps = env_int("BROWSER_MAX_STEPS", 40)
        # --- phone calls
        self.bland_key = env("BLAND_API_KEY")
        self.bland_voice = env("BLAND_VOICE", "")
        self.bland_language = env("BLAND_LANGUAGE", "")
        self.bland_from = env("BLAND_FROM_NUMBER", "")
        self.twilio_sid = env("TWILIO_ACCOUNT_SID")
        self.twilio_token = env("TWILIO_AUTH_TOKEN")
        self.twilio_from = env("TWILIO_FROM_NUMBER")
        self.timezone = env("TIMEZONE", "Asia/Kolkata")


settings = Settings()


def setup_logging(name: str = "cosmos") -> logging.Logger:
    root = logging.getLogger()
    if not any(isinstance(h, RotatingFileHandler) for h in root.handlers):
        root.setLevel(logging.INFO)
        fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
        fh = RotatingFileHandler(LOG_DIR / f"{name}.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8")
        fh.setFormatter(fmt)
        root.addHandler(fh)
        if sys.stdout and sys.stdout.isatty():
            sh = logging.StreamHandler(sys.stdout)
            sh.setFormatter(fmt)
            root.addHandler(sh)
        for noisy in ("httpx", "googleapiclient.discovery_cache", "urllib3", "google_genai", "uvicorn.access"):
            logging.getLogger(noisy).setLevel(logging.WARNING)
    return logging.getLogger(name)
