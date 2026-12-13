"""Development-only idempotent seed script for Cipher.

Run manually from the backend directory:
    python -m app.seed
"""

from datetime import timedelta
import uuid

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.core.time import utcnow
from app.database import SessionLocal
from app.models import (
    Contact,
    Conversation,
    ConversationMember,
    Message,
    MessageReaction,
    MessageReceipt,
    User,
    UserPreference,
)
from app.services.conversation_service import direct_key

DEMO_PASSWORD = "cipher123"

DEMO_USERS = [
    ("jamie.parker", "Jamie Parker", "+1 415 555 0128", "blue", "Making room for good conversations."),
    ("alex.morgan", "Alex Morgan", "+1 415 555 0100", "peach", "Designing a little, dreaming a lot."),
    ("sarah.wilson", "Sarah Wilson", "+1 415 555 0101", "purple", "One day at a time."),
    ("rahul.sharma", "Rahul Sharma", "+1 415 555 0102", "mint", "Always curious."),
]


def _get_or_create_user(
    db: Session,
    *,
    username: str,
    display_name: str,
    phone: str,
    color: str,
    bio: str,
    password_hash: str,
) -> tuple[User, bool]:
    existing = db.query(User).filter(User.username == username).first()
    if existing:
        return existing, False
    user = User(
        id=str(uuid.uuid4()),
        username=username,
        phone=phone,
        password_hash=password_hash,
        display_name=display_name,
        bio=bio,
        color=color,
        is_online=False,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    db.add(
        UserPreference(
            id=str(uuid.uuid4()),
            user_id=user.id,
            theme="light",
            notifications_enabled=True,
            read_receipts_enabled=True,
        )
    )
    return user, True


def _ensure_contact(db: Session, owner_id: str, contact_id: str) -> None:
    exists = (
        db.query(Contact)
        .filter(Contact.owner_user_id == owner_id, Contact.contact_user_id == contact_id)
        .first()
    )
    if not exists:
        db.add(Contact(id=str(uuid.uuid4()), owner_user_id=owner_id, contact_user_id=contact_id))


def seed_demo_data(db: Session) -> dict[str, int]:
    if settings.is_production:
        raise RuntimeError("Demo seeding is disabled in production.")

    password_hash = hash_password(DEMO_PASSWORD)
    users_by_username: dict[str, User] = {}
    created_users = 0

    for username, display_name, phone, color, bio in DEMO_USERS:
        user, created = _get_or_create_user(
            db,
            username=username,
            display_name=display_name,
            phone=phone,
            color=color,
            bio=bio,
            password_hash=password_hash,
        )
        users_by_username[username] = user
        if created:
            created_users += 1

    jamie = users_by_username["jamie.parker"]
    alex = users_by_username["alex.morgan"]
    sarah = users_by_username["sarah.wilson"]
    rahul = users_by_username["rahul.sharma"]

    for other in (alex, sarah, rahul):
        _ensure_contact(db, jamie.id, other.id)
        _ensure_contact(db, other.id, jamie.id)

    created_conversations = 0
    now = utcnow()

    # Direct conversation between Jamie and Alex
    key = direct_key(jamie.id, alex.id)
    direct = db.query(Conversation).filter(Conversation.direct_conversation_key == key).first()
    if not direct:
        direct = Conversation(
            id=str(uuid.uuid4()),
            type="direct",
            name=None,
            color=alex.color,
            created_by=jamie.id,
            direct_conversation_key=key,
            created_at=now - timedelta(minutes=30),
            updated_at=now - timedelta(minutes=2),
        )
        db.add(direct)
        db.flush()
        db.add(ConversationMember(id=str(uuid.uuid4()), conversation_id=direct.id, user_id=jamie.id, role="member"))
        db.add(ConversationMember(id=str(uuid.uuid4()), conversation_id=direct.id, user_id=alex.id, role="member"))

        sample_msgs = [
            (alex.id, "Hey Jamie! How's your morning going?", -20, "read"),
            (jamie.id, "Hey Alex! Pretty good, just wrapping up some work.", -15, "read"),
            (alex.id, "I finally tried that coffee place you recommended!", -10, "read"),
            (jamie.id, "Their oat milk latte is incredible. Let's catch up soon!", -5, "delivered"),
        ]
        for idx, (sender_id, text, offset_min, receipt_status) in enumerate(sample_msgs):
            recipient_id = alex.id if sender_id == jamie.id else jamie.id
            msg_time = now + timedelta(minutes=offset_min)
            msg = Message(
                id=str(uuid.uuid4()),
                conversation_id=direct.id,
                sender_id=sender_id,
                content=text,
                message_type="text",
                created_at=msg_time,
                updated_at=msg_time,
            )
            db.add(msg)
            db.flush()
            db.add(
                MessageReceipt(
                    id=str(uuid.uuid4()),
                    message_id=msg.id,
                    user_id=recipient_id,
                    status=receipt_status,
                    delivered_at=msg_time,
                    read_at=msg_time if receipt_status == "read" else None,
                )
            )
            if idx == 2:
                db.add(MessageReaction(id=str(uuid.uuid4()), message_id=msg.id, user_id=jamie.id, emoji="❤️"))
        created_conversations += 1

    # Sample group conversation
    group = (
        db.query(Conversation)
        .filter(Conversation.type == "group", Conversation.name == "Project Team", Conversation.created_by == jamie.id)
        .first()
    )
    if not group:
        group = Conversation(
            id=str(uuid.uuid4()),
            type="group",
            name="Project Team",
            color="blue",
            created_by=jamie.id,
            created_at=now - timedelta(hours=2),
            updated_at=now - timedelta(minutes=12),
        )
        db.add(group)
        db.flush()
        for member, role in [(jamie, "admin"), (alex, "member"), (sarah, "member"), (rahul, "member")]:
            db.add(ConversationMember(id=str(uuid.uuid4()), conversation_id=group.id, user_id=member.id, role=role))
        msg_time = now - timedelta(minutes=12)
        msg = Message(
            id=str(uuid.uuid4()),
            conversation_id=group.id,
            sender_id=sarah.id,
            content="Welcome to the Cipher project space!",
            message_type="text",
            created_at=msg_time,
            updated_at=msg_time,
        )
        db.add(msg)
        db.flush()
        for member in (jamie, alex, rahul):
            db.add(
                MessageReceipt(
                    id=str(uuid.uuid4()),
                    message_id=msg.id,
                    user_id=member.id,
                    status="delivered",
                    delivered_at=msg_time,
                )
            )
        created_conversations += 1

    db.commit()
    return {"created_users": created_users, "created_conversations": created_conversations}


def main() -> None:
    db = SessionLocal()
    try:
        result = seed_demo_data(db)
        print(f"Seed complete: {result}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
