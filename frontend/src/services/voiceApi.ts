import { api } from '@/services/api'
import type {
  VoiceCapabilities,
  VoiceTranscribeResponse,
  VoiceTurnResponse,
  ActionConfirmResponse,
  ActionCancelResponse,
  ConversationMessage
} from '@/types/voice'

export const voiceApi = {
  getCapabilities: () =>
    api.get<VoiceCapabilities>('/voice/capabilities').then((res) => res.data),

  transcribeAudio: (audioBlob: Blob, language: string = 'en-IN') => {
    const formData = new FormData()
    const ext = audioBlob.type.includes('wav') ? 'wav' : audioBlob.type.includes('mp4') ? 'mp4' : 'webm'
    formData.append('audio_file', audioBlob, `voice_recording.${ext}`)
    formData.append('language', language)

    return api
      .post<VoiceTranscribeResponse>('/voice/transcribe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 45000,
      })
      .then((res) => res.data)
  },

  submitTurn: (transcript: string, language: string = 'en-IN', conversationHistory: ConversationMessage[] = []) =>
    api
      .post<VoiceTurnResponse>('/voice/turn', {
        transcript,
        language,
        conversation_history: conversationHistory,
      }, {
        timeout: 60000,
      })
      .then((res) => res.data),

  confirmAction: (actionId: string) =>
    api
      .post<ActionConfirmResponse>(`/voice/actions/${actionId}/confirm`, {})
      .then((res) => res.data),

  cancelAction: (actionId: string) =>
    api
      .post<ActionCancelResponse>(`/voice/actions/${actionId}/cancel`, {})
      .then((res) => res.data),
}
