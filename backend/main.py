import asyncio
from llm import ask, reset_history
from tts import synthesize
from audio import play_audio


async def main():
    print("Wheatley CLI — type 'quit' to exit, 'reset' to clear history\n")
    while True:
        try:
            user_input = input("You: ").strip()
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

        queue: asyncio.Queue = asyncio.Queue()

        async def producer():
            async for segment in ask(user_input):
                tts_task = asyncio.create_task(synthesize(segment["text"]))
                await queue.put((segment, tts_task))
            await queue.put(None)

        prod = asyncio.create_task(producer())

        while True:
            item = await queue.get()
            if item is None:
                break
            segment, tts_task = item
            audio = await tts_task
            await play_audio(audio)
            pause_ms = segment.get("pause_after_ms", 0)
            if pause_ms > 0:
                await asyncio.sleep(pause_ms / 1000)

        await prod


asyncio.run(main())
