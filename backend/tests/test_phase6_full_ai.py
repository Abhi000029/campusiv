"""Tests for Phase 6: refresh rotation, admin queue, auto-plan, reply parser, replan, expenses."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.seed_geo_coords import backfill_geo_coords
from app.db.seed_real_life import upgrade_to_real_life_catalog
from app.services.ai_service import AIService
from tests.conftest import CapturingOTPProvider


def _auth(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    *,
    email: str,
    phone: str,
    role: str = "student",
) -> None:
    assert (
        client.post(
            "/auth/register",
            json={
                "full_name": "Neha Kulkarni",
                "college": "COEP Pune",
                "department": "AIML",
                "year": "3rd Year",
                "email": email,
                "phone": phone,
                "role": role,
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/auth/verify-otp",
            json={"email": email, "otp": captured_otps.last_code},
        ).status_code
        == 200
    )


def test_refresh_token_rotation(client: TestClient, captured_otps: CapturingOTPProvider) -> None:
    _auth(client, captured_otps, email="rot@coep.edu", phone="+919700000001")
    old_refresh = client.cookies.get("campusiv_refresh_token")
    assert old_refresh

    ref = client.post("/auth/refresh")
    assert ref.status_code == 200
    new_refresh = client.cookies.get("campusiv_refresh_token")
    assert new_refresh and new_refresh != old_refresh

    # Replaying old refresh token must fail
    client.cookies.set("campusiv_refresh_token", old_refresh)
    replay = client.post("/auth/refresh")
    assert replay.status_code == 401


def test_admin_verification_queue_and_analytics_rbac(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    upgrade_to_real_life_catalog(db_session)
    backfill_geo_coords(db_session)

    # Student submits company -> pending
    _auth(client, captured_otps, email="stu@coep.edu", phone="+919700000010", role="student")
    assert client.get("/api/v1/admin/analytics").status_code == 403

    sub = client.post(
        "/api/v1/companies/register",
        json={
            "name": "Pending Lab Pune",
            "city": "Pune",
            "state": "Maharashtra",
            "industry": "AI",
            "department_tags": "AIML, CS",
            "description": "Industrial AI testing hub awaiting admin approval.",
            "contact_email": "lab@pending.in",
            "contact_phone": "+91 20 1111 2222",
            "highlights": "Demo floor; Engineer Q&A",
        },
    )
    assert sub.status_code == 201
    comp_id = sub.json()["data"]["id"]
    assert sub.json()["data"]["is_verified"] is False

    # Coordinator/Admin verifies it
    client.post("/auth/logout")
    _auth(client, captured_otps, email="coord@coep.edu", phone="+919700000020", role="coordinator")

    analytics = client.get("/api/v1/admin/analytics")
    assert analytics.status_code == 200
    assert analytics.json()["data"]["pending_companies"] == 1

    pending = client.get("/api/v1/admin/pending").json()["data"]
    assert any(c["id"] == comp_id for c in pending["companies"])

    verified = client.post(f"/api/v1/admin/companies/{comp_id}/verify")
    assert verified.status_code == 200
    assert verified.json()["data"]["is_verified"] is True

    # New Admin Portal endpoints: catalog, users, trips, request audit
    assert client.get("/api/v1/admin/catalog").status_code == 200
    users_res = client.get("/api/v1/admin/users")
    assert users_res.status_code == 200
    assert len(users_res.json()["data"]) == 2
    assert client.get("/api/v1/admin/trips").status_code == 200
    assert client.get("/api/v1/admin/requests").status_code == 200

    # Regular coordinator (not is_admin / ADMIN_EMAILS) cannot grant/revoke super-admin
    stu_id = next(u["id"] for u in users_res.json()["data"] if u["role"] == "student")
    assert (
        client.patch(f"/api/v1/admin/users/{stu_id}/admin", json={"is_admin": True}).status_code
        == 403
    )


def test_auto_plan_reply_parser_replan_and_expenses(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    upgrade_to_real_life_catalog(db_session)
    backfill_geo_coords(db_session)
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: False))

    _auth(client, captured_otps, email="lead@coep.edu", phone="+919700000030", role="student")

    # 1. One-click Auto-Plan whole trip
    auto = client.post(
        "/api/v1/auto-plan",
        json={
            "prompt": "EV & AI immersion",
            "destination_city": "Bengaluru",
            "duration_days": 2,
            "student_count": 40,
            "budget_per_student_inr": 3500,
        },
    )
    assert auto.status_code == 201
    summary = auto.json()["data"]
    assert summary["trip_id"] and summary["itinerary_id"] and summary["booking_id"]
    assert len(summary["drafted_request_ids"]) >= 1
    assert summary["hotel_distance_km"] is not None

    # 2. Students cannot self-approve via parse-reply; only company HR Magic-Link can decide
    req_id = summary["drafted_request_ids"][0]
    parsed = client.post(
        f"/api/v1/requests/{req_id}/parse-reply",
        json={
            "reply_email_text": "We are pleased to confirm your Industrial Visit is approved for 10 AM."
        },
    )
    assert parsed.status_code == 403
    assert parsed.json()["error"]["code"] == "COMPANY_APPROVAL_ONLY"

    magic_token = client.post(f"/api/v1/requests/{req_id}/magic-link").json()["data"]["magic_link_url"].rsplit("/", 1)[-1]
    hr_ok = client.post(
        f"/api/v1/hr/respond/{magic_token}",
        json={"status": "accepted", "company_note": "Approved for 10 AM."},
    )
    assert hr_ok.status_code == 200
    assert hr_ok.json()["data"]["status"] == "accepted"

    # 3. AI Live Re-Planner updates itinerary
    replan = client.post(
        f"/api/v1/itineraries/{summary['itinerary_id']}/replan",
        json={"instruction": "Bus delayed 45 minutes in traffic; shift lunch."},
    )
    assert replan.status_code == 200
    assert "45 minutes" in " ".join(replan.json()["data"]["plan"]["coordinator_tips"])

    # 4. Budget & Expense Tracker + payment status
    trip_id = summary["trip_id"]
    exp = client.post(
        f"/api/v1/trips/{trip_id}/expenses",
        json={"title": "AC Coach Hire", "category": "transport", "amount_inr": 20000},
    )
    assert exp.status_code == 201
    exp_id = exp.json()["data"]["id"]

    budget = client.get(f"/api/v1/trips/{trip_id}/expenses").json()["data"]
    assert budget["total_inr"] == 20000
    assert budget["per_student_split_inr"] == 20000

    assert client.delete(f"/api/v1/trips/{trip_id}/expenses/{exp_id}").status_code == 200
