import asyncio
import json
import websockets
import logger
from config import WS_PORT

_clients: set = set()
_ready = asyncio.Event()


async def _handler(websocket):
    _clients.add(websocket)
    logger.ws_connected(len(_clients))
    try:
        await websocket.wait_closed()
    finally:
        _clients.discard(websocket)
        logger.ws_disconnected(len(_clients))


async def broadcast(data: dict):
    if not _clients:
        logger.ws_skipped(data)
        return
    logger.ws_broadcast(data)
    msg = json.dumps(data)
    await asyncio.gather(*[c.send(msg) for c in list(_clients)], return_exceptions=True)


async def wait_ready():
    await _ready.wait()


async def start_server():
    async with websockets.serve(_handler, "localhost", WS_PORT):
        _ready.set()
        logger.server_ready(WS_PORT)
        await asyncio.Future()
