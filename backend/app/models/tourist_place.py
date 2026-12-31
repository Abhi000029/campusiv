"""Tourist place / landmark ORM model for merged IV + Trip planning."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.security import utc_now
from app.db.base import Base


class TouristPlace(Base):
    """Real tourist attractions near Industrial Visit hub cities."""

    __tablename__ = "tourist_places"
    __table_args__ = (
        Index("ix_tourist_places_city", "city"),
        Index("ix_tourist_places_category", "category"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(180), nullable=False, unique=True)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    state: Mapped[str] = mapped_column(String(80), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)  # heritage | nature | museum | viewpoint | food_hub
    description: Mapped[str] = mapped_column(Text, nullable=False)
    best_time: Mapped[str] = mapped_column(String(80), nullable=False, default="Evening")
    avg_duration_hours: Mapped[float] = mapped_column(Float, nullable=False, default=1.5)
    entry_fee_inr: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    location_url: Mapped[str] = mapped_column(String(400), nullable=False, default="")
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
