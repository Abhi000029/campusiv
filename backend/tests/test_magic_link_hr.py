"""Tests for Magic-Link HR Approval portal and token lifecycle."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select

from app.core.rate_limit import hr_rate_limiter
from app.core.security import hash_otp_code, utc_now
from app.models.company import Company
from app.models.iv_request import IVRequest
from app.models.otp_code import OTPCode


def _register_and_login(client, db_session, email: str, phone: str, role: str = "coordinator"):
    r = client.post(
        "/auth/register",
        json={
            "full_name": "Prof. Kavita Nair",
            "college": "National Tech Institute",
            "department": "Computer Science",
            "year": "Faculty",
            "email": email,
            "phone": phone,
            "role": role,
        },
    )
    assert r.status_code == 201, r.text
    rec = db_session.execute(select(OTPCode).where(OTPCode.email == email)).scalar_one()
    # Replace OTP hash with known code for deterministic login
    rec.otp_hash = hash_otp_code(email, "123456")
    db_session.commit()

    v = client.post("/auth/verify-otp", json={"email": email, "otp": "123456"})
    assert v.status_code == 200, v.text
    return v.json()["data"]


def test_magic_link_hr_full_approval_rotation_and_expiry(client, db_session):
    hr_rate_limiter.reset()
    _register_and_login(client, db_session, "hrtest@nti.edu.in", "+919876543210")

    company = Company(
        name="Infosys Electronic City Campus",
        slug="infosys-hr-magic-test",
        city="Bengaluru",
        state="Karnataka",
        industry="Software & IT",
        department_tags="Computer Science, IT",
        description="Test campus for magic-link HR approval.",
        visit_duration_hours=3,
        capacity_min=20,
        capacity_max=80,
        fee_per_student_inr=0,
        best_months="Year-round",
        contact_email="campusconnect@infosys.com",
        highlights="Tech briefing",
        safety_notes="Carry college ID",
        is_verified=True,
    )
    db_session.add(company)
    db_session.commit()
    db_session.refresh(company)

    # 1. Create IV request (no SMTP in test)
    created = client.post(
        "/api/v1/requests",
        json={
            "company_id": company.id,
            "student_count": 45,
            "proposed_date": "2027-02-15",
            "send_email": False,
        },
    )
    assert created.status_code == 201, created.text
    req_id = created.json()["data"]["id"]
    assert created.json()["data"]["has_magic_link"] is True

    # 2. Generate/rotate Magic Link (returns raw token URL only in response)
    gen1 = client.post(f"/api/v1/requests/{req_id}/magic-link")
    assert gen1.status_code == 200, gen1.text
    url1 = gen1.json()["data"]["magic_link_url"]
    token1 = url1.rsplit("/", 1)[-1]
    assert "/hr/respond/" in url1

    # Confirm raw token is NEVER stored in DB (only HMAC hash)
    db_rec = db_session.execute(select(IVRequest).where(IVRequest.id == req_id)).scalar_one()
    assert db_rec.approval_token_hash is not None
    assert token1 not in db_rec.approval_token_hash
    assert len(db_rec.approval_token_hash) == 64

    # 3. Rotate again -> old token must immediately return 404
    gen2 = client.post(f"/api/v1/requests/{req_id}/magic-link")
    assert gen2.status_code == 200
    token2 = gen2.json()["data"]["magic_link_url"].rsplit("/", 1)[-1]
    assert token2 != token1

    old_check = client.get(f"/api/v1/hr/respond/{token1}")
    assert old_check.status_code == 404

    # 4. Log out coordinator -> public HR portal STILL works without login
    client.post("/auth/logout")
    hr_view = client.get(f"/api/v1/hr/respond/{token2}")
    assert hr_view.status_code == 200, hr_view.text
    summary = hr_view.json()["data"]
    assert summary["company_name"] == company.name
    assert summary["college_name"] == "National Tech Institute"
    assert summary["student_count"] == 45
    assert "email" not in summary  # no personal email leaked in public summary
    assert "phone" not in summary

    # 5. HR submits Accepted decision with confirmed date + note
    hr_submit = client.post(
        f"/api/v1/hr/respond/{token2}",
        json={
            "status": "accepted",
            "proposed_alternate_date": "2027-02-18",
            "responder_name": "Priya Sharma",
            "responder_email": "priya@company.com",
            "company_note": "Report at Gate 2 by 9:30 AM with college ID cards.",
        },
    )
    assert hr_submit.status_code == 200, hr_submit.text
    assert hr_submit.json()["data"]["status"] == "accepted"
    assert hr_submit.json()["data"]["proposed_alternate_date"] == "2027-02-18"
    assert hr_submit.json()["data"]["hr_responder_name"] == "Priya Sharma"
    assert hr_submit.json()["data"]["hr_responded_at"] is not None

    # 6. Expired link returns 410 Gone
    db_rec = db_session.execute(select(IVRequest).where(IVRequest.id == req_id)).scalar_one()
    db_rec.approval_token_expires_at = utc_now() - timedelta(minutes=5)
    db_session.commit()

    expired = client.get(f"/api/v1/hr/respond/{token2}")
    assert expired.status_code == 410
    assert expired.json()["error"]["code"] == "MAGIC_LINK_EXPIRED"

    # 7. Invalid short token returns 404
    invalid = client.get("/api/v1/hr/respond/bad")
    assert invalid.status_code == 404
