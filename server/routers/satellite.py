"""Satellite / Vegetation Index endpoints."""

import datetime
from fastapi import APIRouter, HTTPException, Request

from config import db, RATE_LIMIT_SYNC_PER_WINDOW, RATE_LIMIT_READ_PER_WINDOW
from utils import normalize_geometry
from auth import (
    enforce_rate_limit, require_operator_role,
    get_grove_and_authorize, audit_operation,
)
from satellite import get_ndvi_timeseries, get_ndvi_map

router = APIRouter()


@router.get("/groves/{grove_id}/ndvi-timeseries")
async def grove_ndvi_timeseries(grove_id: str, start_date: str, end_date: str, request: Request):
    """Fetch NDVI/NDRE/EVI/NDMI time series for a grove parcel."""
    try:
        _, grove, effective_user_id = get_grove_and_authorize(request, grove_id)
        enforce_rate_limit("ndvi-timeseries", f"{effective_user_id}:{grove_id}", RATE_LIMIT_READ_PER_WINDOW)
        geometry = normalize_geometry(grove.get("geometry", {}))
        if not geometry:
            raise HTTPException(status_code=400, detail="Grove has no geometry")

        timeseries = get_ndvi_timeseries(geometry, start_date, end_date)

        ts_collection = db.collection("groves").document(grove_id).collection("vi_timeseries")
        for entry in timeseries:
            if entry["date"]:
                ts_collection.document(entry["date"]).set(entry, merge=True)

        return {"groveId": grove_id, "timeseries": timeseries}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching NDVI timeseries: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/groves/{grove_id}/ndvi-map")
async def grove_ndvi_map(grove_id: str, date: str, request: Request):
    """Fetch an NDVI color-mapped image overlay for a grove on a specific date."""
    try:
        _, grove, effective_user_id = get_grove_and_authorize(request, grove_id)
        enforce_rate_limit("ndvi-map", f"{effective_user_id}:{grove_id}", RATE_LIMIT_READ_PER_WINDOW)
        geometry = normalize_geometry(grove.get("geometry", {}))
        if not geometry:
            raise HTTPException(status_code=400, detail="Grove has no geometry")

        result = get_ndvi_map(geometry, date)
        return {"groveId": grove_id, "date": date, **result}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching NDVI map: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/groves/{grove_id}/sync-satellite")
async def sync_grove_satellite(grove_id: str, request: Request):
    """Sync the last 6 months of VI data for a grove."""
    effective_user_id = "anonymous"
    try:
        _, grove, effective_user_id = get_grove_and_authorize(request, grove_id)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("sync-satellite", f"{effective_user_id}:{grove_id}", RATE_LIMIT_SYNC_PER_WINDOW)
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
            if entry["date"]:
                ts_collection.document(entry["date"]).set(entry, merge=True)

        if timeseries:
            latest = timeseries[-1]
            db.collection("groves").document(grove_id).update({
                "lastNdvi": latest["ndvi"]["mean"],
                "lastSatelliteCheck": datetime.datetime.now(datetime.timezone.utc),
            })

        audit_operation("sync-satellite", effective_user_id, "success", {
            "groveId": grove_id,
            "synced": len(timeseries),
            "startDate": start_str,
            "endDate": end_str,
        })

        return {
            "groveId": grove_id,
            "synced": len(timeseries),
            "dateRange": {"start": start_str, "end": end_str},
        }

    except HTTPException as e:
        audit_operation("sync-satellite", effective_user_id, "error", {
            "groveId": grove_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("sync-satellite", effective_user_id, "error", {
            "groveId": grove_id,
            "error": str(e),
        })
        print(f"Error syncing satellite data: {e}")
        raise HTTPException(status_code=500, detail=str(e))
