"""Anomaly Detection & Alerts endpoints."""

import logging
import datetime
from fastapi import APIRouter, HTTPException, Form, Request

from config import (
    db, API_REQUIRE_AUTH,
    RATE_LIMIT_HEALTH_PER_WINDOW, RATE_LIMIT_ALERTS_PER_WINDOW,
    RATE_LIMIT_READ_PER_WINDOW,
)
from auth import (
    enforce_rate_limit, resolve_request_user_id,
    require_operator_role, get_grove_and_authorize,
    get_authenticated_user_id, audit_operation,
)
from anomaly import compute_parcel_health
from services.notifications import send_push_if_allowed
from services.flight_planner import generate_flight_plan
from services.errors import internal_error, public_message

router = APIRouter()
logger = logging.getLogger("oliveguard.alerts")


@router.get("/groves/{grove_id}/health")
async def grove_health(grove_id: str, request: Request):
    """Assess health status for a single grove based on cached VI data."""
    effective_user_id = "anonymous"
    try:
        _, _, effective_user_id = get_grove_and_authorize(request, grove_id)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("grove-health", f"{effective_user_id}:{grove_id}", RATE_LIMIT_HEALTH_PER_WINDOW)

        ts_docs = db.collection("groves").document(grove_id).collection("vi_timeseries").order_by("date").get()
        timeseries = [d.to_dict() for d in ts_docs]

        result = compute_parcel_health(timeseries)

        db.collection("groves").document(grove_id).update({
            "healthStatus": result["healthStatus"],
            "lastNdvi": result["lastNdvi"],
            "lastHealthCheck": datetime.datetime.now(datetime.timezone.utc),
        })

        audit_operation("grove-health", effective_user_id, "success", {
            "groveId": grove_id,
            "healthStatus": result["healthStatus"],
            "lastNdvi": result["lastNdvi"],
            "deviation": result["deviation"],
        })

        return {"groveId": grove_id, **result}

    except HTTPException as e:
        audit_operation("grove-health", effective_user_id, "error", {
            "groveId": grove_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("grove-health", effective_user_id, "error", {
            "groveId": grove_id,
            "error": public_message(e),
        })
        raise internal_error("computing grove health") from e


@router.post("/alerts/check")
async def check_alerts(request: Request, userId: str = Form(...)):
    """Run anomaly detection on all groves for a user and create alerts."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("alerts-check", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        groves_snap = db.collection("groves").where("userId", "==", effective_user_id).get()
        new_alerts = []

        for grove_doc in groves_snap:
            grove = grove_doc.to_dict()
            grove_id = grove_doc.id
            grove_name = grove.get("name", "Unknown")

            ts_docs = db.collection("groves").document(grove_id).collection("vi_timeseries").order_by("date").get()
            timeseries = [d.to_dict() for d in ts_docs]

            result = compute_parcel_health(timeseries)

            db.collection("groves").document(grove_id).update({
                "healthStatus": result["healthStatus"],
                "lastNdvi": result["lastNdvi"],
            })

            if result["healthStatus"] in ("watch", "anomaly"):
                alert_data = {
                    "userId": effective_user_id,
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
                send_push_if_allowed(effective_user_id, "vi_decline", result["healthStatus"],
                    f"Grove Alert: {grove_name}", result["message"])

                # Phase 6: auto-create a UAV inspection for anomaly-level alerts so the
                # operator can immediately upload an orthomosaic and run tree analysis.
                if result["healthStatus"] == "anomaly":
                    try:
                        plan = None
                        geometry = grove.get("geometry")
                        if geometry:
                            try:
                                plan = generate_flight_plan(geometry)
                            except Exception:  # noqa: BLE001
                                logger.warning("Auto flight plan failed for grove %s; inspection created without it",
                                               grove_id, exc_info=True)

                        planned_date = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=1)
                        inspection_data = {
                            "userId": effective_user_id,
                            "groveId": grove_id,
                            "groveName": grove_name,
                            "status": "planned",
                            "processingStatus": "not_uploaded",
                            "plannedDate": planned_date,
                            "notes": f"Auto-created from anomaly alert: {result['message']}",
                            "triggerAlertId": alert_ref[1].id,
                            "artifacts": [],
                            "resultsSummary": None,
                            "flightPlan": plan,
                            "createdAt": datetime.datetime.now(datetime.timezone.utc),
                            "source": "auto",
                        }
                        db.collection("uav_inspections").add(inspection_data)
                    except Exception:  # noqa: BLE001
                        logger.warning("Auto inspection creation failed for grove %s", grove_id, exc_info=True)

        audit_operation("alerts-check", effective_user_id, "success", {
            "checked": len(groves_snap),
            "newAlerts": len(new_alerts),
        })

        return {"checked": len(groves_snap), "newAlerts": len(new_alerts), "alerts": new_alerts}

    except HTTPException as e:
        audit_operation("alerts-check", effective_user_id, "error", {"error": str(e.detail)})
        raise
    except Exception as e:
        audit_operation("alerts-check", effective_user_id, "error", {"error": public_message(e)})
        raise internal_error("checking alerts") from e


@router.get("/alerts")
async def get_alerts(request: Request, userId: str):
    """Get all alerts for a user, newest first."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        enforce_rate_limit("alerts-list", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)

        alerts_snap = db.collection("alerts").where("userId", "==", effective_user_id).order_by("date", direction="DESCENDING").limit(50).get()
        alerts = []
        for doc_snap in alerts_snap:
            alert = doc_snap.to_dict()
            alert["id"] = doc_snap.id
            if alert.get("date"):
                alert["date"] = alert["date"].isoformat() if hasattr(alert["date"], "isoformat") else str(alert["date"])
            alerts.append(alert)
        return {"alerts": alerts}
    except HTTPException:
        raise
    except Exception as e:
        raise internal_error("fetching alerts") from e


@router.put("/alerts/{alert_id}/read")
async def mark_alert_read(alert_id: str, request: Request):
    """Mark an alert as read."""
    effective_user_id = "anonymous"
    try:
        alert_ref = db.collection("alerts").document(alert_id)
        alert_doc = alert_ref.get()
        if not alert_doc.exists:
            raise HTTPException(status_code=404, detail="Alert not found")

        alert_data = alert_doc.to_dict() or {}
        owner_id = alert_data.get("userId")
        auth_uid = get_authenticated_user_id(request, required=API_REQUIRE_AUTH)
        if auth_uid and owner_id and auth_uid != owner_id:
            raise HTTPException(status_code=403, detail="You do not have access to this alert.")

        effective_user_id = auth_uid or owner_id or "anonymous"
        enforce_rate_limit("alerts-read", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)
        alert_ref.update({"read": True})
        audit_operation("alerts-read", effective_user_id, "success", {"alertId": alert_id})
        return {"success": True}
    except HTTPException as e:
        audit_operation("alerts-read", effective_user_id, "error", {
            "alertId": alert_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("alerts-read", effective_user_id, "error", {
            "alertId": alert_id,
            "error": public_message(e),
        })
        raise internal_error("marking alert as read") from e
