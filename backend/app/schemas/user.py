"""User response and manual profile update schemas."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.user import UserRole


class UserPublic(BaseModel):
    """Publicly safe representation of an authenticated user (never includes password_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    phone: str
    college: str
    department: str
    year: str
    role: UserRole
    is_verified: bool
    is_admin: bool = False
    has_password: bool = False
    password_updated_at: datetime | None = None
    roll_number: str = ""
    emergency_contact: str = ""
    preferred_city: str = ""
    interests: str = ""
    dietary_preference: str = ""
    bio: str = ""
    created_at: datetime
    last_login: datetime | None = None

    @classmethod
    def from_user(cls, user) -> "UserPublic":
        """Build a safe public payload including computed ``has_password`` flag."""
        return cls(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            phone=user.phone,
            college=user.college,
            department=user.department,
            year=user.year,
            role=user.role,
            is_verified=user.is_verified,
            is_admin=bool(getattr(user, "is_admin", False)),
            has_password=bool(user.password_hash),
            password_updated_at=user.password_updated_at,
            roll_number=getattr(user, "roll_number", "") or "",
            emergency_contact=getattr(user, "emergency_contact", "") or "",
            preferred_city=getattr(user, "preferred_city", "") or "",
            interests=getattr(user, "interests", "") or "",
            dietary_preference=getattr(user, "dietary_preference", "") or "",
            bio=getattr(user, "bio", "") or "",
            created_at=user.created_at,
            last_login=user.last_login,
        )


class UpdateProfileRequest(BaseModel):
    """Payload for students/coordinators to manually update their profile details."""

    full_name: str = Field(..., min_length=2, max_length=120)
    college: str = Field(..., min_length=2, max_length=180)
    department: str = Field(..., min_length=2, max_length=120)
    year: str = Field(..., min_length=1, max_length=32)
    roll_number: str = Field(default="", max_length=40)
    emergency_contact: str = Field(default="", max_length=40)
    preferred_city: str = Field(default="", max_length=80)
    interests: str = Field(default="", max_length=400)
    dietary_preference: str = Field(default="", max_length=40)
    bio: str = Field(default="", max_length=400)

    @field_validator(
        "full_name",
        "college",
        "department",
        "year",
        "roll_number",
        "emergency_contact",
        "preferred_city",
        "interests",
        "dietary_preference",
        "bio",
    )
    @classmethod
    def clean_text(cls, value: str) -> str:
        return " ".join(value.strip().split())
