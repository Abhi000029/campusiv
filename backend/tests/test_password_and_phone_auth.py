"""Tests for password setup/login, forgot/reset password, and phone OTP login."""

from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.models.otp_code import OTPCode
from app.models.refresh_token import RefreshToken
from app.services.otp_delivery import SMSOTPProviderStub
from tests.conftest import CapturingOTPProvider


USER_PAYLOAD = {
    "full_name": "Rohan Nair",
    "college": "BITS Pilani",
    "department": "AIML",
    "year": "3rd Year",
    "email": "rohan.nair@bits.edu",
    "phone": "+919911223344",
    "role": "student",
}


def _backdate_last_otp(db_session: Session, seconds: int = 45) -> None:
    row = db_session.execute(select(OTPCode).order_by(OTPCode.id.desc())).scalars().first()
    assert row is not None
    row.created_at = utc_now() - timedelta(seconds=seconds)
    db_session.commit()


def _register_verify(client: TestClient, captured_otps: CapturingOTPProvider) -> None:
    assert client.post("/auth/register", json=USER_PAYLOAD).status_code == 201
    verify = client.post(
        "/auth/verify-otp",
        json={"email": USER_PAYLOAD["email"], "otp": captured_otps.last_code},
    )
    assert verify.status_code == 200
    assert verify.json()["data"]["user"]["has_password"] is False


def test_set_password_and_login_with_email_or_phone(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
) -> None:
    _register_verify(client, captured_otps)

    # Weak password rejected
    weak = client.post("/auth/set-password", json={"new_password": "short"})
    assert weak.status_code == 422

    # Strong password accepted
    set_res = client.post("/auth/set-password", json={"new_password": "CampusIV2026"})
    assert set_res.status_code == 200
    assert set_res.json()["data"]["has_password"] is True

    # Logout and login with email + password
    client.post("/auth/logout")
    bad_pw = client.post(
        "/auth/login/password",
        json={"identifier": USER_PAYLOAD["email"], "password": "WrongPassword1"},
    )
    assert bad_pw.status_code == 401

    ok_email = client.post(
        "/auth/login/password",
        json={"identifier": USER_PAYLOAD["email"], "password": "CampusIV2026"},
    )
    assert ok_email.status_code == 200
    assert ok_email.json()["data"]["user"]["email"] == USER_PAYLOAD["email"]

    # Logout and login with phone + password
    client.post("/auth/logout")
    ok_phone = client.post(
        "/auth/login/password",
        json={"identifier": USER_PAYLOAD["phone"], "password": "CampusIV2026"},
    )
    assert ok_phone.status_code == 200
    assert ok_phone.json()["data"]["user"]["phone"] == USER_PAYLOAD["phone"]


def test_change_password_requires_current_password(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
) -> None:
    _register_verify(client, captured_otps)
    assert client.post("/auth/set-password", json={"new_password": "FirstPass123"}).status_code == 200

    missing_current = client.post("/auth/set-password", json={"new_password": "SecondPass456"})
    assert missing_current.status_code == 400
    assert missing_current.json()["error"]["code"] == "CURRENT_PASSWORD_REQUIRED"

    wrong_current = client.post(
        "/auth/set-password",
        json={"current_password": "WrongOld123", "new_password": "SecondPass456"},
    )
    assert wrong_current.status_code == 401

    ok_change = client.post(
        "/auth/set-password",
        json={"current_password": "FirstPass123", "new_password": "SecondPass456"},
    )
    assert ok_change.status_code == 200


def test_forgot_and_reset_password_revokes_existing_sessions(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    _register_verify(client, captured_otps)
    assert client.post("/auth/set-password", json={"new_password": "OldPassword1"}).status_code == 200

    token_row = db_session.execute(select(RefreshToken)).scalar_one()
    assert token_row.revoked is False

    _backdate_last_otp(db_session)
    forgot = client.post("/auth/forgot-password", json={"identifier": USER_PAYLOAD["email"]})
    assert forgot.status_code == 200

    reset = client.post(
        "/auth/reset-password",
        json={
            "identifier": USER_PAYLOAD["email"],
            "otp": captured_otps.last_code,
            "new_password": "NewPassword99",
        },
    )
    assert reset.status_code == 200

    db_session.refresh(token_row)
    assert token_row.revoked is True

    # Old password fails, new password succeeds
    assert (
        client.post(
            "/auth/login/password",
            json={"identifier": USER_PAYLOAD["email"], "password": "OldPassword1"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/auth/login/password",
            json={"identifier": USER_PAYLOAD["email"], "password": "NewPassword99"},
        ).status_code
        == 200
    )


def test_login_with_phone_number_otp_uses_sms_channel(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    sms_provider = CapturingOTPProvider()
    monkeypatch.setattr(SMSOTPProviderStub, "send_otp", sms_provider.send_otp)

    _register_verify(client, captured_otps)
    client.post("/auth/logout")
    _backdate_last_otp(db_session)

    phone_login = client.post("/auth/login", json={"phone": USER_PAYLOAD["phone"]})
    assert phone_login.status_code == 200
    data = phone_login.json()["data"]
    assert data["channel"] == "sms"
    assert data["destination"] == USER_PAYLOAD["phone"]
    assert len(sms_provider.sent) == 1

    verify = client.post(
        "/auth/verify-otp",
        json={"phone": USER_PAYLOAD["phone"], "otp": sms_provider.last_code},
    )
    assert verify.status_code == 200
    assert verify.json()["data"]["user"]["phone"] == USER_PAYLOAD["phone"]


def test_phone_format_variants_match_everywhere(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    # Register with bare 10-digit phone number
    reg_payload = {**USER_PAYLOAD, "email": "local10@bits.edu", "phone": "9876501234"}
    assert client.post("/auth/register", json=reg_payload).status_code == 201
    assert (
        client.post(
            "/auth/verify-otp",
            json={"email": reg_payload["email"], "otp": captured_otps.last_code},
        ).status_code
        == 200
    )
    assert client.post("/auth/set-password", json={"new_password": "ValidPass123"}).status_code == 200
    client.post("/auth/logout")

    # Login with +91, 91, and bare 10-digit formats
    for variant in ("+919876501234", "919876501234", "9876501234"):
        res = client.post(
            "/auth/login/password",
            json={"identifier": variant, "password": "ValidPass123"},
        )
        assert res.status_code == 200, f"Failed for variant {variant}"
        client.post("/auth/logout")

    # Forgot password with +91 variant resolves the 10-digit user record
    _backdate_last_otp(db_session)
    forgot = client.post("/auth/forgot-password", json={"identifier": "+919876501234"})
    assert forgot.status_code == 200
