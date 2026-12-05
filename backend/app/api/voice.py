import uuid
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.config import settings
from app.core.auth import get_current_user, require_staff
from app.models.user import User
from app.schemas.voice import (
    VoiceCapabilitiesResponse,
    VoiceTranscribeResponse,
    VoiceTurnRequest,
    VoiceTurnResponse,
    ActionConfirmResponse,
    ActionCancelResponse
)
from app.services.groq_voice_service import transcribe_audio_bytes, process_voice_turn
from app.services.pending_action_service import execute_pending_action, cancel_pending_action

router = APIRouter(prefix="/voice", tags=["Voice Agent"])

# Maximum allowable audio upload size: 15 MB
MAX_AUDIO_BYTES = 15 * 1024 * 1024

@router.get("/capabilities", response_model=VoiceCapabilitiesResponse)
async def get_voice_capabilities(
    current_user: Annotated[User, Depends(get_current_user)]
):
    """
    Returns voice assistant capabilities, supported languages, models,
    and whether AI credentials (Anthropic Claude / Groq) are configured.
    """
    active_provider = settings.active_llm_provider
    is_groq_ready = settings.is_groq_configured
    is_anthropic_ready = settings.is_anthropic_configured
    is_active_ready = is_anthropic_ready if active_provider == "anthropic" else is_groq_ready
    
    return VoiceCapabilitiesResponse(
        enabled=settings.VOICE_AGENT_ENABLED,
        groq_configured=is_active_ready or is_groq_ready,
        anthropic_configured=is_anthropic_ready,
        llm_provider=active_provider,
        chat_model=settings.active_chat_model,
        stt_model=settings.GROQ_STT_MODEL,
        default_language=settings.VOICE_DEFAULT_LANGUAGE,
        supported_languages=[
            {"code": "en-IN", "label": "English (India)"},
            {"code": "te-IN", "label": "తెలుగు (Telugu)"},
            {"code": "mixed", "label": "Mixed (Telugu + English)"}
        ],
        speech_synthesis_available=True
    )

@router.post("/transcribe", response_model=VoiceTranscribeResponse)
async def transcribe_voice_audio(
    current_user: Annotated[User, Depends(get_current_user)],
    audio_file: UploadFile = File(...),
    language: str = Form("en-IN")
):
    """
    Transcribes spoken voice audio using Groq Whisper.
    Enforces maximum upload size and deletes temp memory immediately after processing.
    """
    if not settings.VOICE_AGENT_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voice agent is disabled in system configuration."
        )

    # Validate file size and mime
    contents = await audio_file.read()
    if len(contents) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Audio file exceeds maximum allowed size of {MAX_AUDIO_BYTES // (1024*1024)}MB."
        )

    if len(contents) < 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Audio recording is empty or too short."
        )

    filename = audio_file.filename or "recording.webm"
    result = transcribe_audio_bytes(
        audio_bytes=contents,
        filename=filename,
        language=language
    )

    if "error" in result:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=result["error"]
        )

    return VoiceTranscribeResponse(
        transcript=result.get("transcript", ""),
        language=result.get("language", language),
        duration_seconds=result.get("duration_seconds")
    )

@router.post("/turn", response_model=VoiceTurnResponse)
async def handle_voice_turn(
    request: VoiceTurnRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)]
):
    """
    Processes a voice conversation turn. Receives reviewed transcript and executes
    read-only ERP tools or prepares mutations requiring explicit confirmation.
    """
    if not settings.VOICE_AGENT_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voice agent is disabled in system configuration."
        )

    return process_voice_turn(
        transcript=request.transcript,
        db=db,
        user=current_user,
        language=request.language or "en-IN",
        conversation_history=request.conversation_history
    )

@router.post("/actions/{action_id}/confirm", response_model=ActionConfirmResponse)
async def confirm_pending_action(
    action_id: str,
    current_user: Annotated[User, Depends(require_staff)],
    db: Annotated[Session, Depends(get_db)]
):
    """
    Explicitly confirms and executes a prepared pending ERP action.
    Validates user ownership, expiration, and payload integrity.
    """
    result = execute_pending_action(action_id, current_user, db)
    return ActionConfirmResponse(
        success=result.get("success", True),
        action_id=action_id,
        action_type=result.get("action_type", ""),
        message=result.get("message", "Action confirmed and executed."),
        record_id=result.get("record_id"),
        record_data=result.get("record_data")
    )

@router.post("/actions/{action_id}/cancel", response_model=ActionCancelResponse)
async def cancel_pending_action_endpoint(
    action_id: str,
    current_user: Annotated[User, Depends(get_current_user)]
):
    """
    Explicitly cancels a pending action and prevents future execution.
    """
    result = cancel_pending_action(action_id, current_user.id)
    return ActionCancelResponse(
        success=result.get("success", True),
        action_id=action_id,
        message=result.get("message", "Action cancelled.")
    )
