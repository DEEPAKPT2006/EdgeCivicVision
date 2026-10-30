/**
 * Edge Civic Vision - Claim 1: IMU Kinematic + Vision Cross-Validation
 *
 * Implements monocular vision cross-validation using high-rate inertial motion sensors.
 * Maintains a 30-sample rolling buffer of vertical acceleration (Z-axis) to compute
 * vertical root-mean-square shock (S_imu), fusing kinematic road disturbances with
 * edge-detected optical bounding box confidences.
 */

const BUFFER_CAPACITY = 30
const BASE_GRAVITY = 9.81 // standard gravitational acceleration (m/s²)

// Rolling 30-sample circular buffer for a_z
const zBuffer: number[] = []
for (let i = 0; i < BUFFER_CAPACITY; i++) {
  zBuffer.push(BASE_GRAVITY)
}

let simulatedRoughRoad = false
let bumpSpikeDecay = 0.0
let hasReceivedHardwareEvent = false

export type ImuListener = (metrics: {
  sImu: number
  currentAz: number
  isRoughRoad: boolean
  isHardware: boolean
}) => void

const listeners = new Set<ImuListener>()

export function subscribeImu(listener: ImuListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyListeners(sImu: number, currentAz: number) {
  listeners.forEach((fn) => {
    try {
      fn({
        sImu,
        currentAz,
        isRoughRoad: simulatedRoughRoad,
        isHardware: hasReceivedHardwareEvent,
      })
    } catch (e) {
      console.warn('[SensorFusion] Listener error:', e)
    }
  })
}

/**
 * Computes Vertical RMS Shock:
 * S_imu = sqrt( (1/N) * sum((a_z - 9.81)^2) )
 */
export function calculateVerticalRmsShock(): number {
  if (zBuffer.length === 0) return 0.0
  const sumSquaredDeviations = zBuffer.reduce((acc, val) => {
    const diff = val - BASE_GRAVITY
    return acc + diff * diff
  }, 0)
  return Number(Math.sqrt(sumSquaredDeviations / zBuffer.length).toFixed(3))
}

/**
 * Ingest a raw Z-acceleration sample into the 30-sample buffer
 */
export function pushSample(az: number) {
  zBuffer.push(az)
  if (zBuffer.length > BUFFER_CAPACITY) {
    zBuffer.shift()
  }
}

/**
 * Claim 1 Fusion Formulation:
 * Computes combined visual-inertial metrics.
 * - S_imu = sqrt( (1/N) * sum((a_z - 9.81)^2) )
 * - C_fused = (0.7 * visualConfidence) + (0.3 * min(1, S_imu / 4.0))
 * - kinematicVerified = S_imu > 0.8 || visualConfidence > 0.82
 */
export function computeImuMetrics(visualConfidence: number): {
  imuShockRms: number
  fusedConfidence: number
  kinematicVerified: boolean
} {
  const imuShockRms = calculateVerticalRmsShock()
  const normalizedShockWeight = Math.min(1.0, imuShockRms / 4.0)
  const fusedConfidence = Number(
    (0.7 * visualConfidence + 0.3 * normalizedShockWeight).toFixed(3)
  )
  const kinematicVerified = imuShockRms > 0.8 || visualConfidence > 0.82

  return {
    imuShockRms,
    fusedConfidence,
    kinematicVerified,
  }
}

/**
 * Manual toggle for faculty live presentations on laptops/desktops
 */
export function setSimulatedRoughRoad(active: boolean) {
  simulatedRoughRoad = active
  console.log(`[SensorFusion] Simulated rough road vibration: ${active ? 'ACTIVE' : 'OFF'}`)
}

export function isRoughRoadActive(): boolean {
  return simulatedRoughRoad
}

/**
 * Triggers a momentary high-G bump spike (e.g., hitting a pothole or speed hump)
 */
export function triggerSimulatedBump(amplitude: number = 3.8) {
  bumpSpikeDecay = amplitude
  console.log(`[SensorFusion] Simulated pothole impact bump triggered (+${amplitude} m/s²)`)
}

// -------------------------------------------------------------
// Real DeviceMotion Event Listener
// -------------------------------------------------------------
if (typeof window !== 'undefined') {
  window.addEventListener('devicemotion', (event: DeviceMotionEvent) => {
    const az =
      event.accelerationIncludingGravity?.z ??
      (event.acceleration?.z ? event.acceleration.z + BASE_GRAVITY : null)

    if (az !== null && !isNaN(az)) {
      hasReceivedHardwareEvent = true
      pushSample(az)
      notifyListeners(calculateVerticalRmsShock(), az)
    }
  })

  // -------------------------------------------------------------
  // High-Fidelity Desktop Fallback Oscillator
  // Runs at ~30 Hz (33ms) to simulate vehicular road dynamics:
  // Baseline 9.81 m/s² ± 1.4 m/s² natural road texture,
  // elevating to high G-force spikes when rough road or bump is active.
  // -------------------------------------------------------------
  let oscPhase = 0
  setInterval(() => {
    if (hasReceivedHardwareEvent) return // Hardware sensor takes precedence

    oscPhase += 0.25
    // Normal asphalt road micro-texture
    const roadNoise = (Math.random() - 0.5) * 1.4
    const roadHarmonic = Math.sin(oscPhase) * 0.45

    let simulatedAz = BASE_GRAVITY + roadNoise + roadHarmonic

    if (simulatedRoughRoad) {
      // High vibration on unpaved/rough surface: ±2.8 m/s² oscillations
      simulatedAz += (Math.random() - 0.5) * 4.2 + Math.cos(oscPhase * 1.8) * 1.8
    }

    if (bumpSpikeDecay > 0.05) {
      // Acute impact spike
      simulatedAz += bumpSpikeDecay * (Math.sin(oscPhase * 3) > 0 ? 1 : -0.7)
      bumpSpikeDecay *= 0.88 // Exponential mechanical shock decay
    } else {
      bumpSpikeDecay = 0.0
    }

    pushSample(simulatedAz)
    notifyListeners(calculateVerticalRmsShock(), simulatedAz)
  }, 33)
}
