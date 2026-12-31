"""Pydantic v2 schemas for Phase 3 Group & Trip Management."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.trip import ConsentStatus, MemberRole, TripStatus

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class CreateTripRequest(BaseModel):
    """Payload to create a new Industrial Visit group trip."""

    title: str = Field(..., min_length=3, max_length=180)
    destination_city: str = Field(..., min_length=2, max_length=80)
    start_date: str = Field(..., min_length=10, max_length=10)
    end_date: str = Field(..., min_length=10, max_length=10)
    max_students: int = Field(default=50, ge=5, le=200)
    notes: str = Field(default="", max_length=600)
    itinerary_id: int | None = Field(default=None, ge=1)

    @field_validator("title", "destination_city", "notes")
    @classmethod
    def clean_text(cls, value: str) -> str:
        return " ".join(value.strip().split())

    @field_validator("start_date", "end_date")
    @classmethod
    def check_date(cls, value: str) -> str:
        if not DATE_PATTERN.match(value):
            raise ValueError("Use YYYY-MM-DD date format.")
        return value

    @model_validator(mode="after")
    def check_range(self) -> "CreateTripRequest":
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after start date.")
        return self


class JoinTripRequest(BaseModel):
    """Payload to join a trip using its shareable join code."""

    join_code: str = Field(..., min_length=6, max_length=12)

    @field_validator("join_code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        return re.sub(r"[\s\-]", "", value.strip().upper())


class UpdateConsentRequest(BaseModel):
    """Payload for a student to submit or update emergency & consent info."""

    emergency_contact: str = Field(..., min_length=6, max_length=40)
    consent_note: str = Field(default="", max_length=400)

    @field_validator("emergency_contact", "consent_note")
    @classmethod
    def clean_text(cls, value: str) -> str:
        return " ".join(value.strip().split())


class VerifyMemberConsentRequest(BaseModel):
    """Payload for a trip lead or coordinator to verify/reset a member's consent."""

    consent_status: Literal["pending", "verified"]


class ReviewTripRequest(BaseModel):
    """Coordinator decision on a trip approval request."""

    decision: Literal["approved", "rejected", "completed"]
    approval_note: str = Field(default="", max_length=500)

    @field_validator("approval_note")
    @classmethod
    def clean_note(cls, value: str) -> str:
        return " ".join(value.strip().split())


class TripMemberPublic(BaseModel):
    """Public roster entry for a trip member."""

    id: int
    trip_id: int
    user_id: int
    full_name: str
    email: str
    phone: str
    college: str
    department: str
    year: str
    member_role: MemberRole
    consent_status: ConsentStatus
    consent_note: str
    emergency_contact: str
    payment_status: str = "pending"
    joined_at: datetime


class TripSummary(BaseModel):
    """Card-level summary of a trip returned in list views."""

    id: int
    title: str
    destination_city: str
    start_date: str
    end_date: str
    max_students: int
    join_code: str
    status: TripStatus
    notes: str
    itinerary_id: int | None
    created_by_id: int
    created_by_name: str
    approved_by_name: str | None = None
    approval_note: str | None = None
    member_count: int
    consents_submitted: int
    consents_verified: int
    is_member: bool
    is_lead: bool
    my_consent_status: ConsentStatus | None = None
    created_at: datetime
    updated_at: datetime


class TripDetail(TripSummary):
    """Full trip detail including the complete member roster and linked itinerary title."""

    itinerary_title: str | None = None
    members: list[TripMemberPublic]
