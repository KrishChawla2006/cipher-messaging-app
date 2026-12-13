import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database import get_db
from app.models import User, UserPreference
from app.schemas import PreferenceOut, PreferenceUpdate, ProfileUpdate, UserOut
from app.serializers import preference_out, user_out
from app.services.auth_service import USERNAME_RE

router = APIRouter(tags=["users"])


@router.get("/users/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user)) -> UserOut:
    return user_out(user, include_private=True)


@router.patch("/users/me", response_model=UserOut)
def update_me(body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    if body.name is not None:
        user.display_name = body.name.strip()
    if body.username is not None:
        username = body.username.strip().lstrip("@").lower()
        if not USERNAME_RE.match(username):
            raise HTTPException(status_code=400, detail="Invalid username")
        taken = db.query(User).filter(User.username == username, User.id != user.id).first()
        if taken:
            raise HTTPException(status_code=409, detail="Username already taken")
        user.username = username
    if body.bio is not None:
        user.bio = body.bio
    if body.color is not None:
        user.color = body.color
    if body.phone is not None:
        phone_val = body.phone.strip() or None
        if phone_val and db.query(User).filter(User.phone == phone_val, User.id != user.id).first():
            raise HTTPException(status_code=409, detail="Phone number already in use")
        user.phone = phone_val
    if body.email is not None:
        email_val = body.email.strip().lower() or None
        if email_val and db.query(User).filter(User.email == email_val, User.id != user.id).first():
            raise HTTPException(status_code=409, detail="Email already in use")
        user.email = email_val
    if body.avatar_url is not None:
        user.avatar_url = body.avatar_url
    db.commit()
    db.refresh(user)
    return user_out(user, include_private=True)


@router.get("/users/me/preferences", response_model=PreferenceOut)
def get_preferences(user: User = Depends(get_current_user)) -> PreferenceOut:
    return preference_out(user)


@router.patch("/users/me/preferences", response_model=PreferenceOut)
def update_preferences(
    body: PreferenceUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PreferenceOut:
    prefs = user.preferences
    if not prefs:
        prefs = UserPreference(
            id=str(uuid.uuid4()),
            user_id=user.id,
            theme="light",
            notifications_enabled=True,
            read_receipts_enabled=True,
        )
        db.add(prefs)
        db.flush()
    if body.theme is not None:
        if body.theme not in {"light", "dark", "system"}:
            raise HTTPException(status_code=400, detail="Invalid theme")
        prefs.theme = body.theme
    if body.notifications_enabled is not None:
        prefs.notifications_enabled = body.notifications_enabled
    if body.read_receipts_enabled is not None:
        prefs.read_receipts_enabled = body.read_receipts_enabled
    db.commit()
    db.refresh(user)
    return preference_out(user)


@router.get("/users/search", response_model=list[UserOut])
def search_users(
    q: str = Query(min_length=1),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UserOut]:
    cleaned = q.strip().lstrip("@")
    if not cleaned:
        return []
    term = f"%{cleaned}%"
    rows = (
        db.query(User)
        .filter(
            User.id != user.id,
            or_(User.username.ilike(term), User.display_name.ilike(term)),
        )
        .limit(20)
        .all()
    )
    return [user_out(row, include_private=False) for row in rows]


@router.get("/users/{user_id}", response_model=UserOut)
def get_user(user_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    found = db.get(User, user_id)
    if not found:
        raise HTTPException(status_code=404, detail="User not found")
    return user_out(found, include_private=(found.id == user.id))
