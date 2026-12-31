"""Company IV Decision List & Hotel Booking endpoints."""

from __future__ import annotations

import math
import re
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import AppError, NotFoundError, RateLimitError
from app.core.rate_limit import hr_rate_limiter
from app.core.security import ensure_utc, generate_opaque_token, hash_magic_token, utc_now
from app.db.session import get_db
from app.models.company import Company
from app.models.hotel import Hotel
from app.models.hotel_booking import BookingStatus, HotelBooking
from app.models.iv_request import IVDecisionStatus, IVRequest
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.services.email_service import send_campusiv_email

router = APIRouter(tags=["IV Decisions & Hotel Bookings"])

MAGIC_LINK_TTL_DAYS = 14


def _build_magic_link_url(raw_token: str) -> str:
    settings = get_settings()
    base = settings.frontend_base_url.rstrip("/")
    return f"{base}/hr/respond/{raw_token}"


def _issue_magic_link(rec: IVRequest) -> tuple[str, str]:
    """Rotate and persist a hashed 14-day HR approval token; return (url, expires_at_iso)."""
    raw_token = generate_opaque_token(32)
    expires_at = utc_now() + timedelta(days=MAGIC_LINK_TTL_DAYS)
    rec.approval_token_hash = hash_magic_token(raw_token)
    rec.approval_token_expires_at = expires_at
    rec.updated_at = utc_now()
    return _build_magic_link_url(raw_token), expires_at.isoformat()


def _check_hr_rate_limit(request: Request) -> None:
    client_ip = request.client.host if request.client else "unknown"
    allowed, retry_after = hr_rate_limiter.check(
        f"hr:{client_ip}", max_requests=30, window_seconds=300
    )
    if not allowed:
        raise RateLimitError(
            "Too many requests from this IP. Please wait a moment and try again.",
            retry_after=retry_after,
        )


def _resolve_magic_link_request(db: Session, token: str) -> IVRequest:
    cleaned = token.strip()
    if len(cleaned) < 20 or len(cleaned) > 128:
        raise NotFoundError("Invalid approval link.", code="MAGIC_LINK_INVALID")
    token_hash = hash_magic_token(cleaned)
    rec = (
        db.execute(
            select(IVRequest)
            .options(selectinload(IVRequest.company), selectinload(IVRequest.user))
            .where(IVRequest.approval_token_hash == token_hash)
        )
        .scalar_one_or_none()
    )
    if rec is None:
        raise NotFoundError(
            "This approval link is invalid or has been replaced by a newer link.",
            code="MAGIC_LINK_INVALID",
        )
    if rec.approval_token_expires_at is not None and ensure_utc(rec.approval_token_expires_at) < utc_now():
        raise AppError(
            "This approval link has expired. Please ask the college coordinator to send a new link.",
            status_code=status.HTTP_410_GONE,
            code="MAGIC_LINK_EXPIRED",
        )
    return rec


# --- Schemas ---
class CreateIVRequestPayload(BaseModel):
    company_id: int = Field(..., ge=1)
    trip_id: int | None = None
    proposed_date: str = Field(default="", max_length=20)
    student_count: int = Field(default=40, ge=5, le=250)
    subject: str = Field(default="", max_length=220)
    message: str = Field(default="", max_length=2000)
    send_email: bool = True
    channel: Literal["email", "whatsapp", "phone"] = "email"


class UpdateIVDecisionPayload(BaseModel):
    status: Literal["pending", "accepted", "rejected"]
    company_note: str = Field(default="", max_length=600)


class IVRequestPublic(BaseModel):
    id: int
    company_id: int
    company_name: str
    company_city: str
    company_email: str
    company_phone: str
    company_website: str
    company_location_url: str
    trip_id: int | None
    proposed_date: str
    student_count: int
    department: str
    subject: str
    message: str
    email_sent: bool
    channel: str
    status: IVDecisionStatus
    company_note: str
    has_magic_link: bool = False
    magic_link_expires_at: str | None = None
    hr_responded_at: str | None = None
    hr_responder_name: str = ""
    hr_responder_email: str = ""
    proposed_alternate_date: str = ""
    created_at: str
    updated_at: str


class MagicLinkData(BaseModel):
    request_id: int
    magic_link_url: str
    expires_at: str


class HRPortalSummary(BaseModel):
    company_name: str
    company_city: str
    college_name: str
    department: str
    coordinator_name: str
    coordinator_role: str
    student_count: int
    proposed_date: str
    subject: str
    message: str
    status: IVDecisionStatus
    company_note: str
    proposed_alternate_date: str
    hr_responder_name: str
    hr_responder_email: str
    hr_responded_at: str | None
    expires_at: str | None


class HRDecisionSubmitPayload(BaseModel):
    status: Literal["accepted", "rejected", "pending"]
    company_note: str = Field(default="", max_length=1000)
    proposed_alternate_date: str = Field(default="", max_length=20)
    responder_name: str = Field(default="", max_length=120)
    responder_email: str = Field(default="", max_length=255)


class IVDecisionListData(BaseModel):
    items: list[IVRequestPublic]
    pending_count: int
    accepted_count: int
    rejected_count: int


class CreateHotelBookingPayload(BaseModel):
    hotel_id: int = Field(..., ge=1)
    check_in_date: str = Field(default="", max_length=20)
    check_out_date: str = Field(default="", max_length=20)
    guest_count: int = Field(default=40, ge=1, le=300)
    special_requirements: str = Field(default="", max_length=600)
    send_email: bool = True


class UpdateBookingStatusPayload(BaseModel):
    status: Literal["pending", "confirmed", "cancelled"]


class HotelBookingPublic(BaseModel):
    id: int
    hotel_id: int
    hotel_name: str
    hotel_city: str
    hotel_website: str
    hotel_phone: str
    hotel_location_url: str
    check_in_date: str
    check_out_date: str
    guest_count: int
    rooms_needed: int
    special_requirements: str
    estimated_total_inr: int
    email_sent: bool
    status: BookingStatus
    created_at: str


def _serialize_request(r: IVRequest) -> IVRequestPublic:
    return IVRequestPublic(
        id=r.id,
        company_id=r.company_id,
        company_name=r.company.name,
        company_city=r.company.city,
        company_email=r.company.contact_email,
        company_phone=r.company.contact_phone or "",
        company_website=r.company.website or "",
        company_location_url=r.company.location_url or "",
        trip_id=r.trip_id,
        proposed_date=r.proposed_date,
        student_count=r.student_count,
        department=r.department,
        subject=r.subject,
        message=r.message,
        email_sent=r.email_sent,
        channel=r.channel,
        status=r.status,
        company_note=r.company_note,
        has_magic_link=bool(r.approval_token_hash),
        magic_link_expires_at=(
            ensure_utc(r.approval_token_expires_at).isoformat()
            if r.approval_token_expires_at
            else None
        ),
        hr_responded_at=(
            ensure_utc(r.hr_responded_at).isoformat() if r.hr_responded_at else None
        ),
        hr_responder_name=r.hr_responder_name or "",
        hr_responder_email=r.hr_responder_email or "",
        proposed_alternate_date=r.proposed_alternate_date or "",
        created_at=r.created_at.isoformat(),
        updated_at=r.updated_at.isoformat(),
    )


def _serialize_booking(b: HotelBooking) -> HotelBookingPublic:
    return HotelBookingPublic(
        id=b.id,
        hotel_id=b.hotel_id,
        hotel_name=b.hotel.name,
        hotel_city=b.hotel.city,
        hotel_website=b.hotel.website or "",
        hotel_phone=b.hotel.contact_phone or "",
        hotel_location_url=b.hotel.location_url or "",
        check_in_date=b.check_in_date,
        check_out_date=b.check_out_date,
        guest_count=b.guest_count,
        rooms_needed=b.rooms_needed,
        special_requirements=b.special_requirements,
        estimated_total_inr=b.estimated_total_inr,
        email_sent=b.email_sent,
        status=b.status,
        created_at=b.created_at.isoformat(),
    )


def build_and_create_iv_request(
    db: Session,
    *,
    user: User,
    company: Company,
    student_count: int = 40,
    proposed_date: str = "",
    subject: str = "",
    message: str = "",
    trip_id: int | None = None,
    send_email: bool = True,
    channel: str = "email",
) -> IVRequest:
    """Shared helper used by both REST API and the AI Voice Agent."""
    eff_date = proposed_date or (date.today() + timedelta(days=21)).isoformat()
    eff_subject = subject.strip() or (
        f"Industrial Visit Request: {user.college} ({user.department}, {student_count} students)"
    )
    eff_message = message.strip() or (
        f"Dear Team {company.name},\n\n"
        f"Greetings from {user.college}. We would like to request permission for an "
        f"Industrial Visit for {student_count} {user.year} {user.department} students "
        f"around {eff_date}.\n\n"
        f"Student/Coordinator Contact:\n"
        f"Name: {user.full_name}\n"
        f"Email: {user.email}\n"
        f"Phone: {user.phone}\n\n"
        f"Kindly let us know your available slot, safety requirements, and confirmation status.\n\n"
        f"Best regards,\n{user.full_name}\n{user.college}"
    )

    raw_magic_token = generate_opaque_token(32)
    magic_expires_at = utc_now() + timedelta(days=MAGIC_LINK_TTL_DAYS)
    magic_url = _build_magic_link_url(raw_magic_token)

    email_body = (
        f"{eff_message}\n\n"
        f"---\n"
        f"Quick Response (No login required):\n"
        f"Accept, propose an alternate date, or decline this request in one click:\n"
        f"{magic_url}\n"
        f"(This secure link expires in {MAGIC_LINK_TTL_DAYS} days.)"
    )

    email_sent = False
    if send_email:
        settings = get_settings()
        target_addr = user.email if settings.app_env == "development" else company.contact_email
        email_sent = send_campusiv_email(
            to_email=target_addr,
            subject=eff_subject,
            plain_body=email_body,
            intended_recipient=company.contact_email,
        )

    now = utc_now()
    rec = IVRequest(
        user_id=user.id,
        company_id=company.id,
        trip_id=trip_id,
        proposed_date=eff_date,
        student_count=student_count,
        department=user.department,
        subject=eff_subject,
        message=eff_message,
        email_sent=email_sent,
        channel=channel,
        status=IVDecisionStatus.PENDING,
        company_note="",
        approval_token_hash=hash_magic_token(raw_magic_token),
        approval_token_expires_at=magic_expires_at,
        created_at=now,
        updated_at=now,
    )
    db.add(rec)
    db.commit()
    return db.execute(
        select(IVRequest)
        .options(selectinload(IVRequest.company))
        .where(IVRequest.id == rec.id)
    ).scalar_one()


def build_and_create_hotel_booking(
    db: Session,
    *,
    user: User,
    hotel: Hotel,
    guest_count: int = 40,
    check_in_date: str = "",
    check_out_date: str = "",
    special_requirements: str = "",
    send_email: bool = True,
) -> HotelBooking:
    """Shared helper used by both REST API and the AI Voice Agent."""
    ci = check_in_date or (date.today() + timedelta(days=21)).isoformat()
    co = check_out_date or (date.today() + timedelta(days=23)).isoformat()
    try:
        nights = max(1, (date.fromisoformat(co) - date.fromisoformat(ci)).days)
    except ValueError:
        nights = 2
    rooms = max(1, math.ceil(guest_count / 3))
    est_total = rooms * hotel.price_per_night_inr * nights

    reqs = special_requirements.strip() or (
        f"Dietary preference: {user.dietary_preference or 'Standard'}. "
        f"College group from {user.college} ({user.department})."
    )
    email_sent = False
    if send_email:
        settings = get_settings()
        target_addr = user.email if settings.app_env == "development" else hotel.contact_email
        body = (
            f"Dear Reservations Team at {hotel.name},\n\n"
            f"We would like to request a group booking for {guest_count} students/faculty "
            f"from {user.college} ({user.department}).\n\n"
            f"Check-in: {ci}\nCheck-out: {co} ({nights} night(s))\n"
            f"Estimated Rooms (triple sharing): {rooms}\n"
            f"Estimated Total: INR {est_total:,}\n"
            f"Special Requirements: {reqs}\n\n"
            f"Contact: {user.full_name} | {user.email} | {user.phone}"
        )
        email_sent = send_campusiv_email(
            to_email=target_addr,
            subject=f"Group Hotel Booking Request: {hotel.name} ({guest_count} guests)",
            plain_body=body,
            intended_recipient=hotel.contact_email,
        )

    now = utc_now()
    booking = HotelBooking(
        user_id=user.id,
        hotel_id=hotel.id,
        check_in_date=ci,
        check_out_date=co,
        guest_count=guest_count,
        rooms_needed=rooms,
        special_requirements=reqs,
        estimated_total_inr=est_total,
        email_sent=email_sent,
        status=BookingStatus.PENDING,
        created_at=now,
        updated_at=now,
    )
    db.add(booking)
    db.commit()
    return db.execute(
        select(HotelBooking)
        .options(selectinload(HotelBooking.hotel))
        .where(HotelBooking.id == booking.id)
    ).scalar_one()


# --- IV Requests / Company Decision List Endpoints ---
@router.post(
    "/requests",
    response_model=ApiResponse[IVRequestPublic],
    status_code=status.HTTP_201_CREATED,
    summary="Send an IV request to a company and add it to the Decision List",
)
def create_iv_request(
    payload: CreateIVRequestPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[IVRequestPublic]:
    company = db.execute(select(Company).where(Company.id == payload.company_id)).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found.", code="COMPANY_NOT_FOUND")
    rec = build_and_create_iv_request(
        db,
        user=current_user,
        company=company,
        student_count=payload.student_count,
        proposed_date=payload.proposed_date,
        subject=payload.subject,
        message=payload.message,
        trip_id=payload.trip_id,
        send_email=payload.send_email,
        channel=payload.channel,
    )
    msg = (
        f"IV request created for {company.name} & email dispatched!"
        if rec.email_sent
        else f"IV request added to Decision List for {company.name} (Pending)."
    )
    return ApiResponse(message=msg, data=_serialize_request(rec))


@router.get(
    "/requests",
    response_model=ApiResponse[IVDecisionListData],
    summary="List company IV decision statuses (Accepted / Rejected / Pending)",
)
def list_iv_requests(
    status_filter: Literal["all", "pending", "accepted", "rejected"] = Query(default="all"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[IVDecisionListData]:
    all_rows = (
        db.execute(
            select(IVRequest)
            .options(selectinload(IVRequest.company))
            .where(IVRequest.user_id == current_user.id)
            .order_by(desc(IVRequest.updated_at), desc(IVRequest.id))
        )
        .scalars()
        .all()
    )
    pending_c = sum(1 for r in all_rows if r.status == IVDecisionStatus.PENDING)
    accepted_c = sum(1 for r in all_rows if r.status == IVDecisionStatus.ACCEPTED)
    rejected_c = sum(1 for r in all_rows if r.status == IVDecisionStatus.REJECTED)
    filtered = all_rows if status_filter == "all" else [r for r in all_rows if r.status.value == status_filter]
    return ApiResponse(
        message="Company decision list retrieved.",
        data=IVDecisionListData(
            items=[_serialize_request(r) for r in filtered],
            pending_count=pending_c,
            accepted_count=accepted_c,
            rejected_count=rejected_c,
        ),
    )


@router.patch(
    "/requests/{request_id}/status",
    response_model=ApiResponse[IVRequestPublic],
    summary="Disabled for students/coordinators — only company HR may decide via Magic-Link",
)
def update_iv_request_status(
    request_id: int,
    payload: UpdateIVDecisionPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[IVRequestPublic]:
    raise AppError(
        "Only the company HR team can accept, reject, or update an IV request decision via their secure Magic-Link approval portal.",
        status_code=status.HTTP_403_FORBIDDEN,
        code="COMPANY_APPROVAL_ONLY",
    )


@router.delete(
    "/requests/{request_id}",
    response_model=ApiResponse[None],
    summary="Delete an IV request from the Decision List",
)
def delete_iv_request(
    request_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    rec = db.execute(
        select(IVRequest).where(IVRequest.id == request_id, IVRequest.user_id == current_user.id)
    ).scalar_one_or_none()
    if rec is None:
        raise NotFoundError("IV request not found.", code="REQUEST_NOT_FOUND")
    db.delete(rec)
    db.commit()
    return ApiResponse(message="Request deleted.", data=None)


@router.post(
    "/requests/{request_id}/magic-link",
    response_model=ApiResponse[MagicLinkData],
    summary="Generate or rotate a secure 14-day HR Magic-Link for one-click approval",
)
def generate_hr_magic_link(
    request_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[MagicLinkData]:
    rec = (
        db.execute(
            select(IVRequest)
            .options(selectinload(IVRequest.company))
            .where(IVRequest.id == request_id, IVRequest.user_id == current_user.id)
        )
        .scalar_one_or_none()
    )
    if rec is None:
        raise NotFoundError("IV request not found.", code="REQUEST_NOT_FOUND")
    url, expires_at = _issue_magic_link(rec)
    db.commit()
    return ApiResponse(
        message=f"Fresh 14-day HR approval link generated for {rec.company.name}.",
        data=MagicLinkData(request_id=rec.id, magic_link_url=url, expires_at=expires_at),
    )


def _serialize_hr_summary(rec: IVRequest) -> HRPortalSummary:
    role_val = rec.user.role.value if hasattr(rec.user.role, "value") else str(rec.user.role)
    return HRPortalSummary(
        company_name=rec.company.name,
        company_city=rec.company.city,
        college_name=rec.user.college,
        department=rec.department or rec.user.department,
        coordinator_name=rec.user.full_name,
        coordinator_role="Faculty Coordinator" if role_val == "coordinator" else "Student Coordinator",
        student_count=rec.student_count,
        proposed_date=rec.proposed_date,
        subject=rec.subject,
        message=rec.message,
        status=rec.status,
        company_note=rec.company_note,
        proposed_alternate_date=rec.proposed_alternate_date or "",
        hr_responder_name=rec.hr_responder_name or "",
        hr_responder_email=rec.hr_responder_email or "",
        hr_responded_at=(
            ensure_utc(rec.hr_responded_at).isoformat() if rec.hr_responded_at else None
        ),
        expires_at=(
            ensure_utc(rec.approval_token_expires_at).isoformat()
            if rec.approval_token_expires_at
            else None
        ),
    )


@router.get(
    "/hr/respond/{token}",
    response_model=ApiResponse[HRPortalSummary],
    summary="Public HR Portal: fetch IV request details via signed magic link",
)
def get_hr_approval_request(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> ApiResponse[HRPortalSummary]:
    _check_hr_rate_limit(request)
    rec = _resolve_magic_link_request(db, token)
    return ApiResponse(
        message="IV request details loaded.",
        data=_serialize_hr_summary(rec),
    )


@router.post(
    "/hr/respond/{token}",
    response_model=ApiResponse[HRPortalSummary],
    summary="Public HR Portal: submit Accept / Alternate Date / Reject decision",
)
def submit_hr_approval_decision(
    token: str,
    payload: HRDecisionSubmitPayload,
    request: Request,
    db: Session = Depends(get_db),
) -> ApiResponse[HRPortalSummary]:
    _check_hr_rate_limit(request)
    rec = _resolve_magic_link_request(db, token)

    alt_date = payload.proposed_alternate_date.strip()
    if alt_date and not re.match(r"^\d{4}-\d{2}-\d{2}$", alt_date):
        raise AppError(
            "Alternate / confirmed date must be formatted as YYYY-MM-DD.",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="INVALID_DATE",
        )

    rec.status = IVDecisionStatus(payload.status)
    rec.company_note = payload.company_note.strip()
    rec.proposed_alternate_date = alt_date
    rec.hr_responder_name = payload.responder_name.strip()
    rec.hr_responder_email = payload.responder_email.strip().lower()
    now = utc_now()
    rec.hr_responded_at = now
    rec.updated_at = now
    db.commit()
    db.refresh(rec)

    # Best-effort notification email to the college coordinator
    try:
        date_line = (
            f"\nConfirmed / Alternate Date: {alt_date}" if alt_date else f"\nRequested Date: {rec.proposed_date}"
        )
        responder_line = (
            f"\nResponded By: {rec.hr_responder_name or 'HR Team'}"
            + (f" ({rec.hr_responder_email})" if rec.hr_responder_email else "")
        )
        note_line = f"\nCompany Note / Instructions:\n{rec.company_note}" if rec.company_note else ""
        send_campusiv_email(
            to_email=rec.user.email,
            subject=f"[CampusIV Update] {rec.company.name} marked your IV request as {payload.status.upper()}",
            plain_body=(
                f"Hello {rec.user.full_name},\n\n"
                f"{rec.company.name} just responded via your CampusIV Magic-Link approval portal.\n\n"
                f"Decision: {payload.status.upper()}"
                f"{date_line}"
                f"{responder_line}"
                f"{note_line}\n\n"
                f"View full details in your Decision List inside CampusIV."
            ),
        )
    except Exception:
        pass

    return ApiResponse(
        message=f"Thank you! Your decision ({payload.status.upper()}) has been recorded and sent to {rec.user.college}.",
        data=_serialize_hr_summary(rec),
    )


class ParseReplyPayload(BaseModel):
    reply_email_text: str = Field(..., min_length=5, max_length=4000)


@router.post(
    "/requests/{request_id}/parse-reply",
    response_model=ApiResponse[IVRequestPublic],
    summary="Disabled for students/coordinators — only company HR may decide via Magic-Link",
)
def parse_company_reply(
    request_id: int,
    payload: ParseReplyPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[IVRequestPublic]:
    raise AppError(
        "Students cannot self-update IV decisions. Share the secure HR Magic-Link so the company HR team can officially accept or decline the visit.",
        status_code=status.HTTP_403_FORBIDDEN,
        code="COMPANY_APPROVAL_ONLY",
    )


# --- Hotel Bookings Endpoints ---
@router.post(
    "/bookings/hotels",
    response_model=ApiResponse[HotelBookingPublic],
    status_code=status.HTTP_201_CREATED,
    summary="Create a hotel booking request based on student requirements",
)
def create_hotel_booking(
    payload: CreateHotelBookingPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[HotelBookingPublic]:
    hotel = db.execute(select(Hotel).where(Hotel.id == payload.hotel_id)).scalar_one_or_none()
    if hotel is None:
        raise NotFoundError("Hotel not found.", code="HOTEL_NOT_FOUND")
    booking = build_and_create_hotel_booking(
        db,
        user=current_user,
        hotel=hotel,
        guest_count=payload.guest_count,
        check_in_date=payload.check_in_date,
        check_out_date=payload.check_out_date,
        special_requirements=payload.special_requirements,
        send_email=payload.send_email,
    )
    msg = (
        f"Hotel booking request saved for {hotel.name} & confirmation email sent!"
        if booking.email_sent
        else f"Hotel booking request saved for {hotel.name} (Pending)."
    )
    return ApiResponse(message=msg, data=_serialize_booking(booking))


@router.get(
    "/bookings/hotels",
    response_model=ApiResponse[list[HotelBookingPublic]],
    summary="List the authenticated user's hotel booking requests",
)
def list_hotel_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[list[HotelBookingPublic]]:
    rows = (
        db.execute(
            select(HotelBooking)
            .options(selectinload(HotelBooking.hotel))
            .where(HotelBooking.user_id == current_user.id)
            .order_by(desc(HotelBooking.created_at), desc(HotelBooking.id))
        )
        .scalars()
        .all()
    )
    return ApiResponse(
        message="Hotel bookings retrieved.",
        data=[_serialize_booking(b) for b in rows],
    )


@router.patch(
    "/bookings/hotels/{booking_id}/status",
    response_model=ApiResponse[HotelBookingPublic],
    summary="Update hotel booking status (pending / confirmed / cancelled)",
)
def update_hotel_booking_status(
    booking_id: int,
    payload: UpdateBookingStatusPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[HotelBookingPublic]:
    booking = (
        db.execute(
            select(HotelBooking)
            .options(selectinload(HotelBooking.hotel))
            .where(HotelBooking.id == booking_id, HotelBooking.user_id == current_user.id)
        )
        .scalar_one_or_none()
    )
    if booking is None:
        raise NotFoundError("Booking not found.", code="BOOKING_NOT_FOUND")
    booking.status = BookingStatus(payload.status)
    booking.updated_at = utc_now()
    db.commit()
    db.refresh(booking)
    return ApiResponse(
        message=f"Booking marked as {payload.status}.",
        data=_serialize_booking(booking),
    )
