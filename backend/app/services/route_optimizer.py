"""Route optimizer & natural-language constraint extractor for CampusIV Auto-Plan."""

from __future__ import annotations

import math
import re
from typing import Literal
from urllib.parse import quote

from pydantic import BaseModel, Field

from app.models.company import Company
from app.models.hotel import Hotel
from app.models.tourist_place import TouristPlace
from app.services.ai_service import AIService, _extract_json_object

TripMode = Literal["iv_only", "iv_plus_trip", "trip_only"]


class RouteStop(BaseModel):
    order: int
    kind: Literal["hotel", "company", "tourist"]
    name: str
    city: str
    latitude: float
    longitude: float
    distance_from_prev_km: float = 0.0
    est_drive_minutes: int = 0
    note: str = ""
    location_url: str = ""


class RoutePlan(BaseModel):
    stops: list[RouteStop] = Field(default_factory=list)
    total_distance_km: float = 0.0
    total_drive_minutes: int = 0
    google_maps_directions_url: str = ""


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


def _est_drive_mins(dist_km: float) -> int:
    """Realistic Indian metro bus travel estimate (avg ~22 km/h + 5m boarding buffer)."""
    if dist_km <= 0.1:
        return 0
    return max(5, round((dist_km / 22.0) * 60) + 5)


def pick_nearby_tourist_places(
    *,
    companies: list[Company],
    hotel: Hotel | None,
    places: list[TouristPlace],
    limit: int = 3,
) -> list[tuple[TouristPlace, float]]:
    """Select closest tourist attractions relative to the visited companies (or hotel)."""
    anchors: list[tuple[float, float]] = [
        (c.latitude, c.longitude)
        for c in companies
        if c.latitude is not None and c.longitude is not None
    ]
    if not anchors and hotel and hotel.latitude is not None and hotel.longitude is not None:
        anchors.append((hotel.latitude, hotel.longitude))

    scored: list[tuple[TouristPlace, float]] = []
    for p in places:
        if anchors:
            min_d = min(haversine_km(lat, lng, p.latitude, p.longitude) for lat, lng in anchors)
        else:
            min_d = 0.0
        scored.append((p, min_d))

    scored.sort(key=lambda pair: (pair[1], pair[0].entry_fee_inr))
    return scored[:limit]


def build_optimized_route(
    *,
    hotel: Hotel | None,
    companies: list[Company],
    tourist_places: list[TouristPlace],
) -> RoutePlan:
    """Nearest-neighbor stop ordering: Hotel -> Companies -> Tourist Places -> Hotel."""
    pool: list[tuple[Literal["company", "tourist"], str, str, float, float, str, str]] = []
    for c in companies:
        if c.latitude is not None and c.longitude is not None:
            pool.append(
                (
                    "company",
                    c.name,
                    c.city,
                    c.latitude,
                    c.longitude,
                    f"{c.visit_duration_hours}h IV visit ({c.industry})",
                    c.location_url or f"https://www.google.com/maps/search/?api=1&query={c.latitude},{c.longitude}",
                )
            )
    for p in tourist_places:
        pool.append(
            (
                "tourist",
                p.name,
                p.city,
                p.latitude,
                p.longitude,
                f"{p.category.title()} · {p.best_time} · ₹{p.entry_fee_inr}",
                p.location_url or f"https://www.google.com/maps/search/?api=1&query={p.latitude},{p.longitude}",
            )
        )

    stops: list[RouteStop] = []
    cur_lat: float | None = None
    cur_lng: float | None = None

    if hotel and hotel.latitude is not None and hotel.longitude is not None:
        cur_lat, cur_lng = hotel.latitude, hotel.longitude
        stops.append(
            RouteStop(
                order=1,
                kind="hotel",
                name=hotel.name,
                city=hotel.city,
                latitude=hotel.latitude,
                longitude=hotel.longitude,
                note=f"Base Stay · ₹{hotel.price_per_night_inr}/room/night",
                location_url=hotel.location_url
                or f"https://www.google.com/maps/search/?api=1&query={hotel.latitude},{hotel.longitude}",
            )
        )

    # Greedy nearest-neighbor favoring companies earlier (morning) when possible
    remaining = list(pool)
    total_km = 0.0
    total_mins = 0
    while remaining:
        if cur_lat is not None and cur_lng is not None:
            # Give slight preference to visiting companies in the morning slot
            remaining.sort(
                key=lambda item: haversine_km(cur_lat, cur_lng, item[3], item[4])
                + (12.0 if item[0] == "tourist" and any(r[0] == "company" for r in remaining) else 0.0)
            )
        nxt = remaining.pop(0)
        d = haversine_km(cur_lat, cur_lng, nxt[3], nxt[4]) if (cur_lat is not None and cur_lng is not None) else 0.0
        mins = _est_drive_mins(d)
        total_km += d
        total_mins += mins
        stops.append(
            RouteStop(
                order=len(stops) + 1,
                kind=nxt[0],
                name=nxt[1],
                city=nxt[2],
                latitude=nxt[3],
                longitude=nxt[4],
                distance_from_prev_km=d,
                est_drive_minutes=mins,
                note=nxt[5],
                location_url=nxt[6],
            )
        )
        cur_lat, cur_lng = nxt[3], nxt[4]

    # Build real Google Maps multi-waypoint directions URL
    maps_url = ""
    if len(stops) >= 2:
        origin = f"{stops[0].latitude},{stops[0].longitude}"
        dest = f"{stops[-1].latitude},{stops[-1].longitude}"
        mid = "|".join(f"{s.latitude},{s.longitude}" for s in stops[1:-1][:8])
        maps_url = f"https://www.google.com/maps/dir/?api=1&origin={quote(origin)}&destination={quote(dest)}&travelmode=driving"
        if mid:
            maps_url += f"&waypoints={quote(mid)}"

    return RoutePlan(
        stops=stops,
        total_distance_km=round(total_km, 1),
        total_drive_minutes=total_mins,
        google_maps_directions_url=maps_url,
    )


def parse_natural_trip_prompt(
    prompt: str,
    available_cities: list[str],
    default_city: str,
) -> dict:
    """Extract structured trip parameters from a single natural-language sentence."""
    cleaned = prompt.strip()
    if not cleaned:
        return {}

    low = cleaned.lower()
    extracted: dict = {}

    # Deterministic extraction first (instant & zero-latency!)
    for city in available_cities:
        if city.lower() in low:
            extracted["destination_city"] = city
            break
    if "delhi" in low and "destination_city" not in extracted and "Noida" in available_cities:
        extracted["destination_city"] = "Noida"

    days_m = re.search(r"(\d+)\s*-?\s*day", low)
    if days_m:
        extracted["duration_days"] = max(1, min(7, int(days_m.group(1))))

    stu_m = re.search(r"(\d+)\s*(?:student|students|people|member|members|boys|girls|pax)", low)
    if stu_m:
        extracted["student_count"] = max(5, min(250, int(stu_m.group(1))))

    bud_m = re.search(r"(?:under|budget|below|max|₹|rs\.?|inr)\s*(\d[\d,]{2,5})", low)
    if bud_m:
        extracted["budget_per_student_inr"] = max(500, min(50000, int(bud_m.group(1).replace(",", ""))))

    if any(k in low for k in ("trip only", "only trip", "sightseeing only", "no iv", "no company", "just trip", "vacation")):
        extracted["trip_mode"] = "trip_only"
    elif any(k in low for k in ("iv only", "only iv", "no tourist", "only company", "industrial only")):
        extracted["trip_mode"] = "iv_only"
    elif any(k in low for k in ("tourist", "trip", "sightseeing", "fort", "beach", "place", "merge", "plus")):
        extracted["trip_mode"] = "iv_plus_trip"

    if "jain" in low:
        extracted["dietary_preference"] = "Jain"
    elif "veg" in low and "non" not in low:
        extracted["dietary_preference"] = "Vegetarian"

    # Optionally refine with Gemini if key info wasn't found via regex
    if len(extracted) < 2:
        ai_svc = AIService()
        if ai_svc.is_configured:
            try:
                client = ai_svc._get_client()
                ask = (
                    f"Extract trip details from this request into ONLY valid JSON:\n"
                    f'{{"destination_city": one of {available_cities} or "{default_city}", '
                    f'"duration_days": 1-7 int, "student_count": 5-250 int, '
                    f'"budget_per_student_inr": int, '
                    f'"trip_mode": "iv_only"|"iv_plus_trip"|"trip_only"}}\n'
                    f"Request: {cleaned}"
                )
                inter = client.interactions.create(model="gemini-3.5-flash-lite", input=ask)
                parsed = _extract_json_object(inter.output_text or "")
                for k in ("destination_city", "duration_days", "student_count", "budget_per_student_inr", "trip_mode"):
                    if k not in extracted and parsed.get(k):
                        extracted[k] = parsed[k]
            except Exception:
                pass

    return extracted
