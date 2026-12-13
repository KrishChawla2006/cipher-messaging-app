import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.time import utcnow
from app.models import Conversation, ConversationMember, Message, MessageReceipt, User


def load_conversation(db: Session, conversation_id: str) -> Conversation | None:
    return (
        db.query(Conversation)
        .options(
            joinedload(Conversation.members).joinedload(ConversationMember.user),
            joinedload(Conversation.messages).joinedload(Message.receipts),
            joinedload(Conversation.messages).joinedload(Message.reactions),
        )
        .filter(Conversation.id == conversation_id)
        .first()
    )


def require_member(conversation: Conversation | None, user_id: str) -> Conversation:
    if not conversation or not any(m.user_id == user_id for m in conversation.members):
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conversation


def require_admin(conversation: Conversation, user_id: str) -> ConversationMember:
    member = next((m for m in conversation.members if m.user_id == user_id), None)
    if not member:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if member.role.lower() != "admin":
        raise HTTPException(status_code=403, detail="Admin permission required")
    return member


def membership(db: Session, conversation_id: str, user_id: str) -> ConversationMember | None:
    return (
        db.query(ConversationMember)
        .filter(ConversationMember.conversation_id == conversation_id, ConversationMember.user_id == user_id)
        .first()
    )


def direct_key(user_a: str, user_b: str) -> str:
    return ":".join(sorted([user_a, user_b]))


def add_member(db: Session, conversation_id: str, user_id: str, role: str = "member") -> ConversationMember:
    existing = membership(db, conversation_id, user_id)
    if existing:
        return existing
    row = ConversationMember(
        id=str(uuid.uuid4()),
        conversation_id=conversation_id,
        user_id=user_id,
        role=role,
        joined_at=utcnow(),
    )
    db.add(row)
    return row


def get_or_create_direct(db: Session, user: User, other_id: str) -> tuple[Conversation, bool]:
    other = db.get(User, other_id)
    if not other:
        raise HTTPException(status_code=404, detail="User not found")
    if other.id == user.id:
        raise HTTPException(status_code=400, detail="Cannot start a conversation with yourself")
    key = direct_key(user.id, other.id)
    existing = db.query(Conversation).filter(Conversation.direct_conversation_key == key).first()
    if existing:
        return require_member(load_conversation(db, existing.id), user.id), False
    conversation = Conversation(
        id=str(uuid.uuid4()),
        type="direct",
        name=None,
        color=other.color,
        created_by=user.id,
        direct_conversation_key=key,
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    db.add(conversation)
    db.flush()
    add_member(db, conversation.id, user.id, "member")
    add_member(db, conversation.id, other.id, "member")
    db.commit()
    loaded = require_member(load_conversation(db, conversation.id), user.id)
    return loaded, True


def create_group(db: Session, user: User, name: str, member_ids: list[str], color: str = "blue") -> Conversation:
    cleaned = [mid for mid in dict.fromkeys(member_ids) if mid != user.id]
    conversation = Conversation(
        id=str(uuid.uuid4()),
        type="group",
        name=name.strip(),
        color=color or "blue",
        created_by=user.id,
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    db.add(conversation)
    db.flush()
    add_member(db, conversation.id, user.id, "admin")
    for member_id in cleaned:
        if not db.get(User, member_id):
            raise HTTPException(status_code=404, detail="Unknown member")
        add_member(db, conversation.id, member_id, "member")
    db.commit()
    return require_member(load_conversation(db, conversation.id), user.id)


def list_user_conversations(db: Session, user_id: str) -> list[Conversation]:
    memberships = db.query(ConversationMember).filter(ConversationMember.user_id == user_id).all()
    items: list[Conversation] = []
    for row in memberships:
        conversation = load_conversation(db, row.conversation_id)
        if conversation:
            items.append(conversation)
    items.sort(key=lambda c: c.updated_at, reverse=True)
    return items


def bump_conversation(conversation: Conversation) -> None:
    conversation.updated_at = utcnow()


def mark_delivered(db: Session, conversation: Conversation, user_id: str) -> list[Message]:
    updated: list[Message] = []
    now = utcnow()
    for message in conversation.messages:
        if message.sender_id == user_id or message.is_deleted:
            continue
        if message.expires_at and message.expires_at <= now:
            continue
        receipt = next((r for r in message.receipts if r.user_id == user_id), None)
        if receipt is None:
            receipt = MessageReceipt(
                id=str(uuid.uuid4()),
                message_id=message.id,
                user_id=user_id,
                status="delivered",
                delivered_at=now,
            )
            db.add(receipt)
            message.receipts.append(receipt)
            updated.append(message)
        elif STATUS_CAN_ADVANCE(receipt.status, "delivered"):
            receipt.status = "delivered"
            receipt.delivered_at = receipt.delivered_at or now
            updated.append(message)
    return updated


def mark_read(
    db: Session,
    conversation: Conversation,
    user_id: str,
    target_message_id: str | None = None,
) -> list[Message]:
    updated: list[Message] = []
    now = utcnow()
    for message in conversation.messages:
        if target_message_id and message.id != target_message_id:
            continue
        if message.sender_id == user_id or message.is_deleted:
            continue
        if message.expires_at and message.expires_at <= now:
            continue
        receipt = next((r for r in message.receipts if r.user_id == user_id), None)
        if receipt is None:
            receipt = MessageReceipt(
                id=str(uuid.uuid4()),
                message_id=message.id,
                user_id=user_id,
                status="read",
                delivered_at=now,
                read_at=now,
            )
            db.add(receipt)
            message.receipts.append(receipt)
            updated.append(message)
        elif STATUS_CAN_ADVANCE(receipt.status, "read"):
            if receipt.status != "delivered":
                receipt.delivered_at = receipt.delivered_at or now
            receipt.status = "read"
            receipt.read_at = now
            updated.append(message)
    return updated


def STATUS_CAN_ADVANCE(current: str, target: str) -> bool:
    order = {"sent": 0, "delivered": 1, "read": 2}
    return order.get(target, 0) > order.get(current, 0)
