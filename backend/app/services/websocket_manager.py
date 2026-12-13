from collections import defaultdict
from datetime import datetime, timedelta
from time import monotonic

from fastapi import WebSocket

from app.core.time import iso, utcnow


class ConnectionManager:
    def __init__(self) -> None:
        self.rooms: dict[str, set[WebSocket]] = defaultdict(set)
        self._typing_last: dict[tuple[str, str], float] = {}

    async def connect(self, user_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.rooms[user_id].add(websocket)

    def disconnect(self, user_id: str, websocket: WebSocket) -> None:
        self.rooms[user_id].discard(websocket)
        if not self.rooms[user_id]:
            self.rooms.pop(user_id, None)

    def is_online(self, user_id: str) -> bool:
        return bool(self.rooms.get(user_id))

    def allow_typing(self, user_id: str, conversation_id: str, min_interval: float = 0.4) -> bool:
        key = (user_id, conversation_id)
        now = monotonic()
        last = self._typing_last.get(key, 0)
        if now - last < min_interval:
            return False
        self._typing_last[key] = now
        return True

    def envelope(
        self,
        event_type: str,
        data: dict | None = None,
        conversation_id: str | None = None,
    ) -> dict:
        payload = data or {}
        return {
            "type": event_type,
            "conversation_id": conversation_id,
            "data": payload,
            "payload": payload,
            "timestamp": iso(utcnow()),
        }

    async def send_user(self, user_id: str, payload: dict) -> None:
        dead: list[WebSocket] = []
        for socket in list(self.rooms.get(user_id, ())):
            try:
                await socket.send_json(payload)
            except Exception:
                dead.append(socket)
        for socket in dead:
            self.disconnect(user_id, socket)

    async def send_users(self, user_ids: list[str], payload: dict) -> None:
        for user_id in set(user_ids):
            await self.send_user(user_id, payload)


manager = ConnectionManager()
