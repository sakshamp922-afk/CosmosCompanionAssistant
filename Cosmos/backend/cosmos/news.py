"""Global news: fetch RSS headlines, summarise them with Gemini, and email a briefing."""
from __future__ import annotations

import calendar
import datetime as dt
import html
import json
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor

from .config import CONFIG_DIR, settings

log = logging.getLogger("cosmos.news")
UA = {"User-Agent": "Mozilla/5.0 (Cosmos desktop assistant; personal news briefing)"}


def feeds() -> dict[str, list[str]]:
    try:
        return json.loads((CONFIG_DIR / "feeds.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {"World": ["https://feeds.bbci.co.uk/news/world/rss.xml"]}


def _clean(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s or "")
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def _fetch(section: str, url: str, per_feed: int, max_age_h: float) -> list[dict]:
    import feedparser
    import requests
    try:
        r = requests.get(url, headers=UA, timeout=12)
        r.raise_for_status()
        parsed = feedparser.parse(r.content)
    except Exception as exc:  # noqa: BLE001
        log.info("Feed failed %s: %s", url, exc)
        return []
    source = _clean(parsed.feed.get("title", "")) or re.sub(r"^www\.", "", url.split("/")[2])
    out, now = [], time.time()
    for e in parsed.entries[: per_feed * 2]:
        title, link = _clean(e.get("title", "")), (e.get("link") or "").strip()
        if not title or not link:
            continue
        ts = None
        for k in ("published_parsed", "updated_parsed"):
            if e.get(k):
                ts = calendar.timegm(e[k])
                break
        if ts and now - ts > max_age_h * 3600:
            continue
        out.append({"section": section, "source": source[:40], "title": title, "link": link,
                    "summary": _clean(e.get("summary", ""))[:400], "ts": ts or now})
        if len(out) >= per_feed:
            break
    return out


def fetch_headlines(sections: list[str] | None = None, per_feed: int = 8, max_age_h: float = 30) -> list[dict]:
    fs = feeds()
    jobs = [(sec, u) for sec, urls in fs.items() if not sections or sec in sections for u in urls]
    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(lambda j: _fetch(j[0], j[1], per_feed, max_age_h), jobs))
    seen, items = set(), []
    for lst in results:
        for it in lst:
            key = re.sub(r"[^a-z0-9]", "", it["title"].lower())[:60]
            if key in seen:
                continue
            seen.add(key)
            items.append(it)
    items.sort(key=lambda x: -x["ts"])
    return items


def match_sections(topic: str | None) -> list[str] | None:
    if not topic:
        return None
    t = topic.lower()
    names = list(feeds().keys())
    hits = [n for n in names if any(w in t for w in re.findall(r"[a-z]+", n.lower()) if len(w) > 2)]
    alias = {"tech": "Technology & AI", "ai": "Technology & AI", "market": "Business & Markets", "stock": "Business & Markets",
             "business": "Business & Markets", "cricket": "Sports", "sport": "Sports", "global": "World", "international": "World"}
    for k, v in alias.items():
        if k in t and v in names and v not in hits:
            hits.append(v)
    return hits or None


# ---------------------------------------------------------------- digest
DIGEST_SCHEMA = {
    "type": "object",
    "properties": {
        "intro": {"type": "string"},
        "top_story": {"type": "object", "properties": {"headline": {"type": "string"}, "summary": {"type": "string"}, "link": {"type": "string"}, "source": {"type": "string"}}, "required": ["headline", "summary", "link"]},
        "sections": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"},
            "items": {"type": "array", "items": {"type": "object", "properties": {
                "headline": {"type": "string"}, "summary": {"type": "string"}, "link": {"type": "string"}, "source": {"type": "string"}},
                "required": ["headline", "summary", "link"]}}},
            "required": ["name", "items"]}},
        "spoken_summary": {"type": "string"},
    },
    "required": ["intro", "top_story", "sections", "spoken_summary"],
}


def slot_label(now: dt.datetime | None = None) -> str:
    h = (now or dt.datetime.now()).hour
    return "Morning" if h < 12 else "Afternoon" if h < 17 else "Evening"


def summarise(items: list[dict], label: str) -> dict:
    from . import llm
    lines = [f"[{i['section']}] {i['title']} — {i['summary'][:220]} ({i['source']}) <{i['link']}>" for i in items[:90]]
    prompt = (
        f"Make {settings.user_name}'s {label.lower()} global news briefing from these headlines (published in the last day).\n"
        f"Sections to use, in order, when there is news for them: {settings.news_topics}.\n"
        "Pick the most important, globally relevant stories; 3-5 per section, no duplicates, no celebrity gossip. "
        "Each summary: 1-2 clear sentences saying what happened and why it matters. Use the exact link given. "
        "intro: one friendly line. spoken_summary: 3 short sentences a cute robot could say aloud about the top stories.\n\n"
        + "\n".join(lines))
    return llm.json_call(prompt, DIGEST_SCHEMA, system="You are a careful news editor. Only use facts in the provided headlines; never invent details.")


def quick_briefing(topic: str | None = None, count: int = 6) -> dict:
    """Short headlines for the robot to read out (no email)."""
    items = fetch_headlines(match_sections(topic), per_feed=6)
    if topic and not match_sections(topic):
        words = [w for w in re.findall(r"[a-z0-9]+", topic.lower()) if len(w) > 2]
        filt = [i for i in items if any(w in (i["title"] + " " + i["summary"]).lower() for w in words)]
        items = filt or items
    picked, per_sec = [], {}
    for it in items:
        if per_sec.get(it["section"], 0) >= max(2, count // 2):
            continue
        per_sec[it["section"]] = per_sec.get(it["section"], 0) + 1
        picked.append(it)
        if len(picked) >= count:
            break
    return {"headlines": [{"title": i["title"], "source": i["source"], "section": i["section"], "link": i["link"], "summary": i["summary"][:200]} for i in picked]}


def render_html(d: dict, label: str, inbox: list[dict], date_str: str) -> str:
    e = html.escape
    acc = "#ff8a6b"
    parts = [f"""<div style="background:#f3f4fb;padding:18px 10px;font-family:Segoe UI,Arial,sans-serif;color:#1d2140">
<div style="max-width:640px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden;border:1px solid #e3e5f2">
<div style="background:linear-gradient(135deg,#24326e,#5b3fa6);color:#fff;padding:22px 24px">
<div style="font-size:13px;opacity:.85;letter-spacing:.5px">🤖 COSMOS · {e(date_str)}</div>
<div style="font-size:24px;font-weight:800;margin-top:4px">{e(label)} Briefing</div>
<div style="font-size:14px;margin-top:6px;opacity:.92">{e(d.get('intro', ''))}</div></div>
<div style="padding:8px 24px 18px">"""]
    if inbox:
        parts.append(f'<h2 style="font-size:16px;margin:18px 0 8px;color:{acc}">📬 Needs your attention ({len(inbox)})</h2>')
        for m in inbox[:10]:
            tag = "DO" if m.get("category") == "action" else "REVIEW"
            color = "#e8553f" if tag == "DO" else "#2f6fe0"
            act = f' — <i>{e(m["action"])}</i>' if m.get("action") else ""
            due = f' · due {e(m["due"])}' if m.get("due") else ""
            parts.append(f'<div style="padding:9px 12px;margin:6px 0;border-left:4px solid {color};background:#fafbff;border-radius:8px;font-size:14px">'
                         f'<span style="font-size:11px;font-weight:800;color:{color}">{tag}</span> '
                         f'<a href="{e(m.get("link") or "https://mail.google.com")}" style="color:#1d2140;font-weight:700;text-decoration:none">{e(m.get("subject", ""))}</a>'
                         f'<div style="color:#5d6385;font-size:13px;margin-top:2px">{e(m.get("from", ""))}: {e(m.get("summary", ""))}{act}{due}</div></div>')
    ts = d.get("top_story") or {}
    if ts.get("headline"):
        parts.append(f'<div style="margin:18px 0 6px;padding:14px 16px;border-radius:14px;background:#fff6f2;border:1px solid #ffd9cc">'
                     f'<div style="font-size:11px;font-weight:800;color:{acc};letter-spacing:.6px">TOP STORY</div>'
                     f'<a href="{e(ts.get("link", "#"))}" style="display:block;font-size:18px;font-weight:800;color:#1d2140;text-decoration:none;margin-top:4px">{e(ts["headline"])}</a>'
                     f'<div style="font-size:14px;color:#3d4263;margin-top:4px">{e(ts.get("summary", ""))}</div></div>')
    for sec in d.get("sections", []):
        if not sec.get("items"):
            continue
        parts.append(f'<h2 style="font-size:16px;margin:20px 0 6px;color:#24326e">{e(sec["name"])}</h2>')
        for it in sec["items"]:
            src = f' <span style="color:#9aa0bf;font-size:12px">· {e(it.get("source", ""))}</span>' if it.get("source") else ""
            parts.append(f'<div style="margin:8px 0 12px"><a href="{e(it.get("link", "#"))}" style="font-size:15px;font-weight:700;color:#2f4bd0;text-decoration:none">{e(it["headline"])}</a>{src}'
                         f'<div style="font-size:14px;color:#3d4263;margin-top:2px;line-height:1.45">{e(it.get("summary", ""))}</div></div>')
    parts.append('</div><div style="padding:14px 24px;background:#f7f8fd;color:#8a90b0;font-size:12px">Sent by your desktop robot Cosmos. '
                 'Change the times with NEWS_TIMES in backend/.env.</div></div></div>')
    return "".join(parts)


def render_text(d: dict, label: str, inbox: list[dict]) -> str:
    out = [f"COSMOS {label.upper()} BRIEFING", d.get("intro", ""), ""]
    if inbox:
        out.append("NEEDS YOUR ATTENTION")
        out += [f"- [{m.get('category', '').upper()}] {m.get('subject', '')} — {m.get('from', '')}: {m.get('summary', '')}" for m in inbox[:10]]
        out.append("")
    ts = d.get("top_story") or {}
    if ts.get("headline"):
        out += ["TOP STORY", f"{ts['headline']} — {ts.get('summary', '')} {ts.get('link', '')}", ""]
    for sec in d.get("sections", []):
        out.append(sec["name"].upper())
        out += [f"- {i['headline']}: {i.get('summary', '')} {i.get('link', '')}" for i in sec.get("items", [])]
        out.append("")
    return "\n".join(out)


def fallback_digest(items: list[dict]) -> dict:
    secs: dict[str, list] = {}
    for i in items[1:]:
        if len(secs.setdefault(i["section"], [])) < 4:
            secs[i["section"]].append({"headline": i["title"], "summary": i["summary"][:200], "link": i["link"], "source": i["source"]})
    first = items[0] if items else {"title": "No news available", "summary": "", "link": "#", "source": ""}
    return {"intro": "Here are the latest headlines.", "top_story": {"headline": first["title"], "summary": first["summary"][:220], "link": first["link"], "source": first["source"]},
            "sections": [{"name": k, "items": v} for k, v in secs.items()],
            "spoken_summary": "Top headline: " + first["title"]}


def build_and_send_digest(label: str | None = None, include_inbox: bool | None = None, to: str | None = None) -> dict:
    """Build the news (+ inbox) briefing and email it. Used by the scheduler and by the cloud job."""
    from . import mail
    label = label or slot_label()
    include_inbox = settings.news_include_inbox if include_inbox is None else include_inbox
    items = fetch_headlines()
    if not items:
        raise RuntimeError("No news feeds could be loaded (internet down?)")
    try:
        d = summarise(items, label)
    except Exception as exc:  # noqa: BLE001
        log.warning("AI summary failed (%s); sending plain headlines", exc)
        d = fallback_digest(items)
    inbox = []
    if include_inbox and mail.is_configured():
        try:
            inbox = mail.check_inbox().get("attention", [])
        except Exception as exc:  # noqa: BLE001
            log.warning("Inbox section skipped: %s", exc)
    now = dt.datetime.now()
    date_str = now.strftime("%A, %d %B %Y · %I:%M %p")
    b = mail.backend()
    recipient = to or settings.news_email_to or b.me()
    subject = f"🤖 Cosmos {label} Briefing — {now.strftime('%d %b')}" + (f" · {len(inbox)} emails need you" if inbox else "")
    msg = mail.build_message(recipient, subject, render_text(d, label, inbox), html=render_html(d, label, inbox, date_str))
    b.send(msg)
    log.info("Sent %s briefing to %s", label, recipient)
    return {"sent_to": recipient, "label": label, "spoken_summary": d.get("spoken_summary", ""), "inbox_count": len(inbox),
            "top_story": (d.get("top_story") or {}).get("headline", "")}
