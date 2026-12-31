"""Unit tests for OTP generation, HMAC hashing, expiry, cooldown, and attempt limits."""

from __future__ import annotations

from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError, RateLimitError
from app.core.security import generate_otp_code, hash_otp_code, utc_now
from app.models.otp_code import OTPCode
from app.services.otp_service import OTPService
from tests.conftest import CapturingOTPProvider


def test_generate_otp_code_is_six_numeric_digits() -> None:
    codes = {generate_otp_code(6) for _ in range(50)}
    assert all(len(code) == 6 and code.isdigit() for code in codes)
    assert len(codes) > 10


def test_otp_is_stored_hashed_never_plaintext(db_session: Session) -> None:
    provider = CapturingOTPProvider()
    service = OTPService(delivery_provider=provider)

    service.issue_otp(db_session, email="Student@College.EDU", recipient_name="Aarav")

    stored = db_session.execute(select(OTPCode)).scalar_one()
    assert stored.email == "student@college.edu"
    assert stored.otp_hash != provider.last_code
    assert stored.otp_hash == hash_otp_code("student@college.edu", provider.last_code)
    assert stored.attempts == 0
    assert stored.is_used is False


def test_verify_otp_succeeds_and_burns_code(db_session: Session) -> None:
    provider = CapturingOTPProvider()
    service = OTPService(delivery_provider=provider)

    service.issue_otp(db_session, email="aarav@college.edu", recipient_name="Aarav")
    service.verify_otp(db_session, email="aarav@college.edu", submitted_code=provider.last_code)

    stored = db_session.execute(select(OTPCode)).scalar_one()
    assert stored.is_used is True

    # Replay must fail
    with pytest.raises(AppError) as exc_info:
        service.verify_otp(db_session, email="aarav@college.edu", submitted_code=provider.last_code)
    assert exc_info.value.code == "OTP_NOT_FOUND"


def test_verify_otp_rejects_expired_code(db_session: Session) -> None:
    provider = CapturingOTPProvider()
    service = OTPService(delivery_provider=provider)

    service.issue_otp(db_session, email="expired@college.edu", recipient_name="Diya")
    stored = db_session.execute(select(OTPCode)).scalar_one()
    stored.expires_at = utc_now() - timedelta(seconds=1)
    db_session.commit()

    with pytest.raises(AppError) as exc_info:
        service.verify_otp(db_session, email="expired@college.edu", submitted_code=provider.last_code)
    assert exc_info.value.code == "OTP_EXPIRED"


def test_verify_otp_enforces_max_three_attempts(db_session: Session) -> None:
    provider = CapturingOTPProvider()
    service = OTPService(delivery_provider=provider)

    service.issue_otp(db_session, email="attempts@college.edu", recipient_name="Kabir")
    wrong_code = "000000" if provider.last_code != "000000" else "999999"

    # Attempt 1 -> 2 remaining
    with pytest.raises(AppError) as exc1:
        service.verify_otp(db_session, email="attempts@college.edu", submitted_code=wrong_code)
    assert exc1.value.code == "OTP_INVALID"
    assert exc1.value.details == {"remaining_attempts": 2}

    # Attempt 2 -> 1 remaining
    with pytest.raises(AppError) as exc2:
        service.verify_otp(db_session, email="attempts@college.edu", submitted_code=wrong_code)
    assert exc2.value.code == "OTP_INVALID"
    assert exc2.value.details == {"remaining_attempts": 1}

    # Attempt 3 -> locked out
    with pytest.raises(AppError) as exc3:
        service.verify_otp(db_session, email="attempts@college.edu", submitted_code=wrong_code)
    assert exc3.value.code == "OTP_MAX_ATTEMPTS_EXCEEDED"

    # Even the correct code is rejected afterwards because challenge is burned
    with pytest.raises(AppError) as exc4:
        service.verify_otp(db_session, email="attempts@college.edu", submitted_code=provider.last_code)
    assert exc4.value.code == "OTP_NOT_FOUND"


def test_resend_cooldown_is_enforced(db_session: Session) -> None:
    provider = CapturingOTPProvider()
    service = OTPService(delivery_provider=provider)

    service.issue_otp(db_session, email="cool@college.edu", recipient_name="Maya")
    with pytest.raises(RateLimitError) as exc_info:
        service.issue_otp(db_session, email="cool@college.edu", recipient_name="Maya")
    assert exc_info.value.code == "OTP_COOLDOWN_ACTIVE"
    assert exc_info.value.status_code == 429

    # Once cooldown passes, issuing a new OTP invalidates the old one
    stored = db_session.execute(select(OTPCode)).scalar_one()
    stored.created_at = utc_now() - timedelta(seconds=35)
    db_session.commit()

    old_code = provider.last_code
    service.issue_otp(db_session, email="cool@college.edu", recipient_name="Maya")
    new_code = provider.last_code

    if old_code != new_code:
        with pytest.raises(AppError):
            service.verify_otp(db_session, email="cool@college.edu", submitted_code=old_code)
