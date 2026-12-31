"""Structured logging configuration with sensitive-data masking helpers."""

from __future__ import annotations

import logging
import sys


class SensitiveFilter(logging.Filter):
    """Best-effort filter that redacts obvious secrets if accidentally logged."""

    REDACT_TOKENS = ("otp_hash", "refresh_token", "access_token", "authorization", "smtp_password")

    def filter(self, record: logging.LogRecord) -> bool:
        message = str(record.getMessage()).lower()
        for token in self.REDACT_TOKENS:
            if token in message and "=" in message:
                record.msg = f"[REDACTED LOG ENTRY containing {token}]"
                record.args = ()
                break
        return True


def mask_email(email: str) -> str:
    """Return a privacy-safe representation of an email address for logs."""
    cleaned = email.strip()
    if "@" not in cleaned:
        return "***"
    local, domain = cleaned.split("@", 1)
    prefix = local[0] if local else "*"
    return f"{prefix}***@{domain}"


def configure_logging(debug: bool = False) -> None:
    """Configure root and application loggers consistently."""
    level = logging.DEBUG if debug else logging.INFO
    formatter = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)
    handler.addFilter(SensitiveFilter())

    root_logger = logging.getLogger()
    root_logger.setLevel(level)
    root_logger.handlers.clear()
    root_logger.addHandler(handler)

    # Keep verbose third-party loggers tidy
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
