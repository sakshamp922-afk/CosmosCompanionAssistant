"""Health check: run this if something doesn't work.   .venv\\Scripts\\python scripts\\doctor.py"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from cosmos.config import settings  # noqa: E402

ok = lambda m: print("  ✅", m)  # noqa: E731
bad = lambda m: print("  ❌", m)  # noqa: E731
warn = lambda m: print("  ⚠️ ", m)  # noqa: E731

print("\nCOSMOS DOCTOR\n")
print("1) Gemini (AI brain)")
try:
    from cosmos import llm
    t0 = time.time()
    r = llm.text("Reply with exactly: Cosmos online")
    ok(f"{llm._working_model} answered '{r[:40]}' in {time.time() - t0:.1f}s")
except Exception as e:  # noqa: BLE001
    bad(f"{e}")

print("2) Email")
try:
    from cosmos import mail
    if not mail.is_configured():
        warn("not connected (README step 6)")
    else:
        b = mail.backend()
        ok(f"{b.kind} connected as {b.me()}; {len(b.list_ids(mail.INBOX_QUERY, 30))} unread in inbox")
except Exception as e:  # noqa: BLE001
    bad(str(e))

print("3) News feeds")
try:
    from cosmos import news
    items = news.fetch_headlines(per_feed=3)
    ok(f"{len(items)} fresh headlines") if items else bad("no headlines (internet?)")
except Exception as e:  # noqa: BLE001
    bad(str(e))

print("4) Voice")
try:
    import sounddevice as sd
    import speech_recognition  # noqa: F401
    mic = sd.query_devices(kind="input")
    ok(f"microphone: {mic['name']}")
except Exception as e:  # noqa: BLE001
    bad(f"microphone/voice packages: {e}")
try:
    import vosk  # noqa: F401
    ok("wake-word model installed") if settings.vosk_model_dir.exists() else warn("wake-word model missing: python scripts\\download_vosk_model.py")
except Exception as e:  # noqa: BLE001
    warn(f"vosk not installed ({e}); click the robot to talk")
try:
    from cosmos.tts import TTS
    name = TTS().synthesize("Hello, I am Cosmos!")
    ok("cute online voice works") if name else warn("online voice failed; the robot will use the Windows voice")
except Exception as e:  # noqa: BLE001
    warn(str(e))

print("5) Phone calls")
if settings.bland_key:
    ok("Bland AI key set (AI calls)")
elif settings.twilio_sid:
    ok("Twilio set (message calls)")
else:
    warn("no call service: Cosmos will dial through Windows Phone Link")
print("\nDone. Logs: backend\\data\\logs\\cosmos.log\n")
