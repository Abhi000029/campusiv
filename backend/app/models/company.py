"""Company ORM model for discoverable Industrial Visit partners."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.security import utc_now
from app.db.base import Base


class Company(Base):
    """Verified industry partner open for college Industrial Visits."""

    __tablename__ = "companies"
    __table_args__ = (
        Index("ix_companies_slug", "slug", unique=True),
        Index("ix_companies_city", "city"),
        Index("ix_companies_industry", "industry"),
        Index("ix_companies_is_verified", "is_verified"),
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
    industry: Mapped[str] = mapped_column(String(80), nullable=False)
    department_tags: Mapped[str] = mapped_column(String(400), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    visit_duration_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    capacity_min: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    capacity_max: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    fee_per_student_inr: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    best_months: Mapped[str] = mapped_column(String(120), nullable=False, default="Aug - Mar")
    contact_email: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    website: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    highlights: Mapped[str] = mapped_column(Text, nullable=False)
    safety_notes: Mapped[str] = mapped_column(Text, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="seed")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    def __repr__(self) -> str:
        return f"<Company id={self.id} slug={self.slug} city={self.city}>"
