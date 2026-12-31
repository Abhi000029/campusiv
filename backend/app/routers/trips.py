"""Phase 3 Group & Trip Management endpoints."""

from __future__ import annotations

import csv
import io
import secrets

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AppError, ConflictError, NotFoundError
from app.core.security import utc_now
from app.db.session import get_db
from app.models.itinerary import Itinerary
from app.models.trip import ConsentStatus, MemberRole, Trip, TripExpense, TripMember, TripStatus
from app.models.user import User, UserRole
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.schemas.trip import (
    CreateTripRequest,
    JoinTripRequest,
    ReviewTripRequest,
    TripDetail,
    TripMemberPublic,
    TripSummary,
    UpdateConsentRequest,
    VerifyMemberConsentRequest,
)

router = APIRouter(prefix="/trips", tags=["Group & Trip Management"])

# Excludes visually ambiguous characters (0, O, 1, I, L)
JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def _generate_unique_join_code(db: Session, length: int = 8) -> str:
    """Generate a unique uppercase join code for a trip."""
    for _ in range(15):
        code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(length))
        exists = db.execute(select(Trip.id).where(Trip.join_code == code)).scalar_one_or_none()
        if exists is None:
            return code
    raise AppError("Unable to generate unique join code. Please retry.", status_code=500)


def _csv_safe(value: object) -> str:
    """Prevent spreadsheet formula injection when exporting CSV rosters."""
    text = str(value or "")
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _load_trip(db: Session, trip_id: int) -> Trip:
    """Load a trip eagerly with creator, approver, and member users."""
    stmt = (
        select(Trip)
        .options(
            selectinload(Trip.creator),
            selectinload(Trip.approver),
            selectinload(Trip.members).selectinload(TripMember.user),
        )
        .where(Trip.id == trip_id)
    )
    trip = (
        db.execute(stmt.execution_options(populate_existing=True))
        .scalar_one_or_none()
    )
    if trip is None:
        raise NotFoundError("Trip not found.", code="TRIP_NOT_FOUND")
    return trip


def _is_trip_manager(trip: Trip, user: User) -> bool:
    """True when the user is the trip creator, a lead member, or a faculty coordinator."""
    if trip.created_by_id == user.id or user.role == UserRole.COORDINATOR:
        return True
    return any(
        m.user_id == user.id and m.member_role == MemberRole.LEAD for m in trip.members
    )


def _require_trip_access(trip: Trip, user: User) -> None:
    """Ensure the user is a member, creator, or coordinator."""
    is_member = any(m.user_id == user.id for m in trip.members)
    if not is_member and trip.created_by_id != user.id and user.role != UserRole.COORDINATOR:
        raise AppError(
            "You do not have access to this trip.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="TRIP_ACCESS_DENIED",
        )


def _serialize_member(member: TripMember) -> TripMemberPublic:
    return TripMemberPublic(
        id=member.id,
        trip_id=member.trip_id,
        user_id=member.user_id,
        full_name=member.user.full_name,
        email=member.user.email,
        phone=member.user.phone,
        college=member.user.college,
        department=member.user.department,
        year=member.user.year,
        member_role=member.member_role,
        consent_status=member.consent_status,
        consent_note=member.consent_note,
        emergency_contact=member.emergency_contact,
        payment_status=getattr(member, "payment_status", "pending") or "pending",
        joined_at=member.joined_at,
    )


def _serialize_summary(trip: Trip, current_user: User) -> TripSummary:
    my_member = next((m for m in trip.members if m.user_id == current_user.id), None)
    submitted = sum(
        1
        for m in trip.members
        if m.consent_status in (ConsentStatus.SUBMITTED, ConsentStatus.VERIFIED)
    )
    verified = sum(1 for m in trip.members if m.consent_status == ConsentStatus.VERIFIED)
    return TripSummary(
        id=trip.id,
        title=trip.title,
        destination_city=trip.destination_city,
        start_date=trip.start_date,
        end_date=trip.end_date,
        max_students=trip.max_students,
        join_code=trip.join_code,
        status=trip.status,
        notes=trip.notes,
        itinerary_id=trip.itinerary_id,
        created_by_id=trip.created_by_id,
        created_by_name=trip.creator.full_name,
        approved_by_name=trip.approver.full_name if trip.approver else None,
        approval_note=trip.approval_note,
        member_count=len(trip.members),
        consents_submitted=submitted,
        consents_verified=verified,
        is_member=my_member is not None,
        is_lead=(
            trip.created_by_id == current_user.id
            or (my_member is not None and my_member.member_role == MemberRole.LEAD)
        ),
        my_consent_status=my_member.consent_status if my_member else None,
        created_at=trip.created_at,
        updated_at=trip.updated_at,
    )


def _serialize_detail(trip: Trip, current_user: User, db: Session) -> TripDetail:
    summary = _serialize_summary(trip, current_user)
    itinerary_title = None
    if trip.itinerary_id:
        itinerary_title = db.execute(
            select(Itinerary.title).where(Itinerary.id == trip.itinerary_id)
        ).scalar_one_or_none()
    ordered_members = sorted(
        trip.members,
        key=lambda m: (0 if m.member_role == MemberRole.LEAD else 1, m.joined_at),
    )
    return TripDetail(
        **summary.model_dump(),
        itinerary_title=itinerary_title,
        members=[_serialize_member(m) for m in ordered_members],
    )


@router.post(
    "",
    response_model=ApiResponse[TripDetail],
    status_code=status.HTTP_201_CREATED,
    summary="Create a new Industrial Visit trip with a shareable join code",
)
def create_trip(
    payload: CreateTripRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Create a trip, optionally linked to one of the user's saved itineraries."""
    if payload.itinerary_id is not None:
        owned = db.execute(
            select(Itinerary.id).where(
                Itinerary.id == payload.itinerary_id,
                Itinerary.user_id == current_user.id,
            )
        ).scalar_one_or_none()
        if owned is None:
            raise NotFoundError("Linked itinerary not found.", code="ITINERARY_NOT_FOUND")

    now = utc_now()
    trip = Trip(
        title=payload.title,
        destination_city=payload.destination_city,
        start_date=payload.start_date,
        end_date=payload.end_date,
        max_students=payload.max_students,
        join_code=_generate_unique_join_code(db),
        status=TripStatus.DRAFT,
        notes=payload.notes,
        itinerary_id=payload.itinerary_id,
        created_by_id=current_user.id,
        created_at=now,
        updated_at=now,
    )
    db.add(trip)
    db.flush()

    db.add(
        TripMember(
            trip_id=trip.id,
            user_id=current_user.id,
            member_role=MemberRole.LEAD,
            consent_status=ConsentStatus.VERIFIED,
            consent_note="Trip creator",
            emergency_contact=current_user.phone,
            joined_at=now,
        )
    )
    db.commit()

    loaded = _load_trip(db, trip.id)
    return ApiResponse(
        message=f"Trip created! Share join code {loaded.join_code} with your cohort.",
        data=_serialize_detail(loaded, current_user, db),
    )


@router.get(
    "",
    response_model=ApiResponse[list[TripSummary]],
    summary="List user's trips (or coordinator approval queue)",
)
def list_trips(
    scope: str = Query(default="mine", pattern="^(mine|approvals|all)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[list[TripSummary]]:
    """Return trips the user belongs to, or coordinator approval queue if authorized."""
    base_stmt = select(Trip).options(
        selectinload(Trip.creator),
        selectinload(Trip.approver),
        selectinload(Trip.members),
    )

    if scope in ("approvals", "all") and current_user.role == UserRole.COORDINATOR:
        if scope == "approvals":
            stmt = base_stmt.where(Trip.status == TripStatus.PENDING_APPROVAL)
        else:
            stmt = base_stmt
    else:
        member_trip_ids = select(TripMember.trip_id).where(
            TripMember.user_id == current_user.id
        )
        stmt = base_stmt.where(
            or_(Trip.created_by_id == current_user.id, Trip.id.in_(member_trip_ids))
        )

    trips = db.execute(stmt.order_by(desc(Trip.created_at), desc(Trip.id))).scalars().all()
    return ApiResponse(
        message="Trips retrieved successfully.",
        data=[_serialize_summary(t, current_user) for t in trips],
    )


@router.post(
    "/join",
    response_model=ApiResponse[TripDetail],
    summary="Join a trip using an 8-character shareable join code",
)
def join_trip(
    payload: JoinTripRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Enroll the authenticated user as a student member in the matching trip."""
    trip_id = db.execute(
        select(Trip.id).where(Trip.join_code == payload.join_code)
    ).scalar_one_or_none()
    if trip_id is None:
        raise NotFoundError(
            "Invalid join code. Please check the code and try again.",
            code="JOIN_CODE_NOT_FOUND",
        )

    trip = _load_trip(db, trip_id)
    if trip.status in (TripStatus.REJECTED, TripStatus.COMPLETED):
        raise AppError(
            f"This trip is {trip.status.value} and is no longer accepting members.",
            status_code=400,
            code="TRIP_CLOSED",
        )

    if any(m.user_id == current_user.id for m in trip.members):
        raise ConflictError("You have already joined this trip.", code="ALREADY_MEMBER")

    if len(trip.members) >= trip.max_students:
        raise AppError(
            "This trip has reached its maximum student capacity.",
            status_code=400,
            code="TRIP_FULL",
        )

    db.add(
        TripMember(
            trip_id=trip.id,
            user_id=current_user.id,
            member_role=MemberRole.STUDENT,
            consent_status=ConsentStatus.PENDING,
            consent_note="",
            emergency_contact="",
            joined_at=utc_now(),
        )
    )
    db.commit()

    refreshed = _load_trip(db, trip.id)
    return ApiResponse(
        message=f"You joined '{refreshed.title}'! Please submit your consent & emergency contact.",
        data=_serialize_detail(refreshed, current_user, db),
    )


@router.get(
    "/{trip_id}",
    response_model=ApiResponse[TripDetail],
    summary="Get trip details and full roster",
)
def get_trip(
    trip_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Fetch full details and roster for an authorized member or coordinator."""
    trip = _load_trip(db, trip_id)
    _require_trip_access(trip, current_user)
    return ApiResponse(
        message="Trip details retrieved.",
        data=_serialize_detail(trip, current_user, db),
    )


@router.patch(
    "/{trip_id}/consent",
    response_model=ApiResponse[TripDetail],
    summary="Submit or update your own consent and emergency contact",
)
def update_my_consent(
    trip_id: int,
    payload: UpdateConsentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Record the authenticated member's emergency contact and consent note."""
    trip = _load_trip(db, trip_id)
    member = next((m for m in trip.members if m.user_id == current_user.id), None)
    if member is None:
        raise NotFoundError("You are not a member of this trip.", code="NOT_A_MEMBER")

    member.emergency_contact = payload.emergency_contact
    member.consent_note = payload.consent_note
    if member.consent_status != ConsentStatus.VERIFIED:
        member.consent_status = ConsentStatus.SUBMITTED
    db.commit()

    refreshed = _load_trip(db, trip_id)
    return ApiResponse(
        message="Consent & emergency contact saved.",
        data=_serialize_detail(refreshed, current_user, db),
    )


@router.patch(
    "/{trip_id}/members/{member_id}/verify",
    response_model=ApiResponse[TripDetail],
    summary="Verify or reset a member's consent status (lead or coordinator)",
)
def verify_member_consent(
    trip_id: int,
    member_id: int,
    payload: VerifyMemberConsentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Allow trip leads or faculty coordinators to verify submitted student consents."""
    trip = _load_trip(db, trip_id)
    if not _is_trip_manager(trip, current_user):
        raise AppError(
            "Only the trip lead or a coordinator can verify consents.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
        )

    member = next((m for m in trip.members if m.id == member_id), None)
    if member is None:
        raise NotFoundError("Roster member not found.", code="MEMBER_NOT_FOUND")

    member.consent_status = ConsentStatus(payload.consent_status)
    db.commit()

    refreshed = _load_trip(db, trip_id)
    return ApiResponse(
        message=f"Consent status updated to {payload.consent_status}.",
        data=_serialize_detail(refreshed, current_user, db),
    )


@router.delete(
    "/{trip_id}/members/{member_id}",
    response_model=ApiResponse[TripDetail],
    summary="Leave a trip or remove a student from the roster",
)
def remove_member(
    trip_id: int,
    member_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Allow a student to leave or a lead/coordinator to remove a non-creator member."""
    trip = _load_trip(db, trip_id)
    member = next((m for m in trip.members if m.id == member_id), None)
    if member is None:
        raise NotFoundError("Roster member not found.", code="MEMBER_NOT_FOUND")

    if member.user_id == trip.created_by_id:
        raise AppError(
            "The trip creator cannot be removed from the roster.",
            status_code=400,
            code="CANNOT_REMOVE_CREATOR",
        )

    if member.user_id != current_user.id and not _is_trip_manager(trip, current_user):
        raise AppError(
            "You do not have permission to remove this member.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
        )

    db.delete(member)
    db.commit()

    refreshed = _load_trip(db, trip_id)
    return ApiResponse(
        message="Member removed from trip roster.",
        data=_serialize_detail(refreshed, current_user, db),
    )


@router.post(
    "/{trip_id}/submit-approval",
    response_model=ApiResponse[TripDetail],
    summary="Submit a draft or rejected trip for faculty coordinator approval",
)
def submit_for_approval(
    trip_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Transition a trip to ``pending_approval`` status."""
    trip = _load_trip(db, trip_id)
    if not _is_trip_manager(trip, current_user):
        raise AppError(
            "Only the trip lead can submit this trip for approval.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
        )
    if trip.status not in (TripStatus.DRAFT, TripStatus.REJECTED):
        raise AppError(
            f"Trips in '{trip.status.value}' status cannot be submitted for approval.",
            status_code=400,
            code="INVALID_STATUS_TRANSITION",
        )

    trip.status = TripStatus.PENDING_APPROVAL
    trip.updated_at = utc_now()
    db.commit()

    refreshed = _load_trip(db, trip_id)
    return ApiResponse(
        message="Trip submitted for coordinator approval.",
        data=_serialize_detail(refreshed, current_user, db),
    )


@router.post(
    "/{trip_id}/review",
    response_model=ApiResponse[TripDetail],
    summary="Approve, reject, or complete a trip (Coordinator role only)",
)
def review_trip(
    trip_id: int,
    payload: ReviewTripRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    """Faculty coordinator review action for Industrial Visit trips."""
    if current_user.role != UserRole.COORDINATOR:
        raise AppError(
            "Only faculty coordinators can approve, reject, or complete trips.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="COORDINATOR_ONLY",
        )

    trip = _load_trip(db, trip_id)
    trip.status = TripStatus(payload.decision)
    trip.approved_by_id = current_user.id
    trip.approval_note = payload.approval_note or None
    trip.updated_at = utc_now()
    db.commit()

    refreshed = _load_trip(db, trip_id)
    return ApiResponse(
        message=f"Trip marked as {payload.decision}.",
        data=_serialize_detail(refreshed, current_user, db),
    )


@router.get(
    "/{trip_id}/roster.csv",
    summary="Export trip roster as CSV (lead or coordinator)",
)
def export_roster_csv(
    trip_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Stream a spreadsheet-safe CSV export of the trip's participant roster."""
    trip = _load_trip(db, trip_id)
    if not _is_trip_manager(trip, current_user):
        raise AppError(
            "Only the trip lead or a coordinator can export the roster.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
        )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Full Name",
            "Role",
            "Email",
            "Phone",
            "College",
            "Department",
            "Year",
            "Consent Status",
            "Emergency Contact",
            "Consent Note",
        ]
    )
    for member in trip.members:
        writer.writerow(
            [
                _csv_safe(member.user.full_name),
                _csv_safe(member.member_role.value),
                _csv_safe(member.user.email),
                _csv_safe(member.user.phone),
                _csv_safe(member.user.college),
                _csv_safe(member.user.department),
                _csv_safe(member.user.year),
                _csv_safe(member.consent_status.value),
                _csv_safe(member.emergency_contact),
                _csv_safe(member.consent_note),
            ]
        )

    buffer.seek(0)
    filename = f"campusiv-roster-trip-{trip.id}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete(
    "/{trip_id}",
    response_model=ApiResponse[None],
    summary="Delete a trip (creator only)",
)
def delete_trip(
    trip_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    """Delete a trip created by the authenticated user."""
    trip = db.execute(select(Trip).where(Trip.id == trip_id)).scalar_one_or_none()
    if trip is None:
        raise NotFoundError("Trip not found.", code="TRIP_NOT_FOUND")
    if trip.created_by_id != current_user.id:
        raise AppError(
            "Only the trip creator can delete this trip.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
        )
    db.delete(trip)
    db.commit()
    return ApiResponse(message="Trip deleted.", data=None)


# --- Budget & Expense Tracker + Per-Student Payment Status ---
from typing import Literal as _Literal
from pydantic import BaseModel as _BaseModel, Field as _Field


class UpdatePaymentRequest(_BaseModel):
    payment_status: _Literal["pending", "paid", "refunded"]


class CreateExpenseRequest(_BaseModel):
    title: str = _Field(..., min_length=2, max_length=160)
    category: _Literal["transport", "hotel", "meals", "tickets", "misc"] = "misc"
    amount_inr: int = _Field(..., ge=1, le=5000000)
    paid_by: str = _Field(default="", max_length=120)
    note: str = _Field(default="", max_length=300)


class TripExpensePublic(_BaseModel):
    id: int
    trip_id: int
    title: str
    category: str
    amount_inr: int
    paid_by: str
    note: str
    created_at: str


class TripBudgetSummary(_BaseModel):
    total_inr: int
    per_student_split_inr: int
    member_count: int
    paid_members: int
    expenses: list[TripExpensePublic]


@router.patch(
    "/{trip_id}/members/{member_id}/payment",
    response_model=ApiResponse[TripDetail],
    summary="Update a student's payment status (lead or coordinator)",
)
def update_member_payment(
    trip_id: int,
    member_id: int,
    payload: UpdatePaymentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripDetail]:
    trip = _load_trip(db, trip_id)
    if not _is_trip_manager(trip, current_user):
        raise AppError("Only trip leads or coordinators can update payments.", status_code=403)
    member = next((m for m in trip.members if m.id == member_id), None)
    if member is None:
        raise NotFoundError("Member not found.", code="MEMBER_NOT_FOUND")
    member.payment_status = payload.payment_status
    db.commit()
    return ApiResponse(
        message=f"Payment marked as {payload.payment_status}.",
        data=_serialize_detail(_load_trip(db, trip_id), current_user, db),
    )


@router.get(
    "/{trip_id}/expenses",
    response_model=ApiResponse[TripBudgetSummary],
    summary="List shared trip expenses and per-student split",
)
def list_trip_expenses(
    trip_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripBudgetSummary]:
    trip = _load_trip(db, trip_id)
    _require_trip_access(trip, current_user)
    rows = (
        db.execute(
            select(TripExpense)
            .where(TripExpense.trip_id == trip_id)
            .order_by(desc(TripExpense.created_at))
        )
        .scalars()
        .all()
    )
    total = sum(e.amount_inr for e in rows)
    count = max(1, len(trip.members))
    paid_count = sum(1 for m in trip.members if getattr(m, "payment_status", "pending") == "paid")
    return ApiResponse(
        message="Expenses retrieved.",
        data=TripBudgetSummary(
            total_inr=total,
            per_student_split_inr=round(total / count),
            member_count=len(trip.members),
            paid_members=paid_count,
            expenses=[
                TripExpensePublic(
                    id=e.id,
                    trip_id=e.trip_id,
                    title=e.title,
                    category=e.category,
                    amount_inr=e.amount_inr,
                    paid_by=e.paid_by,
                    note=e.note,
                    created_at=e.created_at.isoformat(),
                )
                for e in rows
            ],
        ),
    )


@router.post(
    "/{trip_id}/expenses",
    response_model=ApiResponse[TripExpensePublic],
    status_code=status.HTTP_201_CREATED,
    summary="Add an expense line item to a trip",
)
def add_trip_expense(
    trip_id: int,
    payload: CreateExpenseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[TripExpensePublic]:
    trip = _load_trip(db, trip_id)
    if not _is_trip_manager(trip, current_user):
        raise AppError("Only trip leads or coordinators can add expenses.", status_code=403)
    expense = TripExpense(
        trip_id=trip_id,
        created_by_id=current_user.id,
        title=payload.title.strip(),
        category=payload.category,
        amount_inr=payload.amount_inr,
        paid_by=payload.paid_by.strip() or current_user.full_name,
        note=payload.note.strip(),
        created_at=utc_now(),
    )
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return ApiResponse(
        message="Expense recorded.",
        data=TripExpensePublic(
            id=expense.id,
            trip_id=expense.trip_id,
            title=expense.title,
            category=expense.category,
            amount_inr=expense.amount_inr,
            paid_by=expense.paid_by,
            note=expense.note,
            created_at=expense.created_at.isoformat(),
        ),
    )


@router.delete(
    "/{trip_id}/expenses/{expense_id}",
    response_model=ApiResponse[None],
    summary="Delete a trip expense line item",
)
def delete_trip_expense(
    trip_id: int,
    expense_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    trip = _load_trip(db, trip_id)
    if not _is_trip_manager(trip, current_user):
        raise AppError("Only trip leads or coordinators can delete expenses.", status_code=403)
    row = db.execute(
        select(TripExpense).where(TripExpense.id == expense_id, TripExpense.trip_id == trip_id)
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError("Expense not found.", code="EXPENSE_NOT_FOUND")
    db.delete(row)
    db.commit()
    return ApiResponse(message="Expense deleted.", data=None)
