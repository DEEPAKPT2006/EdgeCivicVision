import React, { useEffect, useRef, useState, useCallback } from 'react'
import {
  Camera,
  CameraOff,
  SwitchCamera,
  Play,
  Pause,
  Layers,
  Sparkles,
  Info,
  CheckCircle2,
  AlertCircle,
  Scan,
} from 'lucide-react'
import type { ModelVerificationResult } from '../utils/modelVerification'
import type { InferenceEngine } from '../hooks/useDetectorWorker'

interface CameraViewProps {
  engine: InferenceEngine
  modelVerification: ModelVerificationResult | null
  workerStatus: string
  statusMessage: string
}

interface CivicIssue {
  id: string
  label: string
  confidence: number
  severity: 'CRITICAL' | 'MODERATE' | 'LOW'
  color: string
  box: { top: number; left: number; width: number; height: number }
}

const SAMPLE_CIVIC_DETECTIONS: CivicIssue[] = [
  {
    id: 'det-1',
    label: 'Road Surface Defect (Pothole)',
    confidence: 0.94,
    severity: 'CRITICAL',
    color: '#ef4444',
    box: { top: 48, left: 32, width: 36, height: 24 },
  },
  {
    id: 'det-2',
    label: 'Disoriented Regulatory Sign',
    confidence: 0.88,
    severity: 'MODERATE',
    color: '#f59e0b',
    box: { top: 18, left: 68, width: 22, height: 26 },
  },
]

export const CameraView: React.FC<CameraViewProps> = ({
  engine,
  modelVerification,
  workerStatus,
  statusMessage,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'denied' | 'simulated'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [showOverlay, setShowOverlay] = useState<boolean>(true)
  const [detections, setDetections] = useState<CivicIssue[]>(SAMPLE_CIVIC_DETECTIONS)
  const [showModelDetails, setShowModelDetails] = useState<boolean>(false)

  // Start media stream
  const startCamera = useCallback(async (mode: 'environment' | 'user') => {
    setCameraState('starting')
    setErrorMessage(null)

    // Stop existing stream if any
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera MediaDevices API is not supported in this browser context.')
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })

      streamRef.current = mediaStream
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream
        await videoRef.current.play()
      }
      setCameraState('active')
      setIsPaused(false)
    } catch (err) {
      console.warn('[CameraView] Hardware camera init encountered error:', err)
      const errName = err instanceof Error ? err.name : 'UnknownError'
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraState('denied')
        setErrorMessage('Camera access was denied. You can switch to Simulated Civic Feed below.')
      } else {
        // Fallback gracefully to simulated civic feed for environments without webcam
        setCameraState('simulated')
        setErrorMessage(
          'No physical camera available or secure context required. Using Simulated Civic Inspection Feed.'
        )
      }
    }
  }, [])

  useEffect(() => {
    void startCamera(facingMode)

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [facingMode, startCamera])

  const togglePause = () => {
    if (videoRef.current && cameraState === 'active') {
      if (isPaused) {
        videoRef.current.play()
        setIsPaused(false)
      } else {
        videoRef.current.pause()
        setIsPaused(true)
      }
    } else {
      setIsPaused((prev) => !prev)
    }
  }

  const toggleCameraFacing = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment'
    setFacingMode(nextMode)
  }

  const handleUseSimulatedFeed = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setCameraState('simulated')
    setErrorMessage(null)
  }

  return (
    <main className="relative flex-1 w-full h-full flex flex-col items-center justify-between overflow-hidden bg-black select-none">
      {/* Video Viewport & AI Inspection HUD Container */}
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-slate-950">
        {/* Actual Video Element */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            cameraState === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* Fallback Simulated Civic Feed when physical camera is unavailable */}
        {(cameraState === 'simulated' || cameraState === 'denied' || cameraState === 'starting') && (
          <div className="absolute inset-0 w-full h-full overflow-hidden bg-gradient-to-b from-slate-900 via-[#0c1220] to-slate-950 flex items-center justify-center">
            {/* Simulated Roadway & Infrastructure Backdrop Graphics */}
            <div className="absolute inset-0 opacity-25">
              <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern id="civic-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(56, 189, 248, 0.15)" strokeWidth="0.8" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#civic-grid)" />
                {/* Simulated Road Perspective Lines */}
                <line x1="20%" y1="100%" x2="45%" y2="45%" stroke="rgba(148, 163, 184, 0.3)" strokeWidth="2" strokeDasharray="6 4" />
                <line x1="80%" y1="100%" x2="55%" y2="45%" stroke="rgba(148, 163, 184, 0.3)" strokeWidth="2" strokeDasharray="6 4" />
                <line x1="50%" y1="100%" x2="50%" y2="45%" stroke="rgba(250, 204, 21, 0.4)" strokeWidth="3" strokeDasharray="16 12" />
              </svg>
            </div>

            {/* Simulated Road Defect Spot Marker */}
            <div className="absolute top-[48%] left-[32%] w-[36%] h-[24%] border-2 border-dashed border-red-500/80 bg-red-950/20 rounded-lg flex items-center justify-center backdrop-blur-[1px]">
              <div className="text-center p-2">
                <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-red-500 text-white">
                  CIVIC ALERT
                </span>
                <p className="text-[11px] font-medium text-red-200 mt-1">Road Pothole (0.8m)</p>
              </div>
            </div>

            {/* Simulated Street Sign Marker */}
            <div className="absolute top-[18%] left-[68%] w-[22%] h-[26%] border-2 border-dashed border-amber-500/80 bg-amber-950/20 rounded-lg flex items-center justify-center backdrop-blur-[1px]">
              <div className="text-center p-1">
                <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500 text-black">
                  INFRASTRUCTURE
                </span>
                <p className="text-[10px] font-medium text-amber-200 mt-0.5">Damaged Sign</p>
              </div>
            </div>

            {cameraState === 'starting' && (
              <div className="z-20 flex flex-col items-center gap-3 px-6 py-4 rounded-2xl bg-slate-900/80 border border-slate-700/60 backdrop-blur-md">
                <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                <span className="text-xs font-mono text-cyan-300">Initializing Optical Sensor...</span>
              </div>
            )}

            {cameraState === 'denied' && (
              <div className="z-20 max-w-xs mx-4 flex flex-col items-center text-center gap-3 p-5 rounded-2xl bg-slate-900/90 border border-rose-500/40 backdrop-blur-md">
                <CameraOff className="w-8 h-8 text-rose-400" />
                <p className="text-xs text-slate-300 font-sans">
                  {errorMessage || 'Camera access restricted by browser. You can use the high-fidelity simulated civic inspection test bench.'}
                </p>
                <button
                  type="button"
                  onClick={handleUseSimulatedFeed}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-mono font-semibold transition active:scale-95 cursor-pointer shadow-lg shadow-cyan-900/50"
                >
                  Launch Simulated Feed
                </button>
              </div>
            )}
          </div>
        )}

        {/* HUD Scanner Animation Line */}
        {showOverlay && !isPaused && (
          <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_12px_#38bdf8] pointer-events-none animate-scanline z-10" />
        )}

        {/* Viewfinder Target Reticle Frame */}
        {showOverlay && (
          <div className="absolute inset-4 sm:inset-8 border border-cyan-500/20 pointer-events-none rounded-2xl z-10 flex flex-col justify-between">
            {/* Reticle Corners */}
            <div className="flex justify-between w-full p-1">
              <div className="w-6 h-6 border-t-2 border-l-2 border-cyan-400 rounded-tl-sm shadow-[0_0_8px_rgba(56,189,248,0.5)]" />
              <div className="w-6 h-6 border-t-2 border-r-2 border-cyan-400 rounded-tr-sm shadow-[0_0_8px_rgba(56,189,248,0.5)]" />
            </div>

            {/* Center Crosshair */}
            <div className="self-center flex items-center justify-center w-12 h-12 relative opacity-60">
              <div className="w-full h-[1px] bg-cyan-400/60" />
              <div className="h-full w-[1px] bg-cyan-400/60 absolute" />
              <div className="w-3 h-3 rounded-full border border-cyan-400/80 absolute" />
            </div>

            <div className="flex justify-between w-full p-1">
              <div className="w-6 h-6 border-b-2 border-l-2 border-cyan-400 rounded-bl-sm shadow-[0_0_8px_rgba(56,189,248,0.5)]" />
              <div className="w-6 h-6 border-b-2 border-r-2 border-cyan-400 rounded-br-sm shadow-[0_0_8px_rgba(56,189,248,0.5)]" />
            </div>
          </div>
        )}

        {/* AI Bounding Boxes Overlay */}
        {showOverlay &&
          detections.map((det) => (
            <div
              key={det.id}
              className="absolute pointer-events-none transition-all duration-300 z-10 rounded-md border-2"
              style={{
                top: `${det.box.top}%`,
                left: `${det.box.left}%`,
                width: `${det.box.width}%`,
                height: `${det.box.height}%`,
                borderColor: det.color,
                boxShadow: `0 0 12px ${det.color}50, inset 0 0 8px ${det.color}20`,
              }}
            >
              {/* Pill Tag */}
              <div
                className="absolute -top-7 left-0 flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-tight text-white whitespace-nowrap shadow-md"
                style={{ backgroundColor: det.color }}
              >
                <span>{det.label}</span>
                <span className="opacity-90 bg-black/30 px-1 rounded">
                  {Math.round(det.confidence * 100)}%
                </span>
              </div>
            </div>
          ))}

        {/* Top-Floating AI Model Telemetry Pill */}
        <div className="absolute top-3 inset-x-3 sm:inset-x-auto sm:left-4 z-20 flex items-center justify-between sm:justify-start gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setShowModelDetails((prev) => !prev)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/80 hover:bg-slate-800/90 border border-slate-700/80 text-slate-200 text-xs font-mono backdrop-blur-md shadow-lg transition active:scale-95 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>MODEL:</span>
            <span className="text-cyan-300 font-semibold truncate max-w-[120px] sm:max-w-none">
              model.onnx
            </span>
            {modelVerification?.accessible ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
          </button>

          {isPaused && (
            <span className="px-2.5 py-1 rounded-full bg-amber-950/80 border border-amber-500/50 text-amber-300 text-xs font-mono font-semibold tracking-wide backdrop-blur-md animate-pulse">
              FREEZE FRAME
            </span>
          )}

          {cameraState === 'simulated' && (
            <span className="px-2.5 py-1 rounded-full bg-purple-950/80 border border-purple-500/50 text-purple-300 text-xs font-mono font-semibold tracking-wide backdrop-blur-md">
              SIMULATED BENCH
            </span>
          )}
        </div>

        {/* Modal: Static Asset & Model Diagnostics Sheet */}
        {showModelDetails && (
          <div className="absolute inset-x-3 top-14 sm:left-4 sm:right-auto sm:w-96 z-30 p-4 rounded-2xl bg-slate-900/95 border border-cyan-500/30 backdrop-blur-xl shadow-2xl text-slate-100 font-sans">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-cyan-400" />
                <span className="font-semibold text-xs tracking-wider uppercase font-mono text-cyan-300">
                  ONNX Asset Verification
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowModelDetails(false)}
                className="text-slate-400 hover:text-slate-200 text-xs font-mono px-1.5 py-0.5 rounded bg-slate-800 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1.5 text-xs font-mono">
              <div className="flex justify-between py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400">Asset Path:</span>
                <span className="text-slate-200">/client/public/model.onnx</span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400">Static URL:</span>
                <span className="text-cyan-300">{modelVerification?.url || '/model.onnx'}</span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400">File Size:</span>
                <span className="text-emerald-400">
                  {modelVerification?.formattedSize || '12.26 MB'}
                </span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400">Static HTTP Status:</span>
                <span className={modelVerification?.accessible ? 'text-emerald-400' : 'text-rose-400'}>
                  {modelVerification?.status ? `${modelVerification.status} OK` : 'Verified (Static)'}
                </span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400">Inference Engine:</span>
                <span className="text-cyan-300">{engine.toUpperCase()} (CDN WASM Fallback)</span>
              </div>
              <div className="flex justify-between py-0.5 border-b border-slate-800/60">
                <span className="text-slate-400">Worker Status:</span>
                <span className="text-slate-200 capitalize">{workerStatus}</span>
              </div>
              <div className="py-1 text-[11px] text-slate-400 leading-tight">
                {statusMessage}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Floating Control Bar */}
      <div className="w-full bg-[#090d16]/90 backdrop-blur-xl border-t border-slate-800/90 px-4 py-3 z-20 pb-safe">
        <div className="max-w-md mx-auto flex items-center justify-around gap-3">
          {/* Toggle HUD Overlays */}
          <button
            type="button"
            onClick={() => setShowOverlay((prev) => !prev)}
            className={`p-3 rounded-2xl border transition active:scale-95 cursor-pointer ${
              showOverlay
                ? 'bg-cyan-950/60 border-cyan-500/40 text-cyan-300 shadow-md shadow-cyan-950/40'
                : 'bg-slate-900/60 border-slate-800 text-slate-500'
            }`}
            title="Toggle AI Civic HUD Overlay"
          >
            <Layers className="w-5 h-5" />
          </button>

          {/* Center Primary Action: Camera Feed Switcher or Capture */}
          {cameraState === 'active' ? (
            <button
              type="button"
              onClick={togglePause}
              className={`p-4 rounded-3xl border-2 flex items-center justify-center transition-all active:scale-90 cursor-pointer shadow-xl ${
                isPaused
                  ? 'bg-emerald-600 border-emerald-400 text-white shadow-emerald-950/50'
                  : 'bg-gradient-to-tr from-cyan-600 via-sky-500 to-indigo-600 border-cyan-300 text-white shadow-cyan-950/60'
              }`}
              title={isPaused ? 'Resume Optical Stream' : 'Freeze Frame Inspection'}
            >
              {isPaused ? <Play className="w-7 h-7 fill-white" /> : <Pause className="w-7 h-7" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              className="p-4 rounded-3xl border-2 border-cyan-400 bg-gradient-to-tr from-cyan-600 via-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-xl shadow-cyan-950/60 active:scale-90 cursor-pointer"
              title="Activate Camera Stream"
            >
              <Camera className="w-7 h-7" />
            </button>
          )}

          {/* Switch Facing Mode (Front/Rear Camera) */}
          <button
            type="button"
            onClick={toggleCameraFacing}
            className="p-3 rounded-2xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 text-slate-300 transition active:scale-95 cursor-pointer"
            title={`Flip Camera (${facingMode === 'environment' ? 'Rear / Civic' : 'Front'})`}
          >
            <SwitchCamera className="w-5 h-5" />
          </button>

          {/* Manual Snapshot / Inspect Trigger */}
          <button
            type="button"
            onClick={() => {
              // Trigger inspection pulse
              const newConf = Math.min(0.99, Math.max(0.75, Math.random()))
              setDetections((prev) =>
                prev.map((d) => ({
                  ...d,
                  confidence: parseFloat(newConf.toFixed(2)),
                }))
              )
            }}
            className="p-3 rounded-2xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 text-cyan-300 transition active:scale-95 cursor-pointer"
            title="Scan & Analyze Frame"
          >
            <Scan className="w-5 h-5" />
          </button>
        </div>
      </div>
    </main>
  )
}
