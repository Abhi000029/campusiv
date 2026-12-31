"""Multilingual Conversational Voice Agent powered by Gemini + live CampusIV actions.

Supports auto language detection & explicit selection for Indian regional languages
(Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali, Gujarati, English).
Executes real backend actions: full AI trip planning, company outreach email (SMTP),
hotel booking requests, company IV decision updates, trip creation, and Call/WhatsApp launchers.
"""

from __future__ import annotations

import json
import logging
import re
import secrets
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal
from urllib.parse import quote

from sqlalchemy import desc, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.security import utc_now
from app.models.company import Company
from app.models.hotel import Hotel
from app.models.itinerary import Itinerary
from app.models.iv_request import IVDecisionStatus, IVRequest
from app.models.trip import ConsentStatus, MemberRole, Trip, TripMember, TripStatus
from app.models.user import User
from app.routers.decisions import build_and_create_hotel_booking, build_and_create_iv_request
from app.services.ai_service import AIService, ItineraryGenerationInput

logger = logging.getLogger(__name__)

JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

LANGUAGE_NAMES: dict[str, str] = {
    "en-IN": "English (India)",
    "hi-IN": "Hindi",
    "kn-IN": "Kannada",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "bn-IN": "Bengali",
    "gu-IN": "Gujarati",
}

VoiceActionType = Literal[
    "none",
    "generate_itinerary",
    "create_trip",
    "send_company_email",
    "book_hotel",
    "update_decision",
    "call_company",
    "whatsapp_company",
    "navigate",
]


@dataclass(frozen=True)
class VoiceAgentResult:
    reply_text: str
    detected_language: str
    action: VoiceActionType
    action_label: str | None = None
    action_route: str | None = None
    external_url: str | None = None
    external_label: str | None = None
    model_used: str | None = None
    created_itinerary_id: int | None = None
    created_trip_id: int | None = None
    created_join_code: str | None = None
    created_request_id: int | None = None
    created_booking_id: int | None = None


def detect_language_code(text: str, preferred: str = "auto") -> str:
    """Detect Indian language from Unicode script or honor explicit user selection."""
    if preferred and preferred != "auto" and preferred in LANGUAGE_NAMES:
        return preferred

    for ch in text:
        code = ord(ch)
        if 0x0C80 <= code <= 0x0CFF:
            return "kn-IN"  # Kannada
        if 0x0B80 <= code <= 0x0BFF:
            return "ta-IN"  # Tamil
        if 0x0C00 <= code <= 0x0C7F:
            return "te-IN"  # Telugu
        if 0x0D00 <= code <= 0x0D7F:
            return "ml-IN"  # Malayalam
        if 0x0980 <= code <= 0x09FF:
            return "bn-IN"  # Bengali
        if 0x0A80 <= code <= 0x0AFF:
            return "gu-IN"  # Gujarati
        if 0x0900 <= code <= 0x097F:
            return "hi-IN"  # Devanagari (Hindi/Marathi)

    return "en-IN"


def _extract_json(raw: str) -> dict:
    cleaned = raw.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def _new_join_code(db: Session) -> str:
    for _ in range(15):
        code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))
        if not db.execute(select(Trip.id).where(Trip.join_code == code)).scalar_one_or_none():
            return code
    return "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))


def _match_company(
    text: str,
    companies: list[Company],
    company_id: int | None = None,
    city: str | None = None,
) -> Company | None:
    if company_id:
        exact = next((c for c in companies if c.id == company_id), None)
        if exact:
            return exact
    low = text.lower()
    for c in companies:
        first_word = c.name.lower().split()[0]
        if c.name.lower() in low or (len(first_word) >= 3 and first_word in low):
            return c
    if city:
        in_city = next((c for c in companies if c.city.lower() == city.lower()), None)
        if in_city:
            return in_city
    return companies[0] if companies else None


def _match_hotel(
    text: str,
    hotels: list[Hotel],
    hotel_id: int | None = None,
    city: str | None = None,
    max_price: int | None = None,
) -> Hotel | None:
    if hotel_id:
        exact = next((h for h in hotels if h.id == hotel_id), None)
        if exact:
            return exact
    low = text.lower()
    for h in hotels:
        if h.name.lower() in low:
            return h
    candidates = hotels
    if city:
        city_matches = [h for h in hotels if h.city.lower() == city.lower()]
        if city_matches:
            candidates = city_matches
    if max_price:
        under = [h for h in candidates if h.price_per_night_inr <= max_price]
        if under:
            candidates = under
    return sorted(candidates, key=lambda h: h.price_per_night_inr)[0] if candidates else None


def _local_fallback(
    message: str,
    user: User,
    companies: list[Company],
    hotels: list[Hotel],
) -> dict:
    low = message.lower()
    city_match = next(
        (c.city for c in companies if c.city.lower() in low),
        user.preferred_city or "Bengaluru",
    )

    if "whatsapp" in low or "whats app" in low:
        comp = _match_company(message, companies, city=city_match)
        return {
            "reply": f"I've prepared a WhatsApp inquiry message for {comp.name if comp else 'the company'}. Tap the WhatsApp button to open and send it.",
            "action": "whatsapp_company",
            "company_id": comp.id if comp else None,
        }

    if "call" in low or "phone" in low or "dial" in low:
        comp = _match_company(message, companies, city=city_match)
        return {
            "reply": f"Ready to connect you with {comp.name if comp else 'the company'}.",
            "action": "call_company",
            "company_id": comp.id if comp else None,
        }

    if any(k in low for k in ("send email", "mail ", "email ", "request iv")):
        comp = _match_company(message, companies, city=city_match)
        return {
            "reply": f"Sending an official IV request email to {comp.name if comp else 'the company'} and adding it to your Decision List as Pending.",
            "action": "send_company_email",
            "company_id": comp.id if comp else None,
            "students": 40,
        }

    if any(k in low for k in ("book hotel", "reserve hotel", "book room", "book stay")):
        hotel = _match_hotel(message, hotels, city=city_match)
        return {
            "reply": f"Creating a group hotel booking request at {hotel.name if hotel else 'the hotel'} matching your cohort details.",
            "action": "book_hotel",
            "hotel_id": hotel.id if hotel else None,
            "city": city_match,
            "guests": 40,
        }

    if any(k in low for k in ("accept", "reject", "pending", "decision")):
        comp = _match_company(message, companies, city=city_match)
        status_val = "accepted" if "accept" in low else ("rejected" if "reject" in low else "pending")
        if "decision" in low and not any(k in low for k in ("accept", "reject", "mark")):
            return {
                "reply": "Opening your Company IV Decision List showing accepted, rejected, and pending requests.",
                "action": "navigate",
                "route": "/decisions",
                "action_label": "Open IV Decisions",
            }
        return {
            "reply": f"Updating {comp.name if comp else 'company'} to {status_val} on your Decision List.",
            "action": "update_decision",
            "company_id": comp.id if comp else None,
            "decision_status": status_val,
        }

    if any(k in low for k in ("hotel", "stay", "lodge", "room")):
        return {
            "reply": f"Opening verified group-friendly hotels in {city_match} with official websites and maps.",
            "action": "navigate",
            "route": f"/hotels?q={city_match}",
            "action_label": f"View {city_match} Hotels",
        }

    if any(k in low for k in ("auto plan", "auto-plan", "whole trip", "iv plus trip", "iv and trip", "tourist", "route")):
        days_m = re.search(r"(\d+)\s*-?\s*day", low)
        stu_m = re.search(r"(\d+)\s*(?:student|people|member)", low)
        return {
            "reply": (
                f"Opening Auto-Plan Whole Trip for {city_match} "
                f"({int(days_m.group(1)) if days_m else 2} days, "
                f"{int(stu_m.group(1)) if stu_m else 40} students) with nearby tourist places, "
                "optimized route map, top 3 hotels, and Gemini itinerary!"
            ),
            "action": "navigate",
            "route": f"/auto-plan?q={quote(message[:160])}",
            "action_label": f"Auto-Plan {city_match} IV + Trip",
        }

    if any(k in low for k in ("plan", "itinerary", "schedule")):
        days_m = re.search(r"(\d+)\s*-?\s*day", low)
        stu_m = re.search(r"(\d+)\s*(?:student|people|member)", low)
        return {
            "reply": f"Planning your complete {city_match} Industrial Visit using your {user.department} profile.",
            "action": "generate_itinerary",
            "city": city_match,
            "days": max(1, min(5, int(days_m.group(1)))) if days_m else 2,
            "students": max(5, min(200, int(stu_m.group(1)))) if stu_m else 40,
        }

    if any(k in low for k in ("create trip", "new trip", "start trip")):
        return {
            "reply": f"Creating a new group trip to {city_match} with a shareable join code.",
            "action": "create_trip",
            "city": city_match,
            "days": 2,
            "students": 40,
        }

    return {
        "reply": (
            "Hi! I understand English, Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali, and Gujarati. "
            "Ask me to plan your whole trip, send an email to a company, book a hotel, call or WhatsApp a company, "
            "or update your IV decision list."
        ),
        "action": "none",
    }


class VoiceAgentService:
    """Executes multilingual voice/text planning, outreach, booking, and decision workflows."""

    def __init__(self) -> None:
        self.settings = get_settings()

    def handle_message(
        self,
        db: Session,
        *,
        user: User,
        message: str,
        history: list[dict[str, str]],
        preferred_language: str = "auto",
    ) -> VoiceAgentResult:
        lang_code = detect_language_code(message, preferred_language)
        lang_name = LANGUAGE_NAMES.get(lang_code, "English (India)")

        companies = list(db.execute(select(Company).where(Company.is_verified.is_(True))).scalars().all())
        hotels = list(db.execute(select(Hotel).where(Hotel.is_verified.is_(True))).scalars().all())

        decision: dict | None = None
        model_used: str | None = None

        if self.settings.ai_api_key.strip():
            company_catalog = "\n".join(
                f"- id={c.id} | {c.name} | {c.city} | {c.industry} | email {c.contact_email} | phone {c.contact_phone or 'via website'} | web {c.website}"
                for c in companies[:24]
            )
            hotel_catalog = "\n".join(
                f"- id={h.id} | {h.name} | {h.city} | ₹{h.price_per_night_inr}/night | cap {h.max_group_capacity} | phone {h.contact_phone or 'via website'} | web {h.website}"
                for h in hotels[:20]
            )
            recent_turns = "\n".join(
                f"{t.get('role', 'user').upper()}: {t.get('content', '')[:280]}"
                for t in history[-6:]
            )

            prompt = f"""You are "IV Buddy", a warm, smart female Voice Assistant inside CampusIV (AI college Industrial Visit & Trip Planning platform in India).
CRITICAL LANGUAGE RULE:
- User selected/detected language: {lang_name} ({lang_code}).
- If the user wrote/spoke in Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali, or Gujarati (native script OR transliterated Hinglish/Kanglish/Tanglish), write "reply" naturally in that same language ({lang_name})!
- Keep "reply" concise (2-3 natural spoken sentences, no markdown, no asterisks).

Student Profile:
- Name: {user.full_name}, Role: {user.role.value}
- College: {user.college}, Dept: {user.department}, Year: {user.year}
- Preferred City: {user.preferred_city or 'any'}, Interests: {user.interests or 'general'}, Diet: {user.dietary_preference or 'standard'}

Real-Life Companies:
{company_catalog}

Real-Life Hotels:
{hotel_catalog}

Recent Conversation:
{recent_turns}

User Message: "{message}"

Return ONLY valid JSON:
{{
  "reply": "concise spoken reply in {lang_name}",
  "detected_language": "en-IN | hi-IN | kn-IN | ta-IN | te-IN | ml-IN | mr-IN | bn-IN | gu-IN",
  "action": "none" | "generate_itinerary" | "create_trip" | "send_company_email" | "book_hotel" | "update_decision" | "call_company" | "whatsapp_company" | "navigate",
  "city": "city name",
  "days": 2,
  "students": 40,
  "guests": 40,
  "max_price": null,
  "company_id": null,
  "company_ids": [],
  "hotel_id": null,
  "decision_status": "pending" | "accepted" | "rejected",
  "title": "short title",
  "route": "/decisions or /hotels or /companies or /companies/register or /planner or /trips or /profile or /itineraries",
  "action_label": "short button label"
}}

Action guidance:
- Plan whole trip / itinerary -> "generate_itinerary"
- Create group trip / join code / roster -> "create_trip"
- Send email / contact company by email -> "send_company_email" (set company_id!)
- Book / reserve hotel matching student requirements -> "book_hotel" (set hotel_id or city/max_price/guests!)
- Mark company accepted / rejected / pending -> "update_decision" (set company_id + decision_status!)
- Make a call to company -> "call_company" (set company_id!)
- Contact company on WhatsApp -> "whatsapp_company" (set company_id!)
- Open a page / show decision list / show hotels -> "navigate"
- Answer doubts about CampusIV, companies, fees, dress code, hotels -> "none"."""

            ai_svc = AIService()
            client = ai_svc._get_client()
            candidate_models = list(
                dict.fromkeys([self.settings.ai_model, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])
            )
            for model_name in candidate_models:
                try:
                    interaction = client.interactions.create(model=model_name, input=prompt)
                    decision = _extract_json(interaction.output_text or "")
                    model_used = model_name
                    if decision.get("detected_language") in LANGUAGE_NAMES and preferred_language == "auto":
                        lang_code = decision["detected_language"]
                    break
                except Exception as exc:
                    logger.warning("Voice agent model '%s' failed (%s).", model_name, type(exc).__name__)

        if decision is None:
            decision = _local_fallback(message, user, companies, hotels)
            model_used = "local_assistant"

        action: VoiceActionType = decision.get("action", "none")
        valid_actions = {
            "none", "generate_itinerary", "create_trip", "send_company_email",
            "book_hotel", "update_decision", "call_company", "whatsapp_company", "navigate",
        }
        if action not in valid_actions:
            action = "none"
        reply_text = str(decision.get("reply") or "I'm ready to help you plan your CampusIV trip.").strip()

        # --- Execute Real Backend Actions ---
        if action == "send_company_email":
            comp = _match_company(message, companies, decision.get("company_id"), decision.get("city"))
            if comp is None:
                return VoiceAgentResult(reply_text="I could not find that company yet. Please register it first.", detected_language=lang_code, action="navigate", action_label="Register Company", action_route="/companies/register", model_used=model_used)
            students = max(5, min(250, int(decision.get("students") or 40)))
            req = build_and_create_iv_request(
                db, user=user, company=comp, student_count=students, send_email=True, channel="email"
            )
            return VoiceAgentResult(
                reply_text=f"{reply_text} Logged {comp.name} as Pending in your IV Decision List.",
                detected_language=lang_code,
                action="send_company_email",
                action_label="Open IV Decision List",
                action_route="/decisions",
                model_used=model_used,
                created_request_id=req.id,
            )

        if action == "book_hotel":
            max_price = decision.get("max_price")
            hotel = _match_hotel(
                message,
                hotels,
                decision.get("hotel_id"),
                decision.get("city"),
                int(max_price) if isinstance(max_price, (int, float)) else None,
            )
            if hotel is None:
                return VoiceAgentResult(reply_text="No matching hotel found yet.", detected_language=lang_code, action="navigate", action_label="Browse Hotels", action_route="/hotels", model_used=model_used)
            guests = max(1, min(300, int(decision.get("guests") or decision.get("students") or 40)))
            booking = build_and_create_hotel_booking(
                db, user=user, hotel=hotel, guest_count=guests, special_requirements=message[:240], send_email=True
            )
            return VoiceAgentResult(
                reply_text=f"{reply_text} Requested {booking.rooms_needed} rooms at {hotel.name} (est. ₹{booking.estimated_total_inr:,}).",
                detected_language=lang_code,
                action="book_hotel",
                action_label="View Hotel Bookings",
                action_route="/hotels",
                external_url=hotel.website or None,
                external_label=f"Open {hotel.name} Website" if hotel.website else None,
                model_used=model_used,
                created_booking_id=booking.id,
            )

        if action == "update_decision":
            comp = _match_company(message, companies, decision.get("company_id"), decision.get("city"))
            comp_label = comp.name if comp else "the company"
            return VoiceAgentResult(
                reply_text=(
                    f"Only {comp_label}'s HR team can accept, reject, or change an IV decision. "
                    "Open your Decision List and share their secure HR Magic Link so they can respond directly."
                ),
                detected_language=lang_code,
                action="update_decision",
                action_label="Open Decision List (Share HR Link)",
                action_route="/decisions",
                model_used=model_used,
            )

        if action == "call_company":
            comp = _match_company(message, companies, decision.get("company_id"), decision.get("city"))
            if comp and comp.contact_phone:
                dial = re.sub(r"[^\d+]", "", comp.contact_phone)
                return VoiceAgentResult(
                    reply_text=f"Launching your dialer for {comp.name} at {comp.contact_phone}. Please confirm the call on your device.",
                    detected_language=lang_code,
                    action="call_company",
                    action_label="Open IV Decisions",
                    action_route="/decisions",
                    external_url=f"tel:{dial}",
                    external_label=f"Call {comp.name}",
                    model_used=model_used,
                )
            if comp:
                return VoiceAgentResult(
                    reply_text=(
                        f"I don't have a verified direct phone number for {comp.name} yet, "
                        "so I cannot place an automatic call. I can email their official desk or open their website contact page for you."
                    ),
                    detected_language=lang_code,
                    action="call_company",
                    action_label="Send IV Email Instead",
                    action_route="/decisions",
                    external_url=comp.website or None,
                    external_label=f"Open {comp.name} Website" if comp.website else None,
                    model_used=model_used,
                )

        if action == "whatsapp_company":
            comp = _match_company(message, companies, decision.get("company_id"), decision.get("city"))
            if comp:
                text_body = (
                    f"Hello Team {comp.name}, I am {user.full_name} from {user.college} "
                    f"({user.department}, {user.year}). We would like to request an Industrial Visit "
                    f"slot for our batch. Please share availability and guidelines. Contact: {user.email}."
                )
                digits = re.sub(r"\D", "", comp.contact_phone or "")
                if len(digits) == 10:
                    digits = f"91{digits}"
                wa_url = (
                    f"https://wa.me/{digits}?text={quote(text_body)}"
                    if digits
                    else f"https://wa.me/?text={quote(text_body)}"
                )
                return VoiceAgentResult(
                    reply_text=f"I prepared a WhatsApp IV inquiry for {comp.name}. Tap the WhatsApp button to send it right away.",
                    detected_language=lang_code,
                    action="whatsapp_company",
                    action_label="Log in Decision List",
                    action_route="/decisions",
                    external_url=wa_url,
                    external_label=f"Open WhatsApp for {comp.name}",
                    model_used=model_used,
                )

        if action == "generate_itinerary":
            city = str(decision.get("city") or user.preferred_city or "Bengaluru").strip()
            days = max(1, min(5, int(decision.get("days") or 2)))
            students = max(5, min(200, int(decision.get("students") or 40)))
            raw_ids = decision.get("company_ids") or []
            chosen = [c for c in companies if c.id in raw_ids][:4]
            if not chosen:
                chosen = [c for c in companies if c.city.lower() == city.lower()][:2] or companies[:2]
            city = chosen[0].city

            plan, gen_mode, gen_model = AIService().generate_structured_itinerary(
                ItineraryGenerationInput(
                    department=user.department,
                    year=user.year,
                    destination_city=city,
                    duration_days=days,
                    student_count=students,
                    companies=chosen,
                    focus_notes=f"{user.interests} {message[:200]}".strip(),
                )
            )
            record = Itinerary(
                user_id=user.id,
                title=plan.title[:180],
                destination_city=city,
                department=user.department,
                year=user.year,
                duration_days=days,
                student_count=students,
                budget_per_student_inr=None,
                company_ids_json=json.dumps([c.id for c in chosen]),
                itinerary_json=plan.model_dump_json(),
                generation_mode=gen_mode,
                model_used=gen_model,
                created_at=utc_now(),
            )
            db.add(record)
            db.commit()
            db.refresh(record)
            return VoiceAgentResult(
                reply_text=f"{reply_text} Your itinerary '{record.title}' is saved (est. ₹{plan.cost_estimate.total_per_student_inr}/student).",
                detected_language=lang_code,
                action="generate_itinerary",
                action_label="Open Saved Itineraries",
                action_route="/itineraries",
                model_used=gen_model or model_used,
                created_itinerary_id=record.id,
            )

        if action == "create_trip":
            city = str(decision.get("city") or user.preferred_city or "Bengaluru").strip()
            days = max(1, min(5, int(decision.get("days") or 2)))
            students = max(5, min(200, int(decision.get("students") or 40)))
            title = str(decision.get("title") or f"{city} {user.department} IV Trip")[:180]
            start_dt = date.today() + timedelta(days=14)
            end_dt = start_dt + timedelta(days=days - 1)
            now = utc_now()
            join_code = _new_join_code(db)
            trip = Trip(
                title=title,
                destination_city=city,
                start_date=start_dt.isoformat(),
                end_date=end_dt.isoformat(),
                max_students=students,
                join_code=join_code,
                status=TripStatus.DRAFT,
                notes=f"Created via Voice Agent: {message[:200]}",
                created_by_id=user.id,
                created_at=now,
                updated_at=now,
            )
            db.add(trip)
            db.flush()
            db.add(
                TripMember(
                    trip_id=trip.id,
                    user_id=user.id,
                    member_role=MemberRole.LEAD,
                    consent_status=ConsentStatus.VERIFIED,
                    consent_note="Trip creator",
                    emergency_contact=user.emergency_contact or user.phone,
                    joined_at=now,
                )
            )
            db.commit()
            db.refresh(trip)
            return VoiceAgentResult(
                reply_text=f"{reply_text} Join code: {', '.join(join_code)}.",
                detected_language=lang_code,
                action="create_trip",
                action_label="Open Trip & Roster",
                action_route=f"/trips/{trip.id}",
                model_used=model_used,
                created_trip_id=trip.id,
                created_join_code=join_code,
            )

        if action == "navigate":
            route = str(decision.get("route") or "/companies")
            if not route.startswith("/"):
                route = "/dashboard"
            return VoiceAgentResult(
                reply_text=reply_text,
                detected_language=lang_code,
                action="navigate",
                action_label=str(decision.get("action_label") or "Open Page"),
                action_route=route,
                model_used=model_used,
            )

        return VoiceAgentResult(
            reply_text=reply_text,
            detected_language=lang_code,
            action="none",
            model_used=model_used,
        )
