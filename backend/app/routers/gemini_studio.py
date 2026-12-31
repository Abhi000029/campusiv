"""Gemini Studio API endpoints for CampusIV."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, RateLimitError
from app.core.rate_limit import gemini_rate_limiter
from app.db.session import get_db
from app.models.company import Company
from app.models.hotel import Hotel
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.services.ai_service import AIService
from app.services.gemini_studio_service import (
    BudgetAdvisorResult,
    CompanyBriefResult,
    GeminiChatResult,
    PrepChecklistResult,
    generate_budget_advice,
    generate_company_brief,
    generate_prep_checklist,
    run_trip_advisor_chat,
)

router = APIRouter(prefix="/gemini", tags=["Gemini AI Studio"])


def _enforce_gemini_limit(user_id: int) -> None:
    allowed, retry_after = gemini_rate_limiter.check(
        f"gemini:{user_id}", max_requests=25, window_seconds=300
    )
    if not allowed:
        raise RateLimitError(
            "You've hit the Gemini Studio rate limit. Please wait a minute and try again.",
            retry_after=retry_after,
        )


class GeminiStatusData(BaseModel):
    ai_enabled: bool
    primary_model: str
    fallback_models: list[str]
    features: list[str]


class GeminiChatPayload(BaseModel):
    message: str = Field(..., min_length=2, max_length=1500)
    previous_interaction_id: str | None = Field(default=None, max_length=200)
    use_web_search: bool = False


class CompanyBriefPayload(BaseModel):
    company_id: int = Field(..., ge=1)
    use_web_search: bool = False


class PrepChecklistPayload(BaseModel):
    destination_city: str = Field(..., min_length=2, max_length=80)
    duration_days: int = Field(default=2, ge=1, le=10)
    travel_month: str = Field(default="February", min_length=3, max_length=32)
    focus_notes: str = Field(default="", max_length=400)


class BudgetAdvisorPayload(BaseModel):
    destination_city: str = Field(..., min_length=2, max_length=80)
    duration_days: int = Field(default=2, ge=1, le=10)
    student_count: int = Field(default=40, ge=5, le=250)
    budget_per_student_inr: int = Field(default=3000, ge=300, le=100000)


@router.get(
    "/status",
    response_model=ApiResponse[GeminiStatusData],
    summary="Check Gemini Studio configuration and active model chain",
)
def gemini_status(current_user: User = Depends(get_current_user)) -> ApiResponse[GeminiStatusData]:
    svc = AIService()
    return ApiResponse(
        message="Gemini Studio status retrieved.",
        data=GeminiStatusData(
            ai_enabled=svc.is_configured,
            primary_model="gemini-helium",
            fallback_models=["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
            features=[
                "Multi-turn Trip Advisor (stateful Interactions API)",
                "Optional Google Search grounding with citations",
                "Company Pre-Visit Briefing",
                "Smart Packing, Documents & Prep Checklist",
                "Real-Catalog Budget Optimizer",
            ],
        ),
    )


@router.post(
    "/chat",
    response_model=ApiResponse[GeminiChatResult],
    summary="Multi-turn Gemini Trip Advisor with optional Google Search grounding",
)
def gemini_chat(
    payload: GeminiChatPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[GeminiChatResult]:
    _enforce_gemini_limit(current_user.id)
    companies = db.execute(select(Company).where(Company.is_verified.is_(True))).scalars().all()
    hotels = db.execute(select(Hotel).where(Hotel.is_verified.is_(True))).scalars().all()
    result = run_trip_advisor_chat(
        message=payload.message,
        user=current_user,
        companies=list(companies),
        hotels=list(hotels),
        previous_interaction_id=payload.previous_interaction_id,
        use_web_search=payload.use_web_search,
    )
    return ApiResponse(
        message="Gemini response generated."
        if result.generation_mode == "ai"
        else "Smart fallback response generated.",
        data=result,
    )


@router.post(
    "/company-brief",
    response_model=ApiResponse[CompanyBriefResult],
    summary="Generate an AI pre-visit briefing for a verified host company",
)
def gemini_company_brief(
    payload: CompanyBriefPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[CompanyBriefResult]:
    _enforce_gemini_limit(current_user.id)
    company = db.execute(select(Company).where(Company.id == payload.company_id)).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found.", code="COMPANY_NOT_FOUND")
    result = generate_company_brief(
        company=company,
        user=current_user,
        use_web_search=payload.use_web_search,
    )
    return ApiResponse(
        message=f"Pre-visit briefing ready for {company.name}.",
        data=result,
    )


@router.post(
    "/prep-checklist",
    response_model=ApiResponse[PrepChecklistResult],
    summary="Generate a tailored packing, documents, and engineer Q&A checklist",
)
def gemini_prep_checklist(
    payload: PrepChecklistPayload,
    current_user: User = Depends(get_current_user),
) -> ApiResponse[PrepChecklistResult]:
    _enforce_gemini_limit(current_user.id)
    result = generate_prep_checklist(
        destination_city=payload.destination_city.strip(),
        duration_days=payload.duration_days,
        travel_month=payload.travel_month.strip(),
        user=current_user,
        focus_notes=payload.focus_notes.strip(),
    )
    return ApiResponse(
        message=f"Prep checklist ready for {payload.destination_city}.",
        data=result,
    )


@router.post(
    "/budget-advisor",
    response_model=ApiResponse[BudgetAdvisorResult],
    summary="Analyze real company fees and hotel prices to optimize your IV budget",
)
def gemini_budget_advisor(
    payload: BudgetAdvisorPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[BudgetAdvisorResult]:
    _enforce_gemini_limit(current_user.id)
    companies = db.execute(select(Company).where(Company.is_verified.is_(True))).scalars().all()
    hotels = db.execute(select(Hotel).where(Hotel.is_verified.is_(True))).scalars().all()
    result = generate_budget_advice(
        destination_city=payload.destination_city.strip(),
        duration_days=payload.duration_days,
        student_count=payload.student_count,
        target_budget_inr=payload.budget_per_student_inr,
        companies=list(companies),
        hotels=list(hotels),
        user=current_user,
    )
    return ApiResponse(
        message=f"Budget analysis ready for {payload.destination_city}.",
        data=result,
    )
