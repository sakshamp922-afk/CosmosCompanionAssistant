"""Background jobs: reminders, inbox checks, 3x-daily news emails, phone-call results."""
from __future__ import annotations

import datetime as dt
import logging
import threading
import time

from . import mail, news, state
from .config import settings
from .tools import reminders
from .tools.phone import check_pending_calls

log = logging.getLogger("cosmos.scheduler")


class Scheduler(threading.Thread):
    def __init__(self, hub) -> None:
        super().__init__(daemon=True, name="scheduler")
        self.hub = hub
        self.last_mail = 0.0
        self.mail_warned = 0.0

    def run(self) -> None:
        time.sleep(8)  # let everything start
        while True:
            for job in (self.reminders, self.calls, self.news, self.mail):
                try:
                    job()
                except Exception as exc:  # noqa: BLE001
                    log.warning("%s failed: %s", job.__name__, exc)
            time.sleep(20)

    def reminders(self) -> None:
        for r in reminders.pop_due():
            self.hub.say(f"⏰ Reminder: {r['text']}", emotion="wave", kind="answer")
            self.hub.emit({"type": "notify", "title": "⏰ Cosmos reminder", "text": r["text"]})

    def calls(self) -> None:
        check_pending_calls()

    def mail(self) -> None:
        if time.time() - self.last_mail < settings.mail_check_minutes * 60:
            return
        self.last_mail = time.time()
        if not mail.is_configured():
            if time.time() - self.mail_warned > 6 * 3600:
                self.mail_warned = time.time()
                log.info("Email not connected; inbox checks are off")
            return
        res = mail.check_inbox()
        att = res["attention"]
        self.hub.set_mail_badge(len(att), mail.badge_items(att))
        fresh = [n for n in res["new"] if n["category"] in ("action", "review")]
        if fresh and settings.mail_announce:
            top = sorted(fresh, key=lambda x: -x["importance"])[:3]
            if len(top) == 1:
                t = top[0]
                kind = "needs your action" if t["category"] == "action" else "to review"
                text = f"📬 New email {kind} from **{t['from']}**: {t['summary']}"
            else:
                lines = [f"- **{t['from']}**: {t['summary']}" for t in top]
                text = f"📬 {len(fresh)} new emails need you:\n" + "\n".join(lines)
            self.hub.say(text, emotion="surprised", kind="mail", announce=True)
            self.hub.emit({"type": "notify", "title": "📬 Important email", "text": top[0]["subject"]})

    def news(self) -> None:
        if settings.news_mode != "local" or not settings.news_times:
            return
        now = dt.datetime.now()
        sent = state.get("news_sent", []) or []
        for t in settings.news_times:
            try:
                hh, mm = (int(x) for x in t.split(":"))
            except ValueError:
                continue
            slot = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
            key = f"{slot:%Y-%m-%d} {t}"
            if key in sent or not (slot <= now < slot + dt.timedelta(hours=3)):
                continue
            if not mail.is_configured():
                log.info("News time %s, but email isn't connected", t)
                state.set("news_sent", (sent + [key])[-30:])
                continue
            self.hub.set_state("working", "Preparing your news briefing…")
            try:
                res = news.build_and_send_digest(news.slot_label(slot))
            finally:
                self.hub.set_state("idle")
            sent.append(key)
            state.set("news_sent", sent[-30:])
            extra = f" {res['spoken_summary']}" if res.get("spoken_summary") else ""
            self.hub.say(f"📰 Your {res['label'].lower()} news briefing just landed in your inbox!{extra}", emotion="happy", kind="news", announce=True)
