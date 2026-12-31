"""Shared pytest fixtures for CampusIV backend tests."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Generator

# Ensure backend package is importable and run strictly in test environment
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

os.environ["APP_ENV"] = "test"
os.environ["DEBUG"] = "false"
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["SMTP_HOST"] = ""
os.environ["OTP_RESEND_COOLDOWN_SECONDS"] = "30"
os.environ["OTP_EXPIRE_MINUTES"] = "5"
os.environ["OTP_MAX_ATTEMPTS"] = "3"
os.environ["RATE_LIMIT_OTP_PER_EMAIL_MAX"] = "5"
os.environ["RATE_LIMIT_OTP_PER_IP_MAX"] = "20"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.rate_limit import hr_rate_limiter, otp_rate_limiter
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.services.email_service import EmailService
from app.services.otp_delivery import OTPDeliveryContext, OTPDeliveryProvider


class CapturingOTPProvider(OTPDeliveryProvider):
    """Test double that records dispatched OTP codes in memory."""

    channel_name = "email"

    def __init__(self) -> None:
        self.sent: list[OTPDeliveryContext] = []

    def send_otp(self, context: OTPDeliveryContext) -> None:
        self.sent.append(context)

    @property
    def last_code(self) -> str:
        assert self.sent, "Expected at least one OTP to be dispatched."
        return self.sent[-1].otp_code


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Create an isolated in-memory SQLite database for each test."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(
        autocommit=False, autoflush=False, bind=engine, expire_on_commit=False
    )
    session = TestingSession()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def captured_otps(monkeypatch: pytest.MonkeyPatch) -> CapturingOTPProvider:
    """Capture OTPs sent through EmailService during API tests."""
    provider = CapturingOTPProvider()
    monkeypatch.setattr(EmailService, "send_otp", provider.send_otp)
    return provider


@pytest.fixture()
def client(
    db_session: Session,
    captured_otps: CapturingOTPProvider,  # noqa: ARG001
) -> Generator[TestClient, None, None]:
    """FastAPI TestClient wired to the isolated test database."""
    get_settings.cache_clear()
    otp_rate_limiter.reset()
    hr_rate_limiter.reset()
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    otp_rate_limiter.reset()
    hr_rate_limiter.reset()
