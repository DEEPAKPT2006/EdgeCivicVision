export type IncidentSeverity = 'Low' | 'Moderate' | 'Critical'

export interface ClusteredIncident {
  incident_id: string
  hazard_type: string
  centroid_lat: number
  centroid_lng: number
  report_count: number
  severity: IncidentSeverity | string
  status: 'active' | 'resolved' | string
  last_updated: string
  reports?: string[]
  // Patent-Grade Spatio-Temporal Metrics
  avg_area_cm2?: number
  total_asphalt_liters?: number
  growth_rate_pct?: number
  structural_alert?: 'Stable' | 'Expanding' | 'Rapid Structural Failure' | string
  verified_signatures_count?: number
}

export interface TelemetryStats {
  total_reports: number
  total_incidents: number
  total_metadata_bytes: number
  total_metadata_kb: number
  total_metadata_mb: number
  benchmark_raw_stream_bytes: number
  benchmark_raw_stream_mb: number
  bandwidth_saved_bytes: number
  bandwidth_saved_kb: number
  bandwidth_saved_mb: number
  compression_ratio: string
}
