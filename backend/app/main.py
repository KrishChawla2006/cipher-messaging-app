from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.database import engine, verify_connection
from app.models import *  # noqa: F401,F403
from app.routers import auth, contacts, conversations, health, messages, uploads, users
from app.routers import websocket as websocket_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.uploads_path.mkdir(parents=True, exist_ok=True)
    verify_connection()
    yield
    engine.dispose()


app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/api/v1")
app.include_router(auth.router, prefix="/api/v1")
app.include_router(users.router, prefix="/api/v1")
app.include_router(contacts.router, prefix="/api/v1")
app.include_router(conversations.router, prefix="/api/v1")
app.include_router(messages.router, prefix="/api/v1")
app.include_router(uploads.router, prefix="/api/v1")
app.include_router(websocket_router.router)
