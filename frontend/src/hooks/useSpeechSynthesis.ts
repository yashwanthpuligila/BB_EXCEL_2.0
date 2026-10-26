import { useState, useEffect, useRef, useCallback } from 'react'

export interface UseSpeechSynthesisReturn {
  isSpeaking: boolean
  isMuted: boolean
  hasTeluguVoice: boolean
  availableVoices: SpeechSynthesisVoice[]
  speak: (text: string, language?: string) => boolean
  stop: () => void
  toggleMute: () => void
  setMuted: (muted: boolean) => void
}

export function useSpeechSynthesis(): UseSpeechSynthesisReturn {
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isMuted, setIsMuted] = useState(() => {
    try {
      return localStorage.getItem('bb_exl_voice_muted') === 'true'
    } catch {
      return false
    }
  })
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [hasTeluguVoice, setHasTeluguVoice] = useState(false)
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null)

  const updateVoices = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return
    }
    const voiceList = window.speechSynthesis.getVoices()
    setVoices(voiceList)

    const teVoice = voiceList.some(
      (v) => v.lang.toLowerCase().startsWith('te') || v.name.toLowerCase().includes('telugu')
    )
    setHasTeluguVoice(teVoice)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return
    }

    updateVoices()
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = updateVoices
    }

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [updateVoices])

  const stop = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      activeUtteranceRef.current = null
    }
  }, [])

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev
      try {
        localStorage.setItem('bb_exl_voice_muted', String(next))
      } catch {}
      if (next) {
        stop()
      }
      return next
    })
  }, [stop])

  const setMutedExplicit = useCallback((muted: boolean) => {
    setIsMuted(muted)
    try {
      localStorage.setItem('bb_exl_voice_muted', String(muted))
    } catch {}
    if (muted) {
      stop()
    }
  }, [stop])

  const speak = useCallback(
    (text: string, language: string = 'en-IN'): boolean => {
      if (isMuted) return false
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false
      if (!text || !text.trim()) return false

      stop()

      const isTelugu = language.startsWith('te') || /[\u0C00-\u0C7F]/.test(text)

      // Find appropriate voice
      let chosenVoice: SpeechSynthesisVoice | undefined

      if (isTelugu) {
        chosenVoice = voices.find(
          (v) => v.lang.toLowerCase().startsWith('te') || v.name.toLowerCase().includes('telugu')
        )
        // If Telugu voice is not installed on this Windows PC, do NOT speak Telugu text with English voice!
        // It sounds distorted and gibberish. Better to display cleanly in text.
        if (!chosenVoice) {
          console.info('[Voice Synthesis] Telugu TTS voice not installed on system. Displaying text response.')
          return false
        }
      } else {
        // Look for Indian English voice first, then generic English
        chosenVoice = voices.find(
          (v) => v.lang.toLowerCase() === 'en-in' || v.name.toLowerCase().includes('india')
        ) || voices.find(
          (v) => v.lang.toLowerCase().startsWith('en')
        )
      }

      try {
        const utterance = new SpeechSynthesisUtterance(text)
        if (chosenVoice) {
          utterance.voice = chosenVoice
          utterance.lang = chosenVoice.lang
        } else {
          utterance.lang = isTelugu ? 'te-IN' : 'en-IN'
        }

        utterance.rate = 1.0
        utterance.pitch = 1.0

        utterance.onstart = () => setIsSpeaking(true)
        utterance.onend = () => {
          setIsSpeaking(false)
          activeUtteranceRef.current = null
        }
        utterance.onerror = () => {
          setIsSpeaking(false)
          activeUtteranceRef.current = null
        }

        activeUtteranceRef.current = utterance
        window.speechSynthesis.speak(utterance)
        return true
      } catch (err) {
        console.error('[Voice Synthesis] Speak error:', err)
        setIsSpeaking(false)
        return false
      }
    },
    [isMuted, voices, stop]
  )

  return {
    isSpeaking,
    isMuted,
    hasTeluguVoice,
    availableVoices: voices,
    speak,
    stop,
    toggleMute,
    setMuted: setMutedExplicit,
  }
}
