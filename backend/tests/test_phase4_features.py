"""Tests for Phase 4: company registration, hotels, student profile, search, and voice agent."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.seed_companies import seed_companies
from app.db.seed_hotels import seed_hotels_and_backfill
from app.services.ai_service import AIService
from tests.conftest import CapturingOTPProvider


def _register_and_login(client: TestClient, captured_otps: CapturingOTPProvider) -> None:
    assert (
        client.post(
            "/auth/register",
            json={
                "full_name": "Kiran Patel",
                "college": "SVNIT Surat",
                "department": "AIML",
                "year": "3rd Year",
                "email": "kiran@svnit.edu",
                "phone": "+919822334455",
                "role": "student",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/auth/verify-otp",
            json={"email": "kiran@svnit.edu", "otp": captured_otps.last_code},
        ).status_code
        == 200
    )


def test_company_registration_and_hotel_directory(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    seed_companies(db_session)
    seed_hotels_and_backfill(db_session)

    # Unauthenticated submission must be rejected (401)
    assert (
        client.post(
            "/api/v1/companies/register",
            json={"name": "Anon Corp"},
        ).status_code
        == 401
    )

    _register_and_login(client, captured_otps)

    # Authenticated student submits partner company -> queued for admin verification
    comp_res = client.post(
        "/api/v1/companies/register",
        json={
            "name": "Quantum Robotics Hub",
            "city": "Bengaluru",
            "state": "Karnataka",
            "industry": "Robotics & AI",
            "department_tags": "AIML, Computer Science, Robotics",
            "description": "Next-generation humanoid robotics testing facility open for colleges.",
            "visit_duration_hours": 3,
            "capacity_min": 15,
            "capacity_max": 45,
            "fee_per_student_inr": 200,
            "contact_email": "iv@quantumrobotics.example.in",
            "contact_phone": "+91 80 5555 1234",
            "website": "quantumrobotics.example.in",
            "highlights": "Humanoid lab demo; ROS2 simulation briefing",
        },
    )
    assert comp_res.status_code == 201
    created = comp_res.json()["data"]
    assert created["website"] == "https://quantumrobotics.example.in"
    assert created["contact_phone"] == "+91 80 5555 1234"
    assert created["source"] == "partner_registered"
    assert created["is_verified"] is False

    # Seeded hotels include website & contact_phone
    hotels_res = client.get("/api/v1/hotels", params={"city": "Bengaluru"})
    assert hotels_res.status_code == 200
    hotels = hotels_res.json()["data"]["items"]
    assert len(hotels) >= 2
    assert hotels[0]["website"].startswith("https://")
    assert hotels[0]["contact_phone"]


def test_student_profile_update_and_global_search(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    seed_companies(db_session)
    seed_hotels_and_backfill(db_session)
    _register_and_login(client, captured_otps)

    patch_res = client.patch(
        "/api/v1/profile",
        json={
            "full_name": "Kiran Patel",
            "college": "SVNIT Surat",
            "department": "AIML",
            "year": "4th Year",
            "roll_number": "U22AI045",
            "emergency_contact": "+919800112233",
            "preferred_city": "Bengaluru",
            "interests": "computer vision, robotics, cloud",
            "dietary_preference": "Vegetarian",
            "bio": "IV student coordinator interested in AI hardware.",
        },
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()["data"]
    assert updated["roll_number"] == "U22AI045"
    assert updated["preferred_city"] == "Bengaluru"
    assert updated["dietary_preference"] == "Vegetarian"

    # Global search finds companies, hotels, and app pages
    search_res = client.get("/api/v1/search", params={"q": "Bengaluru"})
    assert search_res.status_code == 200
    categories = {item["category"] for item in search_res.json()["data"]["items"]}
    assert "company" in categories
    assert "hotel" in categories


def test_voice_agent_answers_and_plans_trip(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    seed_companies(db_session)
    seed_hotels_and_backfill(db_session)
    _register_and_login(client, captured_otps)

    # Use deterministic local mode during unit tests (no network calls)
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: False))

    hotel_q = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Show me good hotels in Bengaluru", "history": []},
    )
    assert hotel_q.status_code == 200
    assert hotel_q.json()["data"]["action"] == "navigate"
    assert "/hotels" in hotel_q.json()["data"]["action_route"]

    plan_q = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Plan a 2-day Pune trip for 35 students", "history": []},
    )
    assert plan_q.status_code == 200
    plan_data = plan_q.json()["data"]
    assert plan_data["action"] == "generate_itinerary"
    assert plan_data["created_itinerary_id"] is not None

    trip_q = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Create trip to Chennai for our class", "history": []},
    )
    assert trip_q.status_code == 200
    trip_data = trip_q.json()["data"]
    assert trip_data["action"] == "create_trip"
    assert trip_data["created_trip_id"] is not None
    assert len(trip_data["created_join_code"]) == 8
