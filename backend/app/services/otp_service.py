"""OTP lifecycle service: generation, hashing, cooldown, expiry, and verification."""

from __future__ import annotations

import logging
import math
from datetime import timedelta

from sqlalchemy import desc, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError, RateLimitError
from app.core.logging import mask_email
from app.core.security import ensure_utc, generate_otp_code, hash_otp_code, utc_now, verify_otp_hash
from app.models.otp_code import OTPCode
from app.services.email_service import get_otp_delivery_provider
from app.services.otp_delivery import OTPDeliveryContext, OTPDeliveryProvider

logger = logging.getLogger(__name__)


class OTPService:
    """Manages secure 6-digit OTP challenges backed by SQLAlchemy ORM."""

    def __init__(self, delivery_provider: OTPDeliveryProvider | None = None) -> None:
        self.settings = get_settings()
        self.delivery_provider = delivery_provider or get_otp_delivery_provider()

    def _check_resend_cooldown(self, db: Session, email: str) -> None:
        """Ensure at least ``otp_resend_cooldown_seconds`` elapsed since the last OTP."""
        stmt = (
            select(OTPCode)
            .where(OTPCode.email == email)
            .order_by(desc(OTPCode.created_at), desc(OTPCode.id))
            .limit(1)
        )
        latest = db.execute(stmt).scalar_one_or_none()
        if latest is None:
            return

        elapsed = (utc_now() - ensure_utc(latest.created_at)).total_seconds()
        cooldown = self.settings.otp_resend_cooldown_seconds
        if elapsed < cooldown:
            retry_after = max(1, math.ceil(cooldown - elapsed))
            raise RateLimitError(
                f"Please wait {retry_after}s before requesting a new verification code.",
                retry_after=retry_after,
                code="OTP_COOLDOWN_ACTIVE",
            )

    def _invalidate_previous_codes(self, db: Session, email: str) -> None:
        """Mark any existing unused OTPs for this email as used before issuing a new one."""
        stmt = (
            update(OTPCode)
            .where(OTPCode.email == email, OTPCode.is_used.is_(False))
            .values(is_used=True)
        )
        db.execute(stmt)

    def issue_otp(
        self,
        db: Session,
        *,
        email: str,
        recipient_name: str,
        recipient_phone: str | None = None,
        purpose: str = "login",
        enforce_cooldown: bool = True,
        channel: str | None = None,
    ) -> dict[str, int | str | None]:
        """Generate, hash, store, and deliver a new OTP code."""
        normalized_email = email.strip().lower()
        if enforce_cooldown:
            self._check_resend_cooldown(db, normalized_email)

        from app.services.email_service import get_otp_delivery_provider

        provider = (
            get_otp_delivery_provider(channel)
            if channel is not None
            else self.delivery_provider
        )

        code = generate_otp_code(self.settings.otp_length)
        otp_hash = hash_otp_code(normalized_email, code)
        now = utc_now()
        expires_at = now + timedelta(minutes=self.settings.otp_expire_minutes)

        self._invalidate_previous_codes(db, normalized_email)
        record = OTPCode(
            email=normalized_email,
            otp_hash=otp_hash,
            expires_at=expires_at,
            attempts=0,
            is_used=False,
            created_at=now,
        )
        db.add(record)
        db.commit()

        context = OTPDeliveryContext(
            recipient_email=normalized_email,
            recipient_phone=recipient_phone,
            recipient_name=recipient_name,
            otp_code=code,
            expires_in_minutes=self.settings.otp_expire_minutes,
            purpose=purpose,
        )
        try:
            provider.send_otp(context)
        except Exception:
            # Invalidate the challenge if delivery fails so the user can retry cleanly
            record.is_used = True
            db.commit()
            raise

        destination = recipient_phone if provider.channel_name == "sms" and recipient_phone else normalized_email
        logger.info(
            "Issued OTP challenge via %s for %s (purpose=%s).",
            provider.channel_name,
            mask_email(normalized_email),
            purpose,
        )
        return {
            "email": normalized_email,
            "phone": recipient_phone,
            "destination": destination,
            "expires_in_seconds": self.settings.otp_expire_minutes * 60,
            "resend_cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
            "channel": provider.channel_name,
        }

    def verify_otp(self, db: Session, *, email: str, submitted_code: str) -> None:
        """Validate the latest active OTP challenge for the given email.

        Enforces single-use, 5-minute expiry, and max 3 verification attempts.
        Raises ``AppError`` with explicit machine-readable codes on failure.
        """
        normalized_email = email.strip().lower()
        stmt = (
            select(OTPCode)
            .where(OTPCode.email == normalized_email, OTPCode.is_used.is_(False))
            .order_by(desc(OTPCode.created_at), desc(OTPCode.id))
            .limit(1)
        )
        record = db.execute(stmt).scalar_one_or_none()

        if record is None:
            raise AppError(
                "No active verification code found. Please request a new OTP.",
                status_code=400,
                code="OTP_NOT_FOUND",
            )

        if ensure_utc(record.expires_at) <= utc_now():
            record.is_used = True
            db.commit()
            raise AppError(
                "Your verification code has expired. Please request a new OTP.",
                status_code=400,
                code="OTP_EXPIRED",
            )

        if record.attempts >= self.settings.otp_max_attempts:
            record.is_used = True
            db.commit()
            raise AppError(
                "Maximum verification attempts exceeded. Please request a new OTP.",
                status_code=400,
                code="OTP_MAX_ATTEMPTS_EXCEEDED",
            )

        if not verify_otp_hash(normalized_email, submitted_code.strip(), record.otp_hash):
            record.attempts += 1
            remaining = max(0, self.settings.otp_max_attempts - record.attempts)
            if remaining == 0:
                record.is_used = True
            db.commit()
            logger.warning(
                "Invalid OTP attempt for %s (attempts=%d/%d).",
                mask_email(normalized_email),
                record.attempts,
                self.settings.otp_max_attempts,
            )
            if remaining == 0:
                raise AppError(
                    "Invalid code. Maximum attempts reached — please request a new OTP.",
                    status_code=400,
                    code="OTP_MAX_ATTEMPTS_EXCEEDED",
                    details={"remaining_attempts": 0},
                )
            raise AppError(
                f"Invalid verification code. {remaining} attempt(s) remaining.",
                status_code=400,
                code="OTP_INVALID",
                details={"remaining_attempts": remaining},
            )

        # Success — burn OTP so it cannot be replayed
        record.is_used = True
        db.commit()
        logger.info("OTP verified successfully for %s.", mask_email(normalized_email))
