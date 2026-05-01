import asyncio
import subprocess
import tempfile
import os


async def play_audio(audio_bytes: bytes) -> None:
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as f:
        f.write(audio_bytes)
        tmp_path = f.name
    try:
        proc = await asyncio.create_subprocess_exec(
            "mpg123", "-q", tmp_path,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        await proc.wait()
    finally:
        os.unlink(tmp_path)
