import { useState, useRef, useCallback, useEffect } from 'react'

export interface UseAudioRecordingReturn {
  isRecording: boolean
  recordingDuration: number
  audioLevel: number
  audioBlob: Blob | null
  error: string | null
  startRecording: () => Promise<boolean>
  stopRecording: () => Promise<Blob | null>
  cancelRecording: () => void
  resetRecording: () => void
}

export function useAudioRecording(): UseAudioRecordingReturn {
  const [isRecording, setIsRecording] = useState(false)
  const [recordingDuration, setRecordingDuration] = useState(0)
  const [audioLevel, setAudioLevel] = useState(0)
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const [error, setError] = useState<string | null>(null)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioStreamRef = useRef<MediaStream | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const timerRef = useRef<any>(null)
  const animFrameRef = useRef<number | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)

  const cleanupStreams = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current)
      animFrameRef.current = null
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((track) => track.stop())
      audioStreamRef.current = null
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try {
        audioContextRef.current.close()
      } catch (e) {
        // ignore
      }
      audioContextRef.current = null
    }
    setAudioLevel(0)
  }, [])

  useEffect(() => {
    return () => {
      cleanupStreams()
    }
  }, [cleanupStreams])

  const getBestMimeType = (): string => {
    const types = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/wav',
    ]
    for (const t of types) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) {
        return t
      }
    }
    return ''
  }

  const startRecording = useCallback(async (): Promise<boolean> => {
    setError(null)
    setAudioBlob(null)
    audioChunksRef.current = []

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Audio recording is not supported in this browser or environment.')
      return false
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      audioStreamRef.current = stream

      // Set up AudioContext for volume visualization
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        const audioCtx = new AudioCtx()
        audioContextRef.current = audioCtx
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 64
        analyserRef.current = analyser

        const source = audioCtx.createMediaStreamSource(stream)
        source.connect(analyser)

        const dataArray = new Uint8Array(analyser.frequencyBinCount)
        const updateLevel = () => {
          if (!analyserRef.current) return
          analyserRef.current.getByteFrequencyData(dataArray)
          let sum = 0
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i]
          }
          const avg = sum / dataArray.length
          setAudioLevel(Math.min(1, avg / 128))
          animFrameRef.current = requestAnimationFrame(updateLevel)
        }
        updateLevel()
      } catch (e) {
        // Visualization is non-critical fallback
      }

      const mimeType = getBestMimeType()
      const options = mimeType ? { mimeType } : undefined
      const recorder = new MediaRecorder(stream, options)
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      recorder.start(250) // collect slices every 250ms
      setIsRecording(true)
      setRecordingDuration(0)

      timerRef.current = setInterval(() => {
        setRecordingDuration((prev) => {
          // Auto-stop at 60 seconds max
          if (prev >= 60) {
            stopRecording()
            return prev
          }
          return prev + 1
        })
      }, 1000)

      return true
    } catch (err: any) {
      cleanupStreams()
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError('Microphone access was denied. Please allow microphone permissions in your browser or Windows Settings.')
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setError('No microphone found on this device. Please connect a microphone.')
      } else {
        setError(`Failed to access microphone: ${err.message || err.name}`)
      }
      setIsRecording(false)
      return false
    }
  }, [cleanupStreams])

  const stopRecording = useCallback((): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current
      if (!recorder || recorder.state === 'inactive') {
        cleanupStreams()
        setIsRecording(false)
        resolve(null)
        return
      }

      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm'
        const finalBlob = new Blob(audioChunksRef.current, { type: mime })
        setAudioBlob(finalBlob)
        cleanupStreams()
        setIsRecording(false)
        resolve(finalBlob)
      }

      try {
        recorder.stop()
      } catch (e) {
        cleanupStreams()
        setIsRecording(false)
        resolve(null)
      }
    })
  }, [cleanupStreams])

  const cancelRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop()
      } catch (e) {}
    }
    cleanupStreams()
    setIsRecording(false)
    setRecordingDuration(0)
    setAudioBlob(null)
    audioChunksRef.current = []
  }, [cleanupStreams])

  const resetRecording = useCallback(() => {
    setAudioBlob(null)
    setRecordingDuration(0)
    setError(null)
  }, [])

  return {
    isRecording,
    recordingDuration,
    audioLevel,
    audioBlob,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
    resetRecording,
  }
}
