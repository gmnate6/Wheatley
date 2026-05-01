import json
import anthropic
from config import ANTHROPIC_API_KEY, CLAUDE_MODEL, MAX_RESPONSE_TOKENS
from prompts import SYSTEM_PROMPT

_client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
_history: list[dict] = []

# Staged turn — set during ask(), committed only on uninterrupted completion
_pending_user: str | None = None
_pending_assistant: str | None = None


def commit_turn():
    """Add the last turn to persistent history. Call only if the response completed without interruption."""
    global _pending_user, _pending_assistant
    if _pending_user is not None and _pending_assistant is not None:
        _history.append({"role": "user", "content": _pending_user})
        _history.append({"role": "assistant", "content": _pending_assistant})
    _pending_user = None
    _pending_assistant = None


def reset_history():
    global _pending_user, _pending_assistant
    _history.clear()
    _pending_user = None
    _pending_assistant = None


async def ask(user_text: str):
    global _pending_user, _pending_assistant
    _pending_user = user_text
    _pending_assistant = None

    # Build messages without mutating _history — we commit only on success
    messages = _history + [{"role": "user", "content": user_text}]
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
        messages=messages,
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

    # Only reached if the generator is fully exhausted (no interruption mid-stream)
    _pending_assistant = full_response
