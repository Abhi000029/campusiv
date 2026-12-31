"""Authentication request and response schemas with strict validation."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.user import UserRole
from app.schemas.user import UserPublic

PHONE_PATTERN = re.compile(r"^\+?[1-9]\d{9,14}$")
OTP_DIGIT_PATTERN = re.compile(r"^\d{6}$")
EMAIL_SIMPLE_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_phone(value: str) -> str:
    """Strip common formatting characters and validate E.164-like phone format."""
    compact = re.sub(r"[\s\-()]", "", value.strip())
    if not PHONE_PATTERN.match(compact):
        raise ValueError(
            "Enter a valid phone number (10-15 digits, optional leading +, e.g. +919876543210)."
        )
    return compact


def parse_identifier(value: str) -> tuple[str, Literal["email", "phone"]]:
    """Classify and normalize an email address or phone number identifier."""
    cleaned = value.strip()
    if "@" in cleaned:
        lowered = cleaned.lower()
        if not EMAIL_SIMPLE_PATTERN.match(lowered):
            raise ValueError("Enter a valid email address.")
        return lowered, "email"
    return normalize_phone(cleaned), "phone"


def validate_strong_password(value: str) -> str:
    """Ensure passwords meet baseline strength requirements."""
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value) > 128:
        raise ValueError("Password must be 128 characters or fewer.")
    if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        raise ValueError("Password must include at least one letter and one number.")
    return value


class RegisterRequest(BaseModel):
    """Payload to initiate OTP-based registration."""

    full_name: str = Field(..., min_length=2, max_length=120)
    college: str = Field(..., min_length=2, max_length=180)
    department: str = Field(..., min_length=2, max_length=120)
    year: str = Field(..., min_length=1, max_length=32)
    email: EmailStr
    phone: str = Field(..., min_length=10, max_length=20)
    role: UserRole = Field(default=UserRole.STUDENT)

    @field_validator("full_name", "college", "department", "year")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone(value)


class LoginRequest(BaseModel):
    """Payload to request a login OTP using either email or phone number."""

    email: EmailStr | None = None
    phone: str | None = None
    identifier: str | None = None

    @model_validator(mode="after")
    def validate_at_least_one(self) -> "LoginRequest":
        raw = self.identifier or (str(self.email) if self.email else None) or self.phone
        if not raw or not raw.strip():
            raise ValueError("Please enter your email address or phone number.")
        normalized, kind = parse_identifier(raw)
        if kind == "email":
            self.email = normalized
            self.phone = None
        else:
            self.phone = normalized
            self.email = None
        self.identifier = normalized
        return self

    @property
    def target_kind(self) -> Literal["email", "phone"]:
        return "phone" if self.phone and not self.email else "email"


class PasswordLoginRequest(BaseModel):
    """Payload to sign in with email or phone number + password."""

    identifier: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("identifier")
    @classmethod
    def normalize_identifier(cls, value: str) -> str:
        normalized, _ = parse_identifier(value)
        return normalized


class SetPasswordRequest(BaseModel):
    """Payload for an authenticated user to set or change their password."""

    new_password: str = Field(..., min_length=8, max_length=128)
    current_password: str | None = Field(default=None, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_strength(cls, value: str) -> str:
        return validate_strong_password(value)


class ForgotPasswordRequest(BaseModel):
    """Payload to request a password-reset OTP via email or phone."""

    identifier: str = Field(..., min_length=3, max_length=255)

    @field_validator("identifier")
    @classmethod
    def normalize_identifier(cls, value: str) -> str:
        normalized, _ = parse_identifier(value)
        return normalized


class ResetPasswordRequest(BaseModel):
    """Payload to verify a reset OTP and set a new password."""

    identifier: str = Field(..., min_length=3, max_length=255)
    otp: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("identifier")
    @classmethod
    def normalize_identifier(cls, value: str) -> str:
        normalized, _ = parse_identifier(value)
        return normalized

    @field_validator("otp")
    @classmethod
    def validate_otp(cls, value: str) -> str:
        cleaned = value.strip()
        if not OTP_DIGIT_PATTERN.match(cleaned):
            raise ValueError("OTP must contain exactly 6 numeric digits.")
        return cleaned

    @field_validator("new_password")
    @classmethod
    def check_strength(cls, value: str) -> str:
        return validate_strong_password(value)


class ResendOtpRequest(BaseModel):
    """Payload to request a fresh OTP code using email or phone number."""

    email: EmailStr | None = None
    phone: str | None = None
    identifier: str | None = None
    purpose: Literal["register", "login", "reset_password"] = "login"

    @model_validator(mode="after")
    def validate_at_least_one(self) -> "ResendOtpRequest":
        raw = self.identifier or (str(self.email) if self.email else None) or self.phone
        if not raw or not raw.strip():
            raise ValueError("Please provide an email address or phone number.")
        normalized, kind = parse_identifier(raw)
        if kind == "email":
            self.email = normalized
            self.phone = None
        else:
            self.phone = normalized
            self.email = None
        self.identifier = normalized
        return self

    @property
    def target_kind(self) -> Literal["email", "phone"]:
        return "phone" if self.phone and not self.email else "email"


class VerifyOtpRequest(BaseModel):
    """Payload to verify a 6-digit OTP code using email or phone number."""

    email: EmailStr | None = None
    phone: str | None = None
    identifier: str | None = None
    otp: str = Field(..., min_length=6, max_length=6)

    @model_validator(mode="after")
    def validate_at_least_one(self) -> "VerifyOtpRequest":
        raw = self.identifier or (str(self.email) if self.email else None) or self.phone
        if not raw or not raw.strip():
            raise ValueError("Please provide an email address or phone number.")
        normalized, kind = parse_identifier(raw)
        if kind == "email":
            self.email = normalized
            self.phone = None
        else:
            self.phone = normalized
            self.email = None
        self.identifier = normalized
        return self

    @field_validator("otp")
    @classmethod
    def validate_otp(cls, value: str) -> str:
        cleaned = value.strip()
        if not OTP_DIGIT_PATTERN.match(cleaned):
            raise ValueError("OTP must contain exactly 6 numeric digits.")
        return cleaned


class OtpChallengeData(BaseModel):
    """Response payload after issuing an OTP challenge."""

    email: EmailStr
    phone: str | None = None
    destination: str | None = None
    expires_in_seconds: int
    resend_cooldown_seconds: int
    channel: str


class AuthSessionData(BaseModel):
    """Response payload after successful authentication."""

    user: UserPublic
    token_type: str = "bearer"
    expires_in_seconds: int
    access_token: str | None = None
