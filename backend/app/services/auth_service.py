"""Authentication orchestration service (OTP via email/phone, passwords, reset, sessions)."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError, AuthenticationError, ConflictError, NotFoundError
from app.core.logging import mask_email
from app.core.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    hash_token,
    utc_now,
    verify_password,
)
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import RegisterRequest, parse_identifier
from app.services.otp_service import OTPService

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class IssuedSession:
    """Tokens and metadata issued upon successful authentication."""

    user: User
    access_token: str
    access_expires_in_seconds: int
    refresh_token: str
    refresh_max_age_seconds: int


def _phone_variants(phone: str) -> list[str]:
    """Return equivalent phone formats so 10-digit, 91..., and +91... all match."""
    variants = {phone}
    digits = phone.lstrip("+")
    if len(digits) == 10:
        variants.add(digits)
        variants.add(f"+91{digits}")
        variants.add(f"91{digits}")
    elif len(digits) == 12 and digits.startswith("91"):
        local = digits[2:]
        variants.add(local)
        variants.add(f"+{digits}")
        variants.add(digits)
    return list(variants)


class AuthService:
    """Coordinates user storage, OTP lifecycle, password auth, and JWT refresh sessions."""

    def __init__(self, otp_service: OTPService | None = None) -> None:
        self.settings = get_settings()
        self.otp_service = otp_service or OTPService()

    def _find_user_by_identifier(self, db: Session, identifier: str) -> tuple[User | None, str]:
        """Look up a user by normalized email or equivalent phone number formats."""
        normalized, kind = parse_identifier(identifier)
        if kind == "email":
            user = db.execute(select(User).where(User.email == normalized)).scalar_one_or_none()
        else:
            variants = _phone_variants(normalized)
            user = db.execute(select(User).where(User.phone.in_(variants))).scalar_one_or_none()
        return user, kind

    def _issue_session_for_user(self, db: Session, user: User) -> IssuedSession:
        """Create access + refresh JWTs and persist the refresh token hash."""
        now = utc_now()
        user.last_login = now

        access_token, _ = create_access_token(subject=str(user.id), role=user.role.value)
        refresh_token, refresh_hash, refresh_expires_at = create_refresh_token(
            subject=str(user.id)
        )

        db.add(
            RefreshToken(
                user_id=user.id,
                token_hash=refresh_hash,
                expires_at=refresh_expires_at,
                revoked=False,
                created_at=now,
            )
        )
        db.commit()
        db.refresh(user)

        logger.info("Authenticated session created for user_id=%d.", user.id)
        return IssuedSession(
            user=user,
            access_token=access_token,
            access_expires_in_seconds=self.settings.access_token_expire_minutes * 60,
            refresh_token=refresh_token,
            refresh_max_age_seconds=self.settings.refresh_token_expire_days * 86400,
        )

    def _revoke_all_user_sessions(self, db: Session, user_id: int) -> None:
        """Revoke all active refresh tokens for a user (used on password reset)."""
        stmt = (
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked.is_(False))
            .values(revoked=True)
        )
        db.execute(stmt)

    def register_and_send_otp(self, db: Session, payload: RegisterRequest) -> dict[str, int | str | None]:
        """Create or update an unverified user record and dispatch a verification OTP."""
        existing_by_email = db.execute(
            select(User).where(User.email == payload.email)
        ).scalar_one_or_none()
        existing_by_phone = db.execute(
            select(User).where(User.phone.in_(_phone_variants(payload.phone)))
        ).scalar_one_or_none()

        if existing_by_email and existing_by_email.is_verified:
            raise ConflictError(
                "An account with this email already exists. Please sign in instead.",
                code="EMAIL_ALREADY_REGISTERED",
            )

        if existing_by_phone and (
            existing_by_email is None or existing_by_phone.id != existing_by_email.id
        ):
            raise ConflictError(
                "This phone number is already associated with another account.",
                code="PHONE_ALREADY_REGISTERED",
            )

        if existing_by_email is not None:
            user = existing_by_email
            user.full_name = payload.full_name
            user.college = payload.college
            user.department = payload.department
            user.year = payload.year
            user.phone = payload.phone
            user.role = payload.role
        else:
            user = User(
                full_name=payload.full_name,
                email=payload.email,
                phone=payload.phone,
                college=payload.college,
                department=payload.department,
                year=payload.year,
                role=payload.role,
                is_verified=False,
            )
            db.add(user)

        db.commit()
        db.refresh(user)

        challenge = self.otp_service.issue_otp(
            db,
            email=user.email,
            recipient_name=user.full_name,
            recipient_phone=user.phone,
            purpose="register",
            enforce_cooldown=True,
            channel="email",
        )
        logger.info(
            "Registration OTP initiated for %s (role=%s).",
            mask_email(user.email),
            user.role.value,
        )
        return challenge

    def request_login_otp(self, db: Session, identifier: str) -> dict[str, int | str | None]:
        """Send a login OTP to an existing user via email or SMS (phone)."""
        user, kind = self._find_user_by_identifier(db, identifier)
        if user is None:
            label = "phone number" if kind == "phone" else "email"
            raise NotFoundError(
                f"No account found with this {label}. Please create an account first.",
                code="USER_NOT_FOUND",
            )

        channel = "sms" if kind == "phone" else "email"
        purpose = "login" if user.is_verified else "register"
        challenge = self.otp_service.issue_otp(
            db,
            email=user.email,
            recipient_name=user.full_name,
            recipient_phone=user.phone,
            purpose=purpose,
            enforce_cooldown=True,
            channel=channel,
        )
        logger.info("Login OTP initiated for %s via %s.", mask_email(user.email), channel)
        return challenge

    def resend_otp(
        self,
        db: Session,
        identifier: str,
        purpose: str = "login",
    ) -> dict[str, int | str | None]:
        """Re-issue an OTP code subject to cooldown and rate limits."""
        user, kind = self._find_user_by_identifier(db, identifier)
        if user is None:
            raise NotFoundError(
                "No account found with these details. Please register first.",
                code="USER_NOT_FOUND",
            )

        channel = "sms" if kind == "phone" else "email"
        effective_purpose = purpose if user.is_verified or purpose == "reset_password" else "register"
        return self.otp_service.issue_otp(
            db,
            email=user.email,
            recipient_name=user.full_name,
            recipient_phone=user.phone,
            purpose=effective_purpose,
            enforce_cooldown=True,
            channel=channel,
        )

    def verify_otp_and_create_session(
        self,
        db: Session,
        *,
        identifier: str,
        otp_code: str,
    ) -> IssuedSession:
        """Verify OTP, mark user verified, persist refresh token hash, and issue JWT pair."""
        user, _ = self._find_user_by_identifier(db, identifier)
        if user is None:
            raise NotFoundError(
                "No account found with these details. Please register first.",
                code="USER_NOT_FOUND",
            )

        self.otp_service.verify_otp(db, email=user.email, submitted_code=otp_code)
        user.is_verified = True
        return self._issue_session_for_user(db, user)

    def login_with_password(
        self,
        db: Session,
        *,
        identifier: str,
        password: str,
    ) -> IssuedSession:
        """Authenticate a verified user with email/phone + password."""
        user, _ = self._find_user_by_identifier(db, identifier)
        if user is None or not user.is_verified:
            raise AuthenticationError(
                "Invalid email/phone or password.",
                code="INVALID_CREDENTIALS",
            )
        if not user.password_hash:
            raise AppError(
                "No password is set for this account yet. Please sign in with OTP and create a password.",
                status_code=400,
                code="PASSWORD_NOT_SET",
            )
        if not verify_password(password, user.password_hash):
            raise AuthenticationError(
                "Invalid email/phone or password.",
                code="INVALID_CREDENTIALS",
            )
        return self._issue_session_for_user(db, user)

    def set_password(
        self,
        db: Session,
        *,
        user: User,
        new_password: str,
        current_password: str | None = None,
    ) -> User:
        """Set a password for the first time or change an existing password."""
        if user.password_hash:
            if not current_password:
                raise AppError(
                    "Please enter your current password to set a new one.",
                    status_code=400,
                    code="CURRENT_PASSWORD_REQUIRED",
                )
            if not verify_password(current_password, user.password_hash):
                raise AuthenticationError(
                    "Current password is incorrect.",
                    code="INVALID_CURRENT_PASSWORD",
                )

        user.password_hash = hash_password(new_password)
        user.password_updated_at = utc_now()
        db.commit()
        db.refresh(user)
        logger.info("Password updated for user_id=%d.", user.id)
        return user

    def request_password_reset_otp(
        self,
        db: Session,
        identifier: str,
    ) -> dict[str, int | str | None]:
        """Send a password-reset OTP via email or SMS (phone)."""
        user, kind = self._find_user_by_identifier(db, identifier)
        if user is None or not user.is_verified:
            label = "phone number" if kind == "phone" else "email"
            raise NotFoundError(
                f"No verified account found with this {label}.",
                code="USER_NOT_FOUND",
            )
        channel = "sms" if kind == "phone" else "email"
        return self.otp_service.issue_otp(
            db,
            email=user.email,
            recipient_name=user.full_name,
            recipient_phone=user.phone,
            purpose="reset_password",
            enforce_cooldown=True,
            channel=channel,
        )

    def reset_password_with_otp(
        self,
        db: Session,
        *,
        identifier: str,
        otp_code: str,
        new_password: str,
    ) -> None:
        """Verify reset OTP, replace password hash, and revoke all existing sessions."""
        user, _ = self._find_user_by_identifier(db, identifier)
        if user is None or not user.is_verified:
            raise NotFoundError(
                "No verified account found with these details.",
                code="USER_NOT_FOUND",
            )

        self.otp_service.verify_otp(db, email=user.email, submitted_code=otp_code)
        user.password_hash = hash_password(new_password)
        user.password_updated_at = utc_now()
        self._revoke_all_user_sessions(db, user.id)
        db.commit()
        logger.info("Password reset completed and sessions revoked for user_id=%d.", user.id)

    def revoke_refresh_token(self, db: Session, raw_refresh_token: str | None) -> None:
        """Revoke the presented refresh token if it exists in storage."""
        if not raw_refresh_token:
            return
        token_hash = hash_token(raw_refresh_token)
        stmt = (
            update(RefreshToken)
            .where(RefreshToken.token_hash == token_hash, RefreshToken.revoked.is_(False))
            .values(revoked=True)
        )
        db.execute(stmt)
        db.commit()

    def rotate_refresh_token(self, db: Session, raw_refresh_token: str | None) -> IssuedSession:
        """Verify, revoke old refresh token, and issue a fresh JWT access + refresh pair."""
        import jwt
        from app.core.security import decode_token, ensure_utc

        if not raw_refresh_token:
            raise AuthenticationError("Refresh token missing. Please sign in again.", code="MISSING_REFRESH_TOKEN")

        try:
            payload = decode_token(raw_refresh_token, expected_type="refresh")
            user_id = int(payload["sub"])
        except (jwt.PyJWTError, KeyError, ValueError):
            raise AuthenticationError("Invalid or expired refresh token.", code="INVALID_REFRESH_TOKEN")

        token_hash = hash_token(raw_refresh_token)
        stored = db.execute(
            select(RefreshToken).where(
                RefreshToken.token_hash == token_hash,
                RefreshToken.user_id == user_id,
            )
        ).scalar_one_or_none()
        if stored is None or stored.revoked or ensure_utc(stored.expires_at) <= utc_now():
            raise AuthenticationError("Session expired or revoked. Please sign in again.", code="SESSION_REVOKED")

        user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
        if user is None or not user.is_verified:
            raise AuthenticationError("Account unavailable.", code="INVALID_ACCOUNT")

        stored.revoked = True
        return self._issue_session_for_user(db, user)
