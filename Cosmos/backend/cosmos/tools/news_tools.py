"""News tools."""
from __future__ import annotations

from .. import news
from . import P, tool


@tool("get_news", "Get the latest headlines (world/global by default, or a topic like India, tech, AI, business, markets, science, sports, cricket, or any keyword).",
      {"topic": P("string", "Optional topic"), "count": P("integer", "How many headlines", default=6)}, status="Fetching the latest news…")
def get_news(topic: str = "", count: int = 6):
    return news.quick_briefing(topic or None, max(3, min(int(count or 6), 12)))


@tool("email_news_briefing", "Send the full global news briefing (plus important inbox items) to the user's email right now.",
      status="Preparing your news email…")
def email_news_briefing():
    return news.build_and_send_digest()
