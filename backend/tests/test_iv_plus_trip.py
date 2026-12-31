"""Tests for merged IV + Tourist Trip Auto-Planner, Route Optimizer, and Tourist Places API."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.seed_geo_coords import backfill_geo_coords
from app.db.seed_real_life import upgrade_to_real_life_catalog
from app.db.seed_tourist_places import seed_tourist_places
from app.services.ai_service import AIService
from tests.conftest import CapturingOTPProvider


def _auth(client: TestClient, captured_otps: CapturingOTPProvider) -> None:
    assert (
        client.post(
            "/auth/register",
            json={
                "full_name": "Arjun Mehta",
                "college": "VIT Pune",
                "department": "Mechanical",
                "year": "3rd Year",
                "email": "arjun@vitpune.edu",
                "phone": "+919811223344",
                "role": "student",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/auth/verify-otp",
            json={"email": "arjun@vitpune.edu", "otp": captured_otps.last_code},
        ).status_code
        == 200
    )


def test_tourist_places_catalog_and_merged_modes(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    upgrade_to_real_life_catalog(db_session)
    backfill_geo_coords(db_session)
    added = seed_tourist_places(db_session)
    assert added >= 20

    # Idempotent re-seed
    assert seed_tourist_places(db_session) == 0

    settings = get_settings()
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: False))

    # Public tourist places listing
    tp = client.get("/api/v1/tourist-places", params={"city": "Pune"})
    assert tp.status_code == 200
    assert tp.json()["data"]["total"] >= 3

    _auth(client, captured_otps)

    # 1. IV + Tourist Trip (merged) with natural-language prompt extraction
    merged = client.post(
        "/api/v1/auto-plan",
        json={
            "prompt": "3 days in Pune for 45 mechanical students under ₹4,000 with forts",
            "trip_mode": "iv_only",  # overridden by natural prompt detecting "forts" -> iv_plus_trip
            "destination_city": "Bengaluru",  # overridden by "Pune"
            "duration_days": 1,  # overridden by "3 days"
            "student_count": 20,  # overridden by "45 students"
            "budget_per_student_inr": 2000,
            "use_prompt_override": True,
        },
    )
    assert merged.status_code == 201, merged.text
    d = merged.json()["data"]
    assert d["trip_mode"] == "iv_plus_trip"
    assert d["selected_companies"]
    assert d["selected_companies"][0]["city"] == "Pune"
    assert len(d["nearby_tourist_places"]) >= 2
    assert len(d["hotel_suggestions"]) >= 2
    assert len(d["route_plan"]["stops"]) >= 3
    assert "google.com/maps/dir/" in d["route_plan"]["google_maps_directions_url"]
    assert len(d["agent_steps"]) == 6

    # 2. Trip-Only mode drafts ZERO company requests
    trip_only = client.post(
        "/api/v1/auto-plan",
        json={
            "prompt": "Relaxing sightseeing weekend",
            "trip_mode": "trip_only",
            "destination_city": "Bengaluru",
            "duration_days": 2,
            "student_count": 30,
            "budget_per_student_inr": 3500,
        },
    )
    assert trip_only.status_code == 201, trip_only.text
    t_data = trip_only.json()["data"]
    assert t_data["trip_mode"] == "trip_only"
    assert t_data["selected_companies"] == []
    assert t_data["drafted_request_ids"] == []
    assert len(t_data["nearby_tourist_places"]) >= 2

    # 3. IV-Only mode includes ZERO tourist places
    iv_only = client.post(
        "/api/v1/auto-plan",
        json={
            "trip_mode": "iv_only",
            "destination_city": "Chennai",
            "duration_days": 2,
            "student_count": 40,
            "budget_per_student_inr": 3000,
        },
    )
    assert iv_only.status_code == 201, iv_only.text
    i_data = iv_only.json()["data"]
    assert i_data["trip_mode"] == "iv_only"
    assert i_data["nearby_tourist_places"] == []
    assert len(i_data["selected_companies"]) >= 1
    assert len(i_data["drafted_request_ids"]) >= 1
