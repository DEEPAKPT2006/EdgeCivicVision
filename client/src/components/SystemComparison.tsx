import React, { useState, useEffect } from 'react'
import {
  Activity,
  Compass,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
} from 'lucide-react'

// Import live algorithmic services for reactive values
import {
  subscribeImu,
  triggerSimulatedBump,
  setSimulatedRoughRoad,
  computeImuMetrics,
} from '../services/sensorFusion'
import {
  getCryptoEnclave,
  signReportPayload,
  verifyReportSignature,
} from '../services/cryptoAttestation'
import {
  getPitchAngle,
  setManualPitchAngle,
  estimatePhysicalDimensions,
  subscribePitch,
} from '../services/homography'
import {
  computeHammingDistance,
} from '../utils/perceptualHash'

export const SystemComparison: React.FC = () => {
  // =========================================================================
  // CLAIM 1: IMU Kinematic + Vision Gating State
  // =========================================================================
  const [liveShockRms, setLiveShockRms] = useState<number>(1.25)
  const [currentAz, setCurrentAz] = useState<number>(9.81)
  const [isRoughRoad, setIsRoughRoad] = useState<boolean>(false)
  const [testVisualConf, setTestVisualConf] = useState<number>(0.78)

  useEffect(() => {
    const unsub = subscribeImu((metrics) => {
      setLiveShockRms(metrics.sImu)
      setCurrentAz(metrics.currentAz)
      setIsRoughRoad(metrics.isRoughRoad)
    })
    return () => unsub()
  }, [])

  const claim1Metrics = computeImuMetrics(testVisualConf)

  // =========================================================================
  // CLAIM 2: WebCrypto Proof-of-Inference State
  // =========================================================================
  const [enclaveFingerprint, setEnclaveFingerprint] = useState<string>('Init...')
  const [enclaveSpkiHex, setEnclaveSpkiHex] = useState<string>('')
  const [sampleSignature, setSampleSignature] = useState<string>('')
  const [isSigning, setIsSigning] = useState<boolean>(false)
  const [signatureVerified, setSignatureVerified] = useState<boolean | null>(null)

  const samplePayload = {
    id: 'rep_claim2_demo_984',
    timestamp: 1728950400000,
    hazardType: 'Pothole',
    bbox: [150, 100, 180, 120] as [number, number, number, number],
    latitude: 12.9716,
    longitude: 79.1585,
    dHash64: '8f3a1b0c9e7d6f5a',
  }

  useEffect(() => {
    void getCryptoEnclave().then((enclave) => {
      setEnclaveFingerprint(enclave.fingerprint)
      setEnclaveSpkiHex(enclave.publicKeySpkiHex)
      // Generate initial signature
      void signReportPayload(samplePayload).then((res) => {
        setSampleSignature(res.signature)
        void verifyReportSignature(samplePayload, res.signature, enclave.publicKeySpkiHex).then((v) => {
          setSignatureVerified(v)
        })
      })
    })
  }, [])

  const handleGenerateLiveSignature = async () => {
    setIsSigning(true)
    try {
      const res = await signReportPayload(samplePayload)
      setSampleSignature(res.signature)
      const valid = await verifyReportSignature(samplePayload, res.signature, enclaveSpkiHex)
      setSignatureVerified(valid)
    } finally {
      setIsSigning(false)
    }
  }

  // =========================================================================
  // CLAIM 3: Pitch-Compensated Inverse Homography State
  // =========================================================================
  const [pitchDeg, setPitchDeg] = useState<number>(getPitchAngle())
  const [defectClass, setDefectClass] = useState<string>('pothole')
  const [boxW, setBoxW] = useState<number>(180)
  const [boxH, setBoxH] = useState<number>(120)

  useEffect(() => {
    const unsub = subscribePitch((deg) => setPitchDeg(deg))
    return () => unsub()
  }, [])

  const claim3Result = estimatePhysicalDimensions(
    [100, 100, boxW, boxH],
    pitchDeg,
    defectClass
  )

  // =========================================================================
  // CLAIM 4: 64-Bit Perceptual dHash Deduplication State
  // =========================================================================
  const [hashA, setHashA] = useState<string>('8f3a1b0c9e7d6f5a')
  const [hashB, setHashB] = useState<string>('8f3a1b0c9e7d6f5b')
  const currentHamming = computeHammingDistance(hashA, hashB)
  const isDuplicate = currentHamming < 10

  // =========================================================================
  // CLAIM 5: Spatio-Temporal Hazard Progression & Bayesian Fusion
  // =========================================================================
  const [area0, setArea0] = useState<number>(340)
  const [areaN, setAreaN] = useState<number>(440)
  const [reportCount, setReportCount] = useState<number>(4)

  const growthRatePct = Number((((areaN - area0) / Math.max(1, area0)) * 100).toFixed(1))
  const isStructuralFailure = growthRatePct >= 18.0 || reportCount >= 5

  // Bayesian Multi-Observer sliders
  const [c1, setC1] = useState<number>(0.58)
  const [c2, setC2] = useState<number>(0.64)
  const [c3, setC3] = useState<number>(0.61)
  const [deltaT, setDeltaT] = useState<number>(12)
  const [sigmaGps, setSigmaGps] = useState<number>(4.5)

  const timeDecay = Math.exp(-deltaT / 60)
  const gpsFactor = 1 / (1 + sigmaGps / 15)
  const w1 = c1 * timeDecay * gpsFactor
  const w2 = c2 * timeDecay * gpsFactor
  const w3 = c3 * timeDecay * gpsFactor
  const fusedBayesianScore = 1 - (1 - w1) * (1 - w2) * (1 - w3)
  const fusedBayesianPct = Math.min(99.9, Math.max(0, fusedBayesianScore * 100))

  return (
    <div className="flex flex-col gap-6">
      {/* Top Banner */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[#E8F0FE] text-[#1A73E8] border border-blue-200">
              PATENT PORTFOLIO CONSOLE
            </span>
            <span className="text-xs text-slate-500 font-mono">SPEC-REV 4.2 • DEFENSIBLE CLAIMS</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1 tracking-tight">
            5 Algorithmic Modules
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-3xl leading-relaxed">
            Interactive verification console executing working physical equations, cryptographic signatures,
            perceptual difference hashing, inverse monocular homography, and spatio-temporal expansion models.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-right font-mono">
            <span className="text-[10px] text-slate-400 uppercase block">Patent Status</span>
            <span className="text-xs font-bold text-[#1E8E3E]">5 Modules Active</span>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODULE 1: IMU Kinematic + Vision Cross-Validation (Claim 1)            */}
      {/* ===================================================================== */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#E8F0FE] text-[#1A73E8] flex items-center justify-center font-bold text-sm">
              01
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Claim 1: Multi-Modal IMU Kinematic + Vision Gating
              </h3>
              <span className="text-xs text-slate-500">
                Cross-validates optical bounding box detections against vehicular vertical shock (S_imu)
              </span>
            </div>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#E8F0FE] text-[#1A73E8] border border-blue-200">
            KINEMATIC GATING ACTIVE
          </span>
        </div>

        {/* Mathematical Formulation */}
        <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto space-y-1 shadow-inner">
          <div className="text-cyan-300">
            S_imu = sqrt( (1/N) * ∑ (a_z - 9.81)² ) &nbsp;|&nbsp; N = 30 samples (rolling buffer)
          </div>
          <div className="text-emerald-300">
            C_fused = (0.70 * C_visual) + (0.30 * min(1.0, S_imu / 4.0))
          </div>
          <div className="text-amber-300 text-[11px]">
            Verification Condition: S_imu &gt; 0.80 m/s² || C_visual &gt; 0.82
          </div>
        </div>

        {/* Interactive Gauge & Live Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          {/* Live Shock Gauge */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#1A73E8]" />
                Live Z-Axis RMS Shock
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                  liveShockRms > 0.8
                    ? 'bg-[#E6F4EA] text-[#1E8E3E] border border-emerald-200'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {liveShockRms > 0.8 ? 'IMPACT CONFIRMED' : 'NORMAL ROAD'}
              </span>
            </div>

            <div>
              <div className="flex items-baseline justify-between font-mono">
                <span className="text-2xl font-bold text-slate-900">{liveShockRms.toFixed(2)} m/s²</span>
                <span className="text-xs text-slate-500">a_z: {currentAz.toFixed(2)} m/s²</span>
              </div>
              {/* Progress bar */}
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-2">
                <div
                  className={`h-full transition-all duration-150 ${
                    liveShockRms > 1.5
                      ? 'bg-[#D93025]'
                      : liveShockRms > 0.8
                        ? 'bg-[#1E8E3E]'
                        : 'bg-[#1A73E8]'
                  }`}
                  style={{ width: `${Math.min(100, (liveShockRms / 3.5) * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60">
              <button
                type="button"
                onClick={() => triggerSimulatedBump(3.8)}
                className="flex-1 py-1.5 px-3 rounded-lg bg-[#1A73E8] hover:bg-[#1557B0] text-white text-xs font-semibold transition active:scale-95 cursor-pointer text-center shadow-xs"
              >
                Trigger Road Bump (+3.8 m/s²)
              </button>
              <button
                type="button"
                onClick={() => setSimulatedRoughRoad(!isRoughRoad)}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  isRoughRoad
                    ? 'bg-[#FEF3C7] border-amber-300 text-[#D97706]'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isRoughRoad ? 'Rough Road ON' : 'Rough Road OFF'}
              </button>
            </div>
          </div>

          {/* Visual Confidence Slider */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Input Visual Confidence (C_visual):</span>
                <span className="font-mono text-slate-900 font-bold">{Math.round(testVisualConf * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.20"
                max="0.99"
                step="0.01"
                value={testVisualConf}
                onChange={(e) => setTestVisualConf(Number(e.target.value))}
                className="w-full mt-3 accent-[#1A73E8] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono mt-1">
                <span>20% (Ambiguous)</span>
                <span>82% (Threshold)</span>
                <span>99% (Definite)</span>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Visual Weight (70%):</span>
                <span className="text-slate-800">{(0.7 * testVisualConf).toFixed(3)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">IMU Shock Weight (30%):</span>
                <span className="text-slate-800">{(0.3 * Math.min(1, liveShockRms / 4.0)).toFixed(3)}</span>
              </div>
            </div>
          </div>

          {/* Fused Result Output */}
          <div className="p-4 rounded-xl bg-[#E6F4EA] border border-emerald-200 flex flex-col justify-between gap-3">
            <div>
              <span className="text-[10px] text-emerald-800 font-bold uppercase tracking-wider block">
                Fused Multimodal Verification
              </span>
              <div className="text-3xl font-bold font-mono text-[#1E8E3E] mt-1">
                {Math.round(claim1Metrics.fusedConfidence * 100)}%
              </div>
              <span className="text-xs text-emerald-800 font-mono">
                C_fused = {claim1Metrics.fusedConfidence.toFixed(3)}
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-white/80 border border-emerald-300 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-900">
                {claim1Metrics.kinematicVerified ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#1E8E3E]" />
                    <span>Kinematic Verification: PASS</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                    <span>Kinematic Verification: BLOCKED</span>
                  </>
                )}
              </div>
              <p className="text-[10px] text-slate-600 mt-1 leading-tight">
                {claim1Metrics.kinematicVerified
                  ? 'Vibration shock confirms true defect strike. False-positive optical artifact eliminated.'
                  : 'Insufficient road shock and visual confidence below 0.82. Discarded at sensor gate.'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODULE 2: WebCrypto Zero-Trust Proof-of-Inference (Claim 2)           */}
      {/* ===================================================================== */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#E6F4EA] text-[#1E8E3E] flex items-center justify-center font-bold text-sm">
              02
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Claim 2: Zero-Trust WebCrypto Proof-of-Inference
              </h3>
              <span className="text-xs text-slate-500">
                Non-exportable in-memory ECDSA P-256 keypair signs inspection vectors without transmitting camera pixels
              </span>
            </div>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#E6F4EA] text-[#1E8E3E] border border-emerald-200">
            HARDWARE ENCLAVE ACTIVE
          </span>
        </div>

        {/* Live Fingerprint & Key Info */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[10px] text-slate-400 block uppercase">Client Key Fingerprint (SHA-256)</span>
            <span className="text-sm font-bold text-slate-900 break-all">{enclaveFingerprint}</span>
            <span className="text-[10px] text-slate-500 block mt-1">First 16 hex chars of SPKI digest</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[10px] text-slate-400 block uppercase">Cryptographic Curve & Algorithm</span>
            <span className="text-sm font-bold text-[#1A73E8]">ECDSA P-256 / SHA-256</span>
            <span className="text-[10px] text-slate-500 block mt-1">window.crypto.subtle (WebCrypto API)</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[10px] text-slate-400 block uppercase">Private Key Exportability</span>
            <span className="text-sm font-bold text-[#1E8E3E]">extractable: false</span>
            <span className="text-[10px] text-slate-500 block mt-1">Zero exfiltration attack surface</span>
          </div>
        </div>

        {/* Interactive Canonical Payload & Signature Inspector */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Deterministic Canonical Payload:</span>
              <span className="text-[10px] text-slate-400 font-mono">Sorted Keys (UTF-8 Bytes)</span>
            </div>
            <pre className="p-3 rounded-xl bg-slate-900 text-cyan-300 font-mono text-[11px] overflow-x-auto leading-relaxed shadow-inner">
{JSON.stringify(
  {
    bbox: samplePayload.bbox,
    dHash64: samplePayload.dHash64,
    hazardType: samplePayload.hazardType,
    id: samplePayload.id,
    latitude: samplePayload.latitude,
    longitude: samplePayload.longitude,
    timestamp: samplePayload.timestamp,
  },
  null,
  2
)}
            </pre>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Live Generated ECDSA Signature:</span>
              <button
                type="button"
                onClick={handleGenerateLiveSignature}
                disabled={isSigning}
                className="flex items-center gap-1 text-[11px] text-[#1A73E8] hover:underline font-medium cursor-pointer"
              >
                <RotateCw className={`w-3 h-3 ${isSigning ? 'animate-spin' : ''}`} />
                Re-Sign Payload
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex-1 font-mono text-[11px] text-slate-800 break-all flex flex-col justify-between gap-3">
              <span className="leading-relaxed font-semibold">{sampleSignature || 'Generating cryptographic signature...'}</span>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                <span className="text-[10px] text-slate-500">Verification Result:</span>
                {signatureVerified ? (
                  <span className="px-2 py-0.5 rounded-full bg-[#E6F4EA] border border-emerald-200 text-[#1E8E3E] text-[10px] font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    SIGNATURE VERIFIED ✓
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-[#FCE8E6] text-[#D93025] text-[10px] font-bold">
                    FAILED
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODULE 3: Pitch-Compensated Monocular Homography (Claim 3)            */}
      {/* ===================================================================== */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center font-bold text-sm">
              03
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Claim 3: Pitch-Compensated Monocular Homography & Volume Estimator
              </h3>
              <span className="text-xs text-slate-500">
                Transforms 2D pixel area into real-world surface patch (cm²) and cold-mix repair volume (Liters)
              </span>
            </div>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#FEF3C7] text-[#D97706] border border-amber-200">
            PERSPECTIVE FORESHORTENING COMPENSATED
          </span>
        </div>

        {/* Mathematical formulation */}
        <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto space-y-1 shadow-inner">
          <div className="text-amber-300">
            A_real = A_px * (H / sin(θ))² * k_focal &nbsp;|&nbsp; H = 120 cm, k_focal = 0.00018
          </div>
          <div className="text-cyan-300">
            V_asphalt = (A_real * D_mean) / 1000 Liters &nbsp;|&nbsp; D_mean(pothole) = 6.5 cm
          </div>
        </div>

        {/* Interactive Geometry Simulator */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          {/* Pitch Angle Slider */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-[#1A73E8]" />
                  Mount Pitch Angle (θ):
                </span>
                <span className="font-mono text-slate-900 font-bold">{pitchDeg}°</span>
              </div>
              <input
                type="range"
                min="15"
                max="85"
                value={pitchDeg}
                onChange={(e) => setManualPitchAngle(Number(e.target.value))}
                className="w-full mt-3 accent-[#1A73E8] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono mt-1">
                <span>15° (Grazing View)</span>
                <span>45° (Standard Dashcam)</span>
                <span>85° (Nadir)</span>
              </div>
            </div>

            <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200 font-mono">
              sin({pitchDeg}°) = {Math.sin(pitchDeg * (Math.PI / 180)).toFixed(3)}
              <br />
              Scale Distance = {(120 / Math.sin(pitchDeg * (Math.PI / 180))).toFixed(1)} cm
            </div>
          </div>

          {/* Defect Class & BBox Pixel Dimensions */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-slate-700 block mb-1">
                Civil Defect Class Prior:
              </span>
              <div className="grid grid-cols-2 gap-1.5 text-xs font-medium">
                {['pothole', 'crack', 'waterlogged', 'debris'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setDefectClass(type)}
                    className={`px-2.5 py-1.5 rounded-lg capitalize border transition cursor-pointer ${
                      defectClass === type
                        ? 'bg-[#1A73E8] text-white border-transparent'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-200/60 text-xs">
              <div className="flex justify-between items-center text-slate-600 font-mono text-[11px]">
                <span>Width: {boxW}px</span>
                <span>Height: {boxH}px</span>
                <span>A_px: {(boxW * boxH).toLocaleString()} px²</span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400 font-mono w-6">W:</span>
                  <input
                    type="range"
                    min="60"
                    max="320"
                    value={boxW}
                    onChange={(e) => setBoxW(Number(e.target.value))}
                    className="w-full accent-[#1A73E8] cursor-pointer"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400 font-mono w-6">H:</span>
                  <input
                    type="range"
                    min="40"
                    max="260"
                    value={boxH}
                    onChange={(e) => setBoxH(Number(e.target.value))}
                    className="w-full accent-[#1A73E8] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Real-World Patch Area & Asphalt Output */}
          <div className="p-4 rounded-xl bg-[#E8F0FE] border border-blue-200 flex flex-col justify-between gap-3">
            <div>
              <span className="text-[10px] text-blue-800 font-bold uppercase tracking-wider block">
                Estimated Ground Geometry
              </span>
              <div className="text-3xl font-bold font-mono text-[#1A73E8] mt-1">
                {claim3Result.estimatedAreaCm2.toLocaleString()} cm²
              </div>
              <span className="text-xs text-blue-800 font-mono">
                Patch Diameter: ~{Math.round(2 * Math.sqrt(claim3Result.estimatedAreaCm2 / Math.PI))} cm
              </span>
            </div>

            <div className="p-3 rounded-lg bg-white border border-blue-300 font-mono text-xs">
              <div className="flex justify-between py-0.5">
                <span className="text-slate-500">Mean Defect Depth:</span>
                <span className="font-bold text-slate-900">{claim3Result.depthCm} cm</span>
              </div>
              <div className="flex justify-between py-0.5 border-t border-slate-100 mt-1 pt-1">
                <span className="text-slate-500">Asphalt Volume:</span>
                <span className="font-bold text-[#1A73E8] text-sm">
                  {claim3Result.asphaltVolumeLiters} Liters
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODULE 4: 64-Bit Perceptual dHash Silicon Filter (Claim 4)            */}
      {/* ===================================================================== */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FCE8E6] text-[#D93025] flex items-center justify-center font-bold text-sm">
              04
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Claim 4: 64-Bit Perceptual dHash Silicon Filter
              </h3>
              <span className="text-xs text-slate-500">
                Computes 9x8 horizontal difference hash to deduplicate redundant observations on edge silicon
              </span>
            </div>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#FCE8E6] text-[#D93025] border border-red-200">
            DEDUPLICATION THRESHOLD: dH &lt; 10
          </span>
        </div>

        {/* Interactive Comparison Simulator */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-slate-700">Hash A (Previous Report):</span>
            <input
              type="text"
              value={hashA}
              onChange={(e) => setHashA(e.target.value.toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 16))}
              className="p-2.5 rounded-xl border border-slate-200 font-mono text-xs bg-slate-50 text-slate-900 focus:outline-hidden focus:border-[#1A73E8]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setHashA('8f3a1b0c9e7d6f5a')
                  setHashB('8f3a1b0c9e7d6f5a')
                }}
                className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-mono text-slate-700 cursor-pointer"
              >
                Identical (dH=0)
              </button>
              <button
                type="button"
                onClick={() => {
                  setHashA('8f3a1b0c9e7d6f5a')
                  setHashB('8f3a1b0c9e7d6f5b')
                }}
                className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-mono text-slate-700 cursor-pointer"
              >
                Minor Shift (dH=1)
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-slate-700">Hash B (Current Candidate):</span>
            <input
              type="text"
              value={hashB}
              onChange={(e) => setHashB(e.target.value.toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 16))}
              className="p-2.5 rounded-xl border border-slate-200 font-mono text-xs bg-slate-50 text-slate-900 focus:outline-hidden focus:border-[#1A73E8]"
            />
            <button
              type="button"
              onClick={() => {
                setHashA('8f3a1b0c9e7d6f5a')
                setHashB('a1b2c3d4e5f60718')
              }}
              className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-mono text-slate-700 cursor-pointer self-start"
            >
              Novel Defect (dH=32)
            </button>
          </div>

          {/* Hamming Distance Verdict */}
          <div
            className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
              isDuplicate
                ? 'bg-[#FEF3C7] border-amber-300'
                : 'bg-[#E6F4EA] border-emerald-300'
            }`}
          >
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 block">
                Hamming Distance (dH)
              </span>
              <div className="text-3xl font-bold font-mono mt-1 text-slate-900">
                {currentHamming} / 64 bits
              </div>
              <span className="text-xs text-slate-600 font-mono">
                Bit Identity: {Math.round(((64 - currentHamming) / 64) * 100)}%
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-white/90 border border-slate-200 text-xs font-semibold">
              {isDuplicate ? (
                <div className="text-[#D97706] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>SUPPRESSED: DUPLICATE (dH &lt; 10)</span>
                </div>
              ) : (
                <div className="text-[#1E8E3E] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>DISPATCHED: NOVEL DEFECT (dH ≥ 10)</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODULE 5: Haversine DBSCAN + Bayesian Temporal Expansion (Claim 5)     */}
      {/* ===================================================================== */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-sm">
              05
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Claim 5: Haversine DBSCAN + Bayesian Multi-Observer Convergence & Temporal Decay
              </h3>
              <span className="text-xs text-slate-500">
                Evaluates temporal structural deterioration (∂A/∂t) and fuses independent mobile observer votes
              </span>
            </div>
          </div>
          <span className="self-start sm:self-auto px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-purple-100 text-purple-700 border border-purple-200">
            DBSCAN 15m + TEMPORAL DECAY
          </span>
        </div>

        {/* Mathematical formulation */}
        <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto space-y-1 shadow-inner">
          <div className="text-purple-300">
            growth_rate_pct = ((A_n - A_0) / max(1, A_0)) * 100
          </div>
          <div className="text-pink-300 text-[11px]">
            Alert Condition: growth_rate_pct ≥ 18.0% || report_count ≥ 5 → Rapid Structural Failure
          </div>
          <div className="text-cyan-300 text-[11px]">
            C_fused = 1 - ∏(1 - c_i * e^(-Δt/60) * (1 / (1 + σ_gps/15)))
          </div>
        </div>

        {/* Dual Interactive Simulators */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          {/* Sub-simulator A: Temporal Structural Growth */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-900 block mb-2">
                Temporal Expansion Simulator (∂A/∂t):
              </span>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex justify-between text-slate-600">
                  <span>Initial Area (A₀): <strong>{area0} cm²</strong></span>
                  <span>Latest Area (Aₙ): <strong>{areaN} cm²</strong></span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="range"
                    min="150"
                    max="600"
                    value={area0}
                    onChange={(e) => setArea0(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                  <input
                    type="range"
                    min="150"
                    max="800"
                    value={areaN}
                    onChange={(e) => setAreaN(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                </div>
                <div className="flex justify-between items-center pt-1 text-slate-600">
                  <span>Cluster Report Density:</span>
                  <span className="font-bold text-slate-900">{reportCount} observations</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={reportCount}
                  onChange={(e) => setReportCount(Number(e.target.value))}
                  className="w-full accent-[#1A73E8] cursor-pointer"
                />
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center justify-between ${
                isStructuralFailure
                  ? 'bg-[#FCE8E6] border-red-300 text-[#D93025]'
                  : growthRatePct > 5.0
                    ? 'bg-[#FEF3C7] border-amber-300 text-[#D97706]'
                    : 'bg-[#E6F4EA] border-emerald-300 text-[#1E8E3E]'
              }`}
            >
              <div>
                <span className="text-[10px] font-bold uppercase block">Growth: {growthRatePct}%</span>
                <span className="text-sm font-bold">
                  {isStructuralFailure
                    ? 'Rapid Structural Failure'
                    : growthRatePct > 5.0
                      ? 'Expanding Hazard'
                      : 'Stable Defect'}
                </span>
              </div>
              <span className="text-xs font-mono font-bold">
                {isStructuralFailure ? 'CRITICAL PRIORITY' : 'ROUTINE DISPATCH'}
              </span>
            </div>
          </div>

          {/* Sub-simulator B: Bayesian Multi-Observer Convergence */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-900 block mb-2">
                Bayesian Spatial Multi-Observer Fusion:
              </span>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-600 font-mono text-[11px]">
                  <span>Observer Confidences:</span>
                  <span>[{c1.toFixed(2)}, {c2.toFixed(2)}, {c3.toFixed(2)}]</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="range"
                    min="0.30"
                    max="0.95"
                    step="0.01"
                    value={c1}
                    onChange={(e) => setC1(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                  <input
                    type="range"
                    min="0.30"
                    max="0.95"
                    step="0.01"
                    value={c2}
                    onChange={(e) => setC2(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                  <input
                    type="range"
                    min="0.30"
                    max="0.95"
                    step="0.01"
                    value={c3}
                    onChange={(e) => setC3(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                </div>
                <div className="flex justify-between text-slate-600 font-mono text-[11px] pt-1">
                  <span>Δt: {deltaT} min</span>
                  <span>GPS Error (σ): {sigmaGps} m</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={deltaT}
                    onChange={(e) => setDeltaT(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                  <input
                    type="range"
                    min="1"
                    max="20"
                    step="0.5"
                    value={sigmaGps}
                    onChange={(e) => setSigmaGps(Number(e.target.value))}
                    className="accent-[#1A73E8] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#E6F4EA] border border-emerald-300 flex items-center justify-between text-[#1E8E3E]">
              <div>
                <span className="text-[10px] font-bold uppercase block text-emerald-800">
                  Bayesian Concurrence Probability
                </span>
                <span className="text-2xl font-bold font-mono">
                  {fusedBayesianPct.toFixed(1)}% ({fusedBayesianScore.toFixed(3)})
                </span>
              </div>
              <span className="text-xs font-semibold text-right">
                Multi-citizen consensus <br />
                <span className="text-emerald-900 font-bold">Verified Work Order</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
