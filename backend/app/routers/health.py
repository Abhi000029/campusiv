"""Health check endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utc_now
from app.db.session import get_db
from app.schemas.common import ApiResponse, HealthData

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=ApiResponse[HealthData],
    summary="Service health check",
)
def health_check(db: Session = Depends(get_db)) -> ApiResponse[HealthData]:
    """Verify API availability and live database connectivity."""
    settings = get_settings()
    db.execute(text("SELECT 1"))
    return ApiResponse(
        message="CampusIV API is healthy.",
        data=HealthData(
            status="ok",
            service=settings.app_name,
            environment=settings.app_env,
            database="connected",
            timestamp=utc_now().isoformat(),
        ),
    )
