"""Tests for multilingual voice agent, IV company decision list, and hotel bookings."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.seed_real_life import upgrade_to_real_life_catalog
from app.services.ai_service import AIService
from app.services.voice_agent_service import detect_language_code
from tests.conftest import CapturingOTPProvider


def _register_and_login(client: TestClient, captured_otps: CapturingOTPProvider) -> None:
    assert (
        client.post(
            "/auth/register",
            json={
                "full_name": "Divya Menon",
                "college": "BMSCE Bengaluru",
                "department": "AIML",
                "year": "3rd Year",
                "email": "divya@bmsce.edu",
                "phone": "+919844556677",
                "role": "student",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/auth/verify-otp",
            json={"email": "divya@bmsce.edu", "otp": captured_otps.last_code},
        ).status_code
        == 200
    )


def test_detect_indian_languages_automatically() -> None:
    assert detect_language_code("Plan a trip to Bengaluru") == "en-IN"
    assert detect_language_code("बेंगलुरु की ट्रिप प्लान करो") == "hi-IN"
    assert detect_language_code("ಬೆಂಗಳೂರು ಪ್ರವಾಸ ಯೋಜಿಸಿ") == "kn-IN"
    assert detect_language_code("சென்னை பயணம் திட்டமிடு") == "ta-IN"
    assert detect_language_code("హైదరాబాద్ ట్రిప్ ప్లాన్ చేయి") == "te-IN"
    # Explicit override wins
    assert detect_language_code("Hello there", preferred="hi-IN") == "hi-IN"


def test_iv_decision_list_and_hotel_bookings_lifecycle(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
) -> None:
    upgrade_to_real_life_catalog(db_session)
    _register_and_login(client, captured_otps)

    company = client.get("/api/v1/companies").json()["data"]["items"][0]
    hotel = client.get("/api/v1/hotels").json()["data"]["items"][0]

    # Create IV request -> pending
    req_res = client.post(
        "/api/v1/requests",
        json={
            "company_id": company["id"],
            "student_count": 40,
            "send_email": False,
        },
    )
    assert req_res.status_code == 201
    req_id = req_res.json()["data"]["id"]
    assert req_res.json()["data"]["status"] == "pending"

    list1 = client.get("/api/v1/requests").json()["data"]
    assert list1["pending_count"] == 1
    assert list1["accepted_count"] == 0

    # Students cannot manually self-accept/reject company IV decisions
    upd = client.patch(
        f"/api/v1/requests/{req_id}/status",
        json={"status": "accepted", "company_note": "Confirmed for 10 AM slot."},
    )
    assert upd.status_code == 403
    assert upd.json()["error"]["code"] == "COMPANY_APPROVAL_ONLY"

    # Only company HR via signed Magic-Link can accept
    magic_url = client.post(f"/api/v1/requests/{req_id}/magic-link").json()["data"]["magic_link_url"]
    magic_token = magic_url.rsplit("/", 1)[-1]
    hr_upd = client.post(
        f"/api/v1/hr/respond/{magic_token}",
        json={"status": "accepted", "company_note": "Confirmed for 10 AM slot."},
    )
    assert hr_upd.status_code == 200
    assert hr_upd.json()["data"]["status"] == "accepted"

    list2 = client.get("/api/v1/requests", params={"status_filter": "accepted"}).json()["data"]
    assert list2["accepted_count"] == 1
    assert len(list2["items"]) == 1

    # Hotel booking
    book_res = client.post(
        "/api/v1/bookings/hotels",
        json={
            "hotel_id": hotel["id"],
            "guest_count": 30,
            "check_in_date": "2027-02-10",
            "check_out_date": "2027-02-12",
            "send_email": False,
        },
    )
    assert book_res.status_code == 201
    booking = book_res.json()["data"]
    assert booking["rooms_needed"] == 10
    assert booking["estimated_total_inr"] == 10 * hotel["price_per_night_inr"] * 2

    conf = client.patch(
        f"/api/v1/bookings/hotels/{booking['id']}/status",
        json={"status": "confirmed"},
    )
    assert conf.status_code == 200
    assert conf.json()["data"]["status"] == "confirmed"


def test_voice_agent_email_hotel_decision_whatsapp_and_call(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    upgrade_to_real_life_catalog(db_session)
    _register_and_login(client, captured_otps)

    settings = get_settings()
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: False))

    em = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Send email to Infosys for IV", "language": "auto", "history": []},
    )
    assert em.status_code == 200
    assert em.json()["data"]["action"] == "send_company_email"
    assert em.json()["data"]["created_request_id"] is not None

    bk = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Book hotel in Bengaluru for 36 students", "language": "en-IN", "history": []},
    )
    assert bk.status_code == 200
    assert bk.json()["data"]["action"] == "book_hotel"
    assert bk.json()["data"]["created_booking_id"] is not None

    wa = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Contact Infosys on WhatsApp", "language": "en-IN", "history": []},
    )
    assert wa.status_code == 200
    assert wa.json()["data"]["action"] == "whatsapp_company"
    assert wa.json()["data"]["external_url"].startswith("https://wa.me/")

    cl = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Make a call to Infosys", "language": "en-IN", "history": []},
    )
    assert cl.status_code == 200
    assert cl.json()["data"]["action"] == "call_company"

    dec = client.post(
        "/api/v1/voice-agent/chat",
        json={"message": "Mark Infosys as accepted", "language": "en-IN", "history": []},
    )
    assert dec.status_code == 200
    assert dec.json()["data"]["action"] == "update_decision"
    # Voice agent must NOT self-accept; decision remains pending for company HR
    reqs = client.get("/api/v1/requests").json()["data"]["items"]
    assert all(r["status"] == "pending" for r in reqs)
