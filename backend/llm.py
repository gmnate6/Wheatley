import json
import anthropic
from config import ANTHROPIC_API_KEY, CLAUDE_MODEL, MAX_RESPONSE_TOKENS
from prompts import SYSTEM_PROMPT

_client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
_history: list[dict] = []


def commit_turn(user_text: str, assistant_text: str):
    """Append a completed (or partially-played) turn to history.

    Only commits if both sides are non-empty — avoids dangling user messages
    when the user interrupts before any audio plays.
    """
    if user_text.strip() and assistant_text.strip():
        _history.append({"role": "user", "content": user_text})
        _history.append({"role": "assistant", "content": assistant_text})


def reset_history():
    _history.clear()


async def ask(user_text: str):
    messages = _history + [{"role": "user", "content": user_text}]
    buffer = ""

    async with _client.messages.stream(
        model=CLAUDE_MODEL,
        max_tokens=MAX_RESPONSE_TOKENS,
        system=[{
            "type": "text",
            "text": SYSTEM_PROMPT,
            "cache_control": {"type": "ephemeral"},
        }],
        messages=messages,
    ) as stream:
        async for text in stream.text_stream:
            buffer += text
            while "\n" in buffer:
                line, buffer = buffer.split("\n", 1)
                line = line.strip()
                if not line:
                    continue
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    pass

        if buffer.strip():
            try:
                yield json.loads(buffer.strip())
            except json.JSONDecodeError:
                pass
