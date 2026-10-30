import React from 'react'
import {
  Wifi,
  WifiOff,
  Cpu,
  Zap,
  Activity,
  ShieldCheck,
  AlertTriangle,
  RotateCw,
  Camera,
  Map,
  BarChart3,
} from 'lucide-react'
import type { InferenceEngine, WorkerStatus } from '../hooks/useDetectorWorker'
import type { ModelVerificationResult } from '../utils/modelVerification'

export type AppTab = 'camera' | 'dashboard' | 'metrics'

interface HeaderProps {
  isOnline: boolean
  fps: number
  engine: InferenceEngine
  workerStatus: WorkerStatus
  modelVerification: ModelVerificationResult | null
  activeTab: AppTab
  onSelectTab: (tab: AppTab) => void
  onToggleEngine: () => void
  onOpenDiagnostics?: () => void
}

export const Header: React.FC<HeaderProps> = ({
  isOnline,
  fps,
  engine,
  workerStatus,
  modelVerification,
  activeTab,
  onSelectTab,
  onToggleEngine,
}) => {
  const getFpsColor = (val: number) => {
    if (val >= 48) return 'text-[#1E8E3E] bg-[#E6F4EA] border-emerald-200'
    if (val >= 28) return 'text-[#D97706] bg-[#FEF3C7] border-amber-200'
    return 'text-[#D93025] bg-[#FCE8E6] border-red-200'
  }

  const isWebGPU = engine === 'webgpu'

  return (
    <header className="w-full bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 py-2 sm:px-5 z-30 select-none shadow-xs">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Left: Brand & Model Status */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-[#1A73E8] text-white shadow-xs shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>

          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-xs sm:text-sm font-semibold tracking-tight text-slate-900 truncate">
                Edge Civic Vision
              </span>
              <span className="hidden xs:inline-flex text-[10px] px-2 py-0.5 rounded-full font-mono font-medium bg-slate-100 text-slate-600 border border-slate-200/80">
                v1.3 MD3
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-500">
              {modelVerification?.accessible ? (
                <span className="text-[#1E8E3E] flex items-center gap-1 font-medium truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E3E]"></span>
                  <span>Model Engine Ready</span>
                </span>
              ) : (
                <span className="text-slate-500 flex items-center gap-1 truncate">
                  <RotateCw className="w-2.5 h-2.5 animate-spin text-slate-400 shrink-0" />
                  <span>Loading ONNX weights</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center: Google Pill Segmented Switcher */}
        <div className="order-last sm:order-none w-full sm:w-auto flex items-center justify-center">
          <div className="flex items-center p-1 rounded-full bg-slate-100 border border-slate-200/80 shadow-inner w-full sm:w-auto">
            {/* Tab 1: Citizen Camera Reporter */}
            <button
              type="button"
              onClick={() => onSelectTab('camera')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all duration-150 cursor-pointer ${
                activeTab === 'camera'
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-[#1A73E8]" />
              <span>Camera HUD</span>
            </button>

            {/* Tab 2: Municipal Command Dashboard */}
            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all duration-150 cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <Map className="w-3.5 h-3.5 text-[#1A73E8]" />
              <span>Municipal Map</span>
            </button>

            {/* Tab 3: System Metrics & Architecture */}
            <button
              type="button"
              onClick={() => onSelectTab('metrics')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all duration-150 cursor-pointer ${
                activeTab === 'metrics'
                  ? 'bg-white text-slate-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#1A73E8]" />
              <span>Architecture & Metrics</span>
            </button>
          </div>
        </div>

        {/* Right: Telemetry & Engine Status Indicators */}
        <div className="flex items-center gap-2">
          {/* Online/Offline Status Indicator */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium tracking-tight transition-colors ${
              isOnline
                ? 'bg-[#E6F4EA] border-emerald-200 text-[#1E8E3E]'
                : 'bg-[#FCE8E6] border-red-200 text-[#D93025]'
            }`}
            title={isOnline ? 'Network Online - Edge Vision Operating' : 'Offline - Edge AI Operating Standalone'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline ? 'bg-[#1E8E3E]' : 'bg-[#D93025]'
              }`}
            />
            {isOnline ? (
              <span className="flex items-center gap-1">
                <Wifi className="w-3 h-3 text-[#1E8E3E] hidden xs:inline" />
                <span>ONLINE</span>
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <WifiOff className="w-3 h-3 text-[#D93025] hidden xs:inline" />
                <span>OFFLINE</span>
              </span>
            )}
          </div>

          {/* Engine: WebGPU / WASM Badge with Interactive Toggle */}
          <button
            type="button"
            onClick={onToggleEngine}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium transition-colors shadow-xs active:scale-95 cursor-pointer"
            title={`Active Engine: ${engine.toUpperCase()}. Tap to toggle between WebGPU & WASM.`}
          >
            {isWebGPU ? (
              <Zap className="w-3.5 h-3.5 text-[#1A73E8]" />
            ) : (
              <Cpu className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span className="text-slate-400 text-[10px] hidden xs:inline">ENGINE:</span>
            <span className="font-semibold text-slate-800">{engine.toUpperCase()}</span>

            {workerStatus === 'loading' && (
              <RotateCw className="w-2.5 h-2.5 animate-spin text-slate-400 ml-0.5" />
            )}
            {workerStatus === 'error' && (
              <AlertTriangle className="w-2.5 h-2.5 text-[#D97706] ml-0.5" />
            )}
          </button>

          {/* FPS Counter */}
          <div
            className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-mono font-medium tracking-tight ${getFpsColor(
              fps
            )}`}
            title={`Real-time UI & Camera rendering rate: ${fps} FPS`}
          >
            <Activity className="w-3 h-3 opacity-80" />
            <span>{fps}</span>
            <span className="text-[9px] opacity-70 font-sans">FPS</span>
          </div>
        </div>
      </div>
    </header>
  )
}
