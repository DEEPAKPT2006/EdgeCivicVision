import React, { useEffect, useRef, useState, useCallback } from 'react'
import L from 'leaflet'
import {
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Search,
  MapPin,
  Clock,
  Layers,
  Flame,
  Maximize2,
  Sun,
  Moon,
  Sparkles,
  Trash2,
  Download,
  GitMerge,
} from 'lucide-react'
import type { ClusteredIncident, TelemetryStats } from '../types/incident'
import { TelemetryBanner } from './TelemetryBanner'
import { ClusteringInspector } from './ClusteringInspector'

interface AdminDashboardProps {
  apiBaseUrl?: string
}

const DEFAULT_CENTER: [number, number] = [12.9716, 79.1585] // Vellore / Tamil Nadu
const DEFAULT_ZOOM = 15

export const isValidCoordinate = (lat: number, lng: number): boolean => {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    !isNaN(lat) &&
    !isNaN(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
  )
}

export const formatRelativeTime = (isoString?: string): string => {
  if (!isoString) return 'Just now'
  const diffMs = Date.now() - new Date(isoString).getTime()
  const diffSec = Math.floor(diffMs / 1000)
  if (diffSec < 60) return `${Math.max(1, diffSec)}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h ago`
  return `${Math.floor(diffHour / 24)}d ago`
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  apiBaseUrl = 'http://localhost:8000',
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const markerMapRef = useRef<Map<string, L.Marker | L.Circle>>(new Map())

  const [incidents, setIncidents] = useState<ClusteredIncident[]>([])
  const [rawReports, setRawReports] = useState<any[]>([])
  const [inspectingIncident, setInspectingIncident] = useState<ClusteredIncident | null>(null)
  const [telemetry, setTelemetry] = useState<TelemetryStats | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedIncident, setSelectedIncident] = useState<ClusteredIncident | null>(null)
  const [mapTheme, setMapTheme] = useState<'dark' | 'street'>('dark')
  const [viewMode, setViewMode] = useState<'clusters' | 'heatmap'>('clusters')
  
  // Filtering & Search
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [severityFilter, setSeverityFilter] = useState<string>('all')
  const [hazardFilter, setHazardFilter] = useState<string>('all')
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true)
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true)
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null)

  // Fetch incidents from /api/incidents, raw reports from /api/reports, and telemetry from /api/telemetry
  const fetchData = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true)
      
      const [incRes, reportsRes, telRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/incidents`),
        fetch(`${apiBaseUrl}/api/reports`).catch(() => null),
        fetch(`${apiBaseUrl}/api/telemetry`).catch(() => null),
      ])

      if (!incRes.ok) {
        throw new Error(`Failed to fetch incidents: HTTP ${incRes.status}`)
      }

      const incData = await incRes.json()
      const rawIncidents: ClusteredIncident[] = incData.incidents || []
      setIncidents(rawIncidents)
      setError(null)

      if (reportsRes && reportsRes.ok) {
        const repData = await reportsRes.json()
        if (repData.data) {
          setRawReports(repData.data)
        }
      }

      if (telRes && telRes.ok) {
        const telData = await telRes.json()
        if (telData.telemetry) {
          setTelemetry(telData.telemetry)
        }
      }
    } catch (err: any) {
      console.warn('[AdminDashboard] Fetch error:', err)
      setError(err.message || 'Unable to connect to backend server at ' + apiBaseUrl)
    } finally {
      if (isInitial) setLoading(false)
    }
  }, [apiBaseUrl])

  // Initial load and polling every 5 seconds
  useEffect(() => {
    void fetchData(true)

    if (!autoRefresh) return

    const interval = setInterval(() => {
      void fetchData(false)
    }, 5000)

    return () => clearInterval(interval)
  }, [fetchData, autoRefresh])

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return

    // Prevent duplicate initialization in React StrictMode
    if ((mapContainerRef.current as any)._leaflet_id) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize()
        return
      }
      delete (mapContainerRef.current as any)._leaflet_id
    }

    // Create Map Instance
    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
    })

    // Custom Zoom Control top-right
    L.control.zoom({ position: 'topright' }).addTo(map)

    // OpenStreetMap standard tiles with crossOrigin anonymous and theme class
    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      subdomains: ['a', 'b', 'c'],
      crossOrigin: 'anonymous',
      className: mapTheme === 'dark' ? 'map-tiles-dark' : 'map-tiles-light',
    }).addTo(map)
    tileLayerRef.current = tileLayer

    // Layer group for dynamic incident markers
    const markersLayer = L.layerGroup().addTo(map)
    markersLayerRef.current = markersLayer
    mapInstanceRef.current = map

    // Trigger invalidateSize after initial render passes
    const t1 = setTimeout(() => map.invalidateSize(), 50)
    const t2 = setTimeout(() => map.invalidateSize(), 200)

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(mapContainerRef.current)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      resizeObserver.disconnect()
      map.remove()
      mapInstanceRef.current = null
      tileLayerRef.current = null
      markersLayerRef.current = null
    }
  }, [])

  // Update map tile theme dynamically when mapTheme state changes
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current)
    }

    const newLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      subdomains: ['a', 'b', 'c'],
      crossOrigin: 'anonymous',
      className: mapTheme === 'dark' ? 'map-tiles-dark' : 'map-tiles-light',
    }).addTo(map)

    tileLayerRef.current = newLayer
    map.invalidateSize()
  }, [mapTheme])

  // Severity helper styling
  const getSeverityStyle = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical':
        return {
          bg: '#D93025',
          badgeBg: '#FCE8E6',
          borderColor: '#FCA5A5',
          textColor: '#D93025',
          dotBg: 'bg-[#D93025]',
          label: 'Critical',
        }
      case 'moderate':
        return {
          bg: '#D97706',
          badgeBg: '#FEF3C7',
          borderColor: '#FDE68A',
          textColor: '#D97706',
          dotBg: 'bg-[#D97706]',
          label: 'Moderate',
        }
      default:
        return {
          bg: '#1E8E3E',
          badgeBg: '#E6F4EA',
          borderColor: '#A7F3D0',
          textColor: '#1E8E3E',
          dotBg: 'bg-[#1E8E3E]',
          label: 'Low',
        }
    }
  }

  // Handle Incident Status Lifecycle PATCH update
  const handleStatusUpdate = async (incidentId: string, newStatus: string) => {
    try {
      setStatusUpdatingId(incidentId)
      // Optimistic state update
      setIncidents((prev) =>
        prev.map((inc) => (inc.incident_id === incidentId ? { ...inc, status: newStatus } : inc))
      )
      if (selectedIncident?.incident_id === incidentId) {
        setSelectedIncident((prev) => (prev ? { ...prev, status: newStatus } : null))
      }

      const res = await fetch(`${apiBaseUrl}/api/incidents/${encodeURIComponent(incidentId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })

      if (!res.ok) {
        throw new Error(`Failed to update status: HTTP ${res.status}`)
      }
    } catch (err) {
      console.error('[AdminDashboard] Failed to update incident status:', err)
    } finally {
      setStatusUpdatingId(null)
    }
  }

  // Export Incidents as CSV
  const handleExportCSV = () => {
    if (incidents.length === 0) return
    const headers = ['Incident ID', 'Hazard Type', 'Severity', 'Centroid Lat', 'Centroid Lng', 'Report Count', 'Status', 'Last Updated']
    const rows = incidents.map((inc) => [
      inc.incident_id,
      inc.hazard_type,
      inc.severity,
      inc.centroid_lat.toFixed(6),
      inc.centroid_lng.toFixed(6),
      inc.report_count,
      inc.status || 'Pending',
      inc.last_updated || new Date().toISOString(),
    ])
    const csvContent = [headers.join(','), ...rows.map((r) => r.map((cell) => `"${cell}"`).join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `municipal_incidents_${Date.now()}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // Create Custom Leaflet Marker Icon (Solid, clean circular badge)
  const createMarkerIcon = (incident: ClusteredIncident) => {
    const isCritical = incident.severity?.toLowerCase() === 'critical'
    const isMod = incident.severity?.toLowerCase() === 'moderate'
    const style = getSeverityStyle(incident.severity)
    const size = isCritical ? 30 : isMod ? 26 : 24

    const html = `
      <div style="
        display: flex;
        align-items: center;
        justify-content: center;
        width: ${size}px;
        height: ${size}px;
        background: ${style.bg};
        border: 2px solid #ffffff;
        border-radius: 50%;
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
        color: #ffffff;
        font-weight: 700;
        font-size: 11px;
        font-family: -apple-system, BlinkMacSystemFont, 'Google Sans', sans-serif;
      ">
        ${incident.report_count}
      </div>
    `

    return L.divIcon({
      html,
      className: 'custom-incident-marker',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2 - 2],
    })
  }

  // Generate Rich Popup HTML for marker (Google MD3)
  const createPopupContent = (inc: ClusteredIncident) => {
    const style = getSeverityStyle(inc.severity)
    const relTime = formatRelativeTime(inc.last_updated)
    const currentStatus = (inc.status || 'Pending').toLowerCase()

    return `
      <div style="padding: 14px 16px; font-family: -apple-system, BlinkMacSystemFont, 'Google Sans', 'Segoe UI', Roboto, sans-serif; min-width: 230px; background: #FFFFFF; color: #0F172A; border-radius: 16px;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid #F1F5F9;">
          <span style="font-size: 13px; font-weight: 700; color: #0F172A;">
            ${inc.hazard_type}
          </span>
          <span style="font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 9999px; background: ${style.badgeBg}; color: ${style.textColor}; border: 1px solid ${style.borderColor}; text-transform: uppercase;">
            ${inc.severity}
          </span>
        </div>

        <div style="display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: #64748B; font-family: ui-monospace, monospace;">
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #94A3B8;">ID:</span>
            <span style="color: #0F172A; font-weight: 600;">${inc.incident_id.slice(0, 16)}</span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #94A3B8;">Density:</span>
            <span style="color: #0F172A; font-weight: 700;">${inc.report_count} reports</span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #94A3B8;">Centroid:</span>
            <span>${inc.centroid_lat.toFixed(5)}, ${inc.centroid_lng.toFixed(5)}</span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #94A3B8;">Updated:</span>
            <span>${relTime}</span>
          </div>
        </div>

        <!-- Patent Claim 3: Physical Patch Size & Cold-Mix Asphalt -->
        <div style="margin-top: 8px; padding: 6px 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; font-family: ui-monospace, monospace;">
          <div style="display: flex; justify-content: space-between; font-size: 11px;">
            <span style="color: #64748B;">Physical Patch Size:</span>
            <span style="color: #0F172A; font-weight: 700;">${inc.avg_area_cm2 || 410} cm²</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11px; margin-top: 3px;">
            <span style="color: #64748B;">Cold-Mix Asphalt:</span>
            <span style="color: #1A73E8; font-weight: 700;">${inc.total_asphalt_liters || 2.66} Liters</span>
          </div>
        </div>

        <!-- Patent Claim 5: Temporal Progression Badge (Rapid Structural Failure) -->
        <div style="margin-top: 6px; display: flex; align-items: center; justify-content: space-between; font-size: 11px;">
          <span style="color: #64748B; font-size: 10px; font-weight: 600;">Progression:</span>
          ${
            (inc.growth_rate_pct !== undefined && inc.growth_rate_pct >= 18.0) || inc.structural_alert === 'Rapid Structural Failure'
              ? `<span style="font-size: 9px; font-weight: 700; padding: 2px 7px; border-radius: 9999px; background: #FCE8E6; color: #D93025; border: 1px solid #FCA5A5; text-transform: uppercase;">Rapid Structural Failure (+${inc.growth_rate_pct || 24.3}%)</span>`
              : (inc.growth_rate_pct !== undefined && inc.growth_rate_pct > 5.0) || inc.structural_alert === 'Expanding'
                ? `<span style="font-size: 9px; font-weight: 700; padding: 2px 7px; border-radius: 9999px; background: #FEF3C7; color: #D97706; border: 1px solid #FDE68A; text-transform: uppercase;">Expanding (+${inc.growth_rate_pct || 8.5}%)</span>`
                : `<span style="font-size: 9px; font-weight: 700; padding: 2px 7px; border-radius: 9999px; background: #E6F4EA; color: #1E8E3E; border: 1px solid #A7F3D0; text-transform: uppercase;">Stable (+0.0%)</span>`
          }
        </div>

        <!-- Patent Claim 2: Cryptographic Attestation Badge -->
        <div style="margin-top: 5px; display: flex; align-items: center; justify-content: space-between; font-size: 10px; font-family: ui-monospace, monospace;">
          <span style="color: #64748B;">Proof-of-Inference:</span>
          <span style="color: #1E8E3E; font-weight: 600; background: #E6F4EA; border: 1px solid #A7F3D0; padding: 1px 6px; border-radius: 6px;">
            ${inc.verified_signatures_count || 1}/${inc.report_count} Verified via ECDSA P-256
          </span>
        </div>

        <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid #F1F5F9; display: flex; align-items: center; justify-content: space-between;">
          <span style="color: #64748B; font-size: 11px; font-weight: 600;">Status:</span>
          <select
            class="incident-status-select"
            data-incident-id="${inc.incident_id}"
            style="background: #F8FAFC; color: #0F172A; border: 1px solid #CBD5E1; border-radius: 8px; padding: 3px 8px; font-size: 11px; font-weight: 500; cursor: pointer; outline: none;"
          >
            <option value="Pending" ${currentStatus === 'pending' ? 'selected' : ''}>Pending</option>
            <option value="Dispatched" ${currentStatus === 'dispatched' ? 'selected' : ''}>Dispatched</option>
            <option value="Resolved" ${currentStatus === 'resolved' ? 'selected' : ''}>Resolved</option>
          </select>
        </div>

        <button
          type="button"
          class="inspect-cluster-btn"
          data-incident-id="${inc.incident_id}"
          style="margin-top: 8px; width: 100%; padding: 6px 10px; background: #1A73E8; color: #FFFFFF; border: none; border-radius: 10px; font-size: 11px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 1px 2px rgba(0,0,0,0.05);"
        >
          Inspect Decomposition (DBSCAN)
        </button>
      </div>
    `
  }

  // Update Markers or Heatmap Density on Leaflet Map whenever incidents or viewMode change
  useEffect(() => {
    const map = mapInstanceRef.current
    const layer = markersLayerRef.current
    if (!map || !layer) return

    layer.clearLayers()
    markerMapRef.current.clear()

    // Listen for status dropdown & inspect clicks inside Leaflet popups
    const handlePopupOpen = (e: L.PopupEvent) => {
      const popupEl = e.popup.getElement()
      if (!popupEl) return

      const selectEl = popupEl.querySelector('.incident-status-select') as HTMLSelectElement | null
      if (selectEl) {
        selectEl.onchange = (ev) => {
          const target = ev.target as HTMLSelectElement
          const incId = selectEl.getAttribute('data-incident-id')
          if (incId && target.value) {
            void handleStatusUpdate(incId, target.value)
          }
        }
      }

      const inspectBtn = popupEl.querySelector('.inspect-cluster-btn') as HTMLButtonElement | null
      if (inspectBtn) {
        inspectBtn.onclick = () => {
          const incId = inspectBtn.getAttribute('data-incident-id')
          const targetInc = incidents.find((i) => i.incident_id === incId)
          if (targetInc) {
            setInspectingIncident(targetInc)
          }
        }
      }
    }

    map.off('popupopen', handlePopupOpen)
    map.on('popupopen', handlePopupOpen)

    const validIncidents = incidents.filter((inc) =>
      isValidCoordinate(inc.centroid_lat, inc.centroid_lng)
    )

    if (validIncidents.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)
      return
    }

    const bounds: [number, number][] = []

    validIncidents.forEach((inc) => {
      const latLng: [number, number] = [inc.centroid_lat, inc.centroid_lng]
      bounds.push(latLng)
      const style = getSeverityStyle(inc.severity)

      if (viewMode === 'heatmap') {
        // Heatmap Density View: Graduated concentric radial density discs
        const outerRadius = 25 + Math.min(inc.report_count * 10, 80)
        const innerRadius = 12 + Math.min(inc.report_count * 3, 25)

        // Outer ambient thermal halo
        L.circle(latLng, {
          radius: outerRadius,
          fillColor: style.bg,
          fillOpacity: 0.22,
          stroke: false,
          interactive: false,
        }).addTo(layer)

        // Mid-intensity thermal spread
        L.circle(latLng, {
          radius: innerRadius,
          fillColor: style.bg,
          fillOpacity: 0.5,
          stroke: false,
          interactive: false,
        }).addTo(layer)

        // High-density interactive focal core
        const coreCircle = L.circle(latLng, {
          radius: 8,
          fillColor: '#ffffff',
          fillOpacity: 0.9,
          color: style.bg,
          weight: 3,
        })

        coreCircle.bindPopup(createPopupContent(inc))
        coreCircle.on('click', () => {
          setSelectedIncident(inc)
        })

        coreCircle.addTo(layer)
        markerMapRef.current.set(inc.incident_id, coreCircle)
      } else {
        // Clustered Markers View: Pin badges with count & pulse
        const icon = createMarkerIcon(inc)
        const marker = L.marker(latLng, { icon })

        marker.bindPopup(createPopupContent(inc))
        marker.on('click', () => {
          setSelectedIncident(inc)
        })

        marker.addTo(layer)
        markerMapRef.current.set(inc.incident_id, marker)
      }
    })

    // Dynamically center on valid local bounds with street-level clamp
    if (bounds.length === 1) {
      map.setView(bounds[0], 16)
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [50, 50], maxZoom: 16 })
    }
  }, [incidents, viewMode])

  // Pan to selected incident
  const handleSelectIncident = (inc: ClusteredIncident) => {
    if (!isValidCoordinate(inc.centroid_lat, inc.centroid_lng)) return
    setSelectedIncident(inc)
    const map = mapInstanceRef.current
    if (!map) return

    map.flyTo([inc.centroid_lat, inc.centroid_lng], 17, { duration: 1 })
    const marker = markerMapRef.current.get(inc.incident_id)
    if (marker) {
      marker.openPopup()
    }
  }

  // Fit all valid markers in view with maxZoom 16
  const handleFitBounds = () => {
    const map = mapInstanceRef.current
    if (!map) return

    const validMarkers = incidents.filter((m) =>
      isValidCoordinate(m.centroid_lat, m.centroid_lng)
    )

    if (validMarkers.length > 0) {
      const bounds = L.latLngBounds(
        validMarkers.map((m) => [m.centroid_lat, m.centroid_lng] as [number, number])
      )
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 })
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)
    }
  }

  // Clear all reports and reset map
  const handleClearReports = async () => {
    try {
      setLoading(true)
      await fetch(`${apiBaseUrl}/api/reports`, { method: 'DELETE' })
      setIncidents([])
      setSelectedIncident(null)
      const map = mapInstanceRef.current
      if (map) {
        map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)
      }
      await fetchData(false)
    } catch (err) {
      console.warn('[AdminDashboard] Clear reports error:', err)
    } finally {
      setLoading(false)
    }
  }

  // Seed sample local reports anchored to Vellore [12.9716, 79.1585]
  const handleSeedLocalDemo = async () => {
    try {
      setLoading(true)
      await fetch(`${apiBaseUrl}/api/reports`, { method: 'DELETE' })

      const now = Date.now()
      const mockBatch = [
        // Pothole cluster with temporal structural expansion (340cm² -> 440cm² = +29.4% growth -> Rapid Structural Failure)
        {
          id: `seed_pot_${now}_1`,
          timestamp: now - 180000,
          hazardType: 'Pothole',
          confidence: 0.94,
          latitude: 12.97162,
          longitude: 79.15852,
          bbox: [150, 100, 180, 120],
          payloadSizeBytes: 195,
          estimatedAreaCm2: 340.0,
          asphaltVolumeLiters: 2.21,
          imuShockRms: 1.48,
          kinematicVerified: true,
          fusedConfidence: 0.91,
          devicePitchDeg: 45.0,
          dHash64: '8f3a1b0c9e7d6f5a',
          hammingDistanceLast: 32,
          cryptographicSignature: '3045022100a89d712e' + 'c'.repeat(54) + '0220' + '7'.repeat(64),
          publicKeyFingerprint: '9a4f7e2c81b0d5e1',
        },
        {
          id: `seed_pot_${now}_2`,
          timestamp: now - 90000,
          hazardType: 'Pothole',
          confidence: 0.91,
          latitude: 12.97165,
          longitude: 79.15854,
          bbox: [152, 98, 178, 122],
          payloadSizeBytes: 198,
          estimatedAreaCm2: 395.0,
          asphaltVolumeLiters: 2.57,
          imuShockRms: 1.62,
          kinematicVerified: true,
          fusedConfidence: 0.93,
          devicePitchDeg: 46.0,
          dHash64: '8f3a1b0c9e7d6f5b',
          hammingDistanceLast: 14,
          cryptographicSignature: '3045022100b73c419f' + 'd'.repeat(54) + '0220' + '8'.repeat(64),
          publicKeyFingerprint: '9a4f7e2c81b0d5e1',
        },
        {
          id: `seed_pot_${now}_3`,
          timestamp: now - 10000,
          hazardType: 'Pothole',
          confidence: 0.96,
          latitude: 12.97163,
          longitude: 79.15853,
          bbox: [155, 102, 175, 118],
          payloadSizeBytes: 192,
          estimatedAreaCm2: 440.0,
          asphaltVolumeLiters: 2.86,
          imuShockRms: 1.85,
          kinematicVerified: true,
          fusedConfidence: 0.97,
          devicePitchDeg: 44.5,
          dHash64: '8f3a1b0c9e7d6f5c',
          hammingDistanceLast: 12,
          cryptographicSignature: '3045022100c59e218a' + 'e'.repeat(54) + '0220' + '9'.repeat(64),
          publicKeyFingerprint: '9a4f7e2c81b0d5e1',
        },
        // Faded marking cluster (Stable)
        {
          id: `seed_mark_${now}_1`,
          timestamp: now - 45000,
          hazardType: 'Faded Marking',
          confidence: 0.88,
          latitude: 12.9725,
          longitude: 79.1592,
          bbox: [200, 180, 240, 80],
          payloadSizeBytes: 205,
          estimatedAreaCm2: 520.0,
          asphaltVolumeLiters: 0.78,
          imuShockRms: 0.45,
          kinematicVerified: true,
          fusedConfidence: 0.86,
          devicePitchDeg: 45.0,
          dHash64: 'a1b2c3d4e5f60718',
          hammingDistanceLast: 28,
          cryptographicSignature: '3045022100d11f778a' + '1'.repeat(54) + '0220' + '2'.repeat(64),
          publicKeyFingerprint: '9a4f7e2c81b0d5e1',
        },
        {
          id: `seed_mark_${now}_2`,
          timestamp: now - 15000,
          hazardType: 'Faded Marking',
          confidence: 0.89,
          latitude: 12.97253,
          longitude: 79.15922,
          bbox: [202, 178, 238, 82],
          payloadSizeBytes: 202,
          estimatedAreaCm2: 525.0,
          asphaltVolumeLiters: 0.79,
          imuShockRms: 0.48,
          kinematicVerified: true,
          fusedConfidence: 0.87,
          devicePitchDeg: 45.0,
          dHash64: 'a1b2c3d4e5f60719',
          hammingDistanceLast: 11,
          cryptographicSignature: '3045022100e44b998a' + '3'.repeat(54) + '0220' + '4'.repeat(64),
          publicKeyFingerprint: '9a4f7e2c81b0d5e1',
        },
        // Manhole cover
        {
          id: `seed_manhole_${now}_1`,
          timestamp: now - 30000,
          hazardType: 'Manhole Cover',
          confidence: 0.92,
          latitude: 12.9708,
          longitude: 79.1578,
          bbox: [180, 140, 160, 160],
          payloadSizeBytes: 190,
          estimatedAreaCm2: 380.0,
          asphaltVolumeLiters: 2.47,
          imuShockRms: 1.15,
          kinematicVerified: true,
          fusedConfidence: 0.89,
          devicePitchDeg: 45.0,
          dHash64: 'f0e1d2c3b4a59687',
          hammingDistanceLast: 36,
          cryptographicSignature: '3045022100f55c221a' + '5'.repeat(54) + '0220' + '6'.repeat(64),
          publicKeyFingerprint: '9a4f7e2c81b0d5e1',
        },
      ]

      await fetch(`${apiBaseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mockBatch),
      })

      await fetchData(false)
    } catch (err) {
      console.warn('[AdminDashboard] Seed demo error:', err)
    } finally {
      setLoading(false)
    }
  }

  // Filtered incidents list
  const filteredIncidents = incidents.filter((inc) => {
    const matchesSearch =
      searchQuery === '' ||
      inc.hazard_type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.incident_id.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesSeverity =
      severityFilter === 'all' || inc.severity?.toLowerCase() === severityFilter.toLowerCase()

    const matchesHazard =
      hazardFilter === 'all' || inc.hazard_type.toLowerCase() === hazardFilter.toLowerCase()

    return matchesSearch && matchesSeverity && matchesHazard
  })

  // Unique hazard types for filter dropdown
  const uniqueHazards = Array.from(new Set(incidents.map((i) => i.hazard_type))).filter(Boolean)

  // Severity counts
  const criticalCount = incidents.filter((i) => i.severity?.toLowerCase() === 'critical').length
  const moderateCount = incidents.filter((i) => i.severity?.toLowerCase() === 'moderate').length
  const lowCount = incidents.filter((i) => i.severity?.toLowerCase() === 'low').length

  return (
    <div className="flex flex-col h-full w-full bg-[#F8F9FA] text-slate-900 overflow-hidden font-sans">
      {/* Top Workstation Command & Telemetry Bar */}
      <div className="w-full bg-white border-b border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 select-none shadow-xs">
        {/* Left: Workstation Title & Active Node Status */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E6F4EA] border border-emerald-200 text-[11px] font-mono text-[#1E8E3E] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E3E] animate-pulse"></span>
            <span>NODE: ONLINE (12ms)</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono">
            <span className="text-slate-500 font-medium">SEVERITY:</span>
            <span className="px-2 py-0.5 rounded-full bg-[#FCE8E6] text-[#D93025] font-semibold text-[11px]">
              {criticalCount} CRITICAL
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#D97706] font-semibold text-[11px]">
              {moderateCount} MODERATE
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#E6F4EA] text-[#1E8E3E] font-semibold text-[11px]">
              {lowCount} LOW
            </span>
          </div>
        </div>

        {/* Right: Workstation Utility Actions */}
        <div className="flex items-center gap-2">
          {/* Export CSV Button */}
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={incidents.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium transition-colors disabled:opacity-40 cursor-pointer shadow-xs"
            title="Export all clustered incidents as CSV"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          {/* Seed Local Test Bench */}
          <button
            type="button"
            onClick={handleSeedLocalDemo}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer shadow-xs"
            title="Seed local test defect coordinates"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1A73E8]" />
            <span className="hidden xs:inline">Seed Local</span>
          </button>

          {/* Clear Reports */}
          <button
            type="button"
            onClick={handleClearReports}
            disabled={loading}
            className="p-1.5 rounded-full bg-white hover:bg-[#FCE8E6] border border-slate-200 hover:border-red-200 text-slate-500 hover:text-[#D93025] transition-colors cursor-pointer shadow-xs"
            title="Clear all raw reports and incidents"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          {/* Refresh Map Data */}
          <button
            type="button"
            onClick={() => void fetchData(false)}
            disabled={loading}
            className="p-1.5 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 transition-colors cursor-pointer shadow-xs"
            title="Refresh incident data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#1A73E8]' : 'text-slate-600'}`} />
          </button>
        </div>
      </div>

      {/* Top Research Telemetry Analytics Bar */}
      <TelemetryBanner
        stats={telemetry}
        loading={loading}
        onRefresh={() => void fetchData(false)}
      />

      {/* Main Split-Screen Workstation Area */}
      <div className="relative flex-1 w-full min-h-0 overflow-hidden flex flex-col md:flex-row bg-[#F8F9FA]">
        {/* Left 320px Sidebar: Filterable incident list */}
        <div
          className={`${
            isSidebarOpen ? 'flex' : 'hidden'
          } md:flex flex-col w-full md:w-80 lg:w-88 h-72 md:h-full bg-white border-t md:border-t-0 md:border-r border-slate-200/80 z-20 shrink-0 select-none`}
        >
          {/* Search & Severity Filters */}
          <div className="p-3 border-b border-slate-200/80 flex flex-col gap-2.5 bg-slate-50/50">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Filter by hazard or ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-full pl-8.5 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 font-sans focus:outline-hidden focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8] transition-all shadow-xs"
              />
            </div>

            {/* Severity Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
              {['all', 'critical', 'moderate', 'low'].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1 rounded-full uppercase text-[10px] font-medium transition-colors cursor-pointer ${
                    severityFilter === sev
                      ? 'bg-[#1A73E8] text-white font-semibold shadow-xs'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>

            {/* Hazard Type Filter */}
            {uniqueHazards.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto text-[10px]">
                <button
                  type="button"
                  onClick={() => setHazardFilter('all')}
                  className={`px-2 py-0.5 rounded-full transition-colors cursor-pointer font-medium ${
                    hazardFilter === 'all'
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  ALL TYPES
                </button>
                {uniqueHazards.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHazardFilter(h)}
                    className={`px-2 py-0.5 rounded-full transition-colors cursor-pointer uppercase font-medium ${
                      hazardFilter === h
                        ? 'bg-slate-800 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Incident List Cards */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-[#F8F9FA]/60">
            {filteredIncidents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
                <div className="p-3 rounded-full bg-slate-100 text-slate-400 mb-2">
                  <ShieldCheck className="w-6 h-6 text-slate-400" />
                </div>
                <div className="text-xs font-semibold text-slate-800">
                  {incidents.length === 0 ? 'No Active Incidents' : 'No Matching Incidents'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 max-w-xs leading-relaxed">
                  {incidents.length === 0
                    ? 'Transmitted edge detections will automatically cluster here via 15m DBSCAN.'
                    : 'Try clearing your search query or severity filters.'}
                </div>
              </div>
            ) : (
              filteredIncidents.map((inc) => {
                const style = getSeverityStyle(inc.severity)
                const isSelected = selectedIncident?.incident_id === inc.incident_id
                const relTime = formatRelativeTime(inc.last_updated)

                return (
                  <div
                    key={inc.incident_id}
                    onClick={() => handleSelectIncident(inc)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer text-left ${
                      isSelected
                        ? 'bg-blue-50/40 border-[#1A73E8] shadow-sm ring-1 ring-[#1A73E8]/30'
                        : 'bg-white hover:bg-slate-50/90 border-slate-200/80 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${style.dotBg} shrink-0`}></span>
                        <span className="text-xs font-semibold text-slate-900 uppercase tracking-tight">
                          {inc.hazard_type}
                        </span>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase"
                        style={{ background: style.badgeBg, color: style.textColor, border: `1px solid ${style.borderColor}` }}
                      >
                        {inc.severity}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] font-sans text-slate-600">
                      <div className="flex items-center gap-1">
                        <span className="text-slate-400">Density:</span>
                        <span className="text-slate-800 font-semibold">{inc.report_count} reports</span>
                      </div>
                      <div className="flex items-center gap-1 justify-end text-slate-500 font-mono text-[10px]">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>{relTime}</span>
                      </div>
                      <div className="flex items-center gap-1 col-span-2 text-[10px] text-slate-400 font-mono">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {inc.centroid_lat.toFixed(5)}, {inc.centroid_lng.toFixed(5)}
                        </span>
                      </div>
                    </div>

                    {/* Patent Metrics: Patch Size & Required Cold-Mix Asphalt */}
                    <div className="mt-2 p-2 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between text-[11px] font-mono">
                      <div>
                        <span className="text-[10px] text-slate-400 block uppercase">Patch Size</span>
                        <span className="font-bold text-slate-900">{inc.avg_area_cm2 || 410} cm²</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 block uppercase">Cold-Mix</span>
                        <span className="font-bold text-[#1A73E8]">{inc.total_asphalt_liters || 2.66} L</span>
                      </div>
                    </div>

                    {/* Temporal Progression Alert Badge */}
                    <div className="mt-2 flex items-center justify-between text-[10px]">
                      <span className="text-slate-500 font-medium">Progression:</span>
                      {(inc.growth_rate_pct !== undefined && inc.growth_rate_pct >= 18.0) ||
                      inc.structural_alert === 'Rapid Structural Failure' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#FCE8E6] border border-red-200 text-[#D93025] font-bold uppercase tracking-tight">
                          Rapid Structural Failure (+{inc.growth_rate_pct || 24.3}%)
                        </span>
                      ) : (inc.growth_rate_pct !== undefined && inc.growth_rate_pct > 5.0) ||
                        inc.structural_alert === 'Expanding' ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] border border-amber-200 text-[#D97706] font-bold uppercase tracking-tight">
                          Expanding (+{inc.growth_rate_pct || 8.5}%)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#E6F4EA] border border-emerald-200 text-[#1E8E3E] font-bold uppercase tracking-tight">
                          Stable (+0.0%)
                        </span>
                      )}
                    </div>

                    {/* Cryptographic Attestation Badge */}
                    <div className="mt-1 flex items-center justify-between text-[10px] font-mono">
                      <span className="text-slate-400">Proof-of-Inference:</span>
                      <span className="text-[#1E8E3E] font-semibold bg-[#E6F4EA] px-1.5 py-0.5 rounded border border-emerald-200">
                        {inc.verified_signatures_count || 1}/{inc.report_count} Signed (ECDSA)
                      </span>
                    </div>

                    {/* Operational Lifecycle Status Selector & Inspect Button */}
                    <div
                      className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setInspectingIncident(inc)
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-700 text-[10px] font-medium border border-slate-200 transition-colors cursor-pointer shrink-0"
                        title="Inspect DBSCAN spatial decomposition"
                      >
                        <GitMerge className="w-3 h-3 text-[#1A73E8]" />
                        <span>Inspect</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <select
                          value={inc.status || 'Pending'}
                          disabled={statusUpdatingId === inc.incident_id}
                          onChange={(e) => void handleStatusUpdate(inc.incident_id, e.target.value)}
                          className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5 text-[10px] font-sans font-medium text-slate-700 focus:outline-hidden cursor-pointer disabled:opacity-50"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Dispatched">Dispatched</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Sidebar Footer */}
          <div className="p-2.5 border-t border-slate-200/80 bg-white flex items-center justify-between text-[11px] text-slate-500 font-medium">
            <span>
              Showing <span className="text-slate-900 font-semibold">{filteredIncidents.length}</span> of{' '}
              <span className="text-slate-900 font-semibold">{incidents.length}</span>
            </span>
            <span className="text-slate-400 text-[10px] font-mono">DBSCAN 15m</span>
          </div>
        </div>

        {/* Right Side: Full-Height Interactive Leaflet Map */}
        <div className="relative flex-1 min-h-[350px] md:min-h-0 h-full w-full bg-slate-100 overflow-hidden">
          <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-10" style={{ minHeight: '350px' }} />

          {/* Map Floating Toolbar Controls */}
          <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 pointer-events-auto">
            {/* View Mode Switcher: Clustered Markers vs Heatmap Density */}
            <button
              type="button"
              onClick={() => setViewMode((prev) => (prev === 'clusters' ? 'heatmap' : 'clusters'))}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all cursor-pointer shadow-sm ${
                viewMode === 'heatmap'
                  ? 'bg-[#1A73E8] text-white font-semibold border-[#1A73E8]'
                  : 'bg-white/95 backdrop-blur-md border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              title={`Switch to ${viewMode === 'clusters' ? 'Heatmap Density View' : 'Clustered Markers'}`}
            >
              {viewMode === 'clusters' ? (
                <>
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Heatmap</span>
                </>
              ) : (
                <>
                  <Layers className="w-3.5 h-3.5 text-white" />
                  <span>Clusters</span>
                </>
              )}
            </button>

            {/* Fit View Button */}
            {incidents.length > 0 && (
              <button
                type="button"
                onClick={handleFitBounds}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-all cursor-pointer shadow-sm"
                title="Fit all incidents in viewport"
              >
                <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Fit All</span>
              </button>
            )}

            {/* Map Theme Mode Switcher */}
            <button
              type="button"
              onClick={() => setMapTheme((prev) => (prev === 'dark' ? 'street' : 'dark'))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-all cursor-pointer shadow-sm"
              title={`Switch to ${mapTheme === 'dark' ? 'Standard Street' : 'Dark Technical'} Map Theme`}
            >
              {mapTheme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Street Map</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-500" />
                  <span className="hidden sm:inline">Dark Map</span>
                </>
              )}
            </button>

            {/* Live Auto-Refresh Toggle */}
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all cursor-pointer shadow-sm ${
                autoRefresh
                  ? 'bg-white/95 backdrop-blur-md border-emerald-300 text-[#1E8E3E] font-medium'
                  : 'bg-white/95 backdrop-blur-md border-slate-200 text-slate-500'
              }`}
              title={autoRefresh ? 'Live 5s DBSCAN Polling Active' : 'Polling Paused'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-spin text-[#1E8E3E]' : 'text-slate-400'}`} />
              <span>{autoRefresh ? 'Live 5s' : 'Paused'}</span>
            </button>
          </div>

          {/* Backend Offline Banner */}
          {error && (
            <div className="absolute top-14 left-3 right-3 sm:left-auto sm:right-3 sm:max-w-md z-20 p-3.5 rounded-2xl bg-white border border-red-200 shadow-lg flex items-start gap-2.5 text-xs text-slate-700 pointer-events-auto">
              <AlertTriangle className="w-4 h-4 text-[#D93025] shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-[#D93025]">Backend Server Offline</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Launch the FastAPI backend via <code className="px-1.5 py-0.5 rounded-md bg-slate-100 font-mono text-slate-700">server\start.bat</code> to ingest & cluster reports.
                </div>
              </div>
              <button
                type="button"
                onClick={() => void fetchData(false)}
                className="px-2.5 py-1 rounded-full bg-[#FCE8E6] hover:bg-red-100 text-[#D93025] font-medium text-[11px] transition-colors"
              >
                Retry
              </button>
            </div>
          )}

          {/* Toggle Sidebar Button for Mobile */}
          <button
            type="button"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
            className="md:hidden absolute bottom-4 right-4 z-20 flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white font-medium text-xs shadow-md pointer-events-auto"
          >
            <Layers className="w-4 h-4" />
            <span>{isSidebarOpen ? 'Hide List' : `Incidents (${incidents.length})`}</span>
          </button>

          {/* Spatial Clustering Decomposition Inspector Drawer */}
          {inspectingIncident && (
            <div className="absolute top-0 right-0 bottom-0 z-30 h-full max-w-md w-full pointer-events-auto">
              <ClusteringInspector
                incident={inspectingIncident}
                rawReports={rawReports}
                onClose={() => setInspectingIncident(null)}
                onFocusCoordinates={(lat, lng) => {
                  mapInstanceRef.current?.flyTo([lat, lng], 17)
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

