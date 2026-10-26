import os
import json
import logging
from typing import Dict, Any, Optional, List
from sqlalchemy.orm import Session

from app.core.config import settings, normalize_anthropic_model
from app.models.user import User
from app.services.voice_tool_registry import get_anthropic_tools_spec, execute_tool
from app.schemas.voice import VoiceTurnResponse, PendingActionSummary, ConversationMessage

logger = logging.getLogger("claude_voice_agent")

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

def get_anthropic_client():
    """Initializes Anthropic client if API key is configured."""
    api_key = settings.ANTHROPIC_API_KEY
    if not api_key:
        return None
    try:
        import anthropic
        return anthropic.Anthropic(api_key=api_key, timeout=30.0)
    except Exception as e:
        logger.error(f"Failed to initialize Anthropic client: {e}")
        return None

def process_claude_voice_turn(
    transcript: str,
    db: Session,
    user: User,
    language: str = "en-IN",
    conversation_history: Optional[List[ConversationMessage]] = None
) -> VoiceTurnResponse:
    """
    Processes a user transcript using Anthropic Claude (e.g. Claude 3.5 Haiku) function calling.
    Executes read-only queries or prepares mutations with explicit confirmation.
    """
    client = get_anthropic_client()
    if not client:
        msg = (
            "Anthropic Claude API key is not configured. Please add ANTHROPIC_API_KEY to your .env file to enable Claude 3.5 Haiku."
            if language == "en-IN"
            else "Anthropic Claude API key కాన్ఫిగర్ చేయలేదు. దయచేసి .env ఫైల్‌లో ANTHROPIC_API_KEY నమోదు చేయండి."
        )
        return VoiceTurnResponse(
            assistant_message=msg,
            language=language,
            clarification_needed=False
        )

    # Build messages list conforming to Anthropic Claude requirements
    messages: List[Dict[str, Any]] = []

    if conversation_history:
        for msg in conversation_history[-6:]:
            if msg.role in ("user", "assistant") and msg.content.strip():
                if messages and messages[-1]["role"] == msg.role:
                    messages[-1]["content"] = f"{messages[-1]['content']}\n{msg.content}"
                else:
                    messages.append({"role": msg.role, "content": msg.content})

    # Ensure first message in messages list has role 'user'
    if messages and messages[0]["role"] != "user":
        messages.pop(0)

    # Current user query
    lang_hint = f" [Preferred response language: {language}]"
    current_user_content = f"{transcript}{lang_hint}"

    if messages and messages[-1]["role"] == "user":
        messages[-1]["content"] = f"{messages[-1]['content']}\n{current_user_content}"
    else:
        messages.append({"role": "user", "content": current_user_content})

    try:
        model_name = normalize_anthropic_model(settings.ANTHROPIC_MODEL)
        anthropic_tools = get_anthropic_tools_spec()

        max_tool_iterations = 3
        pending_action_obj = None
        last_tool_result = None
        last_tool_name = None
        assistant_text = ""

        for iteration in range(max_tool_iterations):
            response = client.messages.create(
                model=model_name,
                system=SYSTEM_PROMPT,
                messages=messages,
                tools=anthropic_tools,
                max_tokens=800
            )

            # Check content blocks
            tool_use_blocks = [b for b in response.content if getattr(b, "type", None) == "tool_use"]
            text_blocks = [b for b in response.content if getattr(b, "type", None) == "text"]

            if text_blocks:
                assistant_text = " ".join(b.text for b in text_blocks).strip()

            if not tool_use_blocks:
                # Finished conversational turn
                break

            # Append assistant response blocks to messages history
            messages.append({
                "role": "assistant",
                "content": response.content
            })

            # Execute each requested tool call
            tool_results_content = []
            has_pending_action = False

            for tool_call in tool_use_blocks:
                last_tool_name = tool_call.name
                tool_args = tool_call.input if isinstance(tool_call.input, dict) else {}

                logger.info(f"Claude Voice Agent iteration {iteration} invoked tool '{last_tool_name}' with args {tool_args}")
                last_tool_result = execute_tool(
                    name=last_tool_name,
                    args=tool_args,
                    db=db,
                    user=user,
                    language=language
                )

                tool_results_content.append({
                    "type": "tool_result",
                    "tool_use_id": tool_call.id,
                    "content": json.dumps(last_tool_result, ensure_ascii=False)
                })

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
                    has_pending_action = True

            # Append tool results as single user turn block
            messages.append({
                "role": "user",
                "content": tool_results_content
            })

            if has_pending_action:
                break

        if not assistant_text:
            if pending_action_obj and "confirmation_message" in (last_tool_result or {}):
                assistant_text = last_tool_result["confirmation_message"]
            elif last_tool_result and "error" in last_tool_result:
                assistant_text = last_tool_result["error"]
            elif last_tool_result and "message" in last_tool_result:
                assistant_text = last_tool_result["message"]
            else:
                assistant_text = "I have processed your request."

        # Strip any raw <tool_call> or <thought> tags if present
        if "<tool_call>" in assistant_text:
            import re
            assistant_text = re.sub(r'<tool_call>.*?</tool_call>', '', assistant_text, flags=re.DOTALL).strip()
            if not assistant_text and last_tool_result:
                assistant_text = last_tool_result.get("error") or last_tool_result.get("message") or "I have processed your request."

        clarification = any(q in assistant_text.lower() for q in [
            "which customer", "which product", "could you clarify",
            "దయచేసి వివరించండి", "ఏ కస్టమర్", "ఏ ప్రొడక్ట్", "not found", "specify"
        ])

        return VoiceTurnResponse(
            assistant_message=assistant_text.strip(),
            language=language,
            tool_called=last_tool_name,
            data=last_tool_result,
            pending_action=pending_action_obj,
            clarification_needed=clarification
        )

    except Exception as e:
        logger.error(f"Error during Claude voice agent turn: {e}")
        err_msg = (
            f"Claude voice agent error: {str(e)}"
            if language == "en-IN"
            else f"క్లాడ్ వాయిస్ సర్వీస్ తాత్కాలికంగా లోపం ఎదుర్కొంది: {str(e)}"
        )
        return VoiceTurnResponse(
            assistant_message=err_msg,
            language=language,
            clarification_needed=False
        )
