"""Shared response envelope schemas."""

from __future__ import annotations

from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class ApiResponse(BaseModel, Generic[T]):
    """Consistent top-level JSON response envelope."""

    success: bool = True
    message: str
    data: T | None = None


class HealthData(BaseModel):
    """Payload returned by GET /health."""

    status: str
    service: str
    environment: str
    database: str
    timestamp: str
