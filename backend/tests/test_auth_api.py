"""End-to-end API tests for CampusIV Phase 1 auth and health endpoints."""

from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.models.otp_code import OTPCode
from app.models.refresh_token import RefreshToken
from tests.conftest import CapturingOTPProvider


SAMPLE_USER = {
    "full_name": "Priya Sharma",
    "college": "NIT Trichy",
    "department": "Computer Science",
    "year": "3rd Year",
    "email": "priya.sharma@nitt.edu",
    "phone": "+919876543210",
    "role": "student",
}


def test_health_endpoint_and_security_headers(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert body["data"]["status"] == "ok"
    assert body["data"]["database"] == "connected"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"


def test_full_register_verify_me_logout_flow(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    # 1. Register
    reg_res = client.post("/auth/register", json=SAMPLE_USER)
    assert reg_res.status_code == 201
    assert reg_res.json()["data"]["email"] == SAMPLE_USER["email"]
    assert len(captured_otps.sent) == 1

    # 2. Verify OTP
    verify_res = client.post(
        "/auth/verify-otp",
        json={"email": SAMPLE_USER["email"], "otp": captured_otps.last_code},
    )
    assert verify_res.status_code == 200
    session_data = verify_res.json()["data"]
    assert session_data["user"]["full_name"] == "Priya Sharma"
    assert session_data["user"]["is_verified"] is True
    assert "campusiv_access_token" in verify_res.cookies
    assert "campusiv_refresh_token" in verify_res.cookies

    # Refresh token stored hashed
    stored_token = db_session.execute(select(RefreshToken)).scalar_one()
    assert stored_token.revoked is False
    assert stored_token.token_hash != verify_res.cookies["campusiv_refresh_token"]

    # 3. Access /auth/me via httpOnly cookie
    me_res = client.get("/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["data"]["email"] == SAMPLE_USER["email"]

    # 4. Logout revokes refresh token and clears cookies
    logout_res = client.post("/auth/logout")
    assert logout_res.status_code == 200
    db_session.refresh(stored_token)
    assert stored_token.revoked is True

    # 5. /auth/me now requires authentication
    me_after = client.get("/auth/me")
    assert me_after.status_code == 401


def test_duplicate_verified_email_returns_409(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
) -> None:
    client.post("/auth/register", json=SAMPLE_USER)
    client.post(
        "/auth/verify-otp",
        json={"email": SAMPLE_USER["email"], "otp": captured_otps.last_code},
    )

    dup_res = client.post("/auth/register", json=SAMPLE_USER)
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


def test_login_unknown_user_returns_404(client: TestClient) -> None:
    res = client.post("/auth/login", json={"email": "nobody@college.edu"})
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "USER_NOT_FOUND"


def test_login_and_resend_otp_with_cooldown(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    # Register + verify user first
    client.post("/auth/register", json=SAMPLE_USER)
    client.post(
        "/auth/verify-otp",
        json={"email": SAMPLE_USER["email"], "otp": captured_otps.last_code},
    )
    client.post("/auth/logout")

    # Backdate previous OTP so login can proceed immediately
    otp_row = db_session.execute(select(OTPCode)).scalar_one()
    otp_row.created_at = utc_now() - timedelta(seconds=45)
    db_session.commit()

    login_res = client.post("/auth/login", json={"email": SAMPLE_USER["email"]})
    assert login_res.status_code == 200

    # Immediate resend blocked by 30s cooldown
    resend_blocked = client.post(
        "/auth/resend-otp",
        json={"email": SAMPLE_USER["email"], "purpose": "login"},
    )
    assert resend_blocked.status_code == 429
    assert resend_blocked.json()["error"]["code"] == "OTP_COOLDOWN_ACTIVE"

    # Backdate and resend succeeds
    latest = db_session.execute(select(OTPCode).order_by(OTPCode.id.desc())).scalars().first()
    assert latest is not None
    latest.created_at = utc_now() - timedelta(seconds=35)
    db_session.commit()

    resend_ok = client.post(
        "/auth/resend-otp",
        json={"email": SAMPLE_USER["email"], "purpose": "login"},
    )
    assert resend_ok.status_code == 200

    verify_res = client.post(
        "/auth/verify-otp",
        json={"email": SAMPLE_USER["email"], "otp": captured_otps.last_code},
    )
    assert verify_res.status_code == 200


def test_validation_rejects_bad_phone_and_non_numeric_otp(client: TestClient) -> None:
    bad_user = {**SAMPLE_USER, "phone": "12345"}
    res_phone = client.post("/auth/register", json=bad_user)
    assert res_phone.status_code == 422
    assert res_phone.json()["error"]["code"] == "VALIDATION_ERROR"

    res_otp = client.post("/auth/verify-otp", json={"email": SAMPLE_USER["email"], "otp": "12ab56"})
    assert res_otp.status_code == 422
    assert res_otp.json()["error"]["code"] == "VALIDATION_ERROR"


def test_rate_limit_blocks_excessive_otp_requests(client: TestClient) -> None:
    for idx in range(5):
        res = client.post("/auth/login", json={"email": "spam@college.edu"})
        assert res.status_code == 404, f"Attempt {idx + 1} should reach lookup."

    blocked = client.post("/auth/login", json={"email": "spam@college.edu"})
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "EMAIL_RATE_LIMITED"


def test_recommendation_service_scaffold_ranks_relevant_company() -> None:
    from app.models.company import Company
    from app.services.recommendation_service import CompanyRecommendationService

    recommender = CompanyRecommendationService()
    companies = [
        Company(
            id=1, name="AgroFresh Foods", slug="agrofresh", city="Pune", state="MH",
            industry="Food Tech", department_tags="Food Tech, Packaging",
            description="dairy packaging logistics", visit_duration_hours=3,
            capacity_min=20, capacity_max=50, fee_per_student_inr=100,
            best_months="Sep-Mar", contact_email="a@example.in",
            highlights="packaging line", safety_notes="hairnet", is_verified=True,
        ),
        Company(
            id=2, name="AeroRobotics Labs", slug="aerorobotics", city="Bengaluru", state="KA",
            industry="Robotics & AI", department_tags="Computer Science, AI, Robotics",
            description="robotics embedded systems computer vision", visit_duration_hours=3,
            capacity_min=20, capacity_max=50, fee_per_student_inr=250,
            best_months="Aug-Apr", contact_email="b@example.in",
            highlights="autonomous robots", safety_notes="shoes", is_verified=True,
        ),
        Company(
            id=3, name="TexCraft Mills", slug="texcraft", city="Coimbatore", state="TN",
            industry="Textiles", department_tags="Textile, Apparel",
            description="weaving dyeing apparel", visit_duration_hours=3,
            capacity_min=20, capacity_max=50, fee_per_student_inr=120,
            best_months="Aug-Mar", contact_email="c@example.in",
            highlights="loom floor", safety_notes="earplugs", is_verified=True,
        ),
    ]
    results = recommender.recommend_companies(
        department="Computer Science",
        interests="AI robotics systems",
        companies=companies,
        top_k=2,
    )
    assert results[0].company.name == "AeroRobotics Labs"
    assert results[0].score > results[1].score
