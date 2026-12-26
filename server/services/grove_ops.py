"""Core grove operation runners: satellite sync, health computation, alert checking."""

import datetime
import logging
from typing import Any, Dict

from fastapi import HTTPException

from config import db
from utils import normalize_geometry
from satellite import get_ndvi_timeseries
from anomaly import compute_parcel_health
from services.notifications import send_push_if_allowed

logger = logging.getLogger("oliveguard.grove_ops")


def run_sync_satellite_core(grove_id: str) -> Dict[str, Any]:
    grove_doc = db.collection("groves").document(grove_id).get()
    if not grove_doc.exists:
        raise HTTPException(status_code=404, detail="Grove not found")

    grove = grove_doc.to_dict() or {}
    geometry = normalize_geometry(grove.get("geometry", {}))
    if not geometry:
        raise HTTPException(status_code=400, detail="Grove has no geometry")

    end = datetime.datetime.now(datetime.timezone.utc)
    start = end - datetime.timedelta(days=180)
    start_str = start.strftime("%Y-%m-%d")
    end_str = end.strftime("%Y-%m-%d")

    timeseries = get_ndvi_timeseries(geometry, start_str, end_str)

    ts_collection = db.collection("groves").document(grove_id).collection("vi_timeseries")
    for entry in timeseries:
        if entry.get("date"):
            ts_collection.document(entry["date"]).set(entry, merge=True)

    if timeseries:
        latest = timeseries[-1]
        db.collection("groves").document(grove_id).update({
            "lastNdvi": latest["ndvi"]["mean"],
            "lastSatelliteCheck": datetime.datetime.now(datetime.timezone.utc),
        })

    return {
        "groveId": grove_id,
        "synced": len(timeseries),
        "dateRange": {"start": start_str, "end": end_str},
    }


def run_grove_health_core(grove_id: str) -> Dict[str, Any]:
    grove_doc = db.collection("groves").document(grove_id).get()
    if not grove_doc.exists:
        raise HTTPException(status_code=404, detail="Grove not found")

    ts_docs = db.collection("groves").document(grove_id).collection("vi_timeseries").order_by("date").get()
    timeseries = [d.to_dict() for d in ts_docs]

    result = compute_parcel_health(timeseries)
    db.collection("groves").document(grove_id).update({
        "healthStatus": result["healthStatus"],
        "lastNdvi": result["lastNdvi"],
        "lastHealthCheck": datetime.datetime.now(datetime.timezone.utc),
    })

    return {"groveId": grove_id, **result}


def run_check_alerts_core(user_id: str) -> Dict[str, Any]:
    groves_snap = db.collection("groves").where("userId", "==", user_id).get()
    new_alerts = []

    for grove_doc in groves_snap:
        grove = grove_doc.to_dict() or {}
        grove_id = grove_doc.id
        grove_name = grove.get("name", "Unknown")

        # Auto-sync satellite data for groves that have never been synced
        if not grove.get("lastSatelliteCheck"):
            try:
                run_sync_satellite_core(grove_id)
            except Exception:
                logger.warning("check_alerts: satellite sync failed for grove %s", grove_id, exc_info=True)

        ts_docs = db.collection("groves").document(grove_id).collection("vi_timeseries").order_by("date").get()
        timeseries = [d.to_dict() for d in ts_docs]

        result = compute_parcel_health(timeseries)

        db.collection("groves").document(grove_id).update({
            "healthStatus": result["healthStatus"],
            "lastNdvi": result["lastNdvi"],
        })

        if result["healthStatus"] in ("watch", "anomaly"):
            alert_data = {
                "userId": user_id,
                "groveId": grove_id,
                "groveName": grove_name,
                "type": "vi_decline",
                "severity": result["healthStatus"],
                "message": result["message"],
                "ndviCurrent": result["lastNdvi"],
                "ndviBaseline": result["baselineNdvi"],
                "deviation": result["deviation"],
                "date": datetime.datetime.now(datetime.timezone.utc),
                "read": False,
                "metadata": {},
            }
            alert_ref = db.collection("alerts").add(alert_data)
            new_alerts.append({"id": alert_ref[1].id, **alert_data})
            send_push_if_allowed(user_id, "vi_decline", result["healthStatus"],
                f"Grove Alert: {grove_name}", result["message"])

    return {"checked": len(groves_snap), "newAlerts": len(new_alerts), "alerts": new_alerts}
