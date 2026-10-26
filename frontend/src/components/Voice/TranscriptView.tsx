import React, { useState, useEffect } from 'react'
import { Mic, Square, Send, RotateCcw, Edit3, Sparkles } from 'lucide-react'

interface TranscriptViewProps {
  isRecording: boolean
  recordingDuration: number
  audioLevel: number
  transcript: string
  isTranscribing: boolean
  isProcessingTurn: boolean
  language: string
  onStartRecording: () => void
  onStopRecording: () => void
  onSubmitTranscript: (text: string) => void
  onClearTranscript: () => void
}

export const TranscriptView: React.FC<TranscriptViewProps> = ({
  isRecording,
  recordingDuration,
  audioLevel,
  transcript,
  isTranscribing,
  isProcessingTurn,
  language,
  onStartRecording,
  onStopRecording,
  onSubmitTranscript,
  onClearTranscript,
}) => {
  const [editableText, setEditableText] = useState(transcript)

  useEffect(() => {
    setEditableText(transcript)
  }, [transcript])

  const handleSend = () => {
    if (editableText.trim() && !isProcessingTurn && !isTranscribing) {
      onSubmitTranscript(editableText.trim())
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend()
    }
  }

  const suggestions =
    language === 'te-IN'
      ? [
          'ఈ రోజు మొత్తం sales ఎంత?',
          'కస్టమర్ల వివరాలు చూపించు',
          'టాప్ సెల్లింగ్ ప్రొడక్ట్స్ ఏవి?',
          'INV-20261026-001 ఇన్వాయిస్ వివరాలు చూపించు',
        ]
      : [
          "Show today's sales report",
          'Find customer Sri Sai Traders',
          'Create invoice for ABC Traders with 10 sugar',
          'Show top selling products',
        ]

  return (
    <div className="border-t border-[#EEF0F4] bg-white p-3.5 space-y-2.5 flex-shrink-0">
      {/* Quick Suggested Queries */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        <Sparkles className="w-3.5 h-3.5 text-[#2F66F6] flex-shrink-0" />
        {suggestions.map((s, idx) => (
          <button
            key={idx}
            type="button"
            disabled={isRecording || isProcessingTurn}
            onClick={() => onSubmitTranscript(s)}
            className="text-[11px] whitespace-nowrap bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Recording Waveform / Status Bar */}
      {isRecording && (
        <div className="flex items-center justify-between p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 animate-pulse">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
            <span className="text-[12px] font-bold">
              {language === 'te-IN' ? 'వినబడుతోంది… మాట్లాడండి' : 'Listening… Speak now'}
            </span>
            <span className="text-[11px] font-mono font-semibold ml-1">
              ({recordingDuration}s / 60s)
            </span>
          </div>
          {/* Audio Visualizer Waves */}
          <div className="flex items-center gap-0.5 h-4">
            {[0.4, 0.8, 0.3, 1.0, 0.6, 0.9, 0.5].map((scale, i) => {
              const h = Math.max(3, Math.min(16, 16 * audioLevel * scale * 2))
              return (
                <div
                  key={i}
                  style={{ height: `${h}px` }}
                  className="w-1 bg-rose-500 rounded-full transition-all duration-75"
                />
              )
            })}
          </div>
        </div>
      )}

      {/* Transcribing Loader */}
      {isTranscribing && (
        <div className="flex items-center gap-2 p-2 bg-blue-50 border border-blue-200 text-[#2F66F6] rounded-xl text-[12px]">
          <div className="w-4 h-4 border-2 border-[#2F66F6] border-t-transparent rounded-full animate-spin" />
          <span className="font-semibold">Transcribing speech with Groq Whisper…</span>
        </div>
      )}

      {/* Input Bar & Controls */}
      <div className="flex items-center gap-2">
        {/* Mic Toggle Button */}
        <button
          type="button"
          onClick={isRecording ? onStopRecording : onStartRecording}
          disabled={isProcessingTurn || isTranscribing}
          title={isRecording ? 'Stop Recording' : 'Start Recording Voice'}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all flex-shrink-0 cursor-pointer shadow-md ${
            isRecording
              ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
              : 'bg-[#2F66F6] hover:bg-[#1D4ED8] text-white shadow-[#2F66F6]/20'
          } disabled:opacity-50`}
        >
          {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
        </button>

        {/* Editable Transcript Input */}
        <div className="flex-1 relative">
          <input
            type="text"
            value={editableText}
            onChange={(e) => setEditableText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isRecording || isProcessingTurn}
            placeholder={
              language === 'te-IN'
                ? 'వాయిస్ ద్వారా మాట్లాడండి లేదా ఇక్కడ టైప్ చేయండి…'
                : 'Speak with voice or type query here…'
            }
            className="w-full h-10 pl-3.5 pr-8 bg-[#F9FAFB] border border-[#E2E8F0] rounded-xl text-[13px] text-[#0F172A] placeholder-[#94A3B8] focus:bg-white focus:border-[#2F66F6] focus:outline-none transition-all"
          />
          {editableText && (
            <button
              type="button"
              onClick={onClearTranscript}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Send Button */}
        <button
          type="button"
          onClick={handleSend}
          disabled={!editableText.trim() || isRecording || isProcessingTurn || isTranscribing}
          className="w-10 h-10 rounded-xl bg-[#0F172A] hover:bg-black text-white flex items-center justify-center transition-all disabled:opacity-40 cursor-pointer flex-shrink-0"
        >
          {isProcessingTurn ? (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  )
}
