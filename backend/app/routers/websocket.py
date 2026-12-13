import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.core.security import decode_token
from app.core.time import utcnow
from app.database import SessionLocal
from app.models import User
from app.serializers import conversation_out, message_out, user_out
from app.services import conversation_service
from app.services.websocket_manager import manager

router = APIRouter()
log = logging.getLogger("cipher.ws")


def _user_from_token(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    try:
        user_id = decode_token(token, "access")
    except ValueError:
        return None
    return db.get(User, user_id)


def _extract_token(websocket: WebSocket) -> str | None:
    token = websocket.query_params.get("token")
    if token:
        return token
    auth_header = websocket.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


async def _broadcast_presence(db: Session, user_id: str, online: bool) -> None:
    user = db.get(User, user_id)
    if not user:
        return
    user.is_online = online
    if not online:
        user.last_seen = utcnow()
    db.commit()
    payload = manager.envelope(
        "presence.online" if online else "presence.offline",
        user_out(user, include_private=False).model_dump(by_alias=True),
    )
    conversations = conversation_service.list_user_conversations(db, user.id)
    recipients: set[str] = set()
    for conversation in conversations:
        for member in conversation.members:
            if member.user_id != user.id:
                recipients.add(member.user_id)
    await manager.send_users(list(recipients), payload)


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    token = _extract_token(websocket)
    db = SessionLocal()
    user_id: str | None = None
    try:
        user = _user_from_token(db, token)
        if not user:
            await websocket.close(code=4401)
            return
        user_id = user.id
        was_online = manager.is_online(user_id)
        await manager.connect(user_id, websocket)
        if not was_online:
            await _broadcast_presence(db, user_id, True)
        while True:
            raw = await websocket.receive_text()
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json(manager.envelope("error", {"detail": "Invalid JSON"}))
                continue
            if not isinstance(event, dict):
                await websocket.send_json(manager.envelope("error", {"detail": "Invalid event payload"}))
                continue
            event_type = event.get("type")
            conversation_id = event.get("conversation_id") or event.get("conversationId")
            if event_type == "ping":
                await websocket.send_json(manager.envelope("pong", {}))
            elif event_type in {"typing.start", "typing.stop"}:
                if not conversation_id:
                    await websocket.send_json(manager.envelope("error", {"detail": "Missing conversation_id"}))
                    continue
                conversation = conversation_service.load_conversation(db, conversation_id)
                if not conversation or not any(m.user_id == user_id for m in conversation.members):
                    await websocket.send_json(manager.envelope("error", {"detail": "Not a member"}))
                    continue
                if event_type == "typing.start" and not manager.allow_typing(user_id, conversation_id):
                    continue
                current_user = db.get(User, user_id)
                others = [m.user_id for m in conversation.members if m.user_id != user_id]
                await manager.send_users(
                    others,
                    manager.envelope(
                        event_type,
                        {"userId": user_id, "name": current_user.display_name if current_user else ""},
                        conversation_id,
                    ),
                )
            elif event_type == "conversation.read" and conversation_id:
                conversation = conversation_service.load_conversation(db, conversation_id)
                if not conversation or not any(m.user_id == user_id for m in conversation.members):
                    await websocket.send_json(manager.envelope("error", {"detail": "Not a member"}))
                    continue
                current_user = db.get(User, user_id)
                prefs = current_user.preferences if current_user else None
                if prefs and not prefs.read_receipts_enabled:
                    continue
                updated = conversation_service.mark_read(db, conversation, user_id)
                db.commit()
                db.expire_all()
                if updated:
                    loaded = conversation_service.load_conversation(db, conversation.id)
                    if loaded:
                        for message in updated:
                            for member in loaded.members:
                                await manager.send_user(
                                    member.user_id,
                                    manager.envelope(
                                        "message.status",
                                        message_out(message, member.user_id).model_dump(by_alias=True),
                                        loaded.id,
                                    ),
                                )
                        await manager.send_user(
                            user_id,
                            manager.envelope(
                                "conversation.updated",
                                conversation_out(loaded, user_id).model_dump(by_alias=True),
                                loaded.id,
                            ),
                        )
            elif event_type == "message.new":
                await websocket.send_json(
                    manager.envelope(
                        "error",
                        {"detail": "Send messages via POST /api/v1/conversations/{conversation_id}/messages"},
                        conversation_id,
                    )
                )
    except WebSocketDisconnect:
        pass
    except Exception:
        log.exception("websocket error")
    finally:
        if user_id:
            manager.disconnect(user_id, websocket)
            if not manager.is_online(user_id):
                await _broadcast_presence(db, user_id, False)
        db.close()
