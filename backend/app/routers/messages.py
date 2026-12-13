import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.time import utcnow
from app.database import get_db
from app.models import MessageReceipt, User
from app.schemas import MessageCreate, MessageOut, ReactionIn
from app.serializers import conversation_out, message_out
from app.services import conversation_service, message_service
from app.services.conversation_service import STATUS_CAN_ADVANCE
from app.services.websocket_manager import manager

router = APIRouter(tags=["messages"])


def _conversation(db: Session, conversation_id: str, user_id: str):
    return conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user_id
    )


async def _broadcast_message(event: str, message, member_ids: list[str]) -> None:
    for member_id in set(member_ids):
        await manager.send_user(
            member_id,
            manager.envelope(event, message_out(message, member_id).model_dump(by_alias=True), message.conversation_id),
        )


async def _broadcast_conversation(conversation, member_ids: list[str]) -> None:
    for member_id in set(member_ids):
        await manager.send_user(
            member_id,
            manager.envelope(
                "conversation.updated",
                conversation_out(conversation, member_id).model_dump(by_alias=True),
                conversation.id,
            ),
        )


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageOut])
async def list_messages(
    conversation_id: str,
    limit: int = Query(default=200, ge=1, le=500),
    before: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = _conversation(db, conversation_id, user.id)
    delivered = conversation_service.mark_delivered(db, conversation, user.id)
    db.commit()
    db.expire_all()
    conversation = _conversation(db, conversation_id, user.id)
    member_ids = [m.user_id for m in conversation.members]
    for msg in delivered:
        await _broadcast_message("message.status", msg, member_ids)
    rows = message_service.list_messages(db, conversation, limit=limit, before=before)
    return [message_out(row, user.id) for row in rows]


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut)
async def send_message(
    conversation_id: str,
    body: MessageCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = _conversation(db, conversation_id, user.id)
    message = message_service.create_message(db, conversation, user, body)
    db.expire_all()
    loaded_conv = _conversation(db, conversation.id, user.id)
    ids = [m.user_id for m in loaded_conv.members]
    await _broadcast_message("message.new", message, ids)
    await _broadcast_conversation(loaded_conv, ids)
    return message_out(message, user.id)


@router.get("/messages/{message_id}", response_model=MessageOut)
def get_message(message_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    message = message_service.load_message(db, message_id)
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    _conversation(db, message.conversation_id, user.id)
    if message.expires_at and message.expires_at <= utcnow():
        raise HTTPException(status_code=404, detail="Message not found")
    return message_out(message, user.id)


@router.delete("/messages/{message_id}")
async def delete_message(message_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    message = message_service.load_message(db, message_id)
    if not message:
        raise HTTPException(status_code=404, detail="Message not found")
    conversation = _conversation(db, message.conversation_id, user.id)
    deleted = message_service.soft_delete(db, message, user)
    db.expire_all()
    loaded_conv = _conversation(db, conversation.id, user.id)
    ids = [m.user_id for m in loaded_conv.members]
    await _broadcast_message("message.updated", deleted, ids)
    await _broadcast_conversation(loaded_conv, ids)
    return {"ok": True}


@router.delete("/conversations/{conversation_id}/messages")
async def clear_messages(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = _conversation(db, conversation_id, user.id)
    for message in conversation.messages:
        if message.sender_id == user.id:
            message.is_deleted = True
            message.content = ""
    db.commit()
    db.expire_all()
    loaded_conv = _conversation(db, conversation.id, user.id)
    await _broadcast_conversation(loaded_conv, [m.user_id for m in loaded_conv.members])
    return {"ok": True}


@router.post("/messages/{message_id}/delivered", response_model=MessageOut)
async def mark_delivered(message_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    message = message_service.load_message(db, message_id)
    if not message or (message.expires_at and message.expires_at <= utcnow()):
        raise HTTPException(status_code=404, detail="Message not found")
    conversation = _conversation(db, message.conversation_id, user.id)
    if message.sender_id == user.id or message.is_deleted:
        return message_out(message, user.id)
    receipt = next((r for r in message.receipts if r.user_id == user.id), None)
    now = utcnow()
    if receipt is None:
        db.add(
            MessageReceipt(
                id=str(uuid.uuid4()),
                message_id=message.id,
                user_id=user.id,
                status="delivered",
                delivered_at=now,
            )
        )
    elif STATUS_CAN_ADVANCE(receipt.status, "delivered"):
        receipt.status = "delivered"
        receipt.delivered_at = receipt.delivered_at or now
    db.commit()
    db.expire_all()
    loaded = message_service.load_message(db, message.id)
    assert loaded
    await _broadcast_message("message.status", loaded, [m.user_id for m in conversation.members])
    return message_out(loaded, user.id)


@router.post("/messages/{message_id}/read", response_model=MessageOut)
async def mark_read(message_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    message = message_service.load_message(db, message_id)
    if not message or (message.expires_at and message.expires_at <= utcnow()):
        raise HTTPException(status_code=404, detail="Message not found")
    conversation = _conversation(db, message.conversation_id, user.id)
    prefs = user.preferences
    if prefs and not prefs.read_receipts_enabled:
        return message_out(message, user.id)
    updated = conversation_service.mark_read(db, conversation, user.id, target_message_id=message.id)
    db.commit()
    db.expire_all()
    loaded = message_service.load_message(db, message.id)
    assert loaded
    if updated:
        await _broadcast_message("message.status", loaded, [m.user_id for m in conversation.members])
        loaded_conv = _conversation(db, conversation.id, user.id)
        await _broadcast_conversation(loaded_conv, [user.id])
    return message_out(loaded, user.id)


@router.post("/messages/{message_id}/reactions", response_model=MessageOut)
async def add_reaction(
    message_id: str,
    body: ReactionIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    message = message_service.load_message(db, message_id)
    if not message or message.is_deleted or (message.expires_at and message.expires_at <= utcnow()):
        raise HTTPException(status_code=404, detail="Message not found")
    conversation = _conversation(db, message.conversation_id, user.id)
    loaded = message_service.toggle_reaction(db, message, user, body.emoji)
    await _broadcast_message("message.updated", loaded, [m.user_id for m in conversation.members])
    return message_out(loaded, user.id)


@router.delete("/messages/{message_id}/reactions", response_model=MessageOut)
async def delete_reaction(
    message_id: str,
    emoji: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    message = message_service.load_message(db, message_id)
    if not message or message.is_deleted or (message.expires_at and message.expires_at <= utcnow()):
        raise HTTPException(status_code=404, detail="Message not found")
    conversation = _conversation(db, message.conversation_id, user.id)
    loaded = message_service.remove_reaction(db, message, user, emoji)
    await _broadcast_message("message.updated", loaded, [m.user_id for m in conversation.members])
    return message_out(loaded, user.id)
