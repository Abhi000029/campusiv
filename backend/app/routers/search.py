"""Global search endpoint spanning companies, hotels, trips, itineraries, and app pages."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.company import Company
from app.models.hotel import Hotel
from app.models.itinerary import Itinerary
from app.models.tourist_place import TouristPlace
from app.models.trip import Trip, TripMember
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse

router = APIRouter(prefix="/search", tags=["Global Search"])


class SearchResultItem(BaseModel):
    id: str
    category: str  # company | hotel | trip | itinerary | page
    title: str
    subtitle: str
    route: str
    badge: str = ""


class GlobalSearchData(BaseModel):
    query: str
    total: int
    items: list[SearchResultItem]


APP_PAGES: list[tuple[str, str, str, str]] = [
    ("Overview Dashboard", "Home, quick stats, and recommendations", "/dashboard", "dashboard home overview"),
    ("Explore Companies", "Verified IV companies with website & phone", "/companies", "companies industry iv visit places"),
    ("Register a Company", "Partner form to list your company on CampusIV", "/companies/register", "register company add company partner list"),
    ("Hotels & Stays", "Group-friendly hotels with website & phone", "/hotels", "hotels stay accommodation rooms lodge"),
    ("AI Trip Planner", "Generate day-by-day IV plans with Gemini AI", "/planner", "planner ai itinerary generate trip plan"),
    ("Gemini AI Studio", "Ask Gemini, company briefs, packing checklist & budget advisor", "/gemini", "gemini ai studio chat brief checklist budget google search"),
    ("Saved Itineraries", "View, print, or export generated plans", "/itineraries", "itineraries saved schedules pdf print"),
    ("Group Trips & Rosters", "Create trips, join codes, consent & approvals", "/trips", "trips group roster join code approval"),
    ("IV Decisions List", "Accepted, rejected, and pending company IV requests", "/decisions", "decisions accepted rejected pending requests status email"),
    ("Interactive Map View", "Plot all companies and nearby hotels on a live map", "/map", "map pins location distance nearby coordinates"),
    ("AI Auto-Plan Whole Trip", "One-click AI agent picks companies, hotel, itinerary & trip", "/auto-plan", "auto plan whole trip ai agent one click"),
    ("Admin Verification Panel", "Review pending listings and platform analytics", "/admin", "admin verify analytics queue pending"),
    ("Student Details & Profile", "Fill student details, roll number, interests & emergency contact", "/profile", "profile student details manual form preferences"),
]


@router.get(
    "",
    response_model=ApiResponse[GlobalSearchData],
    summary="Search across companies, hotels, trips, itineraries, and app pages",
)
def global_search(
    q: str = Query(..., min_length=1, max_length=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[GlobalSearchData]:
    term = q.strip()
    pattern = f"%{term}%"
    lower_term = term.lower()
    results: list[SearchResultItem] = []

    # 1. App Pages / Quick Actions
    for title, subtitle, route, keywords in APP_PAGES:
        if lower_term in title.lower() or lower_term in subtitle.lower() or lower_term in keywords:
            results.append(
                SearchResultItem(
                    id=f"page:{route}",
                    category="page",
                    title=title,
                    subtitle=subtitle,
                    route=route,
                    badge="Page",
                )
            )

    # 2. IV Companies
    companies = (
        db.execute(
            select(Company)
            .where(
                Company.is_verified.is_(True),
                or_(
                    Company.name.ilike(pattern),
                    Company.city.ilike(pattern),
                    Company.state.ilike(pattern),
                    Company.industry.ilike(pattern),
                    Company.department_tags.ilike(pattern),
                ),
            )
            .limit(6)
        )
        .scalars()
        .all()
    )
    for c in companies:
        results.append(
            SearchResultItem(
                id=f"company:{c.id}",
                category="company",
                title=c.name,
                subtitle=f"{c.city}, {c.state} · {c.industry}",
                route=f"/companies?q={c.name}",
                badge="Company",
            )
        )

    # 3. Hotels
    hotels = (
        db.execute(
            select(Hotel)
            .where(
                Hotel.is_verified.is_(True),
                or_(
                    Hotel.name.ilike(pattern),
                    Hotel.city.ilike(pattern),
                    Hotel.state.ilike(pattern),
                    Hotel.amenities.ilike(pattern),
                    Hotel.address.ilike(pattern),
                ),
            )
            .limit(6)
        )
        .scalars()
        .all()
    )
    for h in hotels:
        results.append(
            SearchResultItem(
                id=f"hotel:{h.id}",
                category="hotel",
                title=h.name,
                subtitle=f"{h.city} · ₹{h.price_per_night_inr}/night · Cap {h.max_group_capacity}",
                route=f"/hotels?q={h.name}",
                badge="Hotel",
            )
        )

    # 3b. Tourist Places
    for p in (
        db.execute(
            select(TouristPlace)
            .where(
                TouristPlace.is_verified.is_(True),
                or_(
                    TouristPlace.name.ilike(pattern),
                    TouristPlace.city.ilike(pattern),
                    TouristPlace.category.ilike(pattern),
                    TouristPlace.description.ilike(pattern),
                ),
            )
            .limit(5)
        )
        .scalars()
        .all()
    ):
        results.append(
            SearchResultItem(
                id=f"tourist:{p.id}",
                category="page",
                title=p.name,
                subtitle=f"{p.city} · {p.category.title()} · ₹{p.entry_fee_inr}",
                route=f"/map?city={p.city}",
                badge="Tourist",
            )
        )

    # 4. User's Trips
    member_trip_ids = select(TripMember.trip_id).where(TripMember.user_id == current_user.id)
    trips = (
        db.execute(
            select(Trip)
            .where(
                or_(Trip.created_by_id == current_user.id, Trip.id.in_(member_trip_ids)),
                or_(Trip.title.ilike(pattern), Trip.destination_city.ilike(pattern), Trip.join_code.ilike(pattern)),
            )
            .limit(5)
        )
        .scalars()
        .all()
    )
    for t in trips:
        results.append(
            SearchResultItem(
                id=f"trip:{t.id}",
                category="trip",
                title=t.title,
                subtitle=f"{t.destination_city} · {t.start_date} · Code {t.join_code}",
                route=f"/trips/{t.id}",
                badge="Trip",
            )
        )

    # 5. User's Saved Itineraries
    itineraries = (
        db.execute(
            select(Itinerary)
            .where(
                Itinerary.user_id == current_user.id,
                or_(Itinerary.title.ilike(pattern), Itinerary.destination_city.ilike(pattern)),
            )
            .limit(5)
        )
        .scalars()
        .all()
    )
    for it in itineraries:
        results.append(
            SearchResultItem(
                id=f"itinerary:{it.id}",
                category="itinerary",
                title=it.title,
                subtitle=f"{it.destination_city} · {it.duration_days}d · {it.student_count} students",
                route="/itineraries",
                badge="Itinerary",
            )
        )

    return ApiResponse(
        message=f"Found {len(results)} result(s).",
        data=GlobalSearchData(query=term, total=len(results), items=results[:20]),
    )
