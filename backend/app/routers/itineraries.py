"""AI itinerary generation and saved trip plan endpoints."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError, NotFoundError
from app.core.security import utc_now
from app.db.session import get_db
from app.models.company import Company
from app.models.itinerary import Itinerary
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.schemas.itinerary import (
    AIStatusData,
    GenerateItineraryRequest,
    ItineraryPlanContent,
    ItineraryPublic,
)
from app.services.ai_service import AIService, ItineraryGenerationInput

router = APIRouter(tags=["AI Itinerary Planner"])


def _serialize_itinerary(record: Itinerary, db: Session) -> ItineraryPublic:
    """Hydrate saved itinerary JSON and resolve current company names."""
    company_ids: list[int] = json.loads(record.company_ids_json)
    plan_dict = json.loads(record.itinerary_json)

    companies = (
        db.execute(select(Company.id, Company.name).where(Company.id.in_(company_ids))).all()
        if company_ids
        else []
    )
    name_map = {row.id: row.name for row in companies}
    company_names = [name_map.get(cid, f"Company #{cid}") for cid in company_ids]

    mode = "ai" if record.generation_mode == "ai" else "smart_template"
    return ItineraryPublic(
        id=record.id,
        title=record.title,
        destination_city=record.destination_city,
        department=record.department,
        year=record.year,
        duration_days=record.duration_days,
        student_count=record.student_count,
        budget_per_student_inr=record.budget_per_student_inr,
        company_ids=company_ids,
        company_names=company_names,
        plan=ItineraryPlanContent.model_validate(plan_dict),
        generation_mode=mode,
        model_used=record.model_used,
        created_at=record.created_at,
    )


@router.get(
    "/ai/status",
    response_model=ApiResponse[AIStatusData],
    summary="Check whether live Gemini AI itinerary generation is configured",
)
def get_ai_status(_: User = Depends(get_current_user)) -> ApiResponse[AIStatusData]:
    """Expose boolean AI readiness without leaking secrets."""
    settings = get_settings()
    ai_service = AIService()
    return ApiResponse(
        message="AI service status retrieved.",
        data=AIStatusData(
            ai_enabled=ai_service.is_configured,
            model=settings.ai_model,
        ),
    )


@router.post(
    "/itineraries/generate",
    response_model=ApiResponse[ItineraryPublic],
    status_code=status.HTTP_201_CREATED,
    summary="Generate and save an AI-powered Industrial Visit itinerary",
)
def generate_itinerary(
    payload: GenerateItineraryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[ItineraryPublic]:
    """Generate a structured day-by-day itinerary and persist it under the current user."""
    unique_ids = list(dict.fromkeys(payload.company_ids))
    companies = list(
        db.execute(
            select(Company).where(Company.id.in_(unique_ids), Company.is_verified.is_(True))
        )
        .scalars()
        .all()
    )
    if len(companies) != len(unique_ids):
        raise AppError(
            "One or more selected companies could not be found.",
            status_code=404,
            code="COMPANY_NOT_FOUND",
        )

    # Preserve user-selected ordering
    by_id = {c.id: c for c in companies}
    ordered_companies = [by_id[cid] for cid in unique_ids]

    ai_service = AIService()
    plan, mode, model_used = ai_service.generate_structured_itinerary(
        ItineraryGenerationInput(
            department=current_user.department,
            year=current_user.year,
            destination_city=payload.destination_city,
            duration_days=payload.duration_days,
            student_count=payload.student_count,
            companies=ordered_companies,
            budget_per_student_inr=payload.budget_per_student_inr,
            focus_notes=payload.focus_notes,
        )
    )

    record = Itinerary(
        user_id=current_user.id,
        title=plan.title[:180],
        destination_city=payload.destination_city,
        department=current_user.department,
        year=current_user.year,
        duration_days=payload.duration_days,
        student_count=payload.student_count,
        budget_per_student_inr=payload.budget_per_student_inr,
        company_ids_json=json.dumps(unique_ids),
        itinerary_json=plan.model_dump_json(),
        generation_mode=mode,
        model_used=model_used,
        created_at=utc_now(),
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    msg = (
        "AI itinerary generated with Gemini and saved!"
        if mode == "ai"
        else "Itinerary generated with Smart Planner and saved!"
    )
    return ApiResponse(message=msg, data=_serialize_itinerary(record, db))


@router.get(
    "/itineraries",
    response_model=ApiResponse[list[ItineraryPublic]],
    summary="List saved itineraries for the authenticated user",
)
def list_itineraries(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[list[ItineraryPublic]]:
    """Return the user's saved itineraries ordered newest first."""
    rows = (
        db.execute(
            select(Itinerary)
            .where(Itinerary.user_id == current_user.id)
            .order_by(desc(Itinerary.created_at), desc(Itinerary.id))
        )
        .scalars()
        .all()
    )
    return ApiResponse(
        message="Saved itineraries retrieved.",
        data=[_serialize_itinerary(row, db) for row in rows],
    )


@router.get(
    "/itineraries/{itinerary_id}",
    response_model=ApiResponse[ItineraryPublic],
    summary="Get a single saved itinerary owned by the user",
)
def get_itinerary(
    itinerary_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[ItineraryPublic]:
    """Fetch a saved itinerary while enforcing owner-only access."""
    record = db.execute(
        select(Itinerary).where(
            Itinerary.id == itinerary_id, Itinerary.user_id == current_user.id
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError("Itinerary not found.", code="ITINERARY_NOT_FOUND")
    return ApiResponse(
        message="Itinerary retrieved.",
        data=_serialize_itinerary(record, db),
    )


@router.delete(
    "/itineraries/{itinerary_id}",
    response_model=ApiResponse[None],
    summary="Delete a saved itinerary owned by the user",
)
def delete_itinerary(
    itinerary_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    """Remove a saved itinerary owned by the authenticated user."""
    record = db.execute(
        select(Itinerary).where(
            Itinerary.id == itinerary_id, Itinerary.user_id == current_user.id
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError("Itinerary not found.", code="ITINERARY_NOT_FOUND")
    db.delete(record)
    db.commit()
    return ApiResponse(message="Itinerary deleted.", data=None)


from pydantic import BaseModel as _PydanticBaseModel, Field as _PydanticField


class ReplanItineraryRequest(_PydanticBaseModel):
    instruction: str = _PydanticField(..., min_length=4, max_length=400)


@router.post(
    "/itineraries/{itinerary_id}/replan",
    response_model=ApiResponse[ItineraryPublic],
    summary="AI Live Trip Co-Pilot: dynamically adjust an itinerary from a delay/change",
)
def replan_itinerary(
    itinerary_id: int,
    payload: ReplanItineraryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[ItineraryPublic]:
    record = db.execute(
        select(Itinerary).where(
            Itinerary.id == itinerary_id, Itinerary.user_id == current_user.id
        )
    ).scalar_one_or_none()
    if record is None:
        raise NotFoundError("Itinerary not found.", code="ITINERARY_NOT_FOUND")

    current_plan = json.loads(record.itinerary_json)
    updated_plan = None
    used_mode = "smart_template"
    used_model = None

    ai_service = AIService()
    if ai_service.is_configured:
        prompt = (
            f"You are the CampusIV live trip co-pilot. Revise this JSON itinerary according to this update:\n"
            f'"{payload.instruction}"\n\n'
            f"Keep the EXACT same JSON schema. Only update timings/notes/activities as needed. Return ONLY valid JSON.\n\n"
            f"{json.dumps(current_plan)}"
        )
        client = ai_service._get_client()
        for model_name in list(
            dict.fromkeys([ai_service.settings.ai_model, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])
        ):
            try:
                from app.services.ai_service import _extract_json_object

                inter = client.interactions.create(model=model_name, input=prompt)
                parsed = _extract_json_object(inter.output_text or "")
                updated_plan = ItineraryPlanContent.model_validate(parsed)
                used_mode = "ai"
                used_model = model_name
                break
            except Exception:
                continue

    if updated_plan is None:
        # Clean deterministic fallback: log the live adjustment inside coordinator_tips
        current_plan.setdefault("coordinator_tips", []).insert(
            0, f"Live Adjustment Applied: {payload.instruction}"
        )
        updated_plan = ItineraryPlanContent.model_validate(current_plan)

    record.itinerary_json = updated_plan.model_dump_json()
    record.generation_mode = used_mode
    record.model_used = used_model
    db.commit()
    db.refresh(record)
    return ApiResponse(
        message="Itinerary updated with live adjustment!",
        data=_serialize_itinerary(record, db),
    )
