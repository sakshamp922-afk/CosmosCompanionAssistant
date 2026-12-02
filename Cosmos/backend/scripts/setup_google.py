"""One-time Google sign-in for Gmail + Drive (Way B in the README).

1. Put your OAuth "Desktop app" client file at backend/credentials.json
2. Run:  .venv\\Scripts\\python scripts\\setup_google.py
A browser opens; sign in and allow access. The login is saved in backend/data/google_token.json.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from cosmos import google_auth  # noqa: E402

creds = google_auth.credentials(interactive=True)
svc = google_auth.service("gmail", "v1")
me = svc.users().getProfile(userId="me").execute().get("emailAddress")
print(f"\n✅ Connected Google account: {me}")
print(f"   Saved login to {google_auth.TOKEN_FILE}")
print("   Restart Cosmos (tray menu → Advanced → Restart the brain) to use it.")
