"""
OliveGuard — shared utility functions (pure, no Firestore dependency).
"""

import math
from typing import Any, Dict


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate distance in meters between two GPS points."""
    R = 6371000
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return R * 2 * math.asin(math.sqrt(a))


def normalize_geometry(geometry: dict) -> dict:
    """Convert {lng,lat} objects or flat arrays to standard GeoJSON Polygon format."""
    coords = geometry.get("coordinates", [])
    if not coords:
        return geometry

    def _to_float_ring(ring):
        """Ensure all coordinate values are floats (handles strings from Firestore)."""
        return [[float(pt[0]), float(pt[1])] for pt in ring]

    # Already standard GeoJSON: [[[lng,lat],...]]
    if isinstance(coords[0], list) and isinstance(coords[0][0], list):
        return {"type": "Polygon", "coordinates": [_to_float_ring(coords[0])]}

    # Flat array of [lng,lat] arrays: [[lng,lat],...]
    if isinstance(coords[0], list):
        return {"type": "Polygon", "coordinates": [_to_float_ring(coords)]}

    # Array of {lng,lat} objects: [{lng:x, lat:y},...]
    if isinstance(coords[0], dict) and "lng" in coords[0]:
        ring = [[float(c["lng"]), float(c["lat"])] for c in coords]
        return {"type": "Polygon", "coordinates": [ring]}

    return geometry


def to_json_safe(value: Any) -> Any:
    """Recursively convert Firestore timestamps and other non-JSON types to safe values."""
    if isinstance(value, dict):
        return {k: to_json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_json_safe(v) for v in value]
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except Exception:
            return str(value)
    return value


def format_operation_job(job_id: str, job_data: Dict[str, Any]) -> Dict[str, Any]:
    """Serialize an operation job document for API responses."""
    result = {"id": job_id, **job_data}
    for field in ("createdAt", "startedAt", "completedAt", "nextRetryAt", "retryScheduledAt", "deadLetteredAt"):
        if result.get(field) is not None:
            result[field] = to_json_safe(result[field])
    if "result" in result:
        result["result"] = to_json_safe(result["result"])
    if "payload" in result:
        result["payload"] = to_json_safe(result["payload"])
    return result


def format_operation_schedule(schedule_id: str, schedule_data: Dict[str, Any]) -> Dict[str, Any]:
    """Serialize an operation schedule document for API responses."""
    result = {"id": schedule_id, **schedule_data}
    for field in ("createdAt", "updatedAt", "nextRunAt", "lastRunAt"):
        if result.get(field) is not None:
            result[field] = to_json_safe(result[field])
    if "payload" in result:
        result["payload"] = to_json_safe(result["payload"])
    return result
