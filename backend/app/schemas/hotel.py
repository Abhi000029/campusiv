"""Pydantic v2 schemas for student-group hotels."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class HotelPublic(BaseModel):
    """Public representation of a verified group-friendly hotel."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    city: str
    state: str
    address: str
    location_url: str = ""
    latitude: float | None = None
    longitude: float | None = None
    star_rating: float
    price_per_night_inr: int
    max_group_capacity: int
    amenities: list[str]
    description: str
    website: str
    contact_phone: str
    contact_email: str
    is_verified: bool
    created_at: datetime

    @classmethod
    def from_orm_model(cls, hotel) -> "HotelPublic":
        return cls(
            id=hotel.id,
            name=hotel.name,
            slug=hotel.slug,
            city=hotel.city,
            state=hotel.state,
            address=hotel.address,
            location_url=getattr(hotel, "location_url", "") or "",
            latitude=getattr(hotel, "latitude", None),
            longitude=getattr(hotel, "longitude", None),
            star_rating=hotel.star_rating,
            price_per_night_inr=hotel.price_per_night_inr,
            max_group_capacity=hotel.max_group_capacity,
            amenities=[a.strip() for a in hotel.amenities.split(",") if a.strip()],
            description=hotel.description,
            website=hotel.website,
            contact_phone=hotel.contact_phone,
            contact_email=hotel.contact_email,
            is_verified=hotel.is_verified,
            created_at=hotel.created_at,
        )


class HotelListData(BaseModel):
    """Hotel catalog response with available city facets."""

    items: list[HotelPublic]
    total: int
    cities: list[str]


class RegisterHotelRequest(BaseModel):
    """Payload to list a new group-friendly hotel."""

    name: str = Field(..., min_length=2, max_length=160)
    city: str = Field(..., min_length=2, max_length=80)
    state: str = Field(..., min_length=2, max_length=80)
    address: str = Field(..., min_length=4, max_length=255)
    location_url: str = Field(default="", max_length=400)
    star_rating: float = Field(default=3.5, ge=1.0, le=5.0)
    price_per_night_inr: int = Field(..., ge=100, le=50000)
    max_group_capacity: int = Field(default=50, ge=5, le=500)
    amenities: str = Field(default="Wi-Fi, Breakfast, Bus Parking", max_length=400)
    description: str = Field(..., min_length=10, max_length=1500)
    website: str = Field(default="", max_length=255)
    contact_phone: str = Field(..., min_length=7, max_length=40)
    contact_email: EmailStr

    @field_validator("website")
    @classmethod
    def normalize_website(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            return ""
        return cleaned if cleaned.startswith(("http://", "https://")) else f"https://{cleaned}"
