from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database import get_db
from app.models import User
from app.schemas import ConversationOut, ConversationPatch, DirectCreate, GroupCreate, GroupMemberIn, GroupUpdate
from app.serializers import conversation_out, message_out
from app.services import conversation_service
from app.services.websocket_manager import manager

router = APIRouter(tags=["conversations"])


async def _broadcast_conversation(conversation, member_ids: list[str], event: str = "conversation.updated") -> None:
    for member_id in set(member_ids):
        await manager.send_user(
            member_id,
            manager.envelope(
                event,
                conversation_out(conversation, member_id).model_dump(by_alias=True),
                conversation.id,
            ),
        )


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [conversation_out(item, user.id) for item in conversation_service.list_user_conversations(db, user.id)]


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user.id
    )
    return conversation_out(conversation, user.id)


@router.post("/conversations/direct", response_model=ConversationOut)
async def create_direct(body: DirectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation, created = conversation_service.get_or_create_direct(db, user, body.user_id)
    event = "conversation.created" if created else "conversation.updated"
    await _broadcast_conversation(conversation, [m.user_id for m in conversation.members], event=event)
    return conversation_out(conversation, user.id)


@router.post("/conversations/groups", response_model=ConversationOut)
@router.post("/groups", response_model=ConversationOut)
async def create_group(body: GroupCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = conversation_service.create_group(db, user, body.name, body.member_ids, body.color)
    await _broadcast_conversation(conversation, [m.user_id for m in conversation.members], event="conversation.created")
    return conversation_out(conversation, user.id)


@router.patch("/conversations/groups/{group_id}", response_model=ConversationOut)
@router.patch("/groups/{group_id}", response_model=ConversationOut)
async def update_group(
    group_id: str,
    body: GroupUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = conversation_service.require_member(conversation_service.load_conversation(db, group_id), user.id)
    if conversation.type != "group":
        raise HTTPException(status_code=404, detail="Group not found")
    conversation_service.require_admin(conversation, user.id)
    if body.name is not None:
        conversation.name = body.name.strip()
    if body.color is not None:
        conversation.color = body.color
    removed_ids: list[str] = []
    if body.member_ids is not None:
        wanted = set(body.member_ids) | {user.id}
        current = {m.user_id for m in conversation.members}
        for member_id in wanted - current:
            if not db.get(User, member_id):
                raise HTTPException(status_code=404, detail="Unknown member")
            conversation_service.add_member(db, conversation.id, member_id, "member")
        for member in list(conversation.members):
            if member.user_id not in wanted and member.user_id != conversation.created_by:
                removed_ids.append(member.user_id)
                db.delete(member)
    conversation_service.bump_conversation(conversation)
    db.commit()
    db.expire_all()
    loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
    await _broadcast_conversation(loaded, [m.user_id for m in loaded.members] + removed_ids)
    return conversation_out(loaded, user.id)


@router.post("/groups/{group_id}/members", response_model=ConversationOut)
async def add_group_member(
    group_id: str,
    body: GroupMemberIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = conversation_service.require_member(conversation_service.load_conversation(db, group_id), user.id)
    if conversation.type != "group":
        raise HTTPException(status_code=404, detail="Group not found")
    conversation_service.require_admin(conversation, user.id)
    if not db.get(User, body.user_id):
        raise HTTPException(status_code=404, detail="User not found")
    conversation_service.add_member(db, conversation.id, body.user_id, "member")
    conversation_service.bump_conversation(conversation)
    db.commit()
    db.expire_all()
    loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
    await _broadcast_conversation(loaded, [m.user_id for m in loaded.members])
    return conversation_out(loaded, user.id)


@router.delete("/groups/{group_id}/members/{user_id}", response_model=ConversationOut)
async def remove_group_member(
    group_id: str,
    user_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = conversation_service.require_member(conversation_service.load_conversation(db, group_id), user.id)
    if conversation.type != "group":
        raise HTTPException(status_code=404, detail="Group not found")
    conversation_service.require_admin(conversation, user.id)
    if user_id == conversation.created_by:
        raise HTTPException(status_code=400, detail="Cannot remove the group creator")
    member = conversation_service.membership(db, conversation.id, user_id)
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    db.delete(member)
    conversation_service.bump_conversation(conversation)
    db.commit()
    db.expire_all()
    loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
    await _broadcast_conversation(loaded, [m.user_id for m in loaded.members] + [user_id])
    return conversation_out(loaded, user.id)


@router.patch("/conversations/{conversation_id}", response_model=ConversationOut)
async def patch_conversation(
    conversation_id: str,
    body: ConversationPatch,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conversation = conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user.id
    )
    member = conversation_service.membership(db, conversation.id, user.id)
    assert member
    if body.muted is not None:
        member.is_muted = body.muted
    if body.archived is not None:
        member.is_archived = body.archived
    db.commit()
    db.expire_all()
    loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
    await _broadcast_conversation(loaded, [user.id])
    return conversation_out(loaded, user.id)


@router.post("/conversations/{conversation_id}/mute", response_model=ConversationOut)
async def mute_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user.id
    )
    member = conversation_service.membership(db, conversation.id, user.id)
    assert member
    member.is_muted = not member.is_muted
    db.commit()
    db.expire_all()
    loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
    await _broadcast_conversation(loaded, [user.id])
    return conversation_out(loaded, user.id)


@router.post("/conversations/{conversation_id}/archive", response_model=ConversationOut)
async def archive_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user.id
    )
    member = conversation_service.membership(db, conversation.id, user.id)
    assert member
    member.is_archived = not member.is_archived
    db.commit()
    db.expire_all()
    loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
    await _broadcast_conversation(loaded, [user.id])
    return conversation_out(loaded, user.id)


@router.post("/conversations/{conversation_id}/read", response_model=ConversationOut)
async def read_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user.id
    )
    prefs = user.preferences
    if prefs and not prefs.read_receipts_enabled:
        loaded = conversation
    else:
        updated = conversation_service.mark_read(db, conversation, user.id)
        updated_ids = {m.id for m in updated}
        db.commit()
        db.expire_all()
        loaded = conversation_service.require_member(conversation_service.load_conversation(db, conversation.id), user.id)
        for message in loaded.messages:
            if message.id not in updated_ids:
                continue
            for member in loaded.members:
                await manager.send_user(
                    member.user_id,
                    manager.envelope(
                        "message.status",
                        message_out(message, member.user_id).model_dump(by_alias=True),
                        loaded.id,
                    ),
                )
        if updated_ids:
            await _broadcast_conversation(loaded, [user.id])
    return conversation_out(loaded, user.id)


@router.delete("/conversations/{conversation_id}")
async def leave_conversation(conversation_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    conversation = conversation_service.require_member(
        conversation_service.load_conversation(db, conversation_id), user.id
    )
    member = conversation_service.membership(db, conversation.id, user.id)
    if member:
        was_admin = member.role.lower() == "admin"
        db.delete(member)
        db.flush()
        remaining = [m for m in conversation.members if m.user_id != user.id]
        if conversation.type == "group" and was_admin and remaining and not any(m.role.lower() == "admin" for m in remaining):
            remaining[0].role = "admin"
    db.commit()
    db.expire_all()
    loaded = conversation_service.load_conversation(db, conversation.id)
    if loaded and loaded.members:
        await _broadcast_conversation(loaded, [m.user_id for m in loaded.members])
    return {"ok": True}
