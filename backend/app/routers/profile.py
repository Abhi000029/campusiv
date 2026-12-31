"""Manual student/coordinator profile update endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.schemas.user import UpdateProfileRequest, UserPublic

router = APIRouter(prefix="/profile", tags=["Student Profile"])


@router.patch(
    "",
    response_model=ApiResponse[UserPublic],
    summary="Manually update student/coordinator profile and trip preferences",
)
def update_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[UserPublic]:
    current_user.full_name = payload.full_name
    current_user.college = payload.college
    current_user.department = payload.department
    current_user.year = payload.year
    current_user.roll_number = payload.roll_number
    current_user.emergency_contact = payload.emergency_contact
    current_user.preferred_city = payload.preferred_city
    current_user.interests = payload.interests
    current_user.dietary_preference = payload.dietary_preference
    current_user.bio = payload.bio

    db.commit()
    db.refresh(current_user)
    return ApiResponse(
        message="Profile details saved successfully!",
        data=UserPublic.from_user(current_user),
    )
