"""Itinerary ORM model storing AI-generated Industrial Visit plans."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utc_now
from app.db.base import Base

if TYPE_CHECKING:
    from app.models.user import User


class Itinerary(Base):
    """Saved day-by-day Industrial Visit itinerary owned by a user."""

    __tablename__ = "itineraries"
    __table_args__ = (
        Index("ix_itineraries_user_id", "user_id"),
        Index("ix_itineraries_destination_city", "destination_city"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    destination_city: Mapped[str] = mapped_column(String(80), nullable=False)
    department: Mapped[str] = mapped_column(String(120), nullable=False)
    year: Mapped[str] = mapped_column(String(32), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    student_count: Mapped[int] = mapped_column(Integer, nullable=False)
    budget_per_student_inr: Mapped[int | None] = mapped_column(Integer, nullable=True)
    company_ids_json: Mapped[str] = mapped_column(Text, nullable=False)
    itinerary_json: Mapped[str] = mapped_column(Text, nullable=False)
    generation_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="ai")
    model_used: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    user: Mapped[User] = relationship("User")

    def __repr__(self) -> str:
        return f"<Itinerary id={self.id} user_id={self.user_id} city={self.destination_city}>"
