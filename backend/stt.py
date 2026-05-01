import asyncio
import threading
import numpy as np
import pyaudio
import logger
from faster_whisper import WhisperModel
from config import (
    STT_MODEL, STT_SILENCE_RMS,
    STT_SILENCE_TIMEOUT_SEC, STT_INTERRUPT_SILENCE_SEC, STT_MIN_SPEECH_SEC,
)

SAMPLE_RATE = 16000
CHUNK_SIZE = 512  # ~32ms per chunk at 16kHz

logger.model_loading(STT_MODEL)
_model = WhisperModel(STT_MODEL, device="cpu", compute_type="int8")
logger.model_ready()

_pa: pyaudio.PyAudio | None = None


def _get_pa() -> pyaudio.PyAudio:
    global _pa
    if _pa is None:
        # ALSA writes probe errors directly to fd 2; redirect around init to suppress them
        import os
        devnull = os.open(os.devnull, os.O_WRONLY)
        saved = os.dup(2)
        os.dup2(devnull, 2)
        os.close(devnull)
        try:
            _pa = pyaudio.PyAudio()
        finally:
            os.dup2(saved, 2)
            os.close(saved)
    return _pa


def _rms(data: bytes) -> float:
    samples = np.frombuffer(data, dtype=np.int16).astype(np.float32)
    return float(np.sqrt(np.mean(samples ** 2))) if len(samples) > 0 else 0.0


def _capture_if_speech(
    stop: threading.Event | None = None,
    silence_timeout_sec: float = STT_SILENCE_TIMEOUT_SEC,
    on_speech_start=None,
    verbose: bool = True,
) -> bytes | None:
    """Record until speech then silence. Returns None if stop fires before recording completes."""
    stream = _get_pa().open(
        format=pyaudio.paInt16,
        channels=1,
        rate=SAMPLE_RATE,
        input=True,
        frames_per_buffer=CHUNK_SIZE,
    )

    silence_chunks_needed = int(silence_timeout_sec * SAMPLE_RATE / CHUNK_SIZE)
    frames = []
    in_speech = False
    silent_chunks = 0

    try:
        if verbose:
            logger.stt_waiting()
        while stop is None or not stop.is_set():
            data = stream.read(CHUNK_SIZE, exception_on_overflow=False)
            level = _rms(data)

            if not in_speech:
                if level > STT_SILENCE_RMS:
                    in_speech = True
                    silent_chunks = 0
                    logger.stt_detected()
                    if on_speech_start:
                        on_speech_start()
                    frames.append(data)
            else:
                frames.append(data)
                if level < STT_SILENCE_RMS:
                    silent_chunks += 1
                    if silent_chunks >= silence_chunks_needed:
                        return b"".join(frames)
                else:
                    silent_chunks = 0
    finally:
        stream.stop_stream()
        stream.close()

    return None  # stop fired before speech completed


def _transcribe(raw: bytes) -> str:
    audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if len(audio) < int(STT_MIN_SPEECH_SEC * SAMPLE_RATE):
        return ""
    segments, _ = _model.transcribe(audio, language="en", beam_size=1, vad_filter=True)
    return " ".join(s.text.strip() for s in segments).strip()


async def listen(on_speech_start=None) -> str:
    loop = asyncio.get_event_loop()
    raw = await loop.run_in_executor(
        None,
        lambda: _capture_if_speech(on_speech_start=on_speech_start),
    )
    if not raw:
        return ""
    logger.stt_transcribing()
    text = await loop.run_in_executor(None, _transcribe, raw)
    logger.you_said(text)
    return text


async def start_interrupt_monitor() -> tuple[threading.Event, asyncio.Event, asyncio.Future]:
    """Start background mic monitor for use during playback. Returns immediately.

    Returns:
        stop           - set to cancel the monitor thread
        speech_started - asyncio.Event, fires the instant speech is detected
        audio_ready    - asyncio.Future[bytes | None], resolves when user stops talking
    """
    loop = asyncio.get_event_loop()
    stop = threading.Event()
    speech_started = asyncio.Event()
    audio_ready: asyncio.Future = loop.create_future()

    def _run():
        stream = _get_pa().open(
            format=pyaudio.paInt16,
            channels=1,
            rate=SAMPLE_RATE,
            input=True,
            frames_per_buffer=CHUNK_SIZE,
        )
        silence_limit = int(STT_INTERRUPT_SILENCE_SEC * SAMPLE_RATE / CHUNK_SIZE)
        frames = []
        in_speech = False
        silent_chunks = 0

        try:
            while not stop.is_set():
                data = stream.read(CHUNK_SIZE, exception_on_overflow=False)
                level = _rms(data)

                if not in_speech:
                    if level > STT_SILENCE_RMS:
                        in_speech = True
                        silent_chunks = 0
                        frames.append(data)
                        # Signal immediately — don't wait for silence
                        loop.call_soon_threadsafe(speech_started.set)
                else:
                    frames.append(data)
                    if level < STT_SILENCE_RMS:
                        silent_chunks += 1
                        if silent_chunks >= silence_limit:
                            raw = b"".join(frames)
                            loop.call_soon_threadsafe(audio_ready.set_result, raw)
                            return
                    else:
                        silent_chunks = 0
        finally:
            stream.stop_stream()
            stream.close()

        if not audio_ready.done():
            loop.call_soon_threadsafe(audio_ready.set_result, None)

    threading.Thread(target=_run, daemon=True).start()
    return stop, speech_started, audio_ready


async def transcribe_raw(raw: bytes) -> str:
    loop = asyncio.get_event_loop()
    logger.stt_transcribing()
    text = await loop.run_in_executor(None, _transcribe, raw)
    logger.you_said(text)
    return text
