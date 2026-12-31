"""Unit tests for CampusIV Gemini Studio endpoints and fallback resilience."""

from __future__ import annotations

import json
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import gemini_rate_limiter
from app.db.seed_real_life import upgrade_to_real_life_catalog
from app.services.ai_service import AIService
from tests.conftest import CapturingOTPProvider


def _auth(client: TestClient, captured_otps: CapturingOTPProvider) -> None:
    assert (
        client.post(
            "/auth/register",
            json={
                "full_name": "Rohan Verma",
                "college": "RVCE Bengaluru",
                "department": "AIML",
                "year": "3rd Year",
                "email": "rohan@rvce.edu",
                "phone": "+919900112233",
                "role": "student",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/auth/verify-otp",
            json={"email": "rohan@rvce.edu", "otp": captured_otps.last_code},
        ).status_code
        == 200
    )


def test_gemini_studio_status_and_fallbacks(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    gemini_rate_limiter.reset()
    upgrade_to_real_life_catalog(db_session)
    _auth(client, captured_otps)

    settings = get_settings()
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: False))

    st = client.get("/api/v1/gemini/status")
    assert st.status_code == 200
    assert st.json()["data"]["primary_model"] == "gemini-helium"

    company = client.get("/api/v1/companies").json()["data"]["items"][0]

    # Chat fallback
    chat = client.post("/api/v1/gemini/chat", json={"message": "Tips for Bengaluru IV?"})
    assert chat.status_code == 200
    assert chat.json()["data"]["generation_mode"] == "smart_fallback"

    # Company brief fallback
    brief = client.post("/api/v1/gemini/company-brief", json={"company_id": company["id"]})
    assert brief.status_code == 200
    assert brief.json()["data"]["company_name"] == company["name"]
    assert len(brief.json()["data"]["smart_questions_to_ask"]) >= 3

    # Prep checklist fallback
    chk = client.post(
        "/api/v1/gemini/prep-checklist",
        json={"destination_city": "Bengaluru", "duration_days": 2, "travel_month": "February"},
    )
    assert chk.status_code == 200
    assert len(chk.json()["data"]["packing_list"]) >= 4
    assert len(chk.json()["data"]["documents_required"]) >= 4

    # Budget advisor fallback
    bud = client.post(
        "/api/v1/gemini/budget-advisor",
        json={
            "destination_city": "Bengaluru",
            "duration_days": 2,
            "student_count": 40,
            "budget_per_student_inr": 3000,
        },
    )
    assert bud.status_code == 200
    assert bud.json()["data"]["estimated_cohort_total_inr"] == (
        bud.json()["data"]["estimated_per_student_inr"] * 40
    )


def test_gemini_studio_mocked_stateful_chat_and_grounding_fallback(
    client: TestClient,
    captured_otps: CapturingOTPProvider,
    db_session: Session,
    monkeypatch,
) -> None:
    gemini_rate_limiter.reset()
    upgrade_to_real_life_catalog(db_session)
    _auth(client, captured_otps)

    calls: list[dict] = []

    class FakeInteractions:
        def create(self, **kwargs):
            calls.append(kwargs)
            if "tools" in kwargs:
                # Simulate search grounding quota error -> must gracefully fall back
                raise RuntimeError("429 quota exceeded on google_search")
            if "Return ONLY valid JSON" in kwargs.get("input", ""):
                return SimpleNamespace(
                    id="int-brief-1",
                    output_text=json.dumps(
                        {
                            "overview": "Great AI engineering campus.",
                            "recent_focus_areas": ["Cloud", "GenAI"],
                            "tour_expectations": ["Lab demo"],
                            "smart_questions_to_ask": ["How do you evaluate LLMs?"],
                            "career_paths": ["ML Engineer"],
                            "dress_and_entry_tips": ["Carry college ID"],
                        }
                    ),
                    steps=[],
                )
            ann = SimpleNamespace(
                type="url_citation",
                url="https://www.infosys.com",
                title="infosys.com",
            )
            step = SimpleNamespace(
                type="model_output",
                content=[SimpleNamespace(type="text", text="Visit Infosys.", annotations=[ann])],
            )
            return SimpleNamespace(
                id="int-chat-2" if kwargs.get("previous_interaction_id") else "int-chat-1",
                output_text="Bring college ID and closed shoes for Infosys Bengaluru.",
                steps=[step],
            )

    fake_client = SimpleNamespace(interactions=FakeInteractions())
    monkeypatch.setattr(AIService, "is_configured", property(lambda self: True))
    monkeypatch.setattr(AIService, "_get_client", lambda self: fake_client)

    # Turn 1 with web search enabled -> falls back smoothly after tool error
    r1 = client.post(
        "/api/v1/gemini/chat",
        json={"message": "What should we carry to Infosys?", "use_web_search": True},
    )
    assert r1.status_code == 200
    d1 = r1.json()["data"]
    assert d1["generation_mode"] == "ai"
    assert d1["model_used"] == "gemini-helium"
    assert d1["interaction_id"] == "int-chat-1"
    assert "quota" in d1["grounding_note"].lower()
    assert d1["citations"][0]["url"] == "https://www.infosys.com"

    # Turn 2 passes previous_interaction_id cleanly
    r2 = client.post(
        "/api/v1/gemini/chat",
        json={
            "message": "And what about lunch?",
            "previous_interaction_id": d1["interaction_id"],
        },
    )
    assert r2.status_code == 200
    assert r2.json()["data"]["interaction_id"] == "int-chat-2"
    assert calls[-1]["previous_interaction_id"] == "int-chat-1"

    # Structured AI company brief
    company = client.get("/api/v1/companies").json()["data"]["items"][0]
    b = client.post("/api/v1/gemini/company-brief", json={"company_id": company["id"]})
    assert b.status_code == 200
    assert b.json()["data"]["generation_mode"] == "ai"
    assert b.json()["data"]["smart_questions_to_ask"] == ["How do you evaluate LLMs?"]
