"""FastAPI dependencies for authentication, client IP resolution, and rate limiting."""

from __future__ import annotations

import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AuthenticationError, RateLimitError
from app.core.rate_limit import otp_rate_limiter
from app.core.security import decode_token
from app.db.session import get_db
from app.models.user import User


def get_client_ip(request: Request) -> str:
    """Extract client IP safely (respecting first X-Forwarded-For hop behind a proxy)."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def enforce_otp_rate_limit(request: Request, email: str) -> None:
    """Apply sliding-window rate limits per email and per client IP on OTP endpoints."""
    settings = get_settings()
    ip = get_client_ip(request)
    normalized_email = email.strip().lower()

    allowed_ip, retry_ip = otp_rate_limiter.check(
        f"otp:ip:{ip}",
        max_requests=settings.rate_limit_otp_per_ip_max,
        window_seconds=settings.rate_limit_otp_per_ip_window_seconds,
    )
    if not allowed_ip:
        raise RateLimitError(
            "Too many verification requests from this network. Please try again later.",
            retry_after=retry_ip,
            code="IP_RATE_LIMITED",
        )

    allowed_email, retry_email = otp_rate_limiter.check(
        f"otp:email:{normalized_email}",
        max_requests=settings.rate_limit_otp_per_email_max,
        window_seconds=settings.rate_limit_otp_per_email_window_seconds,
    )
    if not allowed_email:
        raise RateLimitError(
            "Too many verification requests for this email. Please try again later.",
            retry_after=retry_email,
            code="EMAIL_RATE_LIMITED",
        )


def _extract_access_token(request: Request) -> str | None:
    """Read access token from httpOnly cookie first, falling back to Authorization header."""
    settings = get_settings()
    cookie_token = request.cookies.get(settings.access_cookie_name)
    if cookie_token:
        return cookie_token

    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header.split(" ", 1)[1].strip()

    return None


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """Resolve and return the authenticated user from JWT access cookie or Bearer token."""
    token = _extract_access_token(request)
    if not token:
        raise AuthenticationError("Authentication required. Please sign in.")

    try:
        payload = decode_token(token, expected_type="access")
        user_id = int(payload["sub"])
    except (jwt.ExpiredSignatureError,):
        raise AuthenticationError("Your session has expired. Please refresh or sign in again.", code="TOKEN_EXPIRED")
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise AuthenticationError("Invalid authentication token.", code="INVALID_TOKEN")

    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if user is None or not user.is_verified:
        raise AuthenticationError("Account not found or not verified.", code="INVALID_ACCOUNT")
    return user
