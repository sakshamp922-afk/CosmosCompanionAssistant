"""Files: find, open, read, create, and upload to Google Drive."""
from __future__ import annotations

import os
import re
import subprocess
import sys
import time
from pathlib import Path

from ..hub import hub
from . import P, tool

WIN = sys.platform == "win32"
MAC = sys.platform == "darwin"
SKIP_DIRS = {"node_modules", ".git", "__pycache__", "appdata", ".venv", "venv", "$recycle.bin", "windows", "program files", ".cache", "library"}
KNOWN = {
    "desktop": "Desktop", "documents": "Documents", "downloads": "Downloads", "pictures": "Pictures", "photos": "Pictures",
    "videos": "Movies" if MAC else "Videos", "movies": "Movies", "music": "Music",
}
ICLOUD = Path.home() / "Library" / "Mobile Documents" / "com~apple~CloudDocs"


def _roots(folder: str | None = None) -> list[Path]:
    home = Path.home()
    if folder:
        f = folder.strip().lower()
        if f in KNOWN:
            cands = [home / KNOWN[f]] + [p / KNOWN[f] for p in home.glob("OneDrive*")]
            return [c for c in cands if c.exists()]
        p = Path(os.path.expandvars(folder)).expanduser()
        return [p] if p.exists() else []
    roots = [home / n for n in ("Desktop", "Documents", "Downloads", "Pictures", "Videos", "Movies", "Music")]
    roots += list(home.glob("OneDrive*"))
    if ICLOUD.exists():
        roots.append(ICLOUD)
    return [r for r in roots if r.exists()]


def resolve_path(path_or_name: str) -> Path | None:
    p = Path(os.path.expandvars(path_or_name.strip().strip('"'))).expanduser()
    if p.exists():
        return p
    hits = _search(p.name, None, limit=1)
    return Path(hits[0]["path"]) if hits else None


def _search(query: str, folder: str | None, limit: int = 15, kinds: tuple[str, ...] = ()) -> list[dict]:
    words = [w for w in re.split(r"[\s_.-]+", query.lower()) if w]
    out, deadline = [], time.time() + 10
    for root in _roots(folder):
        base_depth = len(root.parts)
        for dirpath, dirnames, filenames in os.walk(root):
            if time.time() > deadline:
                break
            dirnames[:] = [d for d in dirnames if d.lower() not in SKIP_DIRS and not d.startswith(".") and len(Path(dirpath).parts) - base_depth < 6]
            for fn in filenames:
                low = fn.lower()
                if all(w in low for w in words) and (not kinds or low.endswith(kinds)):
                    fp = Path(dirpath) / fn
                    try:
                        st = fp.stat()
                    except OSError:
                        continue
                    out.append({"path": str(fp), "name": fn, "size_kb": round(st.st_size / 1024), "modified": time.strftime("%Y-%m-%d %H:%M", time.localtime(st.st_mtime)), "_m": st.st_mtime})
    out.sort(key=lambda x: -x["_m"])
    for o in out:
        o.pop("_m", None)
    return out[:limit]


@tool("find_files", "Search the user's Desktop, Documents, Downloads, Pictures, Videos/Movies, Music, OneDrive and iCloud Drive for files whose name contains the words.",
      {"query": P("string", "Words from the file name, e.g. 'resume' or 'physics notes'"),
       "folder": P("string", "Optional: desktop, documents, downloads, pictures… or a full path"),
       "file_type": P("string", "Optional extension filter like pdf, docx, jpg")}, ["query"], status="Searching your files for “{query}”…")
def find_files(query: str, folder: str = "", file_type: str = ""):
    kinds = tuple("." + k.strip(". ").lower() for k in file_type.split(",") if k.strip()) if file_type else ()
    hits = _search(query, folder or None, kinds=kinds)
    return {"files": hits, "count": len(hits)}


def _open(p: Path) -> None:
    if WIN:
        os.startfile(str(p))  # type: ignore[attr-defined]
    else:
        subprocess.Popen(["open" if MAC else "xdg-open", str(p)])


@tool("open_file", "Open a file or folder with its default app. Accepts a full path, a file name, or desktop/documents/downloads.",
      {"path": P("string", "Path, file name, or known folder name")}, ["path"], status="Opening…")
def open_file(path: str):
    if path.strip().lower() in KNOWN:
        r = _roots(path)
        if r:
            _open(r[0])
            return {"opened": str(r[0])}
    p = resolve_path(path)
    if not p:
        return {"ok": False, "error": f"Couldn't find {path}."}
    _open(p)
    return {"opened": str(p)}


@tool("read_file", "Read the text of a document so you can summarise or answer questions about it (txt, md, csv, json, code, pdf, docx).",
      {"path": P("string", "Path or file name")}, ["path"], status="Reading the file…")
def read_file(path: str):
    p = resolve_path(path)
    if not p or not p.is_file():
        return {"ok": False, "error": f"Couldn't find {path}."}
    ext = p.suffix.lower()
    if ext == ".pdf":
        from pypdf import PdfReader
        text = "\n".join((pg.extract_text() or "") for pg in PdfReader(str(p)).pages[:40])
    elif ext == ".docx":
        import docx
        text = "\n".join(par.text for par in docx.Document(str(p)).paragraphs)
    elif p.stat().st_size > 3_000_000:
        return {"ok": False, "error": "File is too big to read."}
    else:
        text = p.read_text(encoding="utf-8", errors="replace")
    return {"path": str(p), "text": text[:20000], "truncated": len(text) > 20000}


@tool("create_file", "Create a new text file (notes, lists, code, letters…). Saved in Documents/Cosmos unless a folder is given.",
      {"filename": P("string", "File name with extension, e.g. ideas.txt"), "content": P("string", "Full file content"),
       "folder": P("string", "Optional folder (desktop, documents, downloads or a full path)")}, ["filename", "content"], status="Writing {filename}…")
def create_file(filename: str, content: str, folder: str = ""):
    name = Path(filename).name
    if not name or any(c in name for c in '<>:"/\\|?*'):
        return {"ok": False, "error": "Please give a simple file name like notes.txt"}
    base = (_roots(folder)[0] if folder and _roots(folder) else Path.home() / "Documents" / "Cosmos")
    base.mkdir(parents=True, exist_ok=True)
    target = base / name
    if target.exists() and not hub.confirm(f"Overwrite {name}?", f"It already exists in {base}."):
        raise PermissionError("User didn't want to overwrite.")
    target.write_text(content, encoding="utf-8")
    return {"saved": str(target)}


@tool("upload_to_drive", "Upload a file from the laptop to the user's Google Drive and get a share link (optionally share it with someone's email).",
      {"path": P("string", "Path or file name"), "share_with": P("string", "Optional email to give view access")}, ["path"], status="Uploading to Google Drive…")
def upload_to_drive(path: str, share_with: str = ""):
    from googleapiclient.http import MediaFileUpload

    from .. import google_auth
    p = resolve_path(path)
    if not p or not p.is_file():
        return {"ok": False, "error": f"Couldn't find {path}."}
    if not google_auth.is_configured():
        return {"ok": False, "error": "Drive needs the Google sign-in (run scripts/setup_google.py). I can email the file as an attachment instead."}
    extra = f"\nand share it with {share_with}" if share_with else ""
    if not hub.confirm(f"Upload {p.name} to Google Drive", f"{p} ({round(p.stat().st_size / 1024)} KB){extra}", yes="Upload"):
        raise PermissionError("User said no.")
    svc = google_auth.service("drive", "v3")
    f = svc.files().create(body={"name": p.name}, media_body=MediaFileUpload(str(p), resumable=True), fields="id, webViewLink").execute()
    if share_with:
        svc.permissions().create(fileId=f["id"], body={"type": "user", "role": "reader", "emailAddress": share_with}, sendNotificationEmail=True).execute()
    return {"uploaded": p.name, "link": f.get("webViewLink"), "shared_with": share_with or None}
