"""End-to-end API tests for Phase 2: companies, recommendations, and itineraries."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.seed_companies import seed_companies
from app.services.ai_service import AIService
from app.schemas.itinerary import (
    ItineraryActivity,
    ItineraryCostEstimate,
    ItineraryDay,
    ItineraryPlanContent,
)
from tests.conftest import CapturingOTPProvider


def _register_and_login(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    *,
    email: str,
    phone: str,
    department: str = "Computer Science",
) -> None:
    reg = client.post(
        "/auth/register",
        json={
            "full_name": "Aarav Mehta",
            "college": "VIT Vellore",
            "department": department,
            "year": "3rd Year",
            "email": email,
            "phone": phone,
            "role": "student",
        },
    )
    assert reg.status_code == 201
    verify = client.post(
        "/auth/verify-otp",
        json={"email": email, "otp": captured_otps.last_code},
    )
    assert verify.status_code == 200


def test_list_filter_and_get_company_details(
    client: TestClient,
    db_session: Session,
) -> None:
    seed_companies(db_session)

    all_res = client.get("/api/v1/companies")
    assert all_res.status_code == 200
    body = all_res.json()["data"]
    assert body["total"] >= 16
    assert "Bengaluru" in body["cities"]

    city_res = client.get("/api/v1/companies", params={"city": "Pune"})
    assert city_res.status_code == 200
    pune_items = city_res.json()["data"]["items"]
    assert len(pune_items) >= 2
    assert all(c["city"] == "Pune" for c in pune_items)

    search_res = client.get("/api/v1/companies", params={"q": "robotics"})
    assert search_res.status_code == 200
    assert any("AeroRobotics" in c["name"] for c in search_res.json()["data"]["items"])

    first_id = pune_items[0]["id"]
    detail_res = client.get(f"/api/v1/companies/{first_id}")
    assert detail_res.status_code == 200
    assert detail_res.json()["data"]["id"] == first_id
    assert isinstance(detail_res.json()["data"]["highlights"], list)

    missing_res = client.get("/api/v1/companies/999999")
    assert missing_res.status_code == 404


def test_recommendations_require_auth_and_rank_for_department(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    seed_companies(db_session)
    assert client.get("/api/v1/recommendations").status_code == 401

    _register_and_login(
        client,
        captured_otps,
        email="ml.student@vit.edu",
        phone="+919800000001",
        department="Computer Science",
    )

    res = client.get("/api/v1/recommendations", params={"interests": "cloud AI", "top_k": 3})
    assert res.status_code == 200
    items = res.json()["data"]
    assert len(items) == 3
    top_names = [item["company"]["name"] for item in items]
    assert any(name in top_names for name in ("CloudScale Systems India", "AeroRobotics Labs"))
    assert 0 <= items[0]["match_percent"] <= 100


def test_itinerary_generate_fallback_list_delete_and_ownership(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    seed_companies(db_session)
    # Force deterministic fallback mode for predictable testing without external network calls
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: False))

    companies = client.get("/api/v1/companies", params={"city": "Bengaluru"}).json()["data"]["items"]
    company_ids = [c["id"] for c in companies[:2]]

    _register_and_login(
        client,
        captured_otps,
        email="user1@vit.edu",
        phone="+919800000011",
    )

    status_res = client.get("/api/v1/ai/status")
    assert status_res.status_code == 200
    assert status_res.json()["data"]["ai_enabled"] is False

    gen_res = client.post(
        "/api/v1/itineraries/generate",
        json={
            "company_ids": company_ids,
            "destination_city": "Bengaluru",
            "duration_days": 2,
            "student_count": 40,
            "budget_per_student_inr": 2000,
            "focus_notes": "Embedded systems and cloud SRE",
        },
    )
    assert gen_res.status_code == 201
    created = gen_res.json()["data"]
    itinerary_id = created["id"]
    assert created["generation_mode"] == "smart_template"
    assert len(created["plan"]["days"]) == 2
    assert created["company_ids"] == company_ids

    list_res = client.get("/api/v1/itineraries")
    assert list_res.status_code == 200
    assert len(list_res.json()["data"]) == 1

    # Switch to a second user — must NOT access or delete user1's itinerary
    client.post("/auth/logout")
    _register_and_login(
        client,
        captured_otps,
        email="user2@vit.edu",
        phone="+919800000022",
    )
    assert client.get(f"/api/v1/itineraries/{itinerary_id}").status_code == 404
    assert client.delete(f"/api/v1/itineraries/{itinerary_id}").status_code == 404


def test_itinerary_generate_with_mocked_gemini_ai(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    seed_companies(db_session)
    mock_plan = ItineraryPlanContent(
        title="Gemini 1-Day Bengaluru Tech IV",
        summary="Focused robotics and cloud immersion.",
        days=[
            ItineraryDay(
                day_number=1,
                theme="AI & Cloud",
                activities=[
                    ItineraryActivity(
                        time="09:30 AM - 12:30 PM",
                        title="Lab Visit",
                        location="Bengaluru",
                        type="visit",
                        description="Guided engineering tour.",
                    )
                ],
            )
        ],
        cost_estimate=ItineraryCostEstimate(
            company_fees_inr=250,
            local_transport_inr=200,
            meals_misc_inr=300,
            total_per_student_inr=750,
        ),
        safety_checklist=["Carry ID card"],
        coordinator_tips=["Arrive 15 minutes early"],
    )

    monkeypatch.setattr(AIService, "is_configured", property(lambda self: True))
    monkeypatch.setattr(
        AIService,
        "generate_structured_itinerary",
        lambda self, data: (mock_plan, "ai", "gemini-4-hydrogen"),
    )

    first_company = client.get("/api/v1/companies").json()["data"]["items"][0]
    _register_and_login(
        client,
        captured_otps,
        email="gemini.user@vit.edu",
        phone="+919800000033",
    )

    gen_res = client.post(
        "/api/v1/itineraries/generate",
        json={
            "company_ids": [first_company["id"]],
            "destination_city": first_company["city"],
            "duration_days": 1,
            "student_count": 30,
        },
    )
    assert gen_res.status_code == 201
    data = gen_res.json()["data"]
    assert data["generation_mode"] == "ai"
    assert data["model_used"] == "gemini-4-hydrogen"
    assert json.loads(json.dumps(data["plan"]["title"])) == "Gemini 1-Day Bengaluru Tech IV"

    del_res = client.delete(f"/api/v1/itineraries/{data['id']}")
    assert del_res.status_code == 200
    assert client.get(f"/api/v1/itineraries/{data['id']}").status_code == 404
