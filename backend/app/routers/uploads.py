import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.database import get_db
from app.models import Message, Upload, User
from app.schemas import AttachmentOut
from app.services import conversation_service

router = APIRouter(tags=["uploads"])

ALLOWED_MIME = {
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "application/pdf",
    "text/plain",
    "application/zip",
}


@router.post("/uploads", response_model=AttachmentOut)
async def upload_file(
    file: UploadFile = File(...),
    conversation_id: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if conversation_id:
        conversation_service.require_member(
            conversation_service.load_conversation(db, conversation_id), user.id
        )
    data = await file.read()
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="File cannot be empty")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="File is too large (max 5MB)")
    mime = file.content_type or "application/octet-stream"
    if mime not in ALLOWED_MIME:
        raise HTTPException(status_code=400, detail="File type is not allowed")
    upload_id = str(uuid.uuid4())
    safe_name = Path(file.filename or "file").name[:255] or "file"
    suffix = Path(safe_name).suffix[:12]
    stored = f"{upload_id}{suffix}"
    directory = settings.uploads_path
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / stored
    path.write_bytes(data)
    db.add(
        Upload(
            id=upload_id,
            owner_id=user.id,
            conversation_id=conversation_id,
            stored_name=stored,
            original_name=safe_name,
            mime_type=mime,
            size=len(data),
        )
    )
    db.commit()
    return AttachmentOut(
        id=upload_id,
        name=safe_name,
        type=mime,
        size=len(data),
        url=f"/api/v1/uploads/{upload_id}",
    )


@router.get("/uploads/{upload_id}")
def get_upload(upload_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    upload = db.get(Upload, upload_id)
    if not upload:
        raise HTTPException(status_code=404, detail="File not found")
    allowed = upload.owner_id == user.id
    if upload.conversation_id:
        conversation = conversation_service.load_conversation(db, upload.conversation_id)
        if conversation and any(m.user_id == user.id for m in conversation.members):
            allowed = True
    used = db.query(Message).filter(Message.attachment_url.contains(upload_id)).first()
    if used:
        conversation = conversation_service.load_conversation(db, used.conversation_id)
        if conversation and any(m.user_id == user.id for m in conversation.members):
            allowed = True
    if not allowed:
        raise HTTPException(status_code=403, detail="Not authorized to access this file")
    path = settings.uploads_path / upload.stored_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="File missing")
    return FileResponse(path, media_type=upload.mime_type, filename=upload.original_name)
