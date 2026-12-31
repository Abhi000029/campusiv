"""Application configuration loaded from environment variables (.env).

All secrets (JWT keys, OTP pepper, SMTP credentials, AI_API_KEY) are loaded
exclusively from the environment via python-dotenv and Pydantic Settings.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve repository root (.env lives at campusiv/.env)
BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent
ENV_FILE = PROJECT_ROOT / ".env"

# Load .env explicitly if present; existing env vars take precedence
if ENV_FILE.exists():
    load_dotenv(dotenv_path=ENV_FILE, override=False)


class Settings(BaseSettings):
    """Strongly-typed application settings."""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE) if ENV_FILE.exists() else None,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "CampusIV"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    debug: bool = True
    api_v1_prefix: str = "/api/v1"
    frontend_base_url: str = "http://localhost:5173"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    # Comma-separated admin emails granted access to /admin verification & analytics
    admin_emails: str = ""

    # Database (defaults to local SQLite; set postgresql+psycopg://... for PostgreSQL)
    database_url: str = Field(default=f"sqlite:///{(PROJECT_ROOT / 'campusiv.db').as_posix()}")
    db_pool_size: int = Field(default=10, ge=1, le=50)
    db_max_overflow: int = Field(default=20, ge=0, le=100)

    # Security & JWT (secrets must be overridden in production)
    jwt_secret_key: str = "dev-only-change-me-access-secret-key-please-override-32b"
    jwt_refresh_secret_key: str = "dev-only-change-me-refresh-secret-key-please-override-32b"
    otp_pepper_secret: str = "dev-only-change-me-otp-pepper-secret-key-please-override"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = Field(default=15, ge=1, le=120)
    refresh_token_expire_days: int = Field(default=7, ge=1, le=90)

    # Cookie names
    access_cookie_name: str = "campusiv_access_token"
    refresh_cookie_name: str = "campusiv_refresh_token"

    # OTP Rules
    otp_length: int = Field(default=6, ge=4, le=8)
    otp_expire_minutes: int = Field(default=5, ge=1, le=30)
    otp_max_attempts: int = Field(default=3, ge=1, le=10)
    otp_resend_cooldown_seconds: int = Field(default=30, ge=1, le=300)
    otp_delivery_channel: Literal["email", "sms"] = "email"

    # Rate Limiting
    rate_limit_otp_per_email_max: int = Field(default=5, ge=1, le=100)
    rate_limit_otp_per_email_window_seconds: int = Field(default=900, ge=10)
    rate_limit_otp_per_ip_max: int = Field(default=15, ge=1, le=500)
    rate_limit_otp_per_ip_window_seconds: int = Field(default=900, ge=10)

    # Email / SMTP
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "no-reply@campusiv.edu"
    smtp_from_name: str = "CampusIV"
    smtp_use_tls: bool = True

    # Future SMS Provider (Twilio / MSG91)
    sms_provider: str = ""
    sms_api_key: str = ""
    sms_sender_id: str = "CAMPIV"
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_api_key_sid: str = ""
    twilio_api_key_secret: str = ""
    twilio_from_number: str = ""

    # AI / ML Layer (Phase 2+)
    ai_api_key: str = ""
    ai_model: str = "gemini-helium"

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Resolve relative SQLite paths and normalize PostgreSQL URLs to psycopg v3."""
        if not isinstance(value, str):
            return value
        cleaned = value.strip()
        if cleaned.startswith("sqlite:///./"):
            relative = cleaned.removeprefix("sqlite:///./")
            return f"sqlite:///{(PROJECT_ROOT / relative).as_posix()}"
        if cleaned.startswith("postgres://"):
            return "postgresql+psycopg://" + cleaned.removeprefix("postgres://")
        if cleaned.startswith("postgresql://"):
            return "postgresql+psycopg://" + cleaned.removeprefix("postgresql://")
        return cleaned

    @property
    def is_sqlite(self) -> bool:
        """True when using SQLite as the database backend."""
        return self.database_url.startswith("sqlite")

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def admin_email_set(self) -> set[str]:
        """Normalized set of configured administrator emails."""
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}

    @property
    def is_production(self) -> bool:
        """True when running in production mode."""
        return self.app_env == "production"

    @property
    def is_dev_or_test(self) -> bool:
        """True when running in development or automated tests."""
        return self.app_env in {"development", "test"}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()


def validate_production_secrets(settings: Settings) -> None:
    """Fail fast in production if placeholder/dev secrets are still configured."""
    if not settings.is_production:
        return
    insecure_markers = ("dev-only-change-me", "replace-with-a-strong")
    for name, value in (
        ("JWT_SECRET_KEY", settings.jwt_secret_key),
        ("JWT_REFRESH_SECRET_KEY", settings.jwt_refresh_secret_key),
        ("OTP_PEPPER_SECRET", settings.otp_pepper_secret),
    ):
        if len(value) < 32 or any(marker in value for marker in insecure_markers):
            raise RuntimeError(
                f"Insecure {name} configuration detected in production environment."
            )
