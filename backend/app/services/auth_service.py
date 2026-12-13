import hashlib
import re
import uuid
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.core.time import utcnow
from app.models import RefreshToken, User, UserPreference
from app.schemas import TokenOut
from app.serializers import user_out

USERNAME_RE = re.compile(r"^[a-zA-Z0-9._]{3,32}$")


def issue_tokens(db: Session, user: User) -> TokenOut:
    access = create_access_token(user.id)
    refresh = create_refresh_token(user.id)
    db.add(
        RefreshToken(
            id=str(uuid.uuid4()),
            user_id=user.id,
            token_hash=hashlib.sha256(refresh.encode()).hexdigest(),
            expires_at=utcnow() + timedelta(days=settings.refresh_token_days),
        )
    )
    db.commit()
    return TokenOut(access_token=access, refresh_token=refresh, user=user_out(user, include_private=True))


def create_user(
    db: Session,
    *,
    username: str,
    password: str,
    display_name: str,
    phone: str | None = None,
    email: str | None = None,
    color: str = "blue",
) -> User:
    username = username.strip().lstrip("@").lower()
    if not USERNAME_RE.match(username):
        raise HTTPException(status_code=400, detail="Username may use letters, numbers, dots, and underscores.")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=409, detail="Username already taken")
    phone_value = phone.strip() if phone else None
    if phone_value == "":
        phone_value = None
    if phone_value and db.query(User).filter(User.phone == phone_value).first():
        raise HTTPException(status_code=409, detail="Phone number already in use")
    email_value = email.strip().lower() if email else None
    if email_value == "":
        email_value = None
    if email_value and db.query(User).filter(User.email == email_value).first():
        raise HTTPException(status_code=409, detail="Email already in use")
    user = User(
        id=str(uuid.uuid4()),
        username=username,
        email=email_value,
        phone=phone_value,
        password_hash=hash_password(password),
        display_name=display_name.strip(),
        bio="",
        color=color or "blue",
        is_verified=False,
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
    db.commit()
    db.refresh(user)
    return user


def authenticate(db: Session, username: str, password: str) -> User:
    identity = username.strip().lstrip("@").lower()
    user = (
        db.query(User)
        .filter((User.username == identity) | (User.phone == username.strip()) | (User.email == identity))
        .first()
    )
    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    return user


def rotate_refresh(db: Session, token: str) -> User:
    try:
        user_id = decode_token(token, "refresh")
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    digest = hashlib.sha256(token.encode()).hexdigest()
    stored = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == digest, RefreshToken.revoked.is_(False))
        .first()
    )
    if not stored or stored.expires_at < utcnow():
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    stored.revoked = True
    db.commit()
    return user


def revoke_user_refresh_tokens(db: Session, user_id: str) -> None:
    db.query(RefreshToken).filter(RefreshToken.user_id == user_id).update({"revoked": True})
    db.commit()
