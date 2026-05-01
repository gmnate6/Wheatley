import os
from dotenv import load_dotenv

load_dotenv()

ANTHROPIC_API_KEY = os.environ["ANTHROPIC_API_KEY"]
CLAUDE_MODEL = "claude-opus-4-6"
MAX_RESPONSE_TOKENS = 1024

ELEVENLABS_API_KEY  = os.environ["ELEVENLABS_API_KEY"]
ELEVENLABS_VOICE_ID = os.environ["ELEVENLABS_VOICE_ID"]
ELEVENLABS_MODEL    = "eleven_multilingual_v2"

ELEVENLABS_SPEED         = 1.0   # 0.7–1.2
ELEVENLABS_STABILITY     = 0.5   # 0.0–1.0 (higher = more consistent, less expressive)
ELEVENLABS_SIMILARITY    = 0.75  # 0.0–1.0 (higher = closer to original voice)
ELEVENLABS_STYLE         = 0.75  # 0.0–1.0 (style exaggeration, 0 = off)
ELEVENLABS_SPEAKER_BOOST = True  # enhances similarity to original voice

WS_PORT = 8765
