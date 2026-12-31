"""Hotel booking request ORM model for student Industrial Visit groups."""

from __future__ import annotations

import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utc_now
from app.db.base import Base

if TYPE_CHECKING:
    from app.models.hotel import Hotel
    from app.models.user import User


class BookingStatus(str, enum.Enum):
    """Lifecycle status of a group hotel booking request."""

    PENDING = "pending"
    CONFIRMED = "confirmed"
    CANCELLED = "cancelled"


class HotelBooking(Base):
    """Tracks student group hotel booking requests created manually or via Voice Agent."""

    __tablename__ = "hotel_bookings"
    __table_args__ = (
        Index("ix_hotel_bookings_user_id", "user_id"),
        Index("ix_hotel_bookings_hotel_id", "hotel_id"),
        Index("ix_hotel_bookings_status", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    hotel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("hotels.id", ondelete="CASCADE"), nullable=False
    )
    check_in_date: Mapped[str] = mapped_column(String(20), nullable=False)
    check_out_date: Mapped[str] = mapped_column(String(20), nullable=False)
    guest_count: Mapped[int] = mapped_column(Integer, nullable=False, default=40)
    rooms_needed: Mapped[int] = mapped_column(Integer, nullable=False, default=14)
    special_requirements: Mapped[str] = mapped_column(Text, nullable=False, default="")
    estimated_total_inr: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    email_sent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[BookingStatus] = mapped_column(
        Enum(BookingStatus, name="booking_status", native_enum=False),
        nullable=False,
        default=BookingStatus.PENDING,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    user: Mapped[User] = relationship("User")
    hotel: Mapped[Hotel] = relationship("Hotel")
