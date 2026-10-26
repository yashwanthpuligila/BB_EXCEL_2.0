export interface VoiceCapabilities {
  enabled: boolean
  groq_configured: boolean
  anthropic_configured?: boolean
  llm_provider?: 'anthropic' | 'groq' | string
  chat_model: string
  stt_model: string
  default_language: string
  supported_languages: { code: string; label: string }[]
  speech_synthesis_available: boolean
}

export interface VoiceTranscribeResponse {
  transcript: string
  language?: string
  duration_seconds?: number
}

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export interface PendingActionSummary {
  action_id: string
  action_type: 'create_invoice' | 'create_customer' | 'update_customer' | 'create_product' | 'update_product'
  title: string
  description: string
  expires_at: number
  payload_preview: Record<string, any>
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED'
}

export interface VoiceTurnResponse {
  assistant_message: string
  language: string
  tool_called?: string | null
  data?: Record<string, any> | null
  pending_action?: PendingActionSummary | null
  clarification_needed: boolean
}

export interface ActionConfirmResponse {
  success: boolean
  action_id: string
  action_type: string
  message: string
  record_id?: string
  record_data?: Record<string, any>
}

export interface ActionCancelResponse {
  success: boolean
  action_id: string
  message: string
}

export interface VoiceChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: string
  toolCalled?: string | null
  data?: Record<string, any> | null
  pendingAction?: PendingActionSummary | null
  language?: string
}
