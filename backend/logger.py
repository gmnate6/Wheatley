"""
Two-channel logging:
  stdout  — clean, color-coded summary (client events, user speech, LLM segments)
  file    — verbose details (WS broadcasts, TTS bytes, audio segments, onsets)
"""

import json
import os
from datetime import datetime

# ── ANSI ─────────────────────────────────────────────────────
RESET   = "\033[0m"
BOLD    = "\033[1m"
DIM     = "\033[2m"
GREEN   = "\033[92m"
YELLOW  = "\033[93m"
CYAN    = "\033[96m"
BLUE    = "\033[94m"
MAGENTA = "\033[95m"

_LOG_PATH = os.path.join(os.path.dirname(__file__), "server.log")
_file = None


def init():
    """Open (and clear) the log file. Call once at startup before the event loop."""
    global _file
    _file = open(_LOG_PATH, "w", buffering=1)  # line-buffered; "w" truncates on open


def _v(msg: str):
    """Verbose → log file only."""
    if _file:
        ts = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        _file.write(f"[{ts}] {msg}\n")


def _p(msg: str):
    """Info → stdout."""
    print(msg, flush=True)


# ── Verbose (file only) ───────────────────────────────────────

def ws_broadcast(data: dict):
    _v(f"[WS] → {json.dumps(data)}")

def ws_skipped(data: dict):
    _v(f"[WS] skipped (no clients): {json.dumps(data)}")

def audio_playing(idx: int):
    _v(f"[Audio] Playing segment {idx}")

def audio_done(idx: int):
    _v(f"[Audio] Done segment {idx}")

def tts_waiting(idx: int):
    _v(f"[TTS] Waiting segment {idx}")

def tts_got(idx: int, size: int):
    _v(f"[TTS] {size}B — segment {idx}")

def stt_waiting():
    _v("[STT] Waiting for speech...")

def stt_detected():
    _v("[STT] Speech detected")

def stt_transcribing():
    _v("[STT] Transcribing...")

def state_change(state: str):
    _v(f"[State] → {state}")


# ── Stdout (clean) ────────────────────────────────────────────

def model_loading(name: str):
    _p(f"{DIM}[STT] Loading Whisper '{name}'...{RESET}")

def model_ready():
    _p(f"{DIM}[STT] Model ready{RESET}")

def server_ready(port: int):
    _p(f"{BLUE}[WS]{RESET}  Listening on ws://localhost:{port}")

def ws_connected(total: int):
    _p(f"{BLUE}[WS]{RESET}  Client connected  ({total} total)")

def ws_disconnected(remaining: int):
    _p(f"{BLUE}[WS]{RESET}  Client disconnected  ({remaining} remaining)")

def you_said(text: str):
    _p(f"\n{GREEN}{BOLD}← {text}{RESET}")

def llm_segment(idx: int, text: str, pose: str, gesture: str, energy: float):
    bar = "█" * int(round(energy * 10)) + "░" * (10 - int(round(energy * 10)))
    truncated = text if len(text) <= 42 else text[:41] + "…"
    _p(
        f"{YELLOW}→ {idx:<3}{RESET} "
        f"{truncated:<43}  "
        f"{CYAN}{pose:<13}{gesture:<13}{bar}  {energy:.1f}{RESET}"
    )

def interrupted():
    _p(f"\n{MAGENTA}✗ Interrupted{RESET}")

def response_complete():
    _p(f"{DIM}✓ Response complete{RESET}")
