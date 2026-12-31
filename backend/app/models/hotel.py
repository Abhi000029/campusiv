"""Hotel ORM model for student-group Industrial Visit accommodations."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.security import utc_now
from app.db.base import Base


class Hotel(Base):
    """Verified group-friendly hotel listing with website and contact info."""

    __tablename__ = "hotels"
    __table_args__ = (
        Index("ix_hotels_slug", "slug", unique=True),
        Index("ix_hotels_city", "city"),
        Index("ix_hotels_is_verified", "is_verified"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(180), nullable=False, unique=True)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    address: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    location_url: Mapped[str] = mapped_column(String(400), nullable=False, default="")
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    star_rating: Mapped[float] = mapped_column(Float, nullable=False, default=3.5)
    price_per_night_inr: Mapped[int] = mapped_column(Integer, nullable=False, default=1200)
    max_group_capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    amenities: Mapped[str] = mapped_column(String(400), nullable=False, default="")
    description: Mapped[str] = mapped_column(Text, nullable=False)
    website: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    contact_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    contact_email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    def __repr__(self) -> str:
        return f"<Hotel id={self.id} slug={self.slug} city={self.city}>"
