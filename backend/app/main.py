"""CampusIV FastAPI application entrypoint."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings, validate_production_secrets
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.db.init_db import init_db
from app.routers import (
    admin,
    auth,
    auto_plan,
    companies,
    decisions,
    gemini_studio,
    health,
    hotels,
    itineraries,
    profile,
    search,
    tourist_places,
    trips,
    voice_agent,
)

logger = logging.getLogger(__name__)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Apply baseline HTTP security headers to every API response."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        response.headers.setdefault("Cache-Control", "no-store")
        if request.url.scheme == "https":
            response.headers.setdefault(
                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
            )
        return response


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize logging, verify production secrets, and prepare the database schema."""
    settings = get_settings()
    configure_logging(debug=settings.debug)
    validate_production_secrets(settings)
    init_db()
    logger.info("%s API started (env=%s).", settings.app_name, settings.app_env)
    yield
    logger.info("%s API shutting down.", settings.app_name)


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    application = FastAPI(
        title=f"{settings.app_name} API",
        description=(
            "AI/ML-powered Industrial Visit planning platform for colleges. "
            "Phase 1 provides passwordless OTP authentication, JWT httpOnly cookie sessions, "
            "and foundational architecture for upcoming trip planning modules."
        ),
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    # CORS configured strictly via ALLOWED_ORIGINS env var
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )
    application.add_middleware(SecurityHeadersMiddleware)

    register_exception_handlers(application)

    # Phase 1 routers
    application.include_router(health.router)
    application.include_router(auth.router)

    # Phase 2 routers
    application.include_router(companies.router, prefix=settings.api_v1_prefix)
    application.include_router(itineraries.router, prefix=settings.api_v1_prefix)

    # Phase 3 routers
    application.include_router(trips.router, prefix=settings.api_v1_prefix)

    # Phase 4 routers: hotels, student profile, global search, AI voice agent
    application.include_router(hotels.router, prefix=settings.api_v1_prefix)
    application.include_router(tourist_places.router, prefix=settings.api_v1_prefix)
    application.include_router(decisions.router, prefix=settings.api_v1_prefix)
    application.include_router(auto_plan.router, prefix=settings.api_v1_prefix)
    application.include_router(admin.router, prefix=settings.api_v1_prefix)
    application.include_router(profile.router, prefix=settings.api_v1_prefix)
    application.include_router(search.router, prefix=settings.api_v1_prefix)
    application.include_router(voice_agent.router, prefix=settings.api_v1_prefix)
    application.include_router(gemini_studio.router, prefix=settings.api_v1_prefix)

    return application


app = create_app()
