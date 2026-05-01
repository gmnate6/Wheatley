import httpx
from config import (
    ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID, ELEVENLABS_MODEL,
    ELEVENLABS_SPEED, ELEVENLABS_STABILITY, ELEVENLABS_SIMILARITY,
    ELEVENLABS_STYLE, ELEVENLABS_SPEAKER_BOOST,
)


async def synthesize(text: str) -> bytes:
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}"
    async with httpx.AsyncClient() as client:
        response = await client.post(
            url,
            headers={"xi-api-key": ELEVENLABS_API_KEY},
            json={
                "text": text,
                "model_id": ELEVENLABS_MODEL,
                "speed": ELEVENLABS_SPEED,
                "voice_settings": {
                    "stability": ELEVENLABS_STABILITY,
                    "similarity_boost": ELEVENLABS_SIMILARITY,
                    "style": ELEVENLABS_STYLE,
                    "use_speaker_boost": ELEVENLABS_SPEAKER_BOOST,
                },
            },
            timeout=30,
        )
        if not response.is_success:
            raise RuntimeError(f"ElevenLabs {response.status_code}: {response.text}")
        return response.content
