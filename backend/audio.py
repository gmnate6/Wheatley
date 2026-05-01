import asyncio
import subprocess
import tempfile
import os
import numpy as np

_DECODE_RATE = 22050  # Hz — resample to known rate during PCM extraction


def _detect_onsets(tmp_path: str, window_ms: int = 20, threshold: float = 0.15, min_gap_ms: int = 80) -> list[float]:
    result = subprocess.run(
        ["mpg123", "-q", "-s", "-m", "-r", str(_DECODE_RATE), tmp_path],
        capture_output=True,
    )
    samples = np.frombuffer(result.stdout, dtype=np.int16).astype(np.float32) / 32768.0
    if len(samples) == 0:
        return []

    window_size = int(_DECODE_RATE * window_ms / 1000)
    if window_size == 0:
        return []

    n_windows = len(samples) // window_size
    rms = np.array([
        np.sqrt(np.mean(samples[i * window_size:(i + 1) * window_size] ** 2))
        for i in range(n_windows)
    ])
    if rms.max() > 0:
        rms /= rms.max()

    onsets, min_gap, last = [], max(1, int(min_gap_ms / window_ms)), -999
    for i in range(1, len(rms)):
        if rms[i] - rms[i - 1] > threshold and (i - last) >= min_gap:
            onsets.append(i * window_ms / 1000.0)
            last = i
    return onsets


async def play_audio(audio_bytes: bytes, on_onset=None) -> None:
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as f:
        f.write(audio_bytes)
        tmp_path = f.name

    try:
        onsets = _detect_onsets(tmp_path) if on_onset else []

        proc = await asyncio.create_subprocess_exec(
            "mpg123", "-q", tmp_path,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        async def fire_onsets():
            start = asyncio.get_event_loop().time()
            for t in onsets:
                delay = t - (asyncio.get_event_loop().time() - start)
                if delay > 0:
                    await asyncio.sleep(delay)
                await on_onset()

        try:
            if on_onset and onsets:
                await asyncio.gather(proc.wait(), fire_onsets())
            else:
                await proc.wait()
        except asyncio.CancelledError:
            proc.kill()
            await proc.wait()
            raise
    finally:
        os.unlink(tmp_path)
