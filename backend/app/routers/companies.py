"""Company discovery and ML recommendation endpoints."""

from __future__ import annotations

import re

from urllib.parse import quote_plus

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import asc, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.core.security import utc_now
from app.db.session import get_db
from app.models.company import Company
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.schemas.company import (
    CompanyListData,
    CompanyPublic,
    RecommendedCompanyItem,
    RegisterCompanyRequest,
)
from app.services.recommendation_service import CompanyRecommendationService

router = APIRouter(tags=["Companies & Recommendations"])


def _slugify_company(name: str, city: str, db: Session) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", f"{name}-{city}".lower()).strip("-") or "company"
    candidate = base
    suffix = 2
    while db.execute(select(Company.id).where(Company.slug == candidate)).scalar_one_or_none():
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


@router.get(
    "/companies",
    response_model=ApiResponse[CompanyListData],
    summary="Search and filter verified Industrial Visit companies",
)
def list_companies(
    q: str | None = Query(default=None, max_length=120),
    city: str | None = Query(default=None, max_length=80),
    industry: str | None = Query(default=None, max_length=80),
    department: str | None = Query(default=None, max_length=80),
    max_fee: int | None = Query(default=None, ge=0),
    min_capacity: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ApiResponse[CompanyListData]:
    """Return paginated companies along with available city and industry facets."""
    stmt = select(Company).where(Company.is_verified.is_(True))

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Company.name.ilike(pattern),
                Company.city.ilike(pattern),
                Company.industry.ilike(pattern),
                Company.department_tags.ilike(pattern),
                Company.description.ilike(pattern),
            )
        )
    if city and city.strip():
        stmt = stmt.where(Company.city.ilike(city.strip()))
    if industry and industry.strip():
        stmt = stmt.where(Company.industry.ilike(industry.strip()))
    if department and department.strip():
        stmt = stmt.where(Company.department_tags.ilike(f"%{department.strip()}%"))
    if max_fee is not None:
        stmt = stmt.where(Company.fee_per_student_inr <= max_fee)
    if min_capacity is not None:
        stmt = stmt.where(Company.capacity_max >= min_capacity)

    all_matching = db.execute(stmt.order_by(asc(Company.name))).scalars().all()
    total = len(all_matching)
    page_items = all_matching[offset : offset + limit]

    cities = sorted(
        db.execute(
            select(Company.city).where(Company.is_verified.is_(True)).distinct()
        )
        .scalars()
        .all()
    )
    industries = sorted(
        db.execute(
            select(Company.industry).where(Company.is_verified.is_(True)).distinct()
        )
        .scalars()
        .all()
    )

    return ApiResponse(
        message="Companies retrieved successfully.",
        data=CompanyListData(
            items=[CompanyPublic.from_orm_model(c) for c in page_items],
            total=total,
            cities=cities,
            industries=industries,
        ),
    )


@router.post(
    "/companies/register",
    response_model=ApiResponse[CompanyPublic],
    status_code=status.HTTP_201_CREATED,
    summary="Register a new company open for Industrial Visits (queued for verification)",
)
def register_company(
    payload: RegisterCompanyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[CompanyPublic]:
    """Allow signed-in users/partners to submit a company listing for Admin verification."""
    from app.core.config import get_settings
    from app.db.seed_geo_coords import CITY_FALLBACK_COORDS

    settings = get_settings()
    coords = CITY_FALLBACK_COORDS.get(payload.city.lower())
    is_admin_user = bool(
        getattr(current_user, "is_admin", False)
        or current_user.email.lower() in settings.admin_email_set
    )
    map_url = payload.location_url or (
        f"https://www.google.com/maps/search/?api=1&query={quote_plus(f'{payload.name} {payload.address} {payload.city}')}"
    )
    company = Company(
        name=payload.name,
        slug=_slugify_company(payload.name, payload.city, db),
        city=payload.city,
        state=payload.state,
        address=payload.address,
        location_url=map_url,
        latitude=coords[0] if coords else None,
        longitude=coords[1] if coords else None,
        industry=payload.industry,
        department_tags=payload.department_tags,
        description=payload.description,
        visit_duration_hours=payload.visit_duration_hours,
        capacity_min=payload.capacity_min,
        capacity_max=payload.capacity_max,
        fee_per_student_inr=payload.fee_per_student_inr,
        best_months=payload.best_months,
        contact_email=str(payload.contact_email).strip().lower(),
        contact_phone=payload.contact_phone,
        website=payload.website,
        highlights=payload.highlights,
        safety_notes=payload.safety_notes,
        is_verified=is_admin_user,
        source="partner_registered",
        created_at=utc_now(),
    )
    db.add(company)
    db.commit()
    db.refresh(company)
    msg = (
        f"{company.name} is published and verified on CampusIV!"
        if is_admin_user
        else f"{company.name} submitted! It will appear publicly once verified by an Admin."
    )
    return ApiResponse(
        message=msg,
        data=CompanyPublic.from_orm_model(company),
    )


@router.get(
    "/companies/{company_id}",
    response_model=ApiResponse[CompanyPublic],
    summary="Get full details for a specific company",
)
def get_company(
    company_id: int,
    db: Session = Depends(get_db),
) -> ApiResponse[CompanyPublic]:
    """Fetch a single verified company by primary key."""
    company = db.execute(
        select(Company).where(Company.id == company_id, Company.is_verified.is_(True))
    ).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found.", code="COMPANY_NOT_FOUND")
    return ApiResponse(
        message="Company details retrieved.",
        data=CompanyPublic.from_orm_model(company),
    )


@router.get(
    "/recommendations",
    response_model=ApiResponse[list[RecommendedCompanyItem]],
    summary="Get ML-ranked company recommendations for the current user",
)
def get_recommendations(
    interests: str = Query(default="", max_length=200),
    city: str | None = Query(default=None, max_length=80),
    top_k: int = Query(default=6, ge=1, le=20),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[list[RecommendedCompanyItem]]:
    """Rank verified companies using TF-IDF cosine similarity to user department & interests."""
    stmt = select(Company).where(Company.is_verified.is_(True))
    if city and city.strip():
        stmt = stmt.where(Company.city.ilike(city.strip()))
    candidates = list(db.execute(stmt).scalars().all())

    service = CompanyRecommendationService()
    ranked = service.recommend_companies(
        department=current_user.department,
        companies=candidates,
        interests=interests,
        top_k=top_k,
    )
    items = [
        RecommendedCompanyItem(
            company=CompanyPublic.from_orm_model(r.company),
            match_score=r.score,
            match_percent=r.match_percent,
            reason=r.reason,
        )
        for r in ranked
    ]
    return ApiResponse(
        message=f"Top {len(items)} recommendations tailored for {current_user.department}.",
        data=items,
    )
