# Cipher

**Your conversations. Your privacy. Your space.**

Cipher is a Signal-inspired real-time messaging application built with a React 19 + TanStack Start frontend and a FastAPI + SQLAlchemy 2.x + SQLite + WebSocket backend.

> **Security Disclaimer:** **Cipher is a Signal-inspired messaging application. It does not implement the Signal Protocol or genuine end-to-end encryption.** Messages, attachments, and account records are persisted on the backend server in SQLite. Do not transmit sensitive real-world secrets.

---

## 1. Project Overview

Cipher provides direct messaging, group conversations, contact management, live typing indicators, online presence, delivery/read receipts, emoji reactions, message replies, file/image attachments, and optional application-level disappearing messages.

## 2. Features

- **Authentication & Profiles:** Registration, login, JWT access tokens, rotating refresh tokens stored as SHA-256 hashes, logout revocation, development-only mock OTP verification (`123456`), and profile/preference management.
- **Users & Contacts:** Username/display-name user search, adding/removing contacts (preserving historical messages), self-contact and duplicate prevention.
- **Conversations:** Deterministic 1:1 direct chats (duplicate-prevented), group chats with admin role permissions, member management, unread counters, mute, archive, and leave-group support.
- **Real-Time Messaging (WebSockets):** Multi-tab user connection management, live `message.new`, `message.status`, `message.updated`, `typing.start` / `typing.stop`, `presence.online` / `presence.offline`, `conversation.created` / `conversation.updated`, and automatic client reconnection.
- **Receipts & Reactions:** Per-recipient `sent`, `delivered`, and `read` tracking without regression; read-receipt preference support; persistent emoji reactions.
- **Bonus Features:**
  - Authorized local file & image attachments (`POST /api/v1/uploads`, `GET /api/v1/uploads/{id}` with member authorization, 5 MB limit, MIME allowlist).
  - Message replies with quoted previews.
  - Application-level disappearing messages (`expires_at`, hidden after expiry; logical expiration, not cryptographic deletion).
  - Light / Dark / System theme synced to user preferences.
  - Responsive layout for desktop, tablet, and mobile.

## 3. Technology Stack

- **Frontend (`screenshot-perfect-main/`):** React 19, TanStack Start, TanStack Router, TypeScript, Vite, Tailwind CSS v4, Radix UI, Zod, React Hook Form, Vitest.
- **Backend (`backend/`):** Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2.x, SQLite (with `PRAGMA foreign_keys=ON`), Alembic, python-jose (JWT), bcrypt, Pytest.

## 4. Architecture

```text
Cipher/
├── backend/
│   ├── alembic/                  # Alembic migration environment and versions
│   ├── alembic.ini
│   ├── app/
│   │   ├── core/                 # Config, JWT/bcrypt security, auth dependencies, UTC helpers
│   │   ├── models/               # SQLAlchemy 2.x ORM models
│   │   ├── routers/              # REST routers + /ws WebSocket endpoint
│   │   ├── services/             # Auth, conversation, message, WS manager services
│   │   ├── main.py               # FastAPI app, CORS, lifespan
│   │   ├── database.py           # Engine, SessionLocal, SQLite FK pragma
│   │   ├── schemas.py            # CamelCase-aliased Pydantic v2 schemas
│   │   ├── serializers.py        # ORM -> API response serializers
│   │   └── seed.py               # Idempotent development-only seed script
│   ├── data/                     # SQLite database & local uploads (gitignored)
│   ├── tests/                    # Pytest & unittest suites
│   ├── .env.example
│   └── requirements.txt
└── screenshot-perfect-main/
    ├── src/
    │   ├── components/cipher/    # Messenger, Contacts, Onboarding, Settings, Layout, GroupDialog
    │   ├── contexts/cipher.tsx   # Global session, hydration, WebSocket & typing state
    │   ├── services/cipher.ts    # Typed API client, token refresh, WebSocket client, mock fallback
    │   ├── routes/               # TanStack Router file-based routes
    │   ├── types/cipher.ts       # Shared TypeScript interfaces
    │   └── mocks/cipher.ts       # Demo fixtures & unit test fixtures
    ├── .env.example
    └── package.json
```

**Single Authoritative Message Flow:** Clients create messages through `POST /api/v1/conversations/{conversation_id}/messages`, which persists the message and recipient receipts in SQLite, updates conversation activity, and broadcasts `message.new` + `conversation.updated` over `/ws`. WebSocket handles presence, typing indicators, and read-sync events.

## 5. Database Design

Managed via Alembic migrations in `backend/alembic/versions/`:

- `users`: UUID PK, unique indexed `username`, optional unique `email`/`phone`, `password_hash`, `display_name`, `avatar_url`, `bio`, `color`, `is_online`, `last_seen`, `is_verified`, timestamps.
- `contacts`: `owner_user_id`, `contact_user_id`, unique pair constraint, `owner_user_id != contact_user_id` check constraint.
- `conversations`: `type` (`direct` | `group`), `name`, `avatar_url`, `color`, `created_by`, unique `direct_conversation_key` from sorted participant IDs.
- `conversation_members`: `conversation_id`, `user_id`, `role` (`admin` | `member`), `is_muted`, `is_archived`, unique `(conversation_id, user_id)`.
- `messages`: `conversation_id`, `sender_id`, `content`, `message_type`, attachment metadata (`attachment_url`, `attachment_name`, `attachment_mime_type`, `attachment_size`), `reply_to_message_id`, `expires_at`, `is_deleted`, timestamps.
- `message_receipts`: `message_id`, `user_id`, `status` (`sent` | `delivered` | `read`), `delivered_at`, `read_at`, unique `(message_id, user_id)`.
- `message_reactions`: `message_id`, `user_id`, `emoji`, unique `(message_id, user_id, emoji)`.
- `user_preferences`: `user_id` (unique), `theme`, `notifications_enabled`, `read_receipts_enabled`.
- `refresh_tokens`: `user_id`, unique `token_hash` (SHA-256), `expires_at`, `revoked`.
- `uploads`: `owner_id`, `conversation_id`, `stored_name`, `original_name`, `mime_type`, `size`.

## 6. API Endpoints

Base prefix: `/api/v1`

- **Health:** `GET /health`
- **Auth:** `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/verify`
- **Users & Preferences:** `GET /users/me`, `PATCH /users/me`, `GET /users/me/preferences`, `PATCH /users/me/preferences`, `GET /users/search?q=...`, `GET /users/{user_id}`
- **Contacts:** `GET /contacts`, `POST /contacts`, `DELETE /contacts/{contact_id}`
- **Conversations & Groups:** `GET /conversations`, `POST /conversations/direct`, `POST /groups` (and `/conversations/groups`), `GET /conversations/{conversation_id}`, `PATCH /groups/{group_id}` (and `/conversations/groups/{group_id}`), `POST /groups/{group_id}/members`, `DELETE /groups/{group_id}/members/{user_id}`, `PATCH /conversations/{conversation_id}`, `POST /conversations/{conversation_id}/mute`, `POST /conversations/{conversation_id}/archive`, `POST /conversations/{conversation_id}/read`, `DELETE /conversations/{conversation_id}`
- **Messages, Receipts & Reactions:** `GET /conversations/{conversation_id}/messages`, `POST /conversations/{conversation_id}/messages`, `GET /messages/{message_id}`, `DELETE /messages/{message_id}`, `DELETE /conversations/{conversation_id}/messages`, `POST /messages/{message_id}/delivered`, `POST /messages/{message_id}/read`, `POST /messages/{message_id}/reactions`, `DELETE /messages/{message_id}/reactions`
- **Uploads:** `POST /uploads`, `GET /uploads/{upload_id}`

## 7. WebSocket Event Protocol

Endpoint: `ws://localhost:8000/ws?token=<access_token>`

Envelope:

```json
{
  "type": "message.new",
  "conversation_id": "uuid-or-null",
  "data": {},
  "timestamp": "2026-12-12T12:00:00Z"
}
```

- **Server -> Client:** `message.new`, `message.updated`, `message.status`, `typing.start`, `typing.stop`, `presence.online`, `presence.offline`, `conversation.created`, `conversation.updated`, `pong`, `error`
- **Client -> Server:** `typing.start`, `typing.stop`, `conversation.read`, `ping`

## 8. Installation

### Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

### Frontend

```bash
cd screenshot-perfect-main
npm install
```

## 9. Environment Configuration

- Copy `backend/.env.example` to `backend/.env` and set a strong `SECRET_KEY` for non-local use.
- Copy `screenshot-perfect-main/.env.example` to `screenshot-perfect-main/.env` (defaults to `http://localhost:8000/api/v1` and `ws://localhost:8000/ws`).

## 10. Migration Commands

From `backend/`:

```bash
alembic upgrade head
```

## 11. Running Backend

From `backend/`:

```bash
uvicorn app.main:app --reload --port 8000
```

- API docs (Swagger): `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/v1/health`

## 12. Running Frontend

From `screenshot-perfect-main/`:

```bash
npm run dev
```

- Default local URL: `http://localhost:8080`

## 13. Demo Credentials (Development Only)

Run the idempotent seed script manually from `backend/` (never runs automatically in production):

```bash
python -m app.seed
```

Seeded accounts (all share password `cipher123`):

- `jamie.parker` / `cipher123`
- `alex.morgan` / `cipher123`
- `sarah.wilson` / `cipher123`
- `rahul.sharma` / `cipher123`

Development OTP verification code (no SMS is sent): `123456`.

## 14. Test Instructions

### Backend Tests (Isolated Temp SQLite DB)

From `backend/`:

```bash
pytest -v
```

### Frontend Tests, Type Check, and Production Build

From `screenshot-perfect-main/`:

```bash
npx tsc --noEmit
npm test
npm run build
```

## 15. Known Limitations

- **No genuine E2E encryption:** Messages are stored in plaintext in SQLite; encryption badges represent Signal-inspired UI only.
- **Disappearing messages:** Application-level `expires_at` filtering hides expired messages from API responses rather than performing cryptographic key erasure.
- **Voice & video calls:** Header call buttons are UI placeholders and do not initiate WebRTC media streams.
- **Development OTP:** Verification uses a fixed development code (`123456`) with no SMS gateway.

## 16. Security Disclaimer

Cipher is built as an SDE full-stack assignment inspired by Signal. It does **not** implement the Signal Protocol, forward secrecy, or true end-to-end encryption. Deployment to production has not been performed.
