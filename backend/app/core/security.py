"""Cryptographic helpers for OTP hashing, token hashing, and JWT issuance."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import jwt

from app.core.config import get_settings


def utc_now() -> datetime:
    """Return the current UTC timestamp (timezone-aware)."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    """Normalize SQLite naive timestamps back to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def generate_otp_code(length: int | None = None) -> str:
    """Generate a cryptographically secure numeric OTP string."""
    settings = get_settings()
    digits = length if length is not None else settings.otp_length
    upper = 10**digits
    return f"{secrets.randbelow(upper):0{digits}d}"


def hash_otp_code(email: str, code: str) -> str:
    """Hash an OTP code using HMAC-SHA256 bound to the normalized email and pepper."""
    settings = get_settings()
    normalized_email = email.strip().lower()
    message = f"{normalized_email}:{code}".encode("utf-8")
    key = settings.otp_pepper_secret.encode("utf-8")
    return hmac.new(key, message, hashlib.sha256).hexdigest()


def verify_otp_hash(email: str, code: str, expected_hash: str) -> bool:
    """Constant-time verification of an OTP code against its stored HMAC hash."""
    candidate = hash_otp_code(email, code)
    return hmac.compare_digest(candidate, expected_hash)


def generate_opaque_token(nbytes: int = 48) -> str:
    """Generate a cryptographically strong opaque token string."""
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    """Hash a refresh token using SHA-256 for safe persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_magic_token(raw_token: str) -> str:
    """Hash an HR magic-link approval token using HMAC-SHA256 keyed by the server pepper."""
    settings = get_settings()
    return hmac.new(
        settings.otp_pepper_secret.encode("utf-8"),
        f"hr-approval:{raw_token}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def hash_password(password: str) -> str:
    """Hash a user password using stdlib scrypt with a per-user random salt."""
    salt = secrets.token_bytes(16)
    n, r, p = 16384, 8, 1
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        dklen=32,
    )
    return f"scrypt${n}${r}${p}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt hash in constant time."""
    try:
        scheme, n_str, r_str, p_str, salt_hex, expected_hex = stored_hash.split("$", 5)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(expected_hex)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_str),
            r=int(r_str),
            p=int(p_str),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except (ValueError, TypeError):
        return False


def create_access_token(
    subject: str,
    role: str,
    extra_claims: dict[str, Any] | None = None,
) -> tuple[str, datetime]:
    """Create a signed JWT access token and return (token, expires_at)."""
    settings = get_settings()
    now = utc_now()
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "jti": secrets.token_hex(12),
    }
    if extra_claims:
        payload.update(extra_claims)
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, expires_at


def create_refresh_token(subject: str) -> tuple[str, str, datetime]:
    """Create a signed JWT refresh token.

    Returns:
        Tuple of (raw_jwt, token_hash, expires_at).
    """
    settings = get_settings()
    now = utc_now()
    expires_at = now + timedelta(days=settings.refresh_token_expire_days)
    payload: dict[str, Any] = {
        "sub": subject,
        "type": "refresh",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "jti": secrets.token_hex(16),
    }
    token = jwt.encode(payload, settings.jwt_refresh_secret_key, algorithm=settings.jwt_algorithm)
    return token, hash_token(token), expires_at


def decode_token(
    token: str,
    expected_type: Literal["access", "refresh"] = "access",
) -> dict[str, Any]:
    """Decode and validate a JWT access or refresh token."""
    settings = get_settings()
    secret = (
        settings.jwt_secret_key if expected_type == "access" else settings.jwt_refresh_secret_key
    )
    payload = jwt.decode(
        token,
        secret,
        algorithms=[settings.jwt_algorithm],
        options={"require": ["sub", "exp", "type"]},
    )
    if payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("Unexpected token type.")
    return payload
