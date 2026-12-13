from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class UserOut(CamelModel):
    id: str
    name: str
    username: str
    phone: str = ""
    color: str
    online: bool
    bio: str
    avatar_url: str | None = None
    email: str | None = None
    last_seen: str | None = None


class RegisterIn(CamelModel):
    name: str = Field(min_length=2, max_length=80)
    username: str = Field(min_length=3, max_length=32)
    phone: str | None = None
    email: str | None = None
    password: str = Field(min_length=8, max_length=72)
    color: str | None = None


class LoginIn(CamelModel):
    username: str
    password: str = Field(min_length=6, max_length=72)


class VerifyIn(CamelModel):
    code: str = Field(min_length=4, max_length=8)


class RefreshIn(CamelModel):
    refresh_token: str


class TokenOut(CamelModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class ProfileUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    username: str | None = Field(default=None, min_length=3, max_length=32)
    bio: str | None = Field(default=None, max_length=280)
    color: str | None = None
    phone: str | None = None
    email: str | None = None
    avatar_url: str | None = None


class PreferenceUpdate(CamelModel):
    theme: str | None = None
    notifications_enabled: bool | None = None
    read_receipts_enabled: bool | None = None


class PreferenceOut(CamelModel):
    theme: str
    notifications_enabled: bool
    read_receipts_enabled: bool


class ContactCreate(CamelModel):
    name: str | None = None
    username: str | None = Field(default=None, min_length=3)
    user_id: str | None = None

    @model_validator(mode="after")
    def require_identifier(self) -> "ContactCreate":
        if not self.username and not self.user_id:
            raise ValueError("Either username or userId is required")
        return self


class ConversationMemberOut(CamelModel):
    user_id: str
    role: str


class AttachmentOut(CamelModel):
    id: str
    name: str
    type: str
    size: int
    url: str | None = None


class MessageReactionOut(CamelModel):
    emoji: str
    user_ids: list[str]


class MessageOut(CamelModel):
    id: str
    conversation_id: str
    sender_id: str
    content: str
    message_type: str
    created_at: str
    status: str
    reply_to: str | None = None
    reactions: list[MessageReactionOut] = []
    attachment: AttachmentOut | None = None
    expires_at: str | None = None
    is_deleted: bool = False


class MessageCreate(CamelModel):
    id: str | None = None
    content: str = ""
    message_type: str = "text"
    reply_to: str | None = None
    attachment: AttachmentOut | None = None
    expires_in_seconds: int | None = Field(default=None, ge=30, le=60 * 60 * 24 * 7)


class ConversationOut(CamelModel):
    id: str
    type: str
    name: str
    avatar_url: str | None = None
    members: list[ConversationMemberOut]
    participants: list[UserOut] = []
    last_message: str
    unread_count: int
    updated_at: str
    muted: bool
    archived: bool
    color: str


class GroupCreate(CamelModel):
    name: str = Field(min_length=1, max_length=60)
    member_ids: list[str] = []
    color: str = "blue"


class GroupUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    member_ids: list[str] | None = None
    color: str | None = None


class GroupMemberIn(CamelModel):
    user_id: str


class ConversationPatch(CamelModel):
    muted: bool | None = None
    archived: bool | None = None
    unread_count: int | None = None


class DirectCreate(CamelModel):
    user_id: str


class ReactionIn(CamelModel):
    emoji: str = Field(default="❤️", min_length=1, max_length=16)
