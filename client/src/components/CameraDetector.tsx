import React, { useEffect, useRef, useState, useCallback } from 'react'
import {
  Camera,
  CameraOff,
  SwitchCamera,
  Play,
  Pause,
  Layers,
  RotateCw,
} from 'lucide-react'
import type { DetectionBox } from '../workers/detector.worker'

interface CameraDetectorProps {
  onEngineChange?: (engine: 'webgpu' | 'wasm') => void
  onFpsChange?: (fps: number) => void
  onLatencyChange?: (ms: number) => void
  onDetectionsChange?: (boxes: DetectionBox[]) => void
}

export const CameraDetector: React.FC<CameraDetectorProps> = ({
  onEngineChange,
  onFpsChange,
  onLatencyChange,
  onDetectionsChange,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const workerRef = useRef<Worker | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const isStarting = useRef<boolean>(false)
  const hasMounted = useRef<boolean>(false)
  const isProcessingRef = useRef<boolean>(false)
  const animFrameIdRef = useRef<number | null>(null)

  // Diagnostics & metrics
  const [engine, setEngine] = useState<'webgpu' | 'wasm'>('wasm')
  const [workerReady, setWorkerReady] = useState<boolean>(false)
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'denied' | 'simulated'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [showOverlay, setShowOverlay] = useState<boolean>(true)
  const [detectionCount, setDetectionCount] = useState<number>(0)

  // Keep callback and control refs stable for worker and RAF loop
  const onEngineChangeRef = useRef(onEngineChange)
  const onFpsChangeRef = useRef(onFpsChange)
  const onLatencyChangeRef = useRef(onLatencyChange)
  const onDetectionsChangeRef = useRef(onDetectionsChange)
  const isPausedRef = useRef<boolean>(false)
  const showOverlayRef = useRef<boolean>(true)

  useEffect(() => {
    onEngineChangeRef.current = onEngineChange
    onFpsChangeRef.current = onFpsChange
    onLatencyChangeRef.current = onLatencyChange
    onDetectionsChangeRef.current = onDetectionsChange
    isPausedRef.current = isPaused
    showOverlayRef.current = showOverlay
  }, [onEngineChange, onFpsChange, onLatencyChange, onDetectionsChange, isPaused, showOverlay])

  // Stable telemetry refs for the render loop
  const fpsRef = useRef<number>(60)
  const latencyRef = useRef<number>(0)
  const engineRef = useRef<'webgpu' | 'wasm'>('wasm')

  // Hold current detected boxes for overlay renderer
  const detectionsRef = useRef<DetectionBox[]>([])
  const frameCountRef = useRef<number>(0)
  const lastFpsTimeRef = useRef<number>(0)

  // 1. Initialize detector Web Worker once on mount
  useEffect(() => {
    const worker = new Worker(
      new URL('../workers/detector.worker.ts', import.meta.url),
      { type: 'module' }
    )

    worker.onmessage = (event: MessageEvent) => {
      const { type, payload } = event.data || {}

      if (type === 'READY') {
        setWorkerReady(true)
        if (payload?.engine) {
          setEngine(payload.engine)
          engineRef.current = payload.engine
          onEngineChangeRef.current?.(payload.engine)
        }
      } else if (type === 'DETECTIONS') {
        isProcessingRef.current = false
        const boxes = payload?.boxes || []
        detectionsRef.current = boxes
        setDetectionCount(boxes.length)
        onDetectionsChangeRef.current?.(boxes)

        if (typeof payload?.latencyMs === 'number') {
          latencyRef.current = payload.latencyMs
          onLatencyChangeRef.current?.(payload.latencyMs)
        }
        if (payload?.engine && payload.engine !== engineRef.current) {
          setEngine(payload.engine)
          engineRef.current = payload.engine
          onEngineChangeRef.current?.(payload.engine)
        }
      } else if (type === 'ERROR') {
        // Critical: Do NOT stop camera stream or unmount video on worker error
        isProcessingRef.current = false
        console.warn('[CameraDetector] Worker inference error:', payload?.error)
      }
    }

    worker.onerror = (err) => {
      // Critical: Keep camera stream alive independently of worker inference status
      isProcessingRef.current = false
      console.warn('[CameraDetector] Worker runtime error:', err)
    }

    workerRef.current = worker

    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, []) // Empty dependency array ensures worker stays active without recreation

  // 2. Hardware camera stream management with concurrent acquisition guard
  const startCamera = useCallback(async (facing?: 'environment' | 'user') => {
    // 1. Guard getUserMedia so it only attempts once and prevents overlapping calls
    if (isStarting.current) {
      console.log('[CameraDetector] getUserMedia already in progress, skipping duplicate call.')
      return
    }

    // If an active stream already exists, keep it alive
    if (streamRef.current && streamRef.current.active && videoRef.current?.srcObject) {
      setCameraState('active')
      return
    }

    isStarting.current = true
    setCameraState('starting')
    setErrorMessage(null)

    // 4. Ensure any existing media tracks are cleanly stopped before requesting a new stream
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((track) => track.stop())
      } catch (stopErr) {
        console.warn('[CameraDetector] Error stopping previous tracks:', stopErr)
      }
      streamRef.current = null
      // Allow Windows Media Foundation to release hardware lock
      await new Promise((r) => setTimeout(r, 150))
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('MediaDevices camera API is not supported in this browser context.')
      }

      // 3. Relax video constraints to standard fallback values rather than strict dimensions or facingMode
      const constraints: MediaStreamConstraints = {
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          ...(facing ? { facingMode: { ideal: facing } } : {}),
        },
        audio: false,
      }

      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints)
      } catch (firstErr) {
        const isConstraintOrFacingError =
          firstErr instanceof Error &&
          (firstErr.name === 'OverconstrainedError' ||
            firstErr.name === 'ConstraintNotSatisfiedError' ||
            firstErr.name === 'NotReadableError')

        if (isConstraintOrFacingError && facing) {
          console.warn('[CameraDetector] FacingMode constraint failed on device, retrying with standard video constraints')
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          })
        } else {
          throw firstErr
        }
      }

      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        try {
          await videoRef.current.play()
        } catch (playErr) {
          console.warn('[CameraDetector] Video play warning:', playErr)
        }
      }

      setCameraState('active')
      setIsPaused(false)
    } catch (err) {
      // 2. In catch handler, do NOT trigger an immediate retry or state loop
      console.warn('[CameraDetector] getUserMedia failed:', err)
      const errName = err instanceof Error ? err.name : 'Unknown'
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraState('denied')
        setErrorMessage('Camera access was denied by browser. Please enable camera access in browser site settings.')
      } else {
        setCameraState('simulated')
        setErrorMessage('Webcam unavailable or in use by another application. Simulated civic test bench active.')
      }
    } finally {
      isStarting.current = false
    }
  }, [])

  // 1. Guard getUserMedia so it only attempts to start once on mount
  useEffect(() => {
    if (hasMounted.current || isStarting.current) return
    hasMounted.current = true

    void startCamera()

    return () => {
      // 4. Ensure existing media tracks are cleanly stopped on unmount
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [startCamera])

  // 3. Render loop: requestAnimationFrame frame sampler & overlay drawing
  useEffect(() => {
    if (!offscreenCanvasRef.current) {
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 640
      offscreenCanvasRef.current = canvas
    }

    const offscreenCanvas = offscreenCanvasRef.current
    const offCtx = offscreenCanvas?.getContext('2d', { willReadFrequently: true })

    lastFpsTimeRef.current = performance.now()

    const renderLoop = (now: number) => {
      // Calculate real-time FPS
      frameCountRef.current += 1
      const delta = now - lastFpsTimeRef.current
      if (delta >= 500) {
        const computedFps = Math.round((frameCountRef.current * 1000) / delta)
        fpsRef.current = computedFps
        onFpsChangeRef.current?.(computedFps)
        frameCountRef.current = 0
        lastFpsTimeRef.current = now
      }

      const video = videoRef.current
      const overlayCanvas = overlayCanvasRef.current

      // Sample and dispatch frame to worker without blocking UI
      if (
        !isPausedRef.current &&
        !isProcessingRef.current &&
        workerRef.current &&
        offCtx &&
        offscreenCanvas
      ) {
        if (video && video.readyState >= 2 && video.videoWidth > 0) {
          isProcessingRef.current = true

          // Draw current video frame to 640x640 offscreen canvas
          offCtx.drawImage(video, 0, 0, 640, 640)

          if (typeof createImageBitmap === 'function') {
            createImageBitmap(offscreenCanvas)
              .then((bitmap) => {
                workerRef.current?.postMessage(
                  {
                    type: 'PROCESS_FRAME',
                    payload: { imageBitmap: bitmap, timestamp: now },
                  },
                  [bitmap] // Zero-copy transfer
                )
              })
              .catch(() => {
                isProcessingRef.current = false
              })
          } else {
            const imgData = offCtx.getImageData(0, 0, 640, 640)
            workerRef.current.postMessage({
              type: 'PROCESS_FRAME',
              payload: { imageData: imgData, timestamp: now },
            })
          }
        }
      }

      // Draw overlay canvas
      if (overlayCanvas) {
        const rect = overlayCanvas.getBoundingClientRect()
        if (overlayCanvas.width !== rect.width || overlayCanvas.height !== rect.height) {
          overlayCanvas.width = rect.width
          overlayCanvas.height = rect.height
        }

        const ctx = overlayCanvas.getContext('2d')
        if (ctx) {
          ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height)

          if (showOverlayRef.current) {
            const canvasW = overlayCanvas.width
            const canvasH = overlayCanvas.height

            // Draw Real-time Bounding Boxes
            const boxes = detectionsRef.current
            for (const box of boxes) {
              const [nxCenter, nyCenter, nWidth, nHeight] = box.box
              const boxW = nWidth * canvasW
              const boxH = nHeight * canvasH
              const boxX = nxCenter * canvasW - boxW / 2
              const boxY = nyCenter * canvasH - boxH / 2

              const confidencePct = Math.round(box.confidence * 100)
              const sev = box.severityGrade || (box.confidence >= 0.75 ? 'Severe' : box.confidence >= 0.5 ? 'Moderate' : 'Minor')
              const isSevere = sev === 'Severe'
              const isMod = sev === 'Moderate'
              
              // Severity styling with Google Palette
              const strokeColor = isSevere ? '#D93025' : isMod ? '#D97706' : '#1E8E3E'
              const fillColor = isSevere ? 'rgba(217, 48, 37, 0.12)' : isMod ? 'rgba(217, 119, 6, 0.10)' : 'rgba(30, 142, 62, 0.10)'
              const badgeBg = isSevere ? '#D93025' : isMod ? '#D97706' : '#1E8E3E'

              // Fill bounding box interior
              ctx.fillStyle = fillColor
              ctx.fillRect(boxX, boxY, boxW, boxH)

              // Thin crisp 1.5px boundary
              ctx.strokeStyle = strokeColor
              ctx.lineWidth = 1.5
              ctx.strokeRect(boxX, boxY, boxW, boxH)

              // Technical corner brackets (sharp L-brackets at all 4 corners)
              const bracketLen = Math.min(14, boxW / 4, boxH / 4)
              ctx.lineWidth = 2.5
              ctx.strokeStyle = '#f4f4f5'

              // Top-left
              ctx.beginPath()
              ctx.moveTo(boxX, boxY + bracketLen)
              ctx.lineTo(boxX, boxY)
              ctx.lineTo(boxX + bracketLen, boxY)
              ctx.stroke()

              // Top-right
              ctx.beginPath()
              ctx.moveTo(boxX + boxW - bracketLen, boxY)
              ctx.lineTo(boxX + boxW, boxY)
              ctx.lineTo(boxX + boxW, boxY + bracketLen)
              ctx.stroke()

              // Bottom-left
              ctx.beginPath()
              ctx.moveTo(boxX, boxY + boxH - bracketLen)
              ctx.lineTo(boxX, boxY + boxH)
              ctx.lineTo(boxX + bracketLen, boxY + boxH)
              ctx.stroke()

              // Bottom-right
              ctx.beginPath()
              ctx.moveTo(boxX + boxW - bracketLen, boxY + boxH)
              ctx.lineTo(boxX + boxW, boxY + boxH)
              ctx.lineTo(boxX + boxW, boxY + boxH - bracketLen)
              ctx.stroke()

              // Center crosshair
              const cX = boxX + boxW / 2
              const cY = boxY + boxH / 2
              const crossLen = 4
              ctx.lineWidth = 1
              ctx.strokeStyle = strokeColor
              ctx.beginPath()
              ctx.moveTo(cX - crossLen, cY)
              ctx.lineTo(cX + crossLen, cY)
              ctx.moveTo(cX, cY - crossLen)
              ctx.lineTo(cX, cY + crossLen)
              ctx.stroke()

              // Label & Confidence badge with Severity
              const labelText = `${box.label || 'POTHOLE'} ${confidencePct}% [${sev.toUpperCase()}]`
              ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace'
              const textMetrics = ctx.measureText(labelText)
              const tagWidth = textMetrics.width + 12
              const tagHeight = 18
              const tagY = Math.max(0, boxY - tagHeight - 2)

              ctx.fillStyle = badgeBg
              ctx.fillRect(boxX, tagY, tagWidth, tagHeight)

              ctx.strokeStyle = strokeColor
              ctx.lineWidth = 1
              ctx.strokeRect(boxX, tagY, tagWidth, tagHeight)

              ctx.fillStyle = '#f4f4f5'
              ctx.fillText(labelText, boxX + 6, tagY + 12)
            }
          }
        }
      }

      animFrameIdRef.current = requestAnimationFrame(renderLoop)
    }

    animFrameIdRef.current = requestAnimationFrame(renderLoop)

    return () => {
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current)
      }
    }
  }, []) // Stable RAF loop without unneeded restarts

  const togglePause = () => {
    if (videoRef.current && cameraState === 'active') {
      if (isPaused) {
        void videoRef.current.play()
        setIsPaused(false)
      } else {
        videoRef.current.pause()
        setIsPaused(true)
      }
    } else {
      setIsPaused((prev) => !prev)
    }
  }

  const toggleFacing = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment'
    setFacingMode(nextMode)
    void startCamera(nextMode)
  }

  return (
    <div className="relative flex-1 w-full h-full flex flex-col justify-between overflow-hidden bg-[#F8F9FA] select-none">
      {/* Video & Canvas Viewport Layer */}
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-slate-900">
        {/* HTML5 Live Video Stream Element - Always mounted and visible */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="absolute inset-0 w-full h-full object-cover z-0"
        />

        {/* Absolute Canvas Overlay for Real-time Bounding Boxes and Telemetry */}
        <canvas
          ref={overlayCanvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
        />

        {/* Simulated Road Defect Backdrop - Only shown when camera is explicitly simulated or denied */}
        {(cameraState === 'simulated' || cameraState === 'denied') && (
          <div className="absolute inset-0 w-full h-full overflow-hidden bg-slate-800/90 flex items-center justify-center z-10 border border-slate-700">
            {/* Minimal Technical Road Markings */}
            <div className="absolute inset-0 opacity-20 pointer-events-none">
              <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
                <line x1="25%" y1="100%" x2="48%" y2="40%" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="6 6" />
                <line x1="75%" y1="100%" x2="52%" y2="40%" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="6 6" />
                <line x1="50%" y1="100%" x2="50%" y2="40%" stroke="#f8fafc" strokeWidth="2" strokeDasharray="12 8" />
              </svg>
            </div>

            {/* Synthetic Pothole Target Graphic */}
            <div className="absolute top-[52%] left-[34%] w-[32%] h-[20%] rounded-2xl bg-slate-900/90 border border-dashed border-[#D93025] flex items-center justify-center shadow-md">
              <span className="text-[11px] font-mono font-bold text-red-400 uppercase tracking-wide">
                Simulated Defect Target
              </span>
            </div>

            {cameraState === 'denied' && (
              <div className="z-30 max-w-xs mx-4 flex flex-col items-center text-center gap-3 p-6 rounded-2xl bg-white border border-slate-200 shadow-xl">
                <CameraOff className="w-8 h-8 text-[#D93025]" />
                <p className="text-xs text-slate-700 font-sans">
                  {errorMessage || 'Camera access denied by browser.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void startCamera(facingMode)
                  }}
                  className="px-5 py-2 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white text-xs font-semibold transition active:scale-95 cursor-pointer shadow-sm"
                >
                  Retry Camera
                </button>
              </div>
            )}
          </div>
        )}

        {/* Small non-blocking camera starting indicator */}
        {cameraState === 'starting' && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-200 shadow-sm pointer-events-none text-[11px] font-medium text-slate-700 whitespace-nowrap">
            <div className="w-3 h-3 rounded-full border-2 border-[#1A73E8] border-t-transparent animate-spin" />
            <span>Acquiring sensor feed...</span>
          </div>
        )}

        {/* Compact MD3 Status Ribbon (Top-Right) */}
        <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
          {detectionCount > 0 && (
            <span className="px-3 py-1 rounded-full bg-[#FCE8E6] border border-red-200 text-[#D93025] text-[11px] font-bold shadow-xs">
              {detectionCount} {detectionCount === 1 ? 'HAZARD' : 'HAZARDS'}
            </span>
          )}

          {isPaused && (
            <span className="px-3 py-1 rounded-full bg-[#FEF3C7] border border-amber-200 text-[#D97706] text-[11px] font-bold shadow-xs">
              FRAME FROZEN
            </span>
          )}

          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/95 backdrop-blur-md border border-slate-200 text-[11px] font-mono text-slate-700 shadow-xs">
            <span className="text-slate-400">ENG:</span>
            <span className="font-bold text-slate-900">{engine.toUpperCase()}</span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-400">LAT:</span>
            <span className="font-bold text-slate-900">{latencyRef.current}ms</span>
            {!workerReady && <RotateCw className="w-2.5 h-2.5 animate-spin text-slate-400 ml-0.5" />}
          </div>
        </div>
      </div>

      {/* Tactile Control Dock at Bottom (Google MD3) */}
      <div className="w-full bg-white border-t border-slate-200 px-4 py-2.5 z-30 pb-safe shadow-xs">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          {/* Toggle Overlay */}
          <button
            type="button"
            onClick={() => setShowOverlay((prev) => !prev)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors active:scale-95 cursor-pointer ${
              showOverlay
                ? 'bg-[#E8F0FE] border-blue-200 text-[#1A73E8]'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
            title="Toggle AI Canvas Overlays"
          >
            <Layers className="w-4 h-4" />
            <span className="hidden xs:inline">Overlay</span>
          </button>

          {/* Primary Action Button (Freeze / Resume stream) */}
          {cameraState === 'active' ? (
            <button
              type="button"
              onClick={togglePause}
              className={`flex items-center gap-2 px-5 py-2 rounded-xl border text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                isPaused
                  ? 'bg-[#E6F4EA] border-emerald-200 text-[#1E8E3E] hover:bg-emerald-100'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-900'
              }`}
              title={isPaused ? 'Resume Optical Stream' : 'Freeze Inspection Frame'}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              <span>{isPaused ? 'RESUME STREAM' : 'FREEZE FRAME'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="flex items-center gap-2 px-6 py-2 rounded-xl bg-[#1A73E8] hover:bg-[#1557B0] text-white text-xs font-semibold shadow-xs active:scale-95 cursor-pointer"
              title="Activate Camera Stream"
            >
              <Camera className="w-4 h-4" />
              <span>START CAMERA</span>
            </button>
          )}

          {/* Flip Front/Back Camera */}
          <button
            type="button"
            onClick={toggleFacing}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium transition-colors active:scale-95 cursor-pointer"
            title={`Flip Camera (${facingMode === 'environment' ? 'Environment / Rear' : 'Front / User'})`}
          >
            <SwitchCamera className="w-4 h-4" />
            <span className="hidden xs:inline">Flip</span>
          </button>
        </div>
      </div>
    </div>
  )
}
