import React, { useState } from 'react'
import {
  HardDrive,
  Shield,
  GitMerge,
  Zap,
} from 'lucide-react'
import { SystemComparison } from './SystemComparison'
import { EfficiencyCalculator } from './EfficiencyCalculator'

interface MetricsDashboardProps {
  apiBaseUrl?: string
}

export const MetricsDashboard: React.FC<MetricsDashboardProps> = ({
  apiBaseUrl = 'http://localhost:8000',
}) => {
  const [activeSection, setActiveSection] = useState<'all' | 'architecture' | 'efficiency'>('all')

  return (
    <div className="flex-1 w-full h-full min-h-0 bg-[#F8F9FA] text-slate-900 overflow-y-auto font-sans">
      <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6 flex flex-col gap-5">
        {/* Top Header & Sub-Navigation */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E8F0FE] text-[#1A73E8] border border-blue-200">
                SYSTEM TELEMETRY CONSOLE
              </span>
              <span className="text-xs text-slate-500 font-mono">EDGE COMPUTED PIPELINE</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tracking-tight">
              Architecture & System Efficiency Benchmark
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl leading-relaxed">
              Empirical evidence, patentable algorithms, and architectural telemetry demonstrating why decentralized client-side computer vision outperforms conventional cloud-centric municipal platforms.
            </p>
          </div>

          {/* Section Filter Pills */}
          <div className="flex items-center p-1 rounded-full bg-white border border-slate-200/80 shadow-xs self-start md:self-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('all')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                activeSection === 'all'
                  ? 'bg-slate-900 text-white font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Full Console
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('architecture')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                activeSection === 'architecture'
                  ? 'bg-slate-900 text-white font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Patent Architecture
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('efficiency')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                activeSection === 'efficiency'
                  ? 'bg-slate-900 text-white font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cost & Bandwidth
            </button>
          </div>
        </div>

        {/* Highlight KPI Banner */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
              <Zap className="w-4 h-4 text-[#1A73E8]" />
              <span>COMPUTE PARADIGM</span>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 mt-1">
              100% Client-Side
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              WebGPU / WASM SIMD (JSEP)
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
              <HardDrive className="w-4 h-4 text-[#1E8E3E]" />
              <span>BANDWIDTH RATIO</span>
            </div>
            <div className="text-base sm:text-lg font-bold text-[#1E8E3E] mt-1">
              99.96% Reduction
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              1.2 KB vector vs 2.8 MB image
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
              <Shield className="w-4 h-4 text-[#1A73E8]" />
              <span>DATA PRIVACY</span>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 mt-1">
              Zero Raw Pixels
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Ephemeral Worker RAM eviction
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
              <GitMerge className="w-4 h-4 text-[#1A73E8]" />
              <span>DEDUPLICATION</span>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 mt-1">
              15m DBSCAN Haversine
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Zero clerical duplicate triage
            </div>
          </div>
        </div>

        {/* Section 1: Patentable Systems Architecture & Empirical Telemetry */}
        {(activeSection === 'all' || activeSection === 'architecture') && (
          <section className="flex flex-col gap-3">
            <SystemComparison />
          </section>
        )}

        {/* Section 2: Real-Time Data Efficiency & Cost Calculator */}
        {(activeSection === 'all' || activeSection === 'efficiency') && (
          <section className="flex flex-col gap-3 pt-2">
            <EfficiencyCalculator apiBaseUrl={apiBaseUrl} />
          </section>
        )}
      </div>
    </div>
  )
}
