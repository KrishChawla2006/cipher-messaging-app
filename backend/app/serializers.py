from collections import defaultdict
from datetime import datetime

from app.core.time import iso, utcnow
from app.models import Conversation, ConversationMember, Message, User
from app.schemas import (
    AttachmentOut,
    ConversationMemberOut,
    ConversationOut,
    MessageOut,
    MessageReactionOut,
    PreferenceOut,
    UserOut,
)

DELETED_PLACEHOLDER = "This message was deleted"
STATUS_RANK = {"sent": 0, "delivered": 1, "read": 2}


def user_out(user: User, include_private: bool = False) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.display_name,
        username=user.username,
        phone=(user.phone or "") if include_private else "",
        color=user.color,
        online=user.is_online,
        bio=user.bio,
        avatar_url=user.avatar_url,
        email=user.email if include_private else None,
        last_seen=iso(user.last_seen),
    )


def preference_out(user: User) -> PreferenceOut:
    prefs = user.preferences
    if not prefs:
        return PreferenceOut(theme="light", notifications_enabled=True, read_receipts_enabled=True)
    return PreferenceOut(
        theme=prefs.theme,
        notifications_enabled=prefs.notifications_enabled,
        read_receipts_enabled=prefs.read_receipts_enabled,
    )


def _visible(message: Message, now: datetime | None = None) -> bool:
    now = now or utcnow()
    if message.expires_at and message.expires_at <= now:
        return False
    return True


def message_status(message: Message, viewer_id: str) -> str:
    if message.sender_id == viewer_id:
        ranks = [STATUS_RANK.get(r.status, 0) for r in message.receipts]
        if not ranks:
            return "sent"
        lowest = min(ranks)
        return next(k for k, v in STATUS_RANK.items() if v == lowest)
    receipt = next((r for r in message.receipts if r.user_id == viewer_id), None)
    return receipt.status if receipt else "sent"


def message_out(message: Message, viewer_id: str) -> MessageOut:
    grouped: dict[str, list[str]] = defaultdict(list)
    for reaction in message.reactions:
        grouped[reaction.emoji].append(reaction.user_id)
    attachment = None
    if message.attachment_name and not message.is_deleted:
        attachment = AttachmentOut(
            id=message.id,
            name=message.attachment_name,
            type=message.attachment_mime_type or "application/octet-stream",
            size=message.attachment_size or 0,
            url=message.attachment_url,
        )
    content = DELETED_PLACEHOLDER if message.is_deleted else message.content
    if message.is_deleted:
        serialized_type = "system"
    elif attachment or message.message_type in {"image", "file", "attachment"}:
        serialized_type = "attachment"
    else:
        serialized_type = message.message_type
    return MessageOut(
        id=message.id,
        conversation_id=message.conversation_id,
        sender_id=message.sender_id,
        content=content,
        message_type=serialized_type,
        created_at=iso(message.created_at) or "",
        status=message_status(message, viewer_id),
        reply_to=message.reply_to_message_id,
        reactions=[MessageReactionOut(emoji=emoji, user_ids=ids) for emoji, ids in grouped.items()],
        attachment=attachment,
        expires_at=iso(message.expires_at),
        is_deleted=message.is_deleted,
    )


def _membership(conversation: Conversation, user_id: str) -> ConversationMember | None:
    return next((m for m in conversation.members if m.user_id == user_id), None)


def unread_count(conversation: Conversation, user_id: str, now: datetime | None = None) -> int:
    now = now or utcnow()
    count = 0
    for message in conversation.messages:
        if message.sender_id == user_id or message.is_deleted:
            continue
        if not _visible(message, now):
            continue
        receipt = next((r for r in message.receipts if r.user_id == user_id), None)
        if receipt is None or receipt.status != "read":
            count += 1
    return count


def latest_visible_message(conversation: Conversation, now: datetime | None = None) -> Message | None:
    now = now or utcnow()
    visible = [m for m in conversation.messages if _visible(m, now)]
    if not visible:
        return None
    return max(visible, key=lambda m: m.created_at)


def conversation_out(conversation: Conversation, user_id: str) -> ConversationOut:
    member = _membership(conversation, user_id)
    name = conversation.name or ""
    color = conversation.color
    avatar_url = conversation.avatar_url
    if conversation.type == "direct":
        other = next((m.user for m in conversation.members if m.user_id != user_id), None)
        if other:
            name = other.display_name
            color = other.color
            avatar_url = other.avatar_url or avatar_url
    last = latest_visible_message(conversation)
    preview = ""
    if last:
        if last.is_deleted:
            preview = DELETED_PLACEHOLDER
        elif last.attachment_name and not last.content:
            preview = f"Attachment: {last.attachment_name}"
        else:
            preview = last.content
        if last.sender_id == user_id and preview and not preview.startswith("You:"):
            preview = f"You: {preview}"
    return ConversationOut(
        id=conversation.id,
        type=conversation.type,
        name=name,
        avatar_url=avatar_url,
        members=[
            ConversationMemberOut(
                user_id=m.user_id,
                role="Admin" if m.role.lower() == "admin" else "Member",
            )
            for m in conversation.members
        ],
        participants=[user_out(m.user, include_private=False) for m in conversation.members if m.user],
        last_message=preview,
        unread_count=unread_count(conversation, user_id),
        updated_at=iso(conversation.updated_at) or "",
        muted=member.is_muted if member else False,
        archived=member.is_archived if member else False,
        color=color,
    )
