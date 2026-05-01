import asyncio
from llm import ask, reset_history
from tts import synthesize
from audio import play_audio
from ws_server import start_server, broadcast, wait_ready


async def main():
    server_task = asyncio.create_task(start_server())  # keep ref so GC doesn't collect it
    await wait_ready()

    print("Wheatley CLI — type 'quit' to exit, 'reset' to clear history\n")
    loop = asyncio.get_event_loop()

    while True:
        try:
            user_input = await loop.run_in_executor(None, lambda: input("You: ").strip())
        except (EOFError, KeyboardInterrupt):
            print()
            break

        if not user_input:
            continue
        if user_input.lower() == "quit":
            break
        if user_input.lower() == "reset":
            reset_history()
            print("(history cleared)\n")
            continue

        print("[Main] Sending thinking state")
        await broadcast({"state": "thinking"})

        queue: asyncio.Queue = asyncio.Queue()
        segment_index = 0

        async def producer():
            nonlocal segment_index
            async for segment in ask(user_input):
                segment_index += 1
                print(f"[LLM] Segment {segment_index}: pose={segment.get('pose')} gesture={segment.get('gesture')} energy={segment.get('energy')} text={segment.get('text')!r}")
                tts_task = asyncio.create_task(synthesize(segment["text"]))
                await queue.put((segment_index, segment, tts_task))
            await queue.put(None)

        prod = asyncio.create_task(producer())

        play_index = 0
        while True:
            item = await queue.get()
            if item is None:
                break
            idx, segment, tts_task = item
            print(f"[TTS] Waiting for audio on segment {idx}...")
            audio = await tts_task
            print(f"[TTS] Got {len(audio)} bytes for segment {idx}")

            ws_msg = {
                "pose": segment.get("pose", "idle"),
                "gesture": segment.get("gesture", "none"),
                "energy": segment.get("energy", 0.5),
            }
            await broadcast(ws_msg)

            play_index += 1
            print(f"[Audio] Playing segment {idx} ({play_index} played so far)")
            await play_audio(audio, on_onset=lambda: broadcast({"onset": True}))
            print(f"[Audio] Done segment {idx}")

            pause_ms = segment.get("pause_after_ms", 0)
            if pause_ms > 0:
                print(f"[Audio] Pausing {pause_ms}ms")
                await asyncio.sleep(pause_ms / 1000)

        await prod
        print("[Main] Response complete, sending idle state")
        await broadcast({"state": "idle"})

    server_task.cancel()
    try:
        await server_task
    except asyncio.CancelledError:
        pass


asyncio.run(main())
