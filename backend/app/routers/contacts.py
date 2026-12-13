import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import get_current_user
from app.database import get_db
from app.models import Contact, User
from app.schemas import ContactCreate, UserOut
from app.serializers import user_out

router = APIRouter(prefix="/contacts", tags=["contacts"])


@router.get("", response_model=list[UserOut])
def list_contacts(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[UserOut]:
    rows = (
        db.query(Contact)
        .options(joinedload(Contact.contact_user))
        .filter(Contact.owner_user_id == user.id)
        .all()
    )
    return [user_out(row.contact_user, include_private=False) for row in rows]


@router.post("", response_model=UserOut)
def add_contact(body: ContactCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    found: User | None = None
    if body.user_id:
        found = db.get(User, body.user_id)
    elif body.username:
        identity = body.username.strip().lstrip("@")
        found = (
            db.query(User)
            .filter((User.username == identity.lower()) | (User.phone == identity))
            .first()
        )
    if not found:
        raise HTTPException(status_code=404, detail="No registered user matches that username")
    if found.id == user.id:
        raise HTTPException(status_code=400, detail="You cannot add yourself as a contact")
    existing = (
        db.query(Contact)
        .filter(Contact.owner_user_id == user.id, Contact.contact_user_id == found.id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Contact already exists")
    db.add(Contact(id=str(uuid.uuid4()), owner_user_id=user.id, contact_user_id=found.id))
    db.commit()
    return user_out(found, include_private=False)


@router.delete("/{contact_id}")
def remove_contact(contact_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = (
        db.query(Contact)
        .filter(Contact.owner_user_id == user.id)
        .filter((Contact.id == contact_id) | (Contact.contact_user_id == contact_id))
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Contact not found")
    db.delete(row)
    db.commit()
    return {"ok": True}
