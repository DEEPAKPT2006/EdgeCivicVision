export type SeverityGrade = 'Minor' | 'Moderate' | 'Severe'

export interface HazardReport {
  id: string
  timestamp: number
  hazardType: string
  confidence: number
  bbox: [number, number, number, number] // [x, y, w, h] normalized or pixel
  latitude: number
  longitude: number
  accuracy: number
  payloadSizeBytes: number // For research paper telemetry
  severityGrade?: SeverityGrade
  normalizedArea?: number // Bounding box area percentage (0-100%)

  // --- Patent-Grade Edge Civic Algorithmic Fields ---
  imuShockRms: number // Vertical RMS vibration in m/s²
  kinematicVerified: boolean // True if fused visual + IMU score passes threshold
  fusedConfidence: number // Combined Vision + IMU confidence score 0.0 - 1.0
  devicePitchDeg: number // Phone tilt angle θ in degrees
  estimatedAreaCm2: number // Real-world surface area via inverse homography
  asphaltVolumeLiters: number // Estimated cold-mix repair volume required
  dHash64: string // 16-character hex string representing 64-bit perceptual hash
  hammingDistanceLast: number // Bit difference from previous logged report
  cryptographicSignature: string // ECDSA P-256 hex signature of payload
  publicKeyFingerprint: string // SHA-256 thumbprint of non-exportable client key
}

