import asyncio
import json
import logging
from fastapi import WebSocket

logger = logging.getLogger("motive.ws")


class TelemetryConnectionManager:
    """Owner-scoped WebSocket connection manager for live telemetry & LWT node status."""

    def __init__(self) -> None:
        self._connections: dict[WebSocket, int] = {}
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, user_id: int) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections[websocket] = user_id

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.pop(websocket, None)

    async def broadcast_to_user(self, owner_id: int, payload: dict) -> None:
        if not self._connections:
            return
        message = json.dumps(payload, default=str)
        dead: list[WebSocket] = []
        async with self._lock:
            targets = [ws for ws, uid in self._connections.items() if uid == owner_id]
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._connections.pop(ws, None)


ws_manager = TelemetryConnectionManager()
