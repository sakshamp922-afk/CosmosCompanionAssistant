"""Control Cosmos's own body and settings."""
from __future__ import annotations

from ..hub import hub
from . import P, tool


@tool("robot_action", "Make your robot body do something on screen: dance, wave, happy (jump), celebrate, run (run across the screen), sit, sleep, love (heart eyes).",
      {"action": P("string", "Action", enum=["dance", "wave", "happy", "celebrate", "run", "sit", "sleep", "love", "wink"])}, ["action"], status="✨")
def robot_action(action: str):
    hub.emotion(action)
    return {"did": action}


@tool("change_robot", "Change how the robot looks. pip = classic cream/coral screen-face bot, rusty = retro tin robot, mochi = kawaii kitty-ear bot, orbit = space explorer with a glass dome and planet ring.",
      {"design": P("string", "Robot design", enum=["pip", "rusty", "mochi", "orbit"])}, ["design"], status="Changing outfit…")
def change_robot(design: str):
    hub.set_design(design)
    hub.emit({"type": "design", "key": design})
    return {"now": design}


@tool("robot_settings", "Change Cosmos settings: walking around the screen, robot size, speaking replies out loud, or listening for the wake word 'Cosmos'.",
      {"walk_around": P("boolean", "Walk around the screen"), "size": P("string", "Robot size", enum=["small", "medium", "large"]),
       "voice_replies": P("boolean", "Speak replies out loud"), "wake_word": P("boolean", "Listen for 'Cosmos'")}, status="Updating settings…")
def robot_settings(walk_around: bool | None = None, size: str = "", voice_replies: bool | None = None, wake_word: bool | None = None):
    changed = {}
    msg = {"type": "settings"}
    if walk_around is not None:
        msg["roam"] = bool(walk_around)
        changed["walk_around"] = bool(walk_around)
    if size:
        msg["size"] = size
        changed["size"] = size
    if len(msg) > 1:
        hub.emit(msg)
    if voice_replies is not None:
        hub.voice_replies = bool(voice_replies)
        changed["voice_replies"] = bool(voice_replies)
    if wake_word is not None and hub.voice:
        hub.voice.muted = not wake_word
        changed["wake_word"] = bool(wake_word)
    return {"changed": changed}
