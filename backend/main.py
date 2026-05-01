import asyncio
from llm import ask, reset_history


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

        async for segment in ask(user_input):
            print(segment)


asyncio.run(main())
