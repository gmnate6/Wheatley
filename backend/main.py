import asyncio
import logger
logger.init()  # open log file before any other import triggers logging

from llm import ask, commit_turn, reset_history
from tts import synthesize
from audio import play_audio
from ws_server import start_server, broadcast, wait_ready
from stt import listen, start_interrupt_monitor, transcribe_raw


async def handle_turn(user_input: str) -> str:
    """Run one response turn with interruption support.

    Stops playback the instant the user starts speaking, then waits for them
    to finish before transcribing and returning the interrupt text.

    Returns new user_input if interrupted, '' on normal completion.
    """
    await broadcast({"state": "thinking"})
    logger.state_change("thinking")

    queue: asyncio.Queue = asyncio.Queue()
    seg_count = 0
    played_texts: list[str] = []  # text of every segment that started playing

    async def producer():
        nonlocal seg_count
        async for segment in ask(user_input):
            seg_count += 1
            tts_task = asyncio.create_task(synthesize(segment["text"]))
            await queue.put((segment, tts_task))
        await queue.put(None)

    async def playback():
        prod_task = asyncio.create_task(producer())
        play_count = 0
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                segment, tts_task = item
                logger.tts_waiting(play_count + 1)
                audio = await tts_task
                logger.tts_got(play_count + 1, len(audio))

                await broadcast({
                    "pose": segment.get("pose", "idle"),
                    "gesture": segment.get("gesture", "none"),
                    "energy": segment.get("energy", 0.5),
                })

                play_count += 1
                played_texts.append(segment.get("text", ""))
                logger.llm_segment(
                    play_count,
                    segment.get("text", ""),
                    segment.get("pose", ""),
                    segment.get("gesture", ""),
                    segment.get("energy", 0.0),
                )
                logger.audio_playing(play_count)
                await play_audio(audio, on_onset=lambda: broadcast({"onset": True}))
                logger.audio_done(play_count)

                pause_ms = segment.get("pause_after_ms", 0)
                if pause_ms > 0:
                    await asyncio.sleep(pause_ms / 1000)
        except asyncio.CancelledError:
            prod_task.cancel()
            try:
                await prod_task
            except asyncio.CancelledError:
                pass
            # cancel queued TTS tasks that will never play
            while not queue.empty():
                item = queue.get_nowait()
                if isinstance(item, tuple):
                    item[1].cancel()
            raise
        else:
            await prod_task

    play_task = asyncio.create_task(playback())
    stop_monitor, speech_started, audio_ready = await start_interrupt_monitor()

    # Race playback against the moment the user starts speaking
    speech_wait = asyncio.create_task(speech_started.wait())
    await asyncio.wait([play_task, speech_wait], return_when=asyncio.FIRST_COMPLETED)
    speech_wait.cancel()

    if speech_started.is_set():
        # User started speaking — kill playback immediately
        if not play_task.done():
            play_task.cancel()
            try:
                await play_task
            except asyncio.CancelledError:
                pass

        commit_turn(user_input, " ".join(played_texts))
        logger.interrupted()
        await broadcast({"state": "listening"})
        logger.state_change("listening")

        # Monitor thread keeps recording until silence; wait for it
        raw = await audio_ready
        stop_monitor.set()

        if raw:
            await broadcast({"state": "thinking"})
            logger.state_change("thinking")
            return await transcribe_raw(raw)
        return ""
    else:
        # Normal completion — shut down the monitor
        stop_monitor.set()
        try:
            await play_task
        except asyncio.CancelledError:
            pass
        commit_turn(user_input, " ".join(played_texts))
        logger.response_complete()
        return ""


async def main():
    server_task = asyncio.create_task(start_server())  # keep ref so GC doesn't collect it
    await wait_ready()

    print("Wheatley ready — speak to begin\n")
    loop = asyncio.get_event_loop()

    try:
        while True:
            await broadcast({"state": "idle"})
            logger.state_change("idle")

            def on_speech_start():
                asyncio.run_coroutine_threadsafe(broadcast({"state": "listening"}), loop)
                loop.call_soon_threadsafe(lambda: logger.state_change("listening"))

            user_input = await listen(on_speech_start=on_speech_start)
            if not user_input:
                continue

            # re-enters handle_turn if interrupted, exits when response completes normally
            while user_input:
                user_input = await handle_turn(user_input)

    except KeyboardInterrupt:
        print()

    server_task.cancel()
    try:
        await server_task
    except asyncio.CancelledError:
        pass


asyncio.run(main())
