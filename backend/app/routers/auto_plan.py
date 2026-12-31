"""One-click AI Autonomous IV + Tourist Trip Orchestrator.

Supports 3 modes:
- ``iv_only``: Industrial visits + hotel stay + route + HR Magic-Link drafts.
- ``iv_plus_trip``: Merged IV + nearest tourist landmarks near each company.
- ``trip_only``: Pure college sightseeing trip (zero company requests drafted).

Chains:
1. Natural-language prompt constraint extraction (optional single-sentence input)
2. Constraint-aware company selection (TF-IDF + department + capacity + city)
3. Nearest tourist places matching relative to selected companies (or hotel)
4. Top 3 hotel recommendations (Best Match, Most Budget-Friendly, Top Rated)
5. Nearest-neighbor multi-stop route optimizer + Google Maps multi-waypoint link
6. Structured itinerary (Gemini with fast fallback) + trip + join code
7. Pending drafts (HR Magic-Link requests + hotel booking draft; email kept safe until confirmed)
"""

from __future__ import annotations

import json
import math
import secrets
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.db.session import get_db
from app.models.company import Company
from app.models.hotel import Hotel
from app.models.itinerary import Itinerary
from app.models.tourist_place import TouristPlace
from app.models.trip import ConsentStatus, MemberRole, Trip, TripMember, TripStatus
from app.models.user import User
from app.routers.decisions import build_and_create_hotel_booking, build_and_create_iv_request
from app.routers.deps import get_current_user
from app.routers.tourist_places import TouristPlacePublic
from app.schemas.common import ApiResponse
from app.schemas.company import CompanyPublic
from app.schemas.hotel import HotelPublic
from app.schemas.itinerary import (
    ItineraryActivity,
    ItineraryCostEstimate,
    ItineraryDay,
    ItineraryPlanContent,
)
from app.services.ai_service import AIService, ItineraryGenerationInput
from app.services.recommendation_service import CompanyRecommendationService
from app.services.route_optimizer import (
    RoutePlan,
    TripMode,
    build_optimized_route,
    haversine_km,
    parse_natural_trip_prompt,
    pick_nearby_tourist_places,
)

router = APIRouter(prefix="/auto-plan", tags=["AI Auto-Planner"])

JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def _new_join_code(db: Session) -> str:
    for _ in range(15):
        code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))
        if not db.execute(select(Trip.id).where(Trip.join_code == code)).scalar_one_or_none():
            return code
    return "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))


class AutoPlanRequest(BaseModel):
    prompt: str = Field(default="", max_length=500)
    trip_mode: TripMode = "iv_plus_trip"
    destination_city: str = Field(default="Bengaluru", min_length=2, max_length=80)
    duration_days: int = Field(default=2, ge=1, le=7)
    student_count: int = Field(default=40, ge=5, le=250)
    budget_per_student_inr: int = Field(default=3500, ge=500, le=50000)
    start_date: str = Field(default="", max_length=16)
    dietary_preference: str = Field(default="", max_length=40)
    use_prompt_override: bool = False


class HotelSuggestion(BaseModel):
    label: str
    hotel: HotelPublic
    distance_km: float | None = None
    rooms_needed: int
    estimated_total_inr: int
    per_student_stay_inr: int


class NearbyTouristItem(BaseModel):
    place: TouristPlacePublic
    distance_from_company_km: float


class AutoPlanStep(BaseModel):
    step: int
    title: str
    detail: str
    status: Literal["done", "skipped"] = "done"


class AutoPlanSummary(BaseModel):
    trip_mode: TripMode
    trip_id: int
    trip_title: str
    join_code: str
    itinerary_id: int
    generation_mode: str
    model_used: str | None
    selected_companies: list[CompanyPublic]
    selected_hotel: HotelPublic | None
    hotel_suggestions: list[HotelSuggestion] = Field(default_factory=list)
    hotel_distance_km: float | None
    nearby_tourist_places: list[NearbyTouristItem] = Field(default_factory=list)
    route_plan: RoutePlan
    agent_steps: list[AutoPlanStep] = Field(default_factory=list)
    booking_id: int | None
    drafted_request_ids: list[int]
    estimated_total_per_student_inr: int
    start_date: str
    end_date: str
    message_note: str


def _build_trip_only_itinerary(
    *,
    city: str,
    duration_days: int,
    student_count: int,
    hotel: Hotel | None,
    places: list[TouristPlace],
) -> ItineraryPlanContent:
    """Deterministic sightseeing-only itinerary when trip_mode == 'trip_only'."""
    days: list[ItineraryDay] = []
    buckets: list[list[TouristPlace]] = [[] for _ in range(duration_days)]
    for idx, p in enumerate(places):
        buckets[idx % duration_days].append(p)

    for day_idx in range(duration_days):
        acts: list[ItineraryActivity] = [
            ItineraryActivity(
                time="08:30 AM - 09:15 AM",
                title="Morning Assembly & Departure",
                location=hotel.name if hotel else f"{city} Base",
                type="travel",
                description=f"Attendance check for {student_count} students before departing.",
            )
        ]
        for slot_idx, place in enumerate(buckets[day_idx]):
            t_label = "09:45 AM - 12:00 PM" if slot_idx == 0 else "02:00 PM - 04:30 PM"
            acts.append(
                ItineraryActivity(
                    time=t_label,
                    title=f"Explore: {place.name}",
                    location=f"{place.city}, {place.state}",
                    type="activity",
                    description=f"{place.description} Entry est. ₹{place.entry_fee_inr}. Best time: {place.best_time}.",
                )
            )
            if slot_idx == 0:
                acts.append(
                    ItineraryActivity(
                        time="12:15 PM - 01:30 PM",
                        title="Group Lunch & Hydration Break",
                        location=f"Near {place.name}",
                        type="meal",
                        description="Relaxed lunch break with headcount check.",
                    )
                )
        acts.append(
            ItineraryActivity(
                time="05:30 PM - 06:30 PM",
                title="Evening Wrap-up & Return",
                location=hotel.name if hotel else city,
                type="debrief",
                description="Headcount confirmation and next-day briefing.",
            )
        )
        days.append(
            ItineraryDay(
                day_number=day_idx + 1,
                theme=f"{city} Sightseeing & Culture Day {day_idx + 1}",
                activities=acts,
            )
        )

    entry_fees = sum(p.entry_fee_inr for p in places)
    local_bus = 350 * duration_days
    meals = 400 * duration_days
    return ItineraryPlanContent(
        title=f"{duration_days}-Day {city} College Sightseeing Trip",
        summary=f"Curated {duration_days}-day group trip exploring {len(places)} top landmarks in {city} for {student_count} students.",
        days=days,
        cost_estimate=ItineraryCostEstimate(
            company_fees_inr=entry_fees,
            local_transport_inr=local_bus,
            meals_misc_inr=meals,
            total_per_student_inr=entry_fees + local_bus + meals,
        ),
        safety_checklist=[
            "Carry college ID and government photo ID.",
            "Stay in assigned student buddy groups at crowded landmarks.",
            "Save coordinator emergency phone numbers offline.",
        ],
        coordinator_tips=[
            "Carry sealed water bottles and light snacks on the coach.",
            "Confirm evening return time clearly at every stop.",
        ],
    )


def _rank_top_hotels(
    *,
    hotels: list[Hotel],
    anchor_company: Company | None,
    student_count: int,
    nights: int,
) -> list[HotelSuggestion]:
    if not hotels:
        return []

    rooms = max(1, math.ceil(student_count / 3))
    eff_nights = max(1, nights)

    def dist_of(h: Hotel) -> float | None:
        if (
            anchor_company
            and anchor_company.latitude is not None
            and anchor_company.longitude is not None
            and h.latitude is not None
            and h.longitude is not None
        ):
            return haversine_km(
                h.latitude, h.longitude, anchor_company.latitude, anchor_company.longitude
            )
        return None

    enriched = []
    for h in hotels:
        d = dist_of(h)
        total = rooms * h.price_per_night_inr * eff_nights
        per_stu = round(total / max(1, student_count))
        enriched.append((h, d, total, per_stu))

    # Pick up to 3 distinct recommendations
    chosen_ids: set[int] = set()
    suggestions: list[HotelSuggestion] = []

    def add_pick(label: str, item):
        h, d, total, per_stu = item
        if h.id in chosen_ids:
            return
        chosen_ids.add(h.id)
        suggestions.append(
            HotelSuggestion(
                label=label,
                hotel=HotelPublic.from_orm_model(h),
                distance_km=d,
                rooms_needed=rooms,
                estimated_total_inr=total,
                per_student_stay_inr=per_stu,
            )
        )

    by_closest = sorted(
        enriched,
        key=lambda x: (
            0 if x[0].max_group_capacity >= student_count else 1,
            x[1] if x[1] is not None else 999.0,
            x[0].price_per_night_inr,
        ),
    )
    add_pick("Best Match · Closest", by_closest[0])

    by_budget = sorted(
        enriched,
        key=lambda x: (0 if x[0].max_group_capacity >= student_count else 1, x[0].price_per_night_inr),
    )
    add_pick("Most Budget-Friendly", by_budget[0])

    by_rating = sorted(enriched, key=lambda x: (-x[0].star_rating, x[0].price_per_night_inr))
    add_pick("Top Rated · Comfort", by_rating[0])

    # Fill up to 3 if picks overlapped
    for item in by_closest:
        if len(suggestions) >= 3:
            break
        add_pick("Alternative Option", item)

    return suggestions[:3]


@router.post(
    "",
    response_model=ApiResponse[AutoPlanSummary],
    status_code=status.HTTP_201_CREATED,
    summary="One-click AI Auto-Plan: companies, nearby tourist places, route map, top 3 hotels, itinerary & drafts",
)
def auto_plan_whole_trip(
    payload: AutoPlanRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[AutoPlanSummary]:
    all_companies = list(
        db.execute(select(Company).where(Company.is_verified.is_(True))).scalars().all()
    )
    all_hotels = list(
        db.execute(select(Hotel).where(Hotel.is_verified.is_(True))).scalars().all()
    )
    all_places = list(
        db.execute(select(TouristPlace).where(TouristPlace.is_verified.is_(True))).scalars().all()
    )
    available_cities = sorted({c.city for c in all_companies} | {p.city for p in all_places})

    # Optional natural-language override from single sentence box
    eff_city = payload.destination_city.strip()
    eff_days = payload.duration_days
    eff_students = payload.student_count
    eff_budget = payload.budget_per_student_inr
    eff_mode: TripMode = payload.trip_mode
    eff_diet = payload.dietary_preference.strip()

    if payload.use_prompt_override and payload.prompt.strip():
        parsed = parse_natural_trip_prompt(payload.prompt, available_cities, eff_city)
        eff_city = str(parsed.get("destination_city") or eff_city)
        eff_days = int(parsed.get("duration_days") or eff_days)
        eff_students = int(parsed.get("student_count") or eff_students)
        eff_budget = int(parsed.get("budget_per_student_inr") or eff_budget)
        if parsed.get("trip_mode") in ("iv_only", "iv_plus_trip", "trip_only"):
            eff_mode = parsed["trip_mode"]
        eff_diet = str(parsed.get("dietary_preference") or eff_diet)

    steps: list[AutoPlanStep] = []

    # 1. Select Companies (skipped in trip_only mode)
    chosen_companies: list[Company] = []
    actual_city = eff_city
    if eff_mode != "trip_only":
        city_companies = [c for c in all_companies if c.city.lower() == eff_city.lower()]
        candidate_companies = city_companies if city_companies else all_companies
        rec_svc = CompanyRecommendationService()
        ranked = rec_svc.recommend_companies(
            department=current_user.department,
            companies=candidate_companies,
            interests=f"{current_user.interests} {payload.prompt}".strip(),
            top_k=len(candidate_companies),
        )
        ranked.sort(
            key=lambda r: (1 if r.company.capacity_max >= eff_students else 0, r.score),
            reverse=True,
        )
        pick_count = min(max(1, eff_days), 4, len(ranked))
        chosen_companies = [r.company for r in ranked[:pick_count]]
        if chosen_companies:
            actual_city = chosen_companies[0].city
        steps.append(
            AutoPlanStep(
                step=1,
                title="Matched Best-Fit Companies",
                detail=f"Picked {len(chosen_companies)} verified partner(s) in {actual_city} for {current_user.department}.",
            )
        )
    else:
        steps.append(
            AutoPlanStep(
                step=1,
                title="Company Visits Skipped",
                detail="Trip-Only mode selected — zero company requests will be drafted.",
                status="skipped",
            )
        )

    # 2. Rank Top 3 Hotels near chosen companies
    city_hotels = [h for h in all_hotels if h.city.lower() == actual_city.lower()] or all_hotels
    nights = max(1, eff_days - 1) if eff_days > 1 else 1
    hotel_suggestions = _rank_top_hotels(
        hotels=city_hotels,
        anchor_company=chosen_companies[0] if chosen_companies else None,
        student_count=eff_students,
        nights=nights,
    )
    best_hotel_pub = hotel_suggestions[0].hotel if hotel_suggestions else None
    best_hotel_obj = (
        next((h for h in city_hotels if h.id == best_hotel_pub.id), None) if best_hotel_pub else None
    )
    hotel_dist = hotel_suggestions[0].distance_km if hotel_suggestions else None
    steps.append(
        AutoPlanStep(
            step=2,
            title="Ranked Top 3 Group Hotels",
            detail=(
                f"Best match: {best_hotel_obj.name} (₹{best_hotel_obj.price_per_night_inr}/night"
                + (f", {hotel_dist} km away" if hotel_dist is not None else "")
                + ")."
                if best_hotel_obj
                else "No matching hotel found in catalog."
            ),
        )
    )

    # 3. Pick Nearby Tourist Places (in iv_plus_trip & trip_only modes)
    nearby_items: list[NearbyTouristItem] = []
    chosen_places: list[TouristPlace] = []
    if eff_mode in ("iv_plus_trip", "trip_only"):
        city_places = [p for p in all_places if p.city.lower() == actual_city.lower()] or all_places
        limit = min(max(2, eff_days + 1), 6) if eff_mode == "trip_only" else min(max(2, eff_days), 4)
        paired = pick_nearby_tourist_places(
            companies=chosen_companies,
            hotel=best_hotel_obj,
            places=city_places,
            limit=limit,
        )
        chosen_places = [p for p, _ in paired]
        nearby_items = [
            NearbyTouristItem(place=TouristPlacePublic.from_orm_model(p), distance_from_company_km=d)
            for p, d in paired
        ]
        steps.append(
            AutoPlanStep(
                step=3,
                title="Paired Nearby Tourist Places",
                detail=f"Added {len(chosen_places)} nearby landmark(s) in {actual_city} minimizing bus travel.",
            )
        )
    else:
        steps.append(
            AutoPlanStep(
                step=3,
                title="Sightseeing Skipped",
                detail="IV-Only mode selected — focused purely on industrial visits.",
                status="skipped",
            )
        )

    # 4. Compute Multi-Stop Optimized Route
    route_plan = build_optimized_route(
        hotel=best_hotel_obj,
        companies=chosen_companies,
        tourist_places=chosen_places,
    )
    steps.append(
        AutoPlanStep(
            step=4,
            title="Optimized Bus Route Generated",
            detail=f"{len(route_plan.stops)} stops ordered · {route_plan.total_distance_km} km total (~{route_plan.total_drive_minutes} mins drive).",
        )
    )

    # 5. Build Structured Itinerary (Gemini AI or sightseeing fallback)
    if eff_mode == "trip_only":
        plan = _build_trip_only_itinerary(
            city=actual_city,
            duration_days=eff_days,
            student_count=eff_students,
            hotel=best_hotel_obj,
            places=chosen_places,
        )
        gen_mode, gen_model = "smart_template", None
    else:
        tourist_note = (
            " Include these nearby tourist stops in late afternoon/evening: "
            + ", ".join(p.name for p in chosen_places)
            if chosen_places
            else ""
        )
        plan, gen_mode, gen_model = AIService().generate_structured_itinerary(
            ItineraryGenerationInput(
                department=current_user.department,
                year=current_user.year,
                destination_city=actual_city,
                duration_days=eff_days,
                student_count=eff_students,
                companies=chosen_companies,
                budget_per_student_inr=eff_budget,
                focus_notes=(
                    f"{payload.prompt} Mode: {eff_mode}. Diet: {eff_diet or current_user.dietary_preference or 'standard'}.{tourist_note}"
                ).strip(),
            )
        )
    steps.append(
        AutoPlanStep(
            step=5,
            title="Created Day-by-Day Itinerary",
            detail=f"Built {eff_days}-day schedule via {gen_model or 'Smart Planner'} (est. ₹{plan.cost_estimate.total_per_student_inr}/student).",
        )
    )

    now = utc_now()
    itin = Itinerary(
        user_id=current_user.id,
        title=plan.title[:180],
        destination_city=actual_city,
        department=current_user.department,
        year=current_user.year,
        duration_days=eff_days,
        student_count=eff_students,
        budget_per_student_inr=eff_budget,
        company_ids_json=json.dumps([c.id for c in chosen_companies]),
        itinerary_json=plan.model_dump_json(),
        generation_mode=gen_mode,
        model_used=gen_model,
        created_at=now,
    )
    db.add(itin)
    db.flush()

    # 6. Create Group Trip + Join Code + Draft Pending Requests
    start_str = payload.start_date.strip() or (date.today() + timedelta(days=21)).isoformat()
    try:
        end_str = (date.fromisoformat(start_str) + timedelta(days=eff_days - 1)).isoformat()
    except ValueError:
        start_str = (date.today() + timedelta(days=21)).isoformat()
        end_str = (date.fromisoformat(start_str) + timedelta(days=eff_days - 1)).isoformat()

    trip = Trip(
        title=plan.title[:180],
        destination_city=actual_city,
        start_date=start_str,
        end_date=end_str,
        max_students=max(eff_students, 10),
        join_code=_new_join_code(db),
        status=TripStatus.DRAFT,
        notes=f"Mode: {eff_mode}. Auto-planned by CampusIV AI. {payload.prompt}".strip(),
        itinerary_id=itin.id,
        created_by_id=current_user.id,
        created_at=now,
        updated_at=now,
    )
    db.add(trip)
    db.flush()
    db.add(
        TripMember(
            trip_id=trip.id,
            user_id=current_user.id,
            member_role=MemberRole.LEAD,
            consent_status=ConsentStatus.VERIFIED,
            consent_note="Trip creator (Auto-Plan)",
            emergency_contact=current_user.emergency_contact or current_user.phone,
            payment_status="paid",
            joined_at=now,
        )
    )
    db.commit()

    req_ids: list[int] = []
    for comp in chosen_companies:
        req = build_and_create_iv_request(
            db,
            user=current_user,
            company=comp,
            student_count=eff_students,
            proposed_date=start_str,
            trip_id=trip.id,
            send_email=False,
            channel="email",
        )
        req_ids.append(req.id)

    booking_id = None
    if best_hotel_obj is not None:
        booking = build_and_create_hotel_booking(
            db,
            user=current_user,
            hotel=best_hotel_obj,
            guest_count=eff_students,
            check_in_date=start_str,
            check_out_date=end_str,
            special_requirements=f"Auto-planned {eff_mode} stay ({eff_diet or current_user.dietary_preference or 'Standard meals'})",
            send_email=False,
        )
        booking_id = booking.id

    steps.append(
        AutoPlanStep(
            step=6,
            title="Created Trip, Join Code & Safe Drafts",
            detail=(
                f"Join code {trip.join_code} ready · {len(req_ids)} pending HR Magic-Link draft(s)"
                + (" · 1 pending hotel booking draft." if booking_id else ".")
            ),
        )
    )

    return ApiResponse(
        message="Whole trip auto-planned! Review route, hotels & drafts before sending emails.",
        data=AutoPlanSummary(
            trip_mode=eff_mode,
            trip_id=trip.id,
            trip_title=trip.title,
            join_code=trip.join_code,
            itinerary_id=itin.id,
            generation_mode=gen_mode,
            model_used=gen_model,
            selected_companies=[CompanyPublic.from_orm_model(c) for c in chosen_companies],
            selected_hotel=best_hotel_pub,
            hotel_suggestions=hotel_suggestions,
            hotel_distance_km=hotel_dist,
            nearby_tourist_places=nearby_items,
            route_plan=route_plan,
            agent_steps=steps,
            booking_id=booking_id,
            drafted_request_ids=req_ids,
            estimated_total_per_student_inr=plan.cost_estimate.total_per_student_inr,
            start_date=start_str,
            end_date=end_str,
            message_note=(
                "No external emails were sent automatically — review your route, pick your preferred "
                "hotel, and confirm booking/HR Magic-Link outreach whenever you're ready."
            ),
        ),
    )
