"""Email delivery service implementing OTPDeliveryProvider via SMTP or dev console."""

from __future__ import annotations

import html
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.logging import mask_email
from app.services.otp_delivery import OTPDeliveryContext, OTPDeliveryProvider

logger = logging.getLogger(__name__)


class EmailService(OTPDeliveryProvider):
    """Sends branded HTML/plain-text OTP emails over SMTP (or logs to console in DEV)."""

    channel_name = "email"

    def __init__(self) -> None:
        self.settings = get_settings()

    def _build_otp_message(self, context: OTPDeliveryContext) -> EmailMessage:
        """Construct a clean multipart email containing the OTP challenge."""
        action_label = "verify your CampusIV account" if context.purpose == "register" else "sign in to CampusIV"
        message = EmailMessage()
        message["Subject"] = f"{context.otp_code} is your CampusIV verification code"
        message["From"] = f"{self.settings.smtp_from_name} <{self.settings.smtp_from_email}>"
        message["To"] = context.recipient_email

        plain_body = (
            f"Hi {context.recipient_name},\n\n"
            f"Use the following 6-digit code to {action_label}:\n\n"
            f"    {context.otp_code}\n\n"
            f"This code expires in {context.expires_in_minutes} minutes.\n"
            f"If you did not request this code, you can safely ignore this email.\n\n"
            f"— CampusIV\n"
            f"Plan smarter. Visit better."
        )
        safe_name = html.escape(context.recipient_name)
        html_body = f"""\
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f4f7fb;font-family:Inter,Arial,sans-serif;color:#0B1F3A;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px;border:1px solid #e2e8f0;">
      <div style="font-size:20px;font-weight:700;color:#0B1F3A;margin-bottom:4px;">Campus<span style="color:#2563EB;">IV</span></div>
      <div style="font-size:12px;color:#14B8A6;font-weight:600;margin-bottom:24px;">Plan smarter. Visit better.</div>
      <p style="font-size:15px;line-height:1.5;margin:0 0 12px;">Hi {safe_name},</p>
      <p style="font-size:15px;line-height:1.5;margin:0 0 20px;">Use the verification code below to {action_label}:</p>
      <div style="background:#f1f5f9;border-radius:12px;padding:18px;text-align:center;letter-spacing:10px;font-size:32px;font-weight:700;color:#0B1F3A;margin-bottom:20px;">
        {context.otp_code}
      </div>
      <p style="font-size:13px;color:#475569;line-height:1.5;margin:0 0 8px;">
        This code expires in <strong>{context.expires_in_minutes} minutes</strong> and can only be used once.
      </p>
      <p style="font-size:12px;color:#64748b;margin:16px 0 0;">
        If you did not request this code, you can safely ignore this message.
      </p>
    </div>
  </body>
</html>
"""
        message.set_content(plain_body)
        message.add_alternative(html_body, subtype="html")
        return message

    def send_otp(self, context: OTPDeliveryContext) -> None:
        """Send OTP via SMTP when configured, otherwise print strictly in development mode."""
        smtp_configured = bool(self.settings.smtp_host.strip())

        if not smtp_configured:
            if self.settings.is_dev_or_test:
                # DEV convenience only — never prints in staging/production
                if self.settings.app_env == "development":
                    print(
                        f"\n[CampusIV DEV OTP] Purpose={context.purpose} | "
                        f"Email={context.recipient_email} | "
                        f"Code={context.otp_code} | "
                        f"ExpiresIn={context.expires_in_minutes}m\n",
                        flush=True,
                    )
                logger.info(
                    "OTP dispatched via dev console channel to %s (purpose=%s).",
                    mask_email(context.recipient_email),
                    context.purpose,
                )
                return

            logger.error("SMTP_HOST is not configured in %s environment.", self.settings.app_env)
            raise AppError(
                "Email delivery service is not configured.",
                status_code=503,
                code="EMAIL_SERVICE_UNAVAILABLE",
            )

        message = self._build_otp_message(context)
        try:
            with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=10) as server:
                if self.settings.smtp_use_tls:
                    server.starttls()
                if self.settings.smtp_username and self.settings.smtp_password:
                    server.login(self.settings.smtp_username, self.settings.smtp_password)
                server.send_message(message)
            logger.info(
                "OTP email sent via SMTP to %s (purpose=%s).",
                mask_email(context.recipient_email),
                context.purpose,
            )
        except Exception as exc:
            logger.error("Failed to send OTP email to %s: %s", mask_email(context.recipient_email), exc)
            raise AppError(
                "Unable to send verification code email right now. Please try again shortly.",
                status_code=502,
                code="EMAIL_DELIVERY_FAILED",
            ) from exc


def send_campusiv_email(
    *,
    to_email: str,
    subject: str,
    plain_body: str,
    intended_recipient: str | None = None,
) -> bool:
    """Send a plain/HTML notification email via configured SMTP (returns True if sent).

    Never raises hard errors when used by automated outreach workflows so records
    still persist cleanly in SQLite.
    """
    settings = get_settings()
    if not settings.smtp_host.strip():
        if settings.app_env == "development":
            print(
                f"\n[CampusIV DEV EMAIL] To={to_email} | Subject={subject}\n{plain_body}\n",
                flush=True,
            )
            return True
        return False

    header_note = (
        f"Intended Recipient: {intended_recipient}\n"
        f"(Sent to your CampusIV account email as a safe preview in development mode.)\n"
        + "-" * 50
        + "\n\n"
        if intended_recipient and settings.app_env == "development"
        else ""
    )
    full_plain = f"{header_note}{plain_body}"
    safe_html = html.escape(full_plain).replace("\n", "<br>")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{settings.smtp_from_name} <{settings.smtp_from_email}>"
    msg["To"] = to_email
    msg.set_content(full_plain)
    msg.add_alternative(
        f"""\
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f7fb;font-family:Inter,Arial,sans-serif;color:#0B1F3A;">
    <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e2e8f0;">
      <div style="font-size:18px;font-weight:700;margin-bottom:4px;">Campus<span style="color:#2563EB;">IV</span></div>
      <div style="font-size:11px;color:#14B8A6;font-weight:600;margin-bottom:18px;">Plan smarter. Visit better.</div>
      <div style="font-size:14px;line-height:1.6;">{safe_html}</div>
    </div>
  </body>
</html>""",
        subtype="html",
    )
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            if settings.smtp_use_tls:
                server.starttls()
            if settings.smtp_username and settings.smtp_password:
                server.login(settings.smtp_username, settings.smtp_password)
            server.send_message(msg)
        logger.info("CampusIV outreach email sent via SMTP to %s.", mask_email(to_email))
        return True
    except Exception as exc:
        logger.warning("Outreach SMTP send failed: %s", type(exc).__name__)
        return False


def get_otp_delivery_provider(channel: str | None = None) -> OTPDeliveryProvider:
    """Factory returning an OTP delivery provider for the requested or default channel."""
    settings = get_settings()
    target_channel = (channel or settings.otp_delivery_channel).lower()
    if target_channel == "sms":
        from app.services.otp_delivery import SMSOTPProviderStub

        return SMSOTPProviderStub(
            provider_name=settings.sms_provider,
            api_key=settings.sms_api_key,
            sender_id=settings.sms_sender_id,
        )
    return EmailService()
