"""Answers from the live web (Google Search grounding) and weather."""
from __future__ import annotations

from .. import llm
from . import P, tool


@tool("web_search", "Look something up on the internet and get a current, factual answer with sources (prices, scores, people, events, how-tos, train/flight info…).",
      {"query": P("string", "The question to research")}, ["query"], status="Searching the web…")
def web_search(query: str):
    from google.genai import types
    cfg = types.GenerateContentConfig(tools=[types.Tool(google_search=types.GoogleSearch())], temperature=0.3)
    resp = llm.generate(f"Answer this using up-to-date web results. Be concise and specific (numbers, dates, names).\n\nQuestion: {query}", cfg)
    sources = []
    try:
        gm = resp.candidates[0].grounding_metadata
        for ch in (gm.grounding_chunks or [])[:5]:
            if ch.web:
                sources.append({"title": ch.web.title, "url": ch.web.uri})
    except Exception:  # noqa: BLE001
        pass
    return {"answer": (resp.text or "").strip(), "sources": sources}


@tool("weather", "Current weather and today's forecast for a city.", {"city": P("string", "City name")}, ["city"], status="Checking the weather…")
def weather(city: str):
    import requests
    r = requests.get(f"https://wttr.in/{city}", params={"format": "j1"}, timeout=10, headers={"User-Agent": "curl/8"})
    r.raise_for_status()
    d = r.json()
    cur = d["current_condition"][0]
    today = d["weather"][0]
    rain = max((int(h.get("chanceofrain", 0)) for h in today.get("hourly", [])), default=0)
    return {"city": city, "now_c": cur["temp_C"], "feels_like_c": cur["FeelsLikeC"], "condition": cur["weatherDesc"][0]["value"],
            "humidity": cur["humidity"], "today_max_c": today["maxtempC"], "today_min_c": today["mintempC"], "max_chance_of_rain_percent": rain}
