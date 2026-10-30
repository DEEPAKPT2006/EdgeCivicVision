import sqlite3
import json
import os
from typing import List, Dict, Any, Optional
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "civic_vision.db")

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """
    Initializes SQLite database tables for raw reports and master clustered incidents.
    Applies automatic schema migrations to preserve compatibility with existing databases.
    """
    with get_db_connection() as conn:
        cursor = conn.cursor()
        
        # 1. Ensure raw_reports table exists
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS raw_reports (
            id TEXT PRIMARY KEY,
            timestamp INTEGER NOT NULL,
            hazard_type TEXT NOT NULL,
            confidence REAL NOT NULL,
            latitude REAL NOT NULL,
            longitude REAL NOT NULL,
            bbox TEXT NOT NULL,
            payload_size_bytes INTEGER NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            estimated_area_cm2 REAL DEFAULT 410.0,
            asphalt_volume_liters REAL DEFAULT 2.66,
            imu_shock_rms REAL DEFAULT 1.25,
            cryptographic_signature TEXT DEFAULT '',
            public_key_fingerprint TEXT DEFAULT '',
            dhash64 TEXT DEFAULT '',
            kinematic_verified INTEGER DEFAULT 1,
            fused_confidence REAL DEFAULT 0.88,
            device_pitch_deg REAL DEFAULT 45.0
        );
        """)

        # 2. Ensure incidents table exists
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS incidents (
            incident_id TEXT PRIMARY KEY,
            hazard_type TEXT NOT NULL,
            centroid_lat REAL NOT NULL,
            centroid_lng REAL NOT NULL,
            report_count INTEGER NOT NULL,
            severity TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            avg_area_cm2 REAL DEFAULT 410.0,
            total_asphalt_liters REAL DEFAULT 2.66,
            growth_rate_pct REAL DEFAULT 0.0,
            structural_alert TEXT DEFAULT 'Stable',
            verified_signatures_count INTEGER DEFAULT 1
        );
        """)

        # 3. Dynamic schema migration for existing SQLite databases
        # Check raw_reports columns
        cursor.execute("PRAGMA table_info(raw_reports);")
        existing_raw_cols = {row["name"] for row in cursor.fetchall()}
        
        raw_migrations = [
            ("estimated_area_cm2", "REAL DEFAULT 410.0"),
            ("asphalt_volume_liters", "REAL DEFAULT 2.66"),
            ("imu_shock_rms", "REAL DEFAULT 1.25"),
            ("cryptographic_signature", "TEXT DEFAULT ''"),
            ("public_key_fingerprint", "TEXT DEFAULT ''"),
            ("dhash64", "TEXT DEFAULT ''"),
            ("kinematic_verified", "INTEGER DEFAULT 1"),
            ("fused_confidence", "REAL DEFAULT 0.88"),
            ("device_pitch_deg", "REAL DEFAULT 45.0"),
        ]
        for col_name, col_def in raw_migrations:
            if col_name not in existing_raw_cols:
                try:
                    cursor.execute(f"ALTER TABLE raw_reports ADD COLUMN {col_name} {col_def};")
                    print(f"[DB Migration] Added {col_name} to raw_reports")
                except Exception as e:
                    print(f"[DB Migration] Note for {col_name}: {e}")

        # Check incidents columns
        cursor.execute("PRAGMA table_info(incidents);")
        existing_inc_cols = {row["name"] for row in cursor.fetchall()}

        inc_migrations = [
            ("avg_area_cm2", "REAL DEFAULT 410.0"),
            ("total_asphalt_liters", "REAL DEFAULT 2.66"),
            ("growth_rate_pct", "REAL DEFAULT 0.0"),
            ("structural_alert", "TEXT DEFAULT 'Stable'"),
            ("verified_signatures_count", "INTEGER DEFAULT 1"),
        ]
        for col_name, col_def in inc_migrations:
            if col_name not in existing_inc_cols:
                try:
                    cursor.execute(f"ALTER TABLE incidents ADD COLUMN {col_name} {col_def};")
                    print(f"[DB Migration] Added {col_name} to incidents")
                except Exception as e:
                    print(f"[DB Migration] Note for {col_name}: {e}")

        cursor.execute("CREATE INDEX IF NOT EXISTS idx_raw_hazard_type ON raw_reports (hazard_type);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_incidents_hazard_type ON incidents (hazard_type);")

        conn.commit()

def save_raw_report(report: Dict[str, Any]) -> str:
    """Saves a single raw report into raw_reports table with full patent-grade edge telemetry."""
    bbox_val = report.get("bbox") or [160, 120, 320, 240]
    bbox_str = json.dumps(bbox_val) if isinstance(bbox_val, (list, tuple, dict)) else str(bbox_val)
    ts = report.get("timestamp") or int(datetime.utcnow().timestamp() * 1000)

    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT OR REPLACE INTO raw_reports (
                id, timestamp, hazard_type, confidence, latitude, longitude, bbox, payload_size_bytes, created_at,
                estimated_area_cm2, asphalt_volume_liters, imu_shock_rms, cryptographic_signature,
                public_key_fingerprint, dhash64, kinematic_verified, fused_confidence, device_pitch_deg
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            report["id"],
            ts,
            report["hazard_type"],
            float(report.get("confidence", 0.85)),
            float(report["latitude"]),
            float(report["longitude"]),
            bbox_str,
            int(report.get("payload_size_bytes") or 200),
            datetime.utcnow().isoformat(),
            float(report.get("estimated_area_cm2") or 410.0),
            float(report.get("asphalt_volume_liters") or 2.66),
            float(report.get("imu_shock_rms") or 1.25),
            str(report.get("cryptographic_signature") or ""),
            str(report.get("public_key_fingerprint") or ""),
            str(report.get("dhash64") or ""),
            1 if report.get("kinematic_verified", True) else 0,
            float(report.get("fused_confidence") or 0.88),
            float(report.get("device_pitch_deg") or 45.0)
        ))
        conn.commit()
    return report["id"]

def save_raw_reports_batch(reports: List[Dict[str, Any]]) -> List[str]:
    """Saves a list of raw reports into raw_reports table."""
    saved_ids = []
    with get_db_connection() as conn:
        cursor = conn.cursor()
        for report in reports:
            bbox_val = report.get("bbox") or [160, 120, 320, 240]
            bbox_str = json.dumps(bbox_val) if isinstance(bbox_val, (list, tuple, dict)) else str(bbox_val)
            ts = report.get("timestamp") or int(datetime.utcnow().timestamp() * 1000)
            
            cursor.execute("""
                INSERT OR REPLACE INTO raw_reports (
                    id, timestamp, hazard_type, confidence, latitude, longitude, bbox, payload_size_bytes, created_at,
                    estimated_area_cm2, asphalt_volume_liters, imu_shock_rms, cryptographic_signature,
                    public_key_fingerprint, dhash64, kinematic_verified, fused_confidence, device_pitch_deg
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                report["id"],
                ts,
                report["hazard_type"],
                float(report.get("confidence", 0.85)),
                float(report["latitude"]),
                float(report["longitude"]),
                bbox_str,
                int(report.get("payload_size_bytes") or 200),
                datetime.utcnow().isoformat(),
                float(report.get("estimated_area_cm2") or 410.0),
                float(report.get("asphalt_volume_liters") or 2.66),
                float(report.get("imu_shock_rms") or 1.25),
                str(report.get("cryptographic_signature") or ""),
                str(report.get("public_key_fingerprint") or ""),
                str(report.get("dhash64") or ""),
                1 if report.get("kinematic_verified", True) else 0,
                float(report.get("fused_confidence") or 0.88),
                float(report.get("device_pitch_deg") or 45.0)
            ))
            saved_ids.append(report["id"])
        conn.commit()
    return saved_ids

def get_all_raw_reports() -> List[Dict[str, Any]]:
    """Fetches all raw reports."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM raw_reports ORDER BY timestamp DESC")
        rows = cursor.fetchall()
        
        result = []
        for row in rows:
            r_dict = dict(row)
            try:
                r_dict["bbox"] = json.loads(r_dict["bbox"])
            except Exception:
                pass
            result.append(r_dict)
        return result

def update_incident_status(incident_id: str, status: str) -> bool:
    """Updates the status of an existing incident in the database."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE incidents SET status = ?, last_updated = ? WHERE incident_id = ?",
            (status, datetime.utcnow().isoformat(), incident_id)
        )
        conn.commit()
        return cursor.rowcount > 0

def save_incidents(incidents: List[Dict[str, Any]]) -> None:
    """Overwrites or updates active incidents with new clustered results while preserving custom statuses."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT incident_id, status FROM incidents")
        existing_status_map = {row["incident_id"]: row["status"] for row in cursor.fetchall()}

        cursor.execute("DELETE FROM incidents")
        for inc in incidents:
            inc_id = inc["incident_id"]
            status = existing_status_map.get(inc_id, inc.get("status", "Pending"))
            cursor.execute("""
                INSERT INTO incidents (
                    incident_id, hazard_type, centroid_lat, centroid_lng, report_count, severity, status, last_updated,
                    avg_area_cm2, total_asphalt_liters, growth_rate_pct, structural_alert, verified_signatures_count
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                inc_id,
                inc["hazard_type"],
                inc["centroid_lat"],
                inc["centroid_lng"],
                inc["report_count"],
                inc["severity"],
                status,
                datetime.utcnow().isoformat(),
                float(inc.get("avg_area_cm2", 410.0)),
                float(inc.get("total_asphalt_liters", 2.66)),
                float(inc.get("growth_rate_pct", 0.0)),
                str(inc.get("structural_alert", "Stable")),
                int(inc.get("verified_signatures_count", 1))
            ))
        conn.commit()

def get_all_incidents() -> List[Dict[str, Any]]:
    """Fetches all active clustered incidents."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM incidents ORDER BY report_count DESC, last_updated DESC")
        rows = cursor.fetchall()
        return [dict(row) for row in rows]

def get_telemetry_stats() -> Dict[str, Any]:
    """Calculates telemetry and compression benchmarking stats."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*), COALESCE(SUM(payload_size_bytes), 0) FROM raw_reports")
        total_reports, total_metadata_bytes = cursor.fetchone()

        cursor.execute("SELECT COUNT(*) FROM incidents")
        total_incidents = cursor.fetchone()[0]

    # Baseline: Traditional raw frame upload is approx 2.5 MB per event detection
    RAW_STREAM_FRAME_BYTES = 2500000 
    total_raw_stream_bytes = total_reports * RAW_STREAM_FRAME_BYTES
    bandwidth_saved_bytes = max(0, total_raw_stream_bytes - total_metadata_bytes)

    return {
        "total_reports": total_reports,
        "total_incidents": total_incidents,
        "total_metadata_bytes": total_metadata_bytes,
        "total_metadata_kb": round(total_metadata_bytes / 1024, 2),
        "total_metadata_mb": round(total_metadata_bytes / (1024 * 1024), 4),
        "benchmark_raw_stream_bytes": total_raw_stream_bytes,
        "benchmark_raw_stream_mb": round(total_raw_stream_bytes / (1024 * 1024), 2),
        "bandwidth_saved_bytes": bandwidth_saved_bytes,
        "bandwidth_saved_kb": round(bandwidth_saved_bytes / 1024, 2),
        "bandwidth_saved_mb": round(bandwidth_saved_bytes / (1024 * 1024), 2),
        "compression_ratio": f"{round(total_raw_stream_bytes / max(1, total_metadata_bytes), 1)}x" if total_reports > 0 else "N/A"
    }
