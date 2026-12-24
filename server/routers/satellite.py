"""Satellite / Vegetation Index endpoints."""

import datetime
import logging

from fastapi import APIRouter, HTTPException, Request
from google.cloud.firestore_v1.base_query import FieldFilter

from config import db, RATE_LIMIT_SYNC_PER_WINDOW, RATE_LIMIT_READ_PER_WINDOW
from utils import normalize_geometry
from auth import (
    enforce_rate_limit, require_operator_role,
    get_grove_and_authorize, audit_operation,
)
from satellite import get_ndvi_timeseries, get_ndvi_map, SentinelHubUnavailable

router = APIRouter()
logger = logging.getLogger("oliveguard.satellite")

# Neutral message for the client when Sentinel Hub is down (the cause is logged server-side).
SATELLITE_UNAVAILABLE = "Service satellite indisponible. Réessayez plus tard."


def _satellite_unavailable(route: str, exc: SentinelHubUnavailable) -> HTTPException:
    logger.warning("Sentinel Hub unavailable on %s (%s)", route, exc)
    return HTTPException(status_code=503, detail=SATELLITE_UNAVAILABLE)


def _cached_timeseries(grove_id: str, start_date: str, end_date: str) -> list[dict]:
    """VI data already stored for this grove (written by earlier syncs), sorted by date."""
    docs = (
        db.collection("groves").document(grove_id).collection("vi_timeseries")
        .where(filter=FieldFilter("date", ">=", start_date))
        .where(filter=FieldFilter("date", "<=", end_date))
        .stream()
    )
    return sorted((d.to_dict() for d in docs), key=lambda entry: entry.get("date", ""))


# Plain def (not async): the Sentinel Hub and Firestore calls are blocking; FastAPI runs the
# route in a worker thread instead of freezing the whole API while Sentinel Hub answers.
@router.get("/groves/{grove_id}/ndvi-timeseries")
def grove_ndvi_timeseries(grove_id: str, start_date: str, end_date: str, request: Request):
    """Fetch NDVI/NDRE/EVI/NDMI time series for a grove parcel."""
    try:
        _, grove, effective_user_id = get_grove_and_authorize(request, grove_id)
        enforce_rate_limit("ndvi-timeseries", f"{effective_user_id}:{grove_id}", RATE_LIMIT_READ_PER_WINDOW)
        geometry = normalize_geometry(grove.get("geometry", {}))
        if not geometry:
            raise HTTPException(status_code=400, detail="Grove has no geometry")

        try:
            timeseries = get_ndvi_timeseries(geometry, start_date, end_date)
        except SentinelHubUnavailable as exc:
            # Degraded mode: serve the data already stored, or 503 if there is none.
            cached = _cached_timeseries(grove_id, start_date, end_date)
            if not cached:
                raise _satellite_unavailable("ndvi-timeseries", exc) from exc
            logger.warning("Sentinel Hub unavailable on ndvi-timeseries (%s): %d cached days served", exc, len(cached))
            return {
                "groveId": grove_id,
                "timeseries": cached,
                "degraded": True,
                "source": "cache",
                "message": "Service satellite indisponible : données déjà enregistrées.",
            }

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
def grove_ndvi_map(grove_id: str, date: str, request: Request):
    """Fetch an NDVI color-mapped image overlay for a grove on a specific date."""
    try:
        _, grove, effective_user_id = get_grove_and_authorize(request, grove_id)
        enforce_rate_limit("ndvi-map", f"{effective_user_id}:{grove_id}", RATE_LIMIT_READ_PER_WINDOW)
        geometry = normalize_geometry(grove.get("geometry", {}))
        if not geometry:
            raise HTTPException(status_code=400, detail="Grove has no geometry")

        try:
            result = get_ndvi_map(geometry, date)
        except SentinelHubUnavailable as exc:
            raise _satellite_unavailable("ndvi-map", exc) from exc
        return {"groveId": grove_id, "date": date, **result}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching NDVI map: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/groves/{grove_id}/sync-satellite")
def sync_grove_satellite(grove_id: str, request: Request):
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

        try:
            timeseries = get_ndvi_timeseries(geometry, start_str, end_str)
        except SentinelHubUnavailable as exc:
            raise _satellite_unavailable("sync-satellite", exc) from exc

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
