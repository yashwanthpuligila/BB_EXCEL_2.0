import uuid
from typing import Any, List, Optional, Dict
from pydantic import BaseModel, Field

class VoiceCapabilitiesResponse(BaseModel):
    enabled: bool = True
    groq_configured: bool = False
    anthropic_configured: bool = False
    llm_provider: str = "groq"
    chat_model: str = "claude-3-5-haiku-20241022"
    stt_model: str = "whisper-large-v3-turbo"
    default_language: str = "en-IN"
    supported_languages: List[Dict[str, str]] = [
        {"code": "en-IN", "label": "English (India)"},
        {"code": "te-IN", "label": "తెలుగు (Telugu)"},
        {"code": "mixed", "label": "Mixed (Telugu + English)"}
    ]
    speech_synthesis_available: bool = True

class VoiceTranscribeResponse(BaseModel):
    transcript: str
    language: Optional[str] = None
    duration_seconds: Optional[float] = None

class ConversationMessage(BaseModel):
    role: str = Field(..., description="user or assistant or system")
    content: str

class VoiceTurnRequest(BaseModel):
    transcript: str = Field(..., min_length=1, max_length=2000, description="Spoken or edited user input")
    language: Optional[str] = Field("en-IN", description="Preferred response language (en-IN or te-IN)")
    conversation_history: Optional[List[ConversationMessage]] = Field(default_factory=list)

class PendingActionSummary(BaseModel):
    action_id: str
    action_type: str = Field(..., description="create_invoice, create_customer, update_customer, create_product, update_product")
    title: str
    description: str
    expires_at: float
    payload_preview: Dict[str, Any]
    status: str = "PENDING"

class VoiceTurnResponse(BaseModel):
    assistant_message: str
    language: str = "en-IN"
    tool_called: Optional[str] = None
    data: Optional[Dict[str, Any]] = None
    pending_action: Optional[PendingActionSummary] = None
    clarification_needed: bool = False

class ActionConfirmResponse(BaseModel):
    success: bool
    action_id: str
    action_type: str
    message: str
    record_id: Optional[str] = None
    record_data: Optional[Dict[str, Any]] = None

class ActionCancelResponse(BaseModel):
    success: bool
    action_id: str
    message: str
