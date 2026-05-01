import asyncio
import json
import websockets
from config import WS_PORT

_clients: set = set()
_ready = asyncio.Event()


async def _handler(websocket):
    print(f"[WS] Client connected ({len(_clients) + 1} total)")
    _clients.add(websocket)
    try:
        await websocket.wait_closed()
    finally:
        _clients.discard(websocket)
        print(f"[WS] Client disconnected ({len(_clients)} remaining)")


async def broadcast(data: dict):
    if not _clients:
        print(f"[WS] broadcast skipped (no clients): {data}")
        return
    msg = json.dumps(data)
    print(f"[WS] broadcast → {msg}")
    await asyncio.gather(*[c.send(msg) for c in list(_clients)], return_exceptions=True)


async def wait_ready():
    await _ready.wait()


async def start_server():
    async with websockets.serve(_handler, "localhost", WS_PORT):
        _ready.set()
        print(f"[WS] Server listening on ws://localhost:{WS_PORT}")
        await asyncio.Future()
