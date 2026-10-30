import json
from contextlib import asynccontextmanager
from typing import List, Union, Dict, Any, Optional
from fastapi import FastAPI, HTTPException, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from database import (
    init_db,
    save_raw_report,
    save_raw_reports_batch,
    get_all_raw_reports,
    get_all_incidents,
    get_telemetry_stats,
    update_incident_status,
    get_db_connection
)
from clustering import run_spatial_clustering

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize SQLite database and run initial clustering
    init_db()
    run_spatial_clustering()
    yield

app = FastAPI(
    title="Edge Civic Vision Backend API",
    description="Backend Ingestion API, Spatial Clustering Pipeline, and Telemetry Engine",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for development frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://localhost:3000",
        "*"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class HazardReportModel(BaseModel):
    id: str
    timestamp: Optional[int] = None
    hazardType: Optional[str] = Field(None, alias="hazard_type")
    hazard_type: Optional[str] = None
    confidence: float = 0.85
    bbox: Optional[Union[List[float], List[int]]] = [160, 120, 320, 240]
    latitude: float
    longitude: float
    accuracy: Optional[float] = 10.0
    payloadSizeBytes: Optional[int] = Field(None, alias="payload_size_bytes")
    payload_size_bytes: Optional[int] = None

    # Patent-Grade Algorithmic Fields
    imuShockRms: Optional[float] = Field(None, alias="imu_shock_rms")
    imu_shock_rms: Optional[float] = None
    kinematicVerified: Optional[bool] = Field(None, alias="kinematic_verified")
    kinematic_verified: Optional[bool] = None
    fusedConfidence: Optional[float] = Field(None, alias="fused_confidence")
    fused_confidence: Optional[float] = None
    devicePitchDeg: Optional[float] = Field(None, alias="device_pitch_deg")
    device_pitch_deg: Optional[float] = None
    estimatedAreaCm2: Optional[float] = Field(None, alias="estimated_area_cm2")
    estimated_area_cm2: Optional[float] = None
    asphaltVolumeLiters: Optional[float] = Field(None, alias="asphalt_volume_liters")
    asphalt_volume_liters: Optional[float] = None
    dHash64: Optional[str] = Field(None, alias="dhash64")
    dhash64: Optional[str] = None
    hammingDistanceLast: Optional[int] = Field(None, alias="hamming_distance_last")
    hamming_distance_last: Optional[int] = None
    cryptographicSignature: Optional[str] = Field(None, alias="cryptographic_signature")
    cryptographic_signature: Optional[str] = None
    publicKeyFingerprint: Optional[str] = Field(None, alias="public_key_fingerprint")
    public_key_fingerprint: Optional[str] = None

    model_config = {
        "populate_by_name": True,
        "extra": "allow"
    }

    def to_db_dict(self) -> Dict[str, Any]:
        h_type = self.hazard_type or self.hazardType or "Pothole"
        size_bytes = self.payload_size_bytes or self.payloadSizeBytes or 200
        return {
            "id": self.id,
            "timestamp": self.timestamp,
            "hazard_type": h_type,
            "confidence": self.confidence,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "bbox": self.bbox,
            "payload_size_bytes": size_bytes,
            "imu_shock_rms": self.imu_shock_rms if self.imu_shock_rms is not None else (self.imuShockRms or 1.25),
            "kinematic_verified": self.kinematic_verified if self.kinematic_verified is not None else (self.kinematicVerified if self.kinematicVerified is not None else True),
            "fused_confidence": self.fused_confidence if self.fused_confidence is not None else (self.fusedConfidence or 0.88),
            "device_pitch_deg": self.device_pitch_deg if self.device_pitch_deg is not None else (self.devicePitchDeg or 45.0),
            "estimated_area_cm2": self.estimated_area_cm2 if self.estimated_area_cm2 is not None else (self.estimatedAreaCm2 or 410.0),
            "asphalt_volume_liters": self.asphalt_volume_liters if self.asphalt_volume_liters is not None else (self.asphaltVolumeLiters or 2.66),
            "dhash64": self.dhash64 if self.dhash64 is not None else (self.dHash64 or ""),
            "cryptographic_signature": self.cryptographic_signature if self.cryptographic_signature is not None else (self.cryptographicSignature or ""),
            "public_key_fingerprint": self.public_key_fingerprint if self.public_key_fingerprint is not None else (self.publicKeyFingerprint or "")
        }

@app.get("/")
@app.get("/health")
@app.get("/api/health")
async def health_check():
    return {
        "status": "online",
        "service": "Civic Vision Edge Backend",
        "version": "1.0.0"
    }

@app.post("/api/reports")
async def ingest_report(request: Request, background_tasks: BackgroundTasks):
    """
    Ingests single or batched HazardReport objects, saves them to SQLite raw_reports,
    and runs the spatial clustering engine.
    """
    try:
        data = await request.json()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid JSON payload: {str(e)}")

    if isinstance(data, list):
        if not data:
            raise HTTPException(status_code=400, detail="Empty report batch received")
        
        parsed_reports = []
        for item in data:
            model = HazardReportModel(**item)
            parsed_reports.append(model.to_db_dict())
        
        saved_ids = save_raw_reports_batch(parsed_reports)
        incidents = run_spatial_clustering()
        
        return {
            "status": "success",
            "count": len(saved_ids),
            "report_ids": saved_ids,
            "active_incidents_count": len(incidents),
            "message": f"Successfully ingested batch of {len(saved_ids)} hazard report(s)"
        }
    elif isinstance(data, dict):
        model = HazardReportModel(**data)
        report_dict = model.to_db_dict()
        
        report_id = save_raw_report(report_dict)
        incidents = run_spatial_clustering()
        
        return {
            "status": "success",
            "report_id": report_id,
            "active_incidents_count": len(incidents),
            "message": "Hazard report registered and clustered successfully"
        }
    else:
        raise HTTPException(status_code=400, detail="Payload must be a JSON object or array")

@app.get("/api/reports")
async def get_reports():
    """Returns all ingested raw reports."""
    reports = get_all_raw_reports()
    return {
        "status": "success",
        "count": len(reports),
        "data": reports
    }

@app.get("/api/incidents")
async def get_incidents():
    """Returns all active spatially-clustered master incidents for map visualization."""
    incidents = get_all_incidents()
    return {
        "status": "success",
        "count": len(incidents),
        "incidents": incidents
    }

class IncidentStatusUpdate(BaseModel):
    status: str

@app.patch("/api/incidents/{incident_id}/status")
async def patch_incident_status(incident_id: str, payload: IncidentStatusUpdate):
    """
    Updates the operational lifecycle status ('Pending', 'Dispatched', 'Resolved')
    of a clustered master incident.
    """
    valid_statuses = ["Pending", "Dispatched", "Resolved", "active", "pending", "dispatched", "resolved"]
    normalized_status = payload.status.strip().title()
    
    success = update_incident_status(incident_id, normalized_status)
    if not success:
        raise HTTPException(
            status_code=404,
            detail=f"Incident with ID '{incident_id}' not found."
        )
    
    return {
        "status": "success",
        "incident_id": incident_id,
        "new_status": normalized_status,
        "message": f"Incident {incident_id} status updated to {normalized_status}"
    }

@app.get("/api/telemetry")
async def get_telemetry():
    """Returns cumulative edge vs cloud telemetry benchmarking statistics."""
    telemetry = get_telemetry_stats()
    return {
        "status": "success",
        "telemetry": telemetry
    }

@app.delete("/api/reports")
async def clear_reports():
    """Clears all raw reports and incidents (for clean benchmarking resets)."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM raw_reports")
        cursor.execute("DELETE FROM incidents")
        conn.commit()
    return {
        "status": "success",
        "message": "All raw reports and incidents cleared"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
