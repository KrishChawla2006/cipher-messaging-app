from pathlib import Path

from dotenv import load_dotenv
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BACKEND_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DEFAULT_SQLITE_URL = f"sqlite:///{(DATA_DIR / 'cipher.db').as_posix()}"

load_dotenv(BACKEND_DIR / ".env")

DEFAULT_FRONTEND_ORIGINS = [
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:8081",
    "http://127.0.0.1:8081",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        populate_by_name=True,
    )

    app_name: str = Field(default="Cipher API", alias="APP_NAME")
    app_env: str = Field(default="development", alias="APP_ENV")
    database_url: str = Field(default=DEFAULT_SQLITE_URL, alias="DATABASE_URL")
    frontend_origins: str = Field(
        default=",".join(DEFAULT_FRONTEND_ORIGINS),
        alias="FRONTEND_ORIGINS",
    )
    secret_key: str = Field(
        default="cipher-local-dev-secret-change-me",
        alias="SECRET_KEY",
    )
    access_token_minutes: int = Field(default=30, alias="ACCESS_TOKEN_MINUTES")
    refresh_token_days: int = Field(default=14, alias="REFRESH_TOKEN_DAYS")
    demo_otp: str = Field(default="123456", alias="DEMO_OTP")
    max_upload_bytes: int = Field(default=5 * 1024 * 1024, alias="MAX_UPLOAD_BYTES")
    upload_dir: str = Field(default=str(UPLOAD_DIR), alias="UPLOAD_DIR")

    @field_validator("app_env")
    @classmethod
    def normalize_env(cls, value: str) -> str:
        return value.strip().lower()

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def is_development(self) -> bool:
        return self.app_env in {"development", "dev", "local", "test"}

    @property
    def cors_origins(self) -> list[str]:
        origins = [
            origin.strip()
            for origin in self.frontend_origins.split(",")
            if origin.strip()
        ]
        if self.is_production:
            origins = [origin for origin in origins if origin != "*"]
            if not origins:
                raise RuntimeError(
                    "FRONTEND_ORIGINS must list explicit origins in production; "
                    "unrestricted CORS is not allowed."
                )
        return origins

    @property
    def uploads_path(self) -> Path:
        return Path(self.upload_dir)


settings = Settings()
