from datetime import datetime, timezone
import uuid
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.time import utcnow
from app.models import Conversation, Message, MessageReaction, MessageReceipt, User
from app.schemas import MessageCreate
from app.serializers import _visible
from app.services.conversation_service import bump_conversation


def load_message(db: Session, message_id: str) -> Message | None:
    return (
        db.query(Message)
        .options(joinedload(Message.reactions), joinedload(Message.receipts), joinedload(Message.conversation))
        .filter(Message.id == message_id)
        .first()
    )


def _parse_iso(value: str) -> datetime:
    cleaned = value.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def list_messages(db: Session, conversation: Conversation, limit: int = 200, before: str | None = None) -> list[Message]:
    now = utcnow()
    rows = [m for m in conversation.messages if _visible(m, now)]
    rows.sort(key=lambda m: m.created_at)
    if before:
        try:
            cutoff = _parse_iso(before)
            rows = [m for m in rows if m.created_at < cutoff]
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid before cursor") from exc
    return rows[-limit:]


def create_message(db: Session, conversation: Conversation, user: User, body: MessageCreate) -> Message:
    content = (body.content or "").strip()
    if body.message_type not in {"text", "image", "file", "attachment", "system"}:
        raise HTTPException(status_code=400, detail="Unsupported message type")
    is_attachment = body.message_type in {"image", "file", "attachment"} or body.attachment is not None
    if not is_attachment and not content:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    if body.reply_to:
        replied = db.get(Message, body.reply_to)
        if not replied or replied.conversation_id != conversation.id:
            raise HTTPException(status_code=400, detail="Reply target must belong to this conversation")
    message_id = body.id or str(uuid.uuid4())
    if db.get(Message, message_id):
        existing = load_message(db, message_id)
        assert existing
        return existing
    expires_at = None
    if body.expires_in_seconds:
        expires_at = utcnow() + timedelta(seconds=body.expires_in_seconds)
    if body.message_type == "image" or (body.attachment and body.attachment.type.startswith("image/")):
        stored_type = "image"
    elif is_attachment:
        stored_type = "file"
    else:
        stored_type = body.message_type if body.message_type in {"text", "system"} else "text"
    now = utcnow()
    message = Message(
        id=message_id,
        conversation_id=conversation.id,
        sender_id=user.id,
        content=content or (body.attachment.name if body.attachment else ""),
        message_type=stored_type,
        attachment_url=body.attachment.url if body.attachment else None,
        attachment_name=body.attachment.name if body.attachment else None,
        attachment_mime_type=body.attachment.type if body.attachment else None,
        attachment_size=body.attachment.size if body.attachment else None,
        reply_to_message_id=body.reply_to,
        expires_at=expires_at,
        created_at=now,
        updated_at=now,
    )
    db.add(message)
    for member in conversation.members:
        if member.user_id == user.id:
            continue
        db.add(
            MessageReceipt(
                id=str(uuid.uuid4()),
                message_id=message.id,
                user_id=member.user_id,
                status="sent",
            )
        )
    bump_conversation(conversation)
    db.commit()
    db.expire_all()
    loaded = load_message(db, message.id)
    assert loaded
    return loaded


def soft_delete(db: Session, message: Message, user: User) -> Message:
    if message.sender_id != user.id:
        raise HTTPException(status_code=403, detail="Only the sender can delete this message")
    message.is_deleted = True
    message.content = ""
    message.updated_at = utcnow()
    db.commit()
    db.expire_all()
    loaded = load_message(db, message.id)
    assert loaded
    return loaded


def toggle_reaction(db: Session, message: Message, user: User, emoji: str) -> Message:
    existing = (
        db.query(MessageReaction)
        .filter(
            MessageReaction.message_id == message.id,
            MessageReaction.user_id == user.id,
            MessageReaction.emoji == emoji,
        )
        .first()
    )
    if existing:
        db.delete(existing)
    else:
        db.add(
            MessageReaction(
                id=str(uuid.uuid4()),
                message_id=message.id,
                user_id=user.id,
                emoji=emoji,
                created_at=utcnow(),
            )
        )
    db.commit()
    db.expire_all()
    loaded = load_message(db, message.id)
    assert loaded
    return loaded


def remove_reaction(db: Session, message: Message, user: User, emoji: str | None = None) -> Message:
    query = db.query(MessageReaction).filter(
        MessageReaction.message_id == message.id,
        MessageReaction.user_id == user.id,
    )
    if emoji:
        query = query.filter(MessageReaction.emoji == emoji)
    query.delete()
    db.commit()
    db.expire_all()
    loaded = load_message(db, message.id)
    assert loaded
    return loaded
