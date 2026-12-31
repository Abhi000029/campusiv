"""Multilingual interactive Voice Agent API endpoint."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import ApiResponse
from app.services.voice_agent_service import VoiceActionType, VoiceAgentService

router = APIRouter(prefix="/voice-agent", tags=["AI Voice Agent"])


class VoiceTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=600)


class VoiceAgentRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=600)
    language: str = Field(default="auto", max_length=16)
    history: list[VoiceTurn] = Field(default_factory=list)


class VoiceAgentResponse(BaseModel):
    reply_text: str
    detected_language: str
    action: VoiceActionType
    action_label: str | None = None
    action_route: str | None = None
    external_url: str | None = None
    external_label: str | None = None
    model_used: str | None = None
    created_itinerary_id: int | None = None
    created_trip_id: int | None = None
    created_join_code: str | None = None
    created_request_id: int | None = None
    created_booking_id: int | None = None


@router.post(
    "/chat",
    response_model=ApiResponse[VoiceAgentResponse],
    summary="Send a multilingual voice or text prompt to the CampusIV AI Voice Agent",
)
def chat_with_voice_agent(
    payload: VoiceAgentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[VoiceAgentResponse]:
    service = VoiceAgentService()
    result = service.handle_message(
        db,
        user=current_user,
        message=payload.message.strip(),
        history=[t.model_dump() for t in payload.history],
        preferred_language=payload.language,
    )
    return ApiResponse(
        message="Voice agent responded.",
        data=VoiceAgentResponse(
            reply_text=result.reply_text,
            detected_language=result.detected_language,
            action=result.action,
            action_label=result.action_label,
            action_route=result.action_route,
            external_url=result.external_url,
            external_label=result.external_label,
            model_used=result.model_used,
            created_itinerary_id=result.created_itinerary_id,
            created_trip_id=result.created_trip_id,
            created_join_code=result.created_join_code,
            created_request_id=result.created_request_id,
            created_booking_id=result.created_booking_id,
        ),
    )
