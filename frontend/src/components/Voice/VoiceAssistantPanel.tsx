import React, { useState, useEffect, useRef } from 'react'
import {
  Mic,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  Bot,
  User as UserIcon,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  Play,
  Square
} from 'lucide-react'
import { toast } from 'sonner'
import { useAudioRecording } from '@/hooks/useAudioRecording'
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis'
import { voiceApi } from '@/services/voiceApi'
import { ConfirmationCard } from './ConfirmationCard'
import { VoiceResultCard } from './VoiceResultCard'
import { TranscriptView } from './TranscriptView'
import type { VoiceCapabilities, VoiceChatMessage, PendingActionSummary } from '@/types/voice'

interface VoiceAssistantPanelProps {
  isOpen: boolean
  onClose: () => void
}

export const VoiceAssistantPanel: React.FC<VoiceAssistantPanelProps> = ({
  isOpen,
  onClose,
}) => {
  const [language, setLanguage] = useState<'en-IN' | 'te-IN' | 'mixed'>('en-IN')
  const [capabilities, setCapabilities] = useState<VoiceCapabilities | null>(null)
  const [messages, setMessages] = useState<VoiceChatMessage[]>([])
  const [currentTranscript, setCurrentTranscript] = useState('')
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [isProcessingTurn, setIsProcessingTurn] = useState(false)
  const [actionProcessingId, setActionProcessingId] = useState<string | null>(null)

  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const {
    isRecording,
    recordingDuration,
    audioLevel,
    startRecording,
    stopRecording,
    cancelRecording,
    error: recordingError,
  } = useAudioRecording()

  const {
    isSpeaking,
    isMuted,
    hasTeluguVoice,
    speak,
    stop: stopSpeaking,
    toggleMute,
  } = useSpeechSynthesis()

  // Fetch capabilities on mount
  useEffect(() => {
    voiceApi
      .getCapabilities()
      .then((caps) => {
        setCapabilities(caps)
      })
      .catch((err) => {
        console.warn('Failed to load voice capabilities:', err)
      })
  }, [])

  // Initial welcome message
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          id: 'welcome-1',
          role: 'assistant',
          text:
            'Hello! I am your BB_EXL Voice Assistant. You can speak to me in English, Telugu (తెలుగు), or mixed language to query invoices, check customer balances, search products, or prepare invoices.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          language: 'en-IN',
        },
      ])
    }
  }, [messages.length])

  // Auto-scroll chat to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, isTranscribing, isProcessingTurn])

  // Handle recording error toasts
  useEffect(() => {
    if (recordingError) {
      toast.error(recordingError)
    }
  }, [recordingError])

  // Start recording
  const handleStartRecording = async () => {
    stopSpeaking()
    const ok = await startRecording()
    if (!ok) {
      toast.error('Could not activate microphone. Please check permissions.')
    }
  }

  // Stop recording and transcribe audio
  const handleStopRecording = async () => {
    const audioBlob = await stopRecording()
    if (!audioBlob) return

    setIsTranscribing(true)
    try {
      const res = await voiceApi.transcribeAudio(audioBlob, language === 'te-IN' ? 'te-IN' : 'en-IN')
      if (res.transcript && res.transcript.trim()) {
        setCurrentTranscript(res.transcript.trim())
        // Auto-submit recognized transcript for fast voice flow
        handleSubmitTranscript(res.transcript.trim())
      } else {
        toast.info('No speech was detected. Please try speaking again.')
      }
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Audio transcription failed.')
    } finally {
      setIsTranscribing(false)
    }
  }

  // Submit transcript to voice agent turn
  const handleSubmitTranscript = async (text: string) => {
    if (!text.trim()) return

    stopSpeaking()
    const userMsg: VoiceChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMessages((prev) => [...prev, userMsg])
    setCurrentTranscript('')
    setIsProcessingTurn(true)

    // Format conversation history for Groq
    const history = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.text,
    }))

    try {
      const turnRes = await voiceApi.submitTurn(
        text.trim(),
        language === 'te-IN' ? 'te-IN' : 'en-IN',
        history
      )

      const assistantMsg: VoiceChatMessage = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        text: turnRes.assistant_message,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        toolCalled: turnRes.tool_called,
        data: turnRes.data,
        pendingAction: turnRes.pending_action,
        language: turnRes.language,
      }

      setMessages((prev) => [...prev, assistantMsg])

      // Speak assistant response aloud
      if (!isMuted && turnRes.assistant_message) {
        speak(turnRes.assistant_message, turnRes.language)
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.detail || 'Voice assistant could not process request.'
      toast.error(errMsg)
      setMessages((prev) => [
        ...prev,
        {
          id: `asst-err-${Date.now()}`,
          role: 'assistant',
          text: `Error: ${errMsg}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } finally {
      setIsProcessingTurn(false)
    }
  }

  // Confirm pending action
  const handleConfirmAction = async (actionId: string) => {
    setActionProcessingId(actionId)
    try {
      const res = await voiceApi.confirmAction(actionId)
      toast.success(res.message || 'Action executed successfully!')

      // Update message state
      setMessages((prev) =>
        prev.map((m) => {
          if (m.pendingAction && m.pendingAction.action_id === actionId) {
            return {
              ...m,
              pendingAction: { ...m.pendingAction, status: 'CONFIRMED' },
            }
          }
          return m
        })
      )

      // Spoken notification
      if (!isMuted) {
        speak(res.message, language === 'te-IN' ? 'te-IN' : 'en-IN')
      }
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to confirm action.')
    } finally {
      setActionProcessingId(null)
    }
  }

  // Cancel pending action
  const handleCancelAction = async (actionId: string) => {
    setActionProcessingId(actionId)
    try {
      await voiceApi.cancelAction(actionId)
      toast.info('Pending action cancelled.')

      setMessages((prev) =>
        prev.map((m) => {
          if (m.pendingAction && m.pendingAction.action_id === actionId) {
            return {
              ...m,
              pendingAction: { ...m.pendingAction, status: 'CANCELLED' },
            }
          }
          return m
        })
      )
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to cancel action.')
    } finally {
      setActionProcessingId(null)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs animate-fade-in">
      <div className="w-full sm:w-[460px] md:w-[500px] h-full bg-white shadow-2xl flex flex-col border-l border-[#EEF0F4] animate-slide-left">
        {/* Panel Header */}
        <div className="h-[70px] px-5 border-b border-[#EEF0F4] flex items-center justify-between bg-white flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#2F66F6] to-[#6366F1] flex items-center justify-center text-white shadow-md shadow-[#2F66F6]/20">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[14px] font-bold text-[#0F172A]">AI Voice Agent</h3>
                {capabilities?.groq_configured ? (
                  <span className="flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-semibold border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {capabilities?.llm_provider === 'anthropic'
                      ? (capabilities?.chat_model?.includes('5-5') || capabilities?.chat_model?.includes('5.5'))
                        ? 'Claude Haiku 5.5'
                        : 'Claude Haiku'
                      : 'Groq Online'}
                  </span>
                ) : (
                  <span className="text-[10px] bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full font-semibold border border-amber-200">
                    Setup Required
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#64748B]">Bilingual Wholesale Assistant (Telugu/English)</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Audio Mute/Unmute */}
            <button
              type="button"
              onClick={toggleMute}
              title={isMuted ? 'Unmute voice playback' : 'Mute voice playback'}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isMuted
                  ? 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {/* Close Panel */}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Language Selector Pills */}
        <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-[#EEF0F4] flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#64748B]">Language Mode:</span>
          <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-[#E2E8F0] shadow-2xs">
            <button
              type="button"
              onClick={() => setLanguage('en-IN')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                language === 'en-IN'
                  ? 'bg-[#2F66F6] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('te-IN')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                language === 'te-IN'
                  ? 'bg-[#2F66F6] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              తెలుగు (Telugu)
            </button>
            <button
              type="button"
              onClick={() => setLanguage('mixed')}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
                language === 'mixed'
                  ? 'bg-[#2F66F6] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Mixed
            </button>
          </div>
        </div>

        {/* Telugu Synthesis Notice if system lacks voice */}
        {language === 'te-IN' && !hasTeluguVoice && (
          <div className="px-5 py-2 bg-amber-50/70 border-b border-amber-200 text-amber-800 text-[11px] flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
            <span>Telugu speech synthesis not detected on Windows. Responses will display as clear text.</span>
          </div>
        )}

        {/* Messages Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed shadow-xs ${
                  msg.role === 'user'
                    ? 'bg-[#2F66F6] text-white rounded-br-xs'
                    : 'bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] rounded-bl-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-1 text-[10px] opacity-75">
                  <span className="font-semibold">
                    {msg.role === 'user' ? 'You' : 'BB_EXL Assistant'}
                  </span>
                  <span>{msg.timestamp}</span>
                </div>
                <p className="whitespace-pre-wrap">{msg.text}</p>
                {msg.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => speak(msg.text, msg.language)}
                    title="Play response aloud"
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#2F66F6] hover:underline cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Listen</span>
                  </button>
                )}
              </div>

              {/* Structured ERP Result Card */}
              {msg.toolCalled && msg.data && (
                <div className="w-full max-w-[95%] mt-1">
                  <VoiceResultCard
                    toolCalled={msg.toolCalled}
                    data={msg.data}
                    onCloseParent={onClose}
                  />
                </div>
              )}

              {/* Pending Action Confirmation Card */}
              {msg.pendingAction && (
                <div className="w-full max-w-[95%] mt-1">
                  <ConfirmationCard
                    action={msg.pendingAction}
                    onConfirm={handleConfirmAction}
                    onCancel={handleCancelAction}
                    isProcessing={actionProcessingId === msg.pendingAction.action_id}
                  />
                </div>
              )}
            </div>
          ))}

          {/* Typing/Thinking indicator */}
          {isProcessingTurn && (
            <div className="flex items-center gap-2 text-[#64748B] text-[12px] bg-[#F8FAFC] p-2.5 rounded-xl border border-[#EEF0F4] w-fit">
              <div className="flex gap-1">
                <span className="w-1.5 h-1.5 bg-[#2F66F6] rounded-full animate-bounce" />
                <span className="w-1.5 h-1.5 bg-[#2F66F6] rounded-full animate-bounce [animation-delay:0.2s]" />
                <span className="w-1.5 h-1.5 bg-[#2F66F6] rounded-full animate-bounce [animation-delay:0.4s]" />
              </div>
              <span>
                Processing with {capabilities?.llm_provider === 'anthropic' ? 'Claude Haiku 5.5' : 'Groq LLM'} & querying ERP…
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Bottom Transcript View & Voice Controls */}
        <TranscriptView
          isRecording={isRecording}
          recordingDuration={recordingDuration}
          audioLevel={audioLevel}
          transcript={currentTranscript}
          isTranscribing={isTranscribing}
          isProcessingTurn={isProcessingTurn}
          language={language}
          onStartRecording={handleStartRecording}
          onStopRecording={handleStopRecording}
          onSubmitTranscript={handleSubmitTranscript}
          onClearTranscript={() => setCurrentTranscript('')}
        />
      </div>
    </div>
  )
}
