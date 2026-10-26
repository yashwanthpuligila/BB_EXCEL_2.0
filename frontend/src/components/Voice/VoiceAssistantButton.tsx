import React, { useState } from 'react'
import { Mic, Sparkles } from 'lucide-react'
import { VoiceAssistantPanel } from './VoiceAssistantPanel'

interface VoiceAssistantButtonProps {
  className?: string
}

export const VoiceAssistantButton: React.FC<VoiceAssistantButtonProps> = ({ className = '' }) => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      {/* Floating Action Button */}
      <div className={`fixed bottom-6 right-6 z-40 ${className}`}>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          title="Open AI Voice Assistant (English / తెలుగు)"
          className="group relative flex items-center gap-2.5 h-[50px] px-4 bg-gradient-to-r from-[#2F66F6] to-[#6366F1] hover:from-[#2557D6] hover:to-[#4F46E5] text-white rounded-full shadow-[0_8px_30px_rgb(47,102,246,0.35)] hover:shadow-[0_12px_35px_rgb(47,102,246,0.45)] transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer border border-white/20"
        >
          {/* Animated glow ring */}
          <span className="absolute -inset-1 rounded-full bg-gradient-to-r from-[#2F66F6] to-[#6366F1] opacity-40 blur-sm group-hover:opacity-75 transition duration-500 animate-pulse" />

          <div className="relative flex items-center justify-center w-7 h-7 rounded-full bg-white/20">
            <Mic className="w-4 h-4 text-white" />
          </div>

          <span className="relative text-[13px] font-bold tracking-wide pr-1">
            Voice AI
          </span>

          <Sparkles className="relative w-3.5 h-3.5 text-amber-300" />
        </button>
      </div>

      {/* Voice Assistant Slide-Over Drawer */}
      <VoiceAssistantPanel isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  )
}
