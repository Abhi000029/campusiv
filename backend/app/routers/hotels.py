"""Hotel directory and registration endpoints."""

from __future__ import annotations

import re

from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import asc, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.core.security import utc_now
from app.db.session import get_db
from app.models.hotel import Hotel
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.schemas.hotel import HotelListData, HotelPublic, RegisterHotelRequest

router = APIRouter(prefix="/hotels", tags=["Hotels"])


def _slugify_hotel(name: str, city: str, db: Session) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", f"{name}-{city}".lower()).strip("-") or "hotel"
    candidate = base
    suffix = 2
    while db.execute(select(Hotel.id).where(Hotel.slug == candidate)).scalar_one_or_none():
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


@router.get(
    "",
    response_model=ApiResponse[HotelListData],
    summary="Search and filter group-friendly hotels with website & contact info",
)
def list_hotels(
    q: str | None = Query(default=None, max_length=120),
    city: str | None = Query(default=None, max_length=80),
    max_price: int | None = Query(default=None, ge=0),
    min_capacity: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
) -> ApiResponse[HotelListData]:
    stmt = select(Hotel).where(Hotel.is_verified.is_(True))

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Hotel.name.ilike(pattern),
                Hotel.city.ilike(pattern),
                Hotel.address.ilike(pattern),
                Hotel.amenities.ilike(pattern),
                Hotel.description.ilike(pattern),
            )
        )
    if city and city.strip():
        stmt = stmt.where(Hotel.city.ilike(city.strip()))
    if max_price is not None:
        stmt = stmt.where(Hotel.price_per_night_inr <= max_price)
    if min_capacity is not None:
        stmt = stmt.where(Hotel.max_group_capacity >= min_capacity)

    items = db.execute(stmt.order_by(asc(Hotel.price_per_night_inr), asc(Hotel.name))).scalars().all()
    cities = sorted(
        db.execute(select(Hotel.city).where(Hotel.is_verified.is_(True)).distinct()).scalars().all()
    )
    return ApiResponse(
        message="Hotels retrieved successfully.",
        data=HotelListData(
            items=[HotelPublic.from_orm_model(h) for h in items],
            total=len(items),
            cities=cities,
        ),
    )


@router.post(
    "/hotels/register",
    response_model=ApiResponse[HotelPublic],
    status_code=status.HTTP_201_CREATED,
    summary="List a new group-friendly hotel (queued for admin verification)",
)
def register_hotel(
    payload: RegisterHotelRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[HotelPublic]:
    from app.core.config import get_settings
    from app.db.seed_geo_coords import CITY_FALLBACK_COORDS

    settings = get_settings()
    coords = CITY_FALLBACK_COORDS.get(payload.city.strip().lower())
    is_admin_user = bool(
        getattr(current_user, "is_admin", False)
        or current_user.email.lower() in settings.admin_email_set
    )
    map_url = payload.location_url.strip() or (
        f"https://www.google.com/maps/search/?api=1&query={quote_plus(f'{payload.name} {payload.address} {payload.city}')}"
    )
    hotel = Hotel(
        name=payload.name.strip(),
        slug=_slugify_hotel(payload.name, payload.city, db),
        city=payload.city.strip(),
        state=payload.state.strip(),
        address=payload.address.strip(),
        location_url=map_url,
        latitude=coords[0] if coords else None,
        longitude=coords[1] if coords else None,
        star_rating=payload.star_rating,
        price_per_night_inr=payload.price_per_night_inr,
        max_group_capacity=payload.max_group_capacity,
        amenities=payload.amenities.strip(),
        description=payload.description.strip(),
        website=payload.website,
        contact_phone=payload.contact_phone.strip(),
        contact_email=str(payload.contact_email).strip().lower(),
        is_verified=is_admin_user,
        created_at=utc_now(),
    )
    db.add(hotel)
    db.commit()
    db.refresh(hotel)
    msg = (
        f"{hotel.name} published to CampusIV Hotels!"
        if is_admin_user
        else f"{hotel.name} submitted! It will go live once verified by an Admin."
    )
    return ApiResponse(
        message=msg,
        data=HotelPublic.from_orm_model(hotel),
    )


@router.get(
    "/{hotel_id}",
    response_model=ApiResponse[HotelPublic],
    summary="Get full details for a specific hotel",
)
def get_hotel(hotel_id: int, db: Session = Depends(get_db)) -> ApiResponse[HotelPublic]:
    hotel = db.execute(
        select(Hotel).where(Hotel.id == hotel_id, Hotel.is_verified.is_(True))
    ).scalar_one_or_none()
    if hotel is None:
        raise NotFoundError("Hotel not found.", code="HOTEL_NOT_FOUND")
    return ApiResponse(message="Hotel details retrieved.", data=HotelPublic.from_orm_model(hotel))
