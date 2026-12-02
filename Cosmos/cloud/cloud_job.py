"""Cosmos cloud job — runs on GitHub Actions (free) so your news + inbox briefing arrives
3 times a day even when your laptop is off or asleep.

Secrets it needs (GitHub repo → Settings → Secrets and variables → Actions):
  GEMINI_API_KEY, and either GMAIL_ADDRESS + GMAIL_APP_PASSWORD  or  GOOGLE_TOKEN_JSON
Optional: USER_NAME, NEWS_EMAIL_TO, NEWS_TOPICS
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("COSMOS_DATA_DIR", str(ROOT / ".cosmos-cloud-data"))

from cosmos.config import setup_logging  # noqa: E402
from cosmos import news  # noqa: E402

log = setup_logging("cosmos-cloud")


def main() -> int:
    label = os.getenv("SLOT_LABEL") or news.slot_label()
    res = news.build_and_send_digest(label)
    print(f"Sent the {res['label']} briefing to {res['sent_to']} ({res['inbox_count']} inbox items). Top story: {res['top_story']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
