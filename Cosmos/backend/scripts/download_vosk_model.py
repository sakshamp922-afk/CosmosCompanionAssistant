"""Downloads the small offline speech model used to hear the wake word "Cosmos" (~40 MB)."""
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
TARGET = DATA / "vosk-model"
MODELS = [
    "https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip",   # Indian English
    "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip",  # fallback
]


def progress(block, size, total):
    if total > 0:
        pct = min(100, block * size * 100 // total)
        sys.stdout.write(f"\r   downloading… {pct}%")
        sys.stdout.flush()


def main():
    if TARGET.exists() and any(TARGET.iterdir()):
        print(f"Wake-word model already installed at {TARGET}")
        return
    DATA.mkdir(parents=True, exist_ok=True)
    for url in MODELS:
        zpath = DATA / url.rsplit("/", 1)[-1]
        try:
            print(f"Getting {url}")
            urllib.request.urlretrieve(url, zpath, progress)
            print()
            with zipfile.ZipFile(zpath) as z:
                root = z.namelist()[0].split("/")[0]
                z.extractall(DATA)
            if TARGET.exists():
                shutil.rmtree(TARGET)
            (DATA / root).rename(TARGET)
            zpath.unlink(missing_ok=True)
            print(f"✅ Wake-word model ready: {TARGET}")
            return
        except Exception as exc:  # noqa: BLE001
            print(f"\n   failed: {exc}")
            zpath.unlink(missing_ok=True)
    print("❌ Could not download the model. Cosmos still works: click the robot or press Ctrl+Alt+C to talk.")


if __name__ == "__main__":
    main()
