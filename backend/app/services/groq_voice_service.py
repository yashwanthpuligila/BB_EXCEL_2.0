import os
import json
import logging
from typing import Dict, Any, Optional, List
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import User
from app.services.voice_tool_registry import GROQ_TOOLS_SPEC, execute_tool
from app.schemas.voice import VoiceTurnResponse, PendingActionSummary, ConversationMessage

logger = logging.getLogger("voice_agent")

SYSTEM_PROMPT = """You are the official bilingual AI Voice Assistant for BB_EXL (Sri Laxmi Gayatri Traders, wholesale merchants in Telangana, India).
You assist shop owners and sales staff by querying invoices, customers, products, and financial reports, as well as preparing new records.

LANGUAGE & TONE INSTRUCTIONS:
- You support English (en-IN), Telugu (తెలుగు, te-IN), and natural code-switching (Kanglish/Telugish, e.g. "ఈ రోజు మొత్తం sales ఎంత?", "Find invoice for Sri Sai Traders").
- Match the user's language: If the user speaks/asks in Telugu, reply in clear, professional Telugu. If they speak in English, reply in English.
- Keep spoken answers concise, direct, and conversational (1-3 sentences max).
- Always preserve monetary amounts in Indian Rupees (₹), dates, invoice numbers (INV-...), and customer names exactly.

CRITICAL SECURITY & ERP RULES:
1. NEVER fabricate or hallucinate invoice numbers, customer records, stock, prices, or sales numbers. ALWAYS use the provided tools to query real data.
2. For ANY action that creates or modifies ERP records (invoices, customers, products):
   - You MUST call the corresponding prepare tool (e.g. prepare_create_invoice, prepare_create_customer, prepare_create_product).
   - You MUST NOT claim that the record has been created or committed to the database.
   - State that you have prepared the action and state the total/details, and instruct the user to review and confirm using the on-screen confirmation button.
3. If a customer, product, or date range is ambiguous, ask a clear clarifying question before executing any action.
4. If a tool returns an error, explain the error calmly and suggest what the user should do next.
"""

def get_groq_client():
    """Initializes Groq client if API key is configured."""
    api_key = settings.GROQ_API_KEY
    if not api_key:
        return None
    try:
        from groq import Groq
        return Groq(api_key=api_key, timeout=30.0)
    except Exception as e:
        logger.error(f"Failed to initialize Groq client: {e}")
        return None

_cached_chat_model: Optional[str] = None

def resolve_chat_model(client) -> str:
    """
    Verifies that the configured model exists in the user's Groq account;
    if not, dynamically selects the best available tool-calling model.
    """
    global _cached_chat_model
    if _cached_chat_model:
        return _cached_chat_model

    target = settings.GROQ_CHAT_MODEL
    try:
        models = [m.id for m in client.models.list().data]
        if target in models:
            _cached_chat_model = target
            return target
        
        # Priority order of supported Groq tool-calling models
        candidates = [
            "qwen/qwen3.8-27b",
            "llama-3.3-70b-versatile",
            "llama-3.1-8b-instant",
            "openai/gpt-oss-120b",
            "openai/gpt-oss-20b",
        ]
        for c in candidates:
            if c in models:
                logger.info(f"Using available Groq chat model: {c} (target was {target})")
                _cached_chat_model = c
                return c

        # Generic fallback to any non-whisper model
        chat_models = [m for m in models if "whisper" not in m and "guard" not in m]
        if chat_models:
            _cached_chat_model = chat_models[0]
            return chat_models[0]
    except Exception as e:
        logger.warn(f"Model resolution check failed: {e}")

    return target or "qwen/qwen3.8-27b"

def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename: str,
    language: Optional[str] = None
) -> Dict[str, Any]:
    """
    Transcribes audio using Groq Whisper model (whisper-large-v3-turbo).
    Supports Telugu ('te'), English ('en'), or auto-detect for mixed speech.
    """
    client = get_groq_client()
    if not client:
        return {
            "error": "Groq API key is not configured. Please set GROQ_API_KEY in your environment or Settings."
        }

    try:
        # Groq STT language parameter: 'te' for Telugu, 'en' for English
        lang_param = None
        if language:
            if "te" in language.lower():
                lang_param = "te"
            elif "en" in language.lower():
                lang_param = "en"

        transcription = client.audio.transcriptions.create(
            file=(filename, audio_bytes),
            model=settings.GROQ_STT_MODEL,
            language=lang_param,
            response_format="verbose_json",
            temperature=0.0
        )

        text = getattr(transcription, "text", "") or ""
        detected_lang = getattr(transcription, "language", None)
        duration = getattr(transcription, "duration", None)

        return {
            "transcript": text.strip(),
            "language": detected_lang or language or "en-IN",
            "duration_seconds": duration
        }
    except Exception as e:
        logger.error(f"Groq transcription error: {e}")
        return {
            "error": f"Audio transcription failed: {str(e)}"
        }

def process_voice_turn(
    transcript: str,
    db: Session,
    user: User,
    language: str = "en-IN",
    conversation_history: Optional[List[ConversationMessage]] = None
) -> VoiceTurnResponse:
    """
    Processes a user transcript using the active LLM provider (Anthropic Claude or Groq).
    Executes read-only queries or prepares mutations with explicit confirmation.
    """
    if settings.active_llm_provider == "anthropic":
        from app.services.claude_voice_service import process_claude_voice_turn
        return process_claude_voice_turn(
            transcript=transcript,
            db=db,
            user=user,
            language=language,
            conversation_history=conversation_history
        )

    client = get_groq_client()
    if not client:
        # Fallback response explaining Groq API key requirement
        msg = (
            "Groq API key is not configured on the backend. Please add GROQ_API_KEY or ANTHROPIC_API_KEY to your .env file to enable the AI Voice Agent."
            if language == "en-IN"
            else "Groq లేదా Anthropic API key కాన్ఫిగర్ చేయలేదు. దయచేసి .env ఫైల్‌లో GROQ_API_KEY లేదా ANTHROPIC_API_KEY నమోదు చేయండి."
        )
        return VoiceTurnResponse(
            assistant_message=msg,
            language=language,
            clarification_needed=False
        )

    # Build messages list
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT}
    ]

    # Append recent conversation history (capped at last 6 messages)
    if conversation_history:
        for msg in conversation_history[-6:]:
            if msg.role in ("user", "assistant"):
                messages.append({"role": msg.role, "content": msg.content})

    # Add current user prompt with preferred language hint
    lang_hint = f" [Preferred response language: {language}]"
    messages.append({"role": "user", "content": f"{transcript}{lang_hint}"})

    try:
        chat_model = resolve_chat_model(client)
        max_tool_iterations = 3
        pending_action_obj = None
        last_tool_result = None
        last_tool_name = None
        assistant_text = ""

        for iteration in range(max_tool_iterations):
            response = client.chat.completions.create(
                model=chat_model,
                messages=messages,
                tools=GROQ_TOOLS_SPEC,
                tool_choice="auto",
                temperature=0.2,
                max_tokens=600
            )

            response_msg = response.choices[0].message
            tool_calls = getattr(response_msg, "tool_calls", None)

            if not tool_calls:
                # Model finished its turn and generated conversational text
                assistant_text = response_msg.content or ""
                break

            # Execute tool call
            tool_call = tool_calls[0]
            last_tool_name = tool_call.function.name
            try:
                tool_args = json.loads(tool_call.function.arguments)
            except Exception:
                tool_args = {}

            logger.info(f"Voice Agent iteration {iteration} invoked tool '{last_tool_name}' with args {tool_args}")
            last_tool_result = execute_tool(
                name=last_tool_name,
                args=tool_args,
                db=db,
                user=user,
                language=language
            )

            if "pending_action" in last_tool_result:
                pa = last_tool_result["pending_action"]
                pending_action_obj = PendingActionSummary(
                    action_id=pa["action_id"],
                    action_type=pa["action_type"],
                    title=pa["title"],
                    description=pa["description"],
                    expires_at=pa["expires_at"],
                    payload_preview=pa["payload_preview"],
                    status=pa["status"]
                )
                assistant_text = last_tool_result.get("confirmation_message", "")
                break

            # Append assistant message with tool call
            messages.append(response_msg)
            # Append tool result message
            messages.append({
                "role": "tool",
                "tool_call_id": tool_call.id,
                "name": last_tool_name,
                "content": json.dumps(last_tool_result)
            })

        if not assistant_text:
            if pending_action_obj and "confirmation_message" in (last_tool_result or {}):
                assistant_text = last_tool_result["confirmation_message"]
            elif last_tool_result and "error" in last_tool_result:
                assistant_text = last_tool_result["error"]
            elif last_tool_result and "message" in last_tool_result:
                assistant_text = last_tool_result["message"]
            else:
                assistant_text = "I have processed your request."

        # Strip any raw <tool_call> tags if any leaked in generation
        if "<tool_call>" in assistant_text:
            import re
            assistant_text = re.sub(r'<tool_call>.*?</tool_call>', '', assistant_text, flags=re.DOTALL).strip()
            if not assistant_text and last_tool_result:
                assistant_text = last_tool_result.get("error") or last_tool_result.get("message") or "I have processed your request."

        clarification = any(q in assistant_text.lower() for q in ["which customer", "which product", "could you clarify", "దయచేసి వివరించండి", "ఏ కస్టమర్", "ఏ ప్రొడక్ట్", "not found", "specify"])

        return VoiceTurnResponse(
            assistant_message=assistant_text.strip(),
            language=language,
            tool_called=last_tool_name,
            data=last_tool_result,
            pending_action=pending_action_obj,
            clarification_needed=clarification
        )

    except Exception as e:
        logger.error(f"Error during voice agent turn: {e}")
        err_msg = (
            f"Voice agent service temporarily unavailable: {str(e)}"
            if language == "en-IN"
            else f"వాయిస్ సర్వీస్ తాత్కాలికంగా అందుబాటులో లేదు: {str(e)}"
        )
        return VoiceTurnResponse(
            assistant_message=err_msg,
            language=language,
            clarification_needed=False
        )
