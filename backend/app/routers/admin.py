"""Admin Verification Panel & Platform Analytics endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import AppError, NotFoundError
from app.db.session import get_db
from app.models.company import Company
from app.models.hotel import Hotel
from app.models.hotel_booking import HotelBooking
from app.models.itinerary import Itinerary
from app.models.iv_request import IVDecisionStatus, IVRequest
from app.models.trip import Trip, TripMember
from app.models.user import User, UserRole
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.schemas.company import CompanyPublic
from app.schemas.hotel import HotelPublic

router = APIRouter(prefix="/admin", tags=["Admin Panel"])


def require_admin_or_coordinator(user: User = Depends(get_current_user)) -> User:
    """Restrict admin panel strictly to admins, ADMIN_EMAILS, or coordinators."""
    settings = get_settings()
    if (
        getattr(user, "is_admin", False)
        or user.email.lower() in settings.admin_email_set
        or user.role == UserRole.COORDINATOR
    ):
        return user
    raise AppError(
        "Admin or coordinator privileges are required.",
        status_code=status.HTTP_403_FORBIDDEN,
        code="ADMIN_REQUIRED",
    )


def require_super_admin(user: User = Depends(get_current_user)) -> User:
    """Restrict privilege-management endpoints strictly to is_admin or ADMIN_EMAILS."""
    settings = get_settings()
    if getattr(user, "is_admin", False) or user.email.lower() in settings.admin_email_set:
        return user
    raise AppError(
        "Super-admin privileges are required to modify admin roles.",
        status_code=status.HTTP_403_FORBIDDEN,
        code="SUPER_ADMIN_REQUIRED",
    )


class AdminUserItem(BaseModel):
    id: int
    full_name: str
    email: str
    phone: str
    college: str
    department: str
    year: str
    role: str
    is_verified: bool
    is_admin: bool
    created_at: str
    last_login: str | None


class ToggleAdminPayload(BaseModel):
    is_admin: bool


class AdminCatalogData(BaseModel):
    companies: list[CompanyPublic]
    hotels: list[HotelPublic]


class AdminTripItem(BaseModel):
    id: int
    title: str
    destination_city: str
    start_date: str
    end_date: str
    status: str
    join_code: str
    member_count: int
    max_students: int
    creator_name: str
    college: str


class AdminRequestAuditItem(BaseModel):
    id: int
    company_name: str
    company_city: str
    college: str
    coordinator_name: str
    department: str
    student_count: int
    proposed_date: str
    proposed_alternate_date: str
    status: str
    hr_responder_name: str
    hr_responder_email: str
    hr_responded_at: str | None
    company_note: str


class AdminAnalyticsData(BaseModel):
    total_users: int
    verified_companies: int
    pending_companies: int
    verified_hotels: int
    pending_hotels: int
    total_itineraries: int
    total_trips: int
    total_hotel_bookings: int
    requests_pending: int
    requests_accepted: int
    requests_rejected: int


class PendingQueueData(BaseModel):
    companies: list[CompanyPublic]
    hotels: list[HotelPublic]


@router.get(
    "/analytics",
    response_model=ApiResponse[AdminAnalyticsData],
    summary="Platform-wide analytics summary for admins/coordinators",
)
def get_analytics(
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[AdminAnalyticsData]:
    return ApiResponse(
        message="Analytics retrieved.",
        data=AdminAnalyticsData(
            total_users=db.execute(select(func.count(User.id))).scalar_one(),
            verified_companies=db.execute(
                select(func.count(Company.id)).where(Company.is_verified.is_(True))
            ).scalar_one(),
            pending_companies=db.execute(
                select(func.count(Company.id)).where(Company.is_verified.is_(False))
            ).scalar_one(),
            verified_hotels=db.execute(
                select(func.count(Hotel.id)).where(Hotel.is_verified.is_(True))
            ).scalar_one(),
            pending_hotels=db.execute(
                select(func.count(Hotel.id)).where(Hotel.is_verified.is_(False))
            ).scalar_one(),
            total_itineraries=db.execute(select(func.count(Itinerary.id))).scalar_one(),
            total_trips=db.execute(select(func.count(Trip.id))).scalar_one(),
            total_hotel_bookings=db.execute(select(func.count(HotelBooking.id))).scalar_one(),
            requests_pending=db.execute(
                select(func.count(IVRequest.id)).where(IVRequest.status == IVDecisionStatus.PENDING)
            ).scalar_one(),
            requests_accepted=db.execute(
                select(func.count(IVRequest.id)).where(IVRequest.status == IVDecisionStatus.ACCEPTED)
            ).scalar_one(),
            requests_rejected=db.execute(
                select(func.count(IVRequest.id)).where(IVRequest.status == IVDecisionStatus.REJECTED)
            ).scalar_one(),
        ),
    )


@router.get(
    "/pending",
    response_model=ApiResponse[PendingQueueData],
    summary="List companies and hotels awaiting verification",
)
def list_pending_submissions(
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[PendingQueueData]:
    comps = db.execute(select(Company).where(Company.is_verified.is_(False))).scalars().all()
    hotels = db.execute(select(Hotel).where(Hotel.is_verified.is_(False))).scalars().all()
    return ApiResponse(
        message="Pending verification queue retrieved.",
        data=PendingQueueData(
            companies=[CompanyPublic.from_orm_model(c) for c in comps],
            hotels=[HotelPublic.from_orm_model(h) for h in hotels],
        ),
    )


@router.post(
    "/companies/{company_id}/verify",
    response_model=ApiResponse[CompanyPublic],
    summary="Approve and publish a pending company listing",
)
def verify_company(
    company_id: int,
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[CompanyPublic]:
    company = db.execute(select(Company).where(Company.id == company_id)).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found.", code="COMPANY_NOT_FOUND")
    company.is_verified = True
    db.commit()
    db.refresh(company)
    return ApiResponse(message=f"{company.name} verified & published!", data=CompanyPublic.from_orm_model(company))


@router.delete(
    "/companies/{company_id}",
    response_model=ApiResponse[None],
    summary="Reject and delete a company listing",
)
def reject_company(
    company_id: int,
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    company = db.execute(select(Company).where(Company.id == company_id)).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found.", code="COMPANY_NOT_FOUND")
    db.delete(company)
    db.commit()
    return ApiResponse(message="Company listing removed.", data=None)


@router.post(
    "/hotels/{hotel_id}/verify",
    response_model=ApiResponse[HotelPublic],
    summary="Approve and publish a pending hotel listing",
)
def verify_hotel(
    hotel_id: int,
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[HotelPublic]:
    hotel = db.execute(select(Hotel).where(Hotel.id == hotel_id)).scalar_one_or_none()
    if hotel is None:
        raise NotFoundError("Hotel not found.", code="HOTEL_NOT_FOUND")
    hotel.is_verified = True
    db.commit()
    db.refresh(hotel)
    return ApiResponse(message=f"{hotel.name} verified & published!", data=HotelPublic.from_orm_model(hotel))


@router.delete(
    "/hotels/{hotel_id}",
    response_model=ApiResponse[None],
    summary="Reject and delete a hotel listing",
)
def reject_hotel(
    hotel_id: int,
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    hotel = db.execute(select(Hotel).where(Hotel.id == hotel_id)).scalar_one_or_none()
    if hotel is None:
        raise NotFoundError("Hotel not found.", code="HOTEL_NOT_FOUND")
    db.delete(hotel)
    db.commit()
    return ApiResponse(message="Hotel listing removed.", data=None)


@router.get(
    "/catalog",
    response_model=ApiResponse[AdminCatalogData],
    summary="List all companies and hotels (verified and pending)",
)
def list_full_catalog(
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[AdminCatalogData]:
    comps = db.execute(select(Company).order_by(Company.is_verified.asc(), desc(Company.id))).scalars().all()
    hotels = db.execute(select(Hotel).order_by(Hotel.is_verified.asc(), desc(Hotel.id))).scalars().all()
    return ApiResponse(
        message="Full catalog retrieved.",
        data=AdminCatalogData(
            companies=[CompanyPublic.from_orm_model(c) for c in comps],
            hotels=[HotelPublic.from_orm_model(h) for h in hotels],
        ),
    )


@router.get(
    "/users",
    response_model=ApiResponse[list[AdminUserItem]],
    summary="Search and list platform users for admin oversight",
)
def list_users(
    q: str = Query(default="", max_length=100),
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[list[AdminUserItem]]:
    stmt = select(User).order_by(desc(User.created_at), desc(User.id))
    cleaned = q.strip()
    if cleaned:
        pattern = f"%{cleaned}%"
        stmt = stmt.where(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
                User.college.ilike(pattern),
                User.department.ilike(pattern),
            )
        )
    rows = db.execute(stmt.limit(200)).scalars().all()
    return ApiResponse(
        message="Users retrieved.",
        data=[
            AdminUserItem(
                id=u.id,
                full_name=u.full_name,
                email=u.email,
                phone=u.phone,
                college=u.college,
                department=u.department,
                year=u.year,
                role=u.role.value if hasattr(u.role, "value") else str(u.role),
                is_verified=u.is_verified,
                is_admin=bool(getattr(u, "is_admin", False)),
                created_at=u.created_at.isoformat(),
                last_login=u.last_login.isoformat() if u.last_login else None,
            )
            for u in rows
        ],
    )


@router.patch(
    "/users/{user_id}/admin",
    response_model=ApiResponse[AdminUserItem],
    summary="Grant or revoke admin flag (super-admins only; cannot self-revoke)",
)
def toggle_user_admin(
    user_id: int,
    payload: ToggleAdminPayload,
    current_admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> ApiResponse[AdminUserItem]:
    if user_id == current_admin.id and not payload.is_admin:
        raise AppError(
            "You cannot revoke your own admin access.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="CANNOT_SELF_REVOKE",
        )
    target = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if target is None:
        raise NotFoundError("User not found.", code="USER_NOT_FOUND")
    target.is_admin = payload.is_admin
    db.commit()
    db.refresh(target)
    return ApiResponse(
        message=f"{'Granted' if payload.is_admin else 'Revoked'} admin access for {target.full_name}.",
        data=AdminUserItem(
            id=target.id,
            full_name=target.full_name,
            email=target.email,
            phone=target.phone,
            college=target.college,
            department=target.department,
            year=target.year,
            role=target.role.value if hasattr(target.role, "value") else str(target.role),
            is_verified=target.is_verified,
            is_admin=bool(target.is_admin),
            created_at=target.created_at.isoformat(),
            last_login=target.last_login.isoformat() if target.last_login else None,
        ),
    )


@router.get(
    "/trips",
    response_model=ApiResponse[list[AdminTripItem]],
    summary="Read-only overview of all group trips across colleges",
)
def list_all_trips(
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[list[AdminTripItem]]:
    trips = (
        db.execute(
            select(Trip)
            .options(selectinload(Trip.creator))
            .order_by(desc(Trip.created_at), desc(Trip.id))
            .limit(200)
        )
        .scalars()
        .all()
    )
    member_counts = dict(
        db.execute(
            select(TripMember.trip_id, func.count(TripMember.id)).group_by(TripMember.trip_id)
        ).all()
    )
    return ApiResponse(
        message="Trips overview retrieved.",
        data=[
            AdminTripItem(
                id=t.id,
                title=t.title,
                destination_city=t.destination_city,
                start_date=t.start_date,
                end_date=t.end_date,
                status=t.status.value if hasattr(t.status, "value") else str(t.status),
                join_code=t.join_code,
                member_count=int(member_counts.get(t.id, 0)),
                max_students=t.max_students,
                creator_name=t.creator.full_name if t.creator else "—",
                college=t.creator.college if t.creator else "—",
            )
            for t in trips
        ],
    )


@router.get(
    "/requests",
    response_model=ApiResponse[list[AdminRequestAuditItem]],
    summary="Read-only audit log of company IV requests and HR Magic-Link decisions",
)
def list_iv_request_audit(
    _: User = Depends(require_admin_or_coordinator),
    db: Session = Depends(get_db),
) -> ApiResponse[list[AdminRequestAuditItem]]:
    rows = (
        db.execute(
            select(IVRequest)
            .options(selectinload(IVRequest.company), selectinload(IVRequest.user))
            .order_by(desc(IVRequest.updated_at), desc(IVRequest.id))
            .limit(200)
        )
        .scalars()
        .all()
    )
    return ApiResponse(
        message="IV decision audit retrieved.",
        data=[
            AdminRequestAuditItem(
                id=r.id,
                company_name=r.company.name if r.company else "—",
                company_city=r.company.city if r.company else "—",
                college=r.user.college if r.user else "—",
                coordinator_name=r.user.full_name if r.user else "—",
                department=r.department,
                student_count=r.student_count,
                proposed_date=r.proposed_date,
                proposed_alternate_date=r.proposed_alternate_date or "",
                status=r.status.value if hasattr(r.status, "value") else str(r.status),
                hr_responder_name=r.hr_responder_name or "",
                hr_responder_email=r.hr_responder_email or "",
                hr_responded_at=r.hr_responded_at.isoformat() if r.hr_responded_at else None,
                company_note=r.company_note or "",
            )
            for r in rows
        ],
    )
