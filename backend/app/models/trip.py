"""Trip and TripMember ORM models for Phase 3 Group & Trip Management."""

from __future__ import annotations

import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utc_now
from app.db.base import Base

if TYPE_CHECKING:
    from app.models.user import User


class TripStatus(str, enum.Enum):
    """Lifecycle status of an Industrial Visit group trip."""

    DRAFT = "draft"
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    REJECTED = "rejected"
    COMPLETED = "completed"


class MemberRole(str, enum.Enum):
    """Role of a participant inside a specific trip."""

    LEAD = "lead"
    STUDENT = "student"


class ConsentStatus(str, enum.Enum):
    """Student consent / emergency-info status for a trip."""

    PENDING = "pending"
    SUBMITTED = "submitted"
    VERIFIED = "verified"


class Trip(Base):
    """Collaborative Industrial Visit trip with shareable join code and approval flow."""

    __tablename__ = "trips"
    __table_args__ = (
        Index("ix_trips_join_code", "join_code", unique=True),
        Index("ix_trips_created_by_id", "created_by_id"),
        Index("ix_trips_status", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    destination_city: Mapped[str] = mapped_column(String(80), nullable=False)
    start_date: Mapped[str] = mapped_column(String(16), nullable=False)  # ISO YYYY-MM-DD
    end_date: Mapped[str] = mapped_column(String(16), nullable=False)  # ISO YYYY-MM-DD
    max_students: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    join_code: Mapped[str] = mapped_column(String(12), nullable=False, unique=True)
    status: Mapped[TripStatus] = mapped_column(
        Enum(TripStatus, name="trip_status", native_enum=False),
        nullable=False,
        default=TripStatus.DRAFT,
    )
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    itinerary_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("itineraries.id", ondelete="SET NULL"), nullable=True
    )
    created_by_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    approved_by_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approval_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    creator: Mapped[User] = relationship("User", foreign_keys=[created_by_id])
    approver: Mapped[User | None] = relationship("User", foreign_keys=[approved_by_id])
    members: Mapped[list[TripMember]] = relationship(
        "TripMember",
        back_populates="trip",
        cascade="all, delete-orphan",
    )


class TripMember(Base):
    """Student or lead participating in an Industrial Visit trip."""

    __tablename__ = "trip_members"
    __table_args__ = (
        UniqueConstraint("trip_id", "user_id", name="uq_trip_members_trip_user"),
        Index("ix_trip_members_trip_id", "trip_id"),
        Index("ix_trip_members_user_id", "user_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    member_role: Mapped[MemberRole] = mapped_column(
        Enum(MemberRole, name="trip_member_role", native_enum=False),
        nullable=False,
        default=MemberRole.STUDENT,
    )
    consent_status: Mapped[ConsentStatus] = mapped_column(
        Enum(ConsentStatus, name="consent_status", native_enum=False),
        nullable=False,
        default=ConsentStatus.PENDING,
    )
    consent_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    emergency_contact: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    payment_status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending")
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    trip: Mapped[Trip] = relationship("Trip", back_populates="members")
    user: Mapped[User] = relationship("User")


class TripExpense(Base):
    """Shared expense line item for splitting IV budgets across a trip cohort."""

    __tablename__ = "trip_expenses"
    __table_args__ = (Index("ix_trip_expenses_trip_id", "trip_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    created_by_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="transport")
    amount_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    paid_by: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    note: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
