import { useEffect, useState } from 'react'
import { Header, type AppTab } from './components/Header'
import { CameraDetector } from './components/CameraDetector'
import { ReportPanel } from './components/ReportPanel'
import { AdminDashboard } from './components/AdminDashboard'
import { MetricsDashboard } from './components/MetricsDashboard'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { verifyModelAccess, type ModelVerificationResult } from './utils/modelVerification'
import type { DetectionBox } from './workers/detector.worker'

export default function App() {
  const isOnline = useOnlineStatus()
  const [activeTab, setActiveTab] = useState<AppTab>('camera')
  const [fps, setFps] = useState<number>(60)
  const [engine, setEngine] = useState<'webgpu' | 'wasm'>('wasm')
  const [modelVerification, setModelVerification] = useState<ModelVerificationResult | null>(null)
  const [latestDetections, setLatestDetections] = useState<DetectionBox[]>([])

  useEffect(() => {
    // Verify that /client/public/model.onnx is accessible as a static asset
    let isMounted = true

    verifyModelAccess('/model.onnx').then((result) => {
      if (isMounted) {
        setModelVerification(result)
        console.log('[App] ONNX Model static asset verification result:', result)
      }
    })

    return () => {
      isMounted = false
    }
  }, [])

  return (
    <div className="flex flex-col h-[100dvh] w-full bg-[#F8F9FA] text-slate-900 overflow-hidden font-sans">
      {/* Top Header with Navigation Tabs & System Status Telemetry */}
      <Header
        isOnline={isOnline}
        fps={fps}
        engine={engine}
        workerStatus="ready"
        modelVerification={modelVerification}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onToggleEngine={() => {
          setEngine((prev) => (prev === 'webgpu' ? 'wasm' : 'webgpu'))
        }}
      />

      {/* Main View Container: Tab 1 (Camera) vs Tab 2 (Map Dashboard) vs Tab 3 (Metrics & Architecture) */}
      <main className="relative flex-1 w-full min-h-0 overflow-hidden flex flex-col">
        {activeTab === 'camera' ? (
          <div className="relative flex-1 w-full min-h-0 overflow-hidden flex flex-col">
            {/* Real-time Camera Detector with Worker Computer Vision Pipeline */}
            <CameraDetector
              onEngineChange={setEngine}
              onFpsChange={setFps}
              onDetectionsChange={setLatestDetections}
            />

            {/* Action Overlay: Report Hazard & Offline Sync Dispatcher Panel */}
            <ReportPanel
              latestDetections={latestDetections}
              apiEndpoint="http://localhost:8000/api/reports"
            />
          </div>
        ) : activeTab === 'dashboard' ? (
          <div className="relative flex-1 w-full min-h-0 overflow-hidden flex flex-col">
            {/* Municipal Map Command Dashboard with DBSCAN Decomposition Inspector */}
            <AdminDashboard apiBaseUrl="http://localhost:8000" />
          </div>
        ) : (
          <div className="relative flex-1 w-full min-h-0 overflow-hidden flex flex-col">
            {/* System Metrics & Architecture Benchmark View */}
            <MetricsDashboard apiBaseUrl="http://localhost:8000" />
          </div>
        )}
      </main>
    </div>
  )
}
