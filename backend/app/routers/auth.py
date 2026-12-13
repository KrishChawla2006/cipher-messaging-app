from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.database import get_db
from app.models import User
from app.schemas import LoginIn, RefreshIn, RegisterIn, TokenOut, UserOut, VerifyIn
from app.serializers import user_out
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenOut)
def register(body: RegisterIn, db: Session = Depends(get_db)) -> TokenOut:
    user = auth_service.create_user(
        db,
        username=body.username,
        password=body.password,
        display_name=body.name,
        phone=body.phone,
        email=body.email,
        color=body.color or "blue",
    )
    return auth_service.issue_tokens(db, user)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: Session = Depends(get_db)) -> TokenOut:
    user = auth_service.authenticate(db, body.username, body.password)
    return auth_service.issue_tokens(db, user)


@router.get("/me", response_model=UserOut)
def auth_me(user: User = Depends(get_current_user)) -> UserOut:
    return user_out(user, include_private=True)


@router.post("/verify")
def verify(body: VerifyIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not settings.is_development:
        raise HTTPException(status_code=403, detail="Mock OTP verification is disabled outside development.")
    if body.code != settings.demo_otp:
        raise HTTPException(status_code=400, detail="Use the demonstration code 123456. No SMS is sent.")
    user.is_verified = True
    db.commit()
    return {"ok": True, "mock": True, "detail": "Mock verification only. No SMS was sent."}


@router.post("/refresh", response_model=TokenOut)
def refresh(body: RefreshIn, db: Session = Depends(get_db)) -> TokenOut:
    user = auth_service.rotate_refresh(db, body.refresh_token)
    return auth_service.issue_tokens(db, user)


@router.post("/logout")
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    auth_service.revoke_user_refresh_tokens(db, user.id)
    return {"ok": True}
