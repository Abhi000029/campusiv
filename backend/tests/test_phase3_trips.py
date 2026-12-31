"""End-to-end API tests for Phase 3 Group & Trip Management."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import CapturingOTPProvider


def _register_and_login(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    *,
    full_name: str,
    email: str,
    phone: str,
    role: str = "student",
) -> None:
    res = client.post(
        "/auth/register",
        json={
            "full_name": full_name,
            "college": "NIT Surathkal",
            "department": "AIML",
            "year": "3rd Year",
            "email": email,
            "phone": phone,
            "role": role,
        },
    )
    assert res.status_code == 201
    verify = client.post(
        "/auth/verify-otp",
        json={"email": email, "otp": captured_otps.last_code},
    )
    assert verify.status_code == 200


def test_full_trip_lifecycle_join_consent_approval_and_csv(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
) -> None:
    # 1. Student lead creates a trip
    _register_and_login(
        client,
        captured_otps,
        full_name="Ananya Rao",
        email="ananya@nitk.edu",
        phone="+919900000001",
        role="student",
    )
    create_res = client.post(
        "/api/v1/trips",
        json={
            "title": "Bengaluru AIML Industrial Visit",
            "destination_city": "Bengaluru",
            "start_date": "2027-02-10",
            "end_date": "2027-02-12",
            "max_students": 40,
            "notes": "Bring college ID and formal shoes.",
        },
    )
    assert create_res.status_code == 201
    trip = create_res.json()["data"]
    trip_id = trip["id"]
    join_code = trip["join_code"]
    assert len(join_code) == 8
    assert trip["status"] == "draft"
    assert trip["member_count"] == 1
    assert trip["is_lead"] is True

    # Student cannot review/approve their own trip
    assert (
        client.post(
            f"/api/v1/trips/{trip_id}/review",
            json={"decision": "approved"},
        ).status_code
        == 403
    )

    # Submit trip for coordinator approval
    submit_res = client.post(f"/api/v1/trips/{trip_id}/submit-approval")
    assert submit_res.status_code == 200
    assert submit_res.json()["data"]["status"] == "pending_approval"

    # 2. Second student joins with join code
    client.post("/auth/logout")
    _register_and_login(
        client,
        captured_otps,
        full_name="=EvilFormula Student",
        email="dev@nitk.edu",
        phone="+919900000002",
        role="student",
    )

    # Invalid code 404
    assert client.post("/api/v1/trips/join", json={"join_code": "BADCODE1"}).status_code == 404

    join_res = client.post("/api/v1/trips/join", json={"join_code": join_code.lower()})
    assert join_res.status_code == 200
    assert join_res.json()["data"]["member_count"] == 2

    # Duplicate join 409
    assert client.post("/api/v1/trips/join", json={"join_code": join_code}).status_code == 409

    # Submit consent
    consent_res = client.patch(
        f"/api/v1/trips/{trip_id}/consent",
        json={
            "emergency_contact": "+919811112222",
            "consent_note": "Parent signed consent copy submitted.",
        },
    )
    assert consent_res.status_code == 200
    dev_member = next(m for m in consent_res.json()["data"]["members"] if m["email"] == "dev@nitk.edu")
    assert dev_member["consent_status"] == "submitted"

    # Regular student cannot export CSV
    assert client.get(f"/api/v1/trips/{trip_id}/roster.csv").status_code == 403

    # 3. Coordinator reviews approvals queue, verifies consent, approves, exports CSV
    client.post("/auth/logout")
    _register_and_login(
        client,
        captured_otps,
        full_name="Dr. Meera Iyer",
        email="meera.coord@nitk.edu",
        phone="+919900000003",
        role="coordinator",
    )

    queue_res = client.get("/api/v1/trips", params={"scope": "approvals"})
    assert queue_res.status_code == 200
    assert any(t["id"] == trip_id for t in queue_res.json()["data"])

    verify_res = client.patch(
        f"/api/v1/trips/{trip_id}/members/{dev_member['id']}/verify",
        json={"consent_status": "verified"},
    )
    assert verify_res.status_code == 200
    assert verify_res.json()["data"]["consents_verified"] == 2

    review_res = client.post(
        f"/api/v1/trips/{trip_id}/review",
        json={"decision": "approved", "approval_note": "All clearances verified."},
    )
    assert review_res.status_code == 200
    assert review_res.json()["data"]["status"] == "approved"
    assert review_res.json()["data"]["approved_by_name"] == "Dr. Meera Iyer"

    csv_res = client.get(f"/api/v1/trips/{trip_id}/roster.csv")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    # Formula injection neutralized with leading apostrophe
    assert "'=EvilFormula Student" in csv_res.text


def test_non_member_student_cannot_view_trip(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
) -> None:
    _register_and_login(
        client,
        captured_otps,
        full_name="Creator",
        email="creator@nitk.edu",
        phone="+919900000011",
    )
    trip_id = client.post(
        "/api/v1/trips",
        json={
            "title": "Private Trip",
            "destination_city": "Pune",
            "start_date": "2027-03-01",
            "end_date": "2027-03-02",
        },
    ).json()["data"]["id"]

    client.post("/auth/logout")
    _register_and_login(
        client,
        captured_otps,
        full_name="Outsider",
        email="outsider@nitk.edu",
        phone="+919900000012",
    )
    assert client.get(f"/api/v1/trips/{trip_id}").status_code == 403
    assert client.delete(f"/api/v1/trips/{trip_id}").status_code == 403
