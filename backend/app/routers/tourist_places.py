"""Tourist places listing API for Map View and IV + Trip planning."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.tourist_place import TouristPlace
from app.schemas.common import ApiResponse

router = APIRouter(prefix="/tourist-places", tags=["Tourist Places"])


class TouristPlacePublic(BaseModel):
    id: int
    name: str
    slug: str
    city: str
    state: str
    category: str
    description: str
    best_time: str
    avg_duration_hours: float
    entry_fee_inr: int
    latitude: float
    longitude: float
    location_url: str

    @classmethod
    def from_orm_model(cls, p: TouristPlace) -> "TouristPlacePublic":
        return cls(
            id=p.id,
            name=p.name,
            slug=p.slug,
            city=p.city,
            state=p.state,
            category=p.category,
            description=p.description,
            best_time=p.best_time,
            avg_duration_hours=p.avg_duration_hours,
            entry_fee_inr=p.entry_fee_inr,
            latitude=p.latitude,
            longitude=p.longitude,
            location_url=p.location_url,
        )


class TouristPlaceListData(BaseModel):
    items: list[TouristPlacePublic]
    total: int
    cities: list[str]


@router.get(
    "",
    response_model=ApiResponse[TouristPlaceListData],
    summary="List real tourist landmarks across CampusIV destination cities",
)
def list_tourist_places(
    city: str = Query(default="", max_length=80),
    category: str = Query(default="", max_length=40),
    db: Session = Depends(get_db),
) -> ApiResponse[TouristPlaceListData]:
    stmt = select(TouristPlace).where(TouristPlace.is_verified.is_(True)).order_by(TouristPlace.city, TouristPlace.name)
    if city.strip():
        stmt = stmt.where(TouristPlace.city.ilike(city.strip()))
    if category.strip():
        stmt = stmt.where(TouristPlace.category.ilike(category.strip()))
    rows = db.execute(stmt).scalars().all()
    all_cities = sorted(set(db.execute(select(TouristPlace.city)).scalars().all()))
    return ApiResponse(
        message="Tourist places retrieved.",
        data=TouristPlaceListData(
            items=[TouristPlacePublic.from_orm_model(p) for p in rows],
            total=len(rows),
            cities=all_cities,
        ),
    )
