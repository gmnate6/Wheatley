import json
import anthropic
from config import ANTHROPIC_API_KEY, CLAUDE_MODEL, MAX_RESPONSE_TOKENS
from prompts import SYSTEM_PROMPT

_client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
_history = []


async def ask(user_text: str):
    _history.append({"role": "user", "content": user_text})
    buffer = ""
    full_response = ""

    async with _client.messages.stream(
        model=CLAUDE_MODEL,
        max_tokens=MAX_RESPONSE_TOKENS,
        system=[{
            "type": "text",
            "text": SYSTEM_PROMPT,
            "cache_control": {"type": "ephemeral"},
        }],
        messages=_history,
    ) as stream:
        async for text in stream.text_stream:
            buffer += text
            full_response += text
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

    _history.append({"role": "assistant", "content": full_response})


def reset_history():
    _history.clear()
