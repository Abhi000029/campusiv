"""Company IV request & decision status ORM model."""

from __future__ import annotations

import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utc_now
from app.db.base import Base

if TYPE_CHECKING:
    from app.models.company import Company
    from app.models.user import User


class IVDecisionStatus(str, enum.Enum):
    """Decision status of an Industrial Visit request sent to a company."""

    PENDING = "pending"
    ACCEPTED = "accepted"
    REJECTED = "rejected"


class IVRequest(Base):
    """Tracks IV outreach requests and company accept/reject/pending decisions."""

    __tablename__ = "iv_requests"
    __table_args__ = (
        Index("ix_iv_requests_user_id", "user_id"),
        Index("ix_iv_requests_company_id", "company_id"),
        Index("ix_iv_requests_status", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    trip_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("trips.id", ondelete="SET NULL"), nullable=True
    )
    proposed_date: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    student_count: Mapped[int] = mapped_column(Integer, nullable=False, default=40)
    department: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    subject: Mapped[str] = mapped_column(String(220), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    email_sent: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    channel: Mapped[str] = mapped_column(String(32), nullable=False, default="email")
    status: Mapped[IVDecisionStatus] = mapped_column(
        Enum(IVDecisionStatus, name="iv_decision_status", native_enum=False),
        nullable=False,
        default=IVDecisionStatus.PENDING,
    )
    company_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    approval_token_hash: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )
    approval_token_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    hr_responded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    hr_responder_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    hr_responder_email: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    proposed_alternate_date: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    user: Mapped[User] = relationship("User")
    company: Mapped[Company] = relationship("Company")
