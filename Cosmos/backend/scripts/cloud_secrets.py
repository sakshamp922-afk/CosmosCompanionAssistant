"""Prints the values to paste into GitHub → Settings → Secrets → Actions, for cloud mode (README step 9)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from cosmos import google_auth  # noqa: E402
from cosmos.config import settings  # noqa: E402

print("\nAdd these as GitHub Actions secrets (keep them private!):\n")
print(f"GEMINI_API_KEY = {settings.gemini_key or '(missing: add it to .env)'}")
print(f"USER_NAME      = {settings.user_name}")
if settings.news_email_to:
    print(f"NEWS_EMAIL_TO  = {settings.news_email_to}")
if settings.gmail_address and settings.gmail_app_password:
    print(f"GMAIL_ADDRESS  = {settings.gmail_address}")
    print(f"GMAIL_APP_PASSWORD = {settings.gmail_app_password}")
elif google_auth.TOKEN_FILE.exists():
    print("GOOGLE_TOKEN_JSON = (the whole line below)")
    print(json.dumps(json.loads(google_auth.TOKEN_FILE.read_text())))
else:
    print("Email isn't connected yet — set GMAIL_ADDRESS + GMAIL_APP_PASSWORD in .env first.")
print("\nThen set NEWS_MODE=cloud in backend/.env so the laptop doesn't send duplicates.\n")
