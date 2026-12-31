"""Abstract OTP delivery interface enabling pluggable channels (Email / SMS).

Swap email for Twilio or MSG91 in later phases by registering a new provider
implementing ``OTPDeliveryProvider`` without touching OTP or auth business logic.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class OTPDeliveryContext:
    """Data passed to an OTP delivery provider."""

    recipient_email: str
    recipient_phone: str | None
    recipient_name: str
    otp_code: str
    expires_in_minutes: int
    purpose: str  # "register" | "login"


class OTPDeliveryProvider(ABC):
    """Protocol/base class for OTP delivery backends."""

    channel_name: str

    @abstractmethod
    def send_otp(self, context: OTPDeliveryContext) -> None:
        """Deliver the OTP code to the user."""


class SMSOTPProviderStub(OTPDeliveryProvider):
    """SMS OTP provider supporting real Twilio REST delivery and DEV console fallback."""

    channel_name = "sms"

    def __init__(self, provider_name: str, api_key: str, sender_id: str) -> None:
        self.provider_name = provider_name
        self.api_key = api_key
        self.sender_id = sender_id

    def send_otp(self, context: OTPDeliveryContext) -> None:
        import logging

        import httpx

        from app.core.config import get_settings
        from app.core.exceptions import AppError

        logger = logging.getLogger(__name__)
        settings = get_settings()
        target_phone = context.recipient_phone or "unknown"
        provider = self.provider_name.strip().lower()

        # Real Twilio REST API delivery (prefers Account SID + Auth Token, falls back to API Key)
        account_sid = settings.twilio_account_sid.strip()
        auth_pair: tuple[str, str] | None = None
        if account_sid and settings.twilio_auth_token.strip():
            auth_pair = (account_sid, settings.twilio_auth_token.strip())
        elif settings.twilio_api_key_sid.strip() and settings.twilio_api_key_secret.strip():
            auth_pair = (
                settings.twilio_api_key_sid.strip(),
                settings.twilio_api_key_secret.strip(),
            )

        from_number = settings.twilio_from_number.strip()
        if provider == "twilio" and account_sid and auth_pair and from_number.startswith("+"):
            # Ensure E.164 format for 10-digit Indian numbers lacking country code
            formatted_to = target_phone
            if formatted_to.isdigit() and len(formatted_to) == 10:
                formatted_to = f"+91{formatted_to}"

            body = (
                f"Your CampusIV verification code is {context.otp_code}. "
                f"It expires in {context.expires_in_minutes} minutes."
            )
            url = f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Messages.json"
            try:
                response = httpx.post(
                    url,
                    data={
                        "From": from_number,
                        "To": formatted_to,
                        "Body": body,
                    },
                    auth=auth_pair,
                    timeout=10.0,
                )
                response.raise_for_status()
                logger.info("OTP SMS sent via Twilio (purpose=%s).", context.purpose)
                return
            except Exception as exc:
                logger.error("Twilio SMS delivery failed: %s", type(exc).__name__)
                raise AppError(
                    "Unable to send SMS verification code right now. Please try email OTP instead.",
                    status_code=502,
                    code="SMS_DELIVERY_FAILED",
                ) from exc

        # Graceful DEV console fallback instead of crashing with 500
        if settings.is_dev_or_test:
            if provider:
                missing = []
                if not account_sid:
                    missing.append("TWILIO_ACCOUNT_SID (AC...)")
                if not from_number:
                    missing.append("TWILIO_FROM_NUMBER (+1...)")
                if not auth_pair:
                    missing.append("TWILIO_API_KEY_SID+SECRET or TWILIO_AUTH_TOKEN")
                logger.warning(
                    "SMS_PROVIDER='%s' is missing %s — falling back to dev console SMS OTP.",
                    self.provider_name,
                    ", ".join(missing) or "required credentials",
                )
            if settings.app_env == "development":
                print(
                    f"\n[CampusIV DEV SMS OTP] Purpose={context.purpose} | "
                    f"Phone={target_phone} | "
                    f"Code={context.otp_code} | "
                    f"ExpiresIn={context.expires_in_minutes}m\n",
                    flush=True,
                )
            return

        raise AppError(
            "SMS delivery service is not fully configured.",
            status_code=503,
            code="SMS_SERVICE_UNAVAILABLE",
        )
