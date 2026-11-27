"""Operation jobs, schedules, and metrics endpoints."""

import datetime
from typing import Optional, Any, Dict, Literal
from fastapi import APIRouter, HTTPException, Query, Request, BackgroundTasks
from pydantic import BaseModel

from config import (
    db, API_REQUIRE_AUTH,
    RATE_LIMIT_ALERTS_PER_WINDOW, RATE_LIMIT_READ_PER_WINDOW,
    API_OPERATION_JOB_AUTO_RETRY_ENABLED, API_OPERATION_JOB_MAX_ATTEMPTS,
    OPERATION_JOB_ACTIONS,
)
from utils import to_json_safe, format_operation_job, format_operation_schedule
from auth import (
    enforce_rate_limit, resolve_request_user_id,
    require_operator_role, audit_operation,
    verify_schedule_run_due_scheduler_access,
)
from services.operations import (
    validate_operation_action_payload, enforce_operation_start_rate_limit,
    enqueue_operation_job, claim_due_schedule_for_run,
    compute_operation_metrics,
)

router = APIRouter()


class OperationJobStartRequest(BaseModel):
    userId: str
    action: Literal["sync_satellite", "compute_health", "sync_and_compute", "check_alerts"]
    groveId: Optional[str] = None


class OperationJobRetryRequest(BaseModel):
    userId: str


class OperationScheduleCreateRequest(BaseModel):
    userId: str
    action: Literal["sync_satellite", "compute_health", "sync_and_compute", "check_alerts"]
    intervalHours: int
    groveId: Optional[str] = None
    enabled: bool = True


class OperationScheduleUpdateRequest(BaseModel):
    userId: str
    intervalHours: Optional[int] = None
    enabled: Optional[bool] = None


class OperationScheduleRunRequest(BaseModel):
    userId: str


class OperationRunDueSchedulesRequest(BaseModel):
    userId: str
    maxSchedules: int = 10
    trigger: Literal["manual", "scheduler"] = "manual"


@router.post("/jobs/operations/start")
async def start_operation_job(request: Request, payload: OperationJobStartRequest, background_tasks: BackgroundTasks):
    """Create and queue an operation job for async processing."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=payload.userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)

        action = payload.action
        job_payload = validate_operation_action_payload(request, effective_user_id, action, payload.groveId)
        enforce_operation_start_rate_limit(effective_user_id, action, job_payload)

        queued_job = enqueue_operation_job(background_tasks, effective_user_id, action, payload=job_payload)

        audit_operation("operation-job-start", effective_user_id, "success", {
            "jobId": queued_job["id"],
            "action": action,
            "payload": job_payload,
        })

        return queued_job
    except HTTPException as e:
        audit_operation("operation-job-start", effective_user_id, "error", {
            "action": payload.action,
            "payload": {"groveId": payload.groveId},
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-job-start", effective_user_id, "error", {
            "action": payload.action,
            "payload": {"groveId": payload.groveId},
            "error": str(e),
        })
        print(f"Error creating operation job: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/jobs/operations/{job_id}")
async def get_operation_job(job_id: str, request: Request, userId: Optional[str] = Query(None)):
    """Get a single operation job owned by the requesting user."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        enforce_rate_limit("job-get", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)

        job_doc = db.collection("operation_jobs").document(job_id).get()
        if not job_doc.exists:
            raise HTTPException(status_code=404, detail="Operation job not found.")

        job_data = job_doc.to_dict() or {}
        if job_data.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="You do not have access to this operation job.")

        return format_operation_job(job_id, job_data)
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching operation job: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/jobs/operations")
async def list_operation_jobs(request: Request, userId: Optional[str] = Query(None), limit: int = Query(20, ge=1, le=100)):
    """List recent operation jobs for the requesting user."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        enforce_rate_limit("job-list", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)

        jobs_snap = db.collection("operation_jobs") \
            .where("userId", "==", effective_user_id) \
            .order_by("createdAt", direction="DESCENDING") \
            .limit(limit).get()

        jobs = []
        for doc_snap in jobs_snap:
            jobs.append(format_operation_job(doc_snap.id, doc_snap.to_dict() or {}))

        return {"jobs": jobs, "count": len(jobs)}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error listing operation jobs: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/jobs/operations/{job_id}/retry")
async def retry_operation_job(job_id: str, request: Request, payload: OperationJobRetryRequest, background_tasks: BackgroundTasks):
    """Retry a failed operation job."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=payload.userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("job-retry", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        job_doc = db.collection("operation_jobs").document(job_id).get()
        if not job_doc.exists:
            raise HTTPException(status_code=404, detail="Operation job not found.")

        source_job = job_doc.to_dict() or {}
        if source_job.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="You do not have access to this operation job.")
        if source_job.get("status") != "failed":
            raise HTTPException(status_code=400, detail="Only failed jobs can be retried.")

        action = source_job.get("action")
        if action not in OPERATION_JOB_ACTIONS:
            raise HTTPException(status_code=400, detail="Unsupported operation action.")

        retry_payload = source_job.get("payload") or {}
        root_job_id = str(source_job.get("rootJobId") or job_id)
        max_attempts = max(1, int(source_job.get("maxAttempts") or API_OPERATION_JOB_MAX_ATTEMPTS))
        auto_retry_enabled = bool(source_job.get("autoRetryEnabled", API_OPERATION_JOB_AUTO_RETRY_ENABLED))
        enforce_operation_start_rate_limit(effective_user_id, action, retry_payload)
        queued_job = enqueue_operation_job(
            background_tasks,
            effective_user_id,
            action,
            payload=retry_payload,
            retry_of=job_id,
            attempt=1,
            max_attempts=max_attempts,
            auto_retry_enabled=auto_retry_enabled,
            root_job_id=root_job_id,
        )

        audit_operation("operation-job-retry", effective_user_id, "success", {
            "sourceJobId": job_id,
            "newJobId": queued_job["id"],
            "action": action,
            "rootJobId": root_job_id,
            "maxAttempts": max_attempts,
            "autoRetryEnabled": auto_retry_enabled,
        })

        return queued_job
    except HTTPException as e:
        audit_operation("operation-job-retry", effective_user_id, "error", {
            "sourceJobId": job_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-job-retry", effective_user_id, "error", {
            "sourceJobId": job_id,
            "error": str(e),
        })
        print(f"Error retrying operation job: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/jobs/operations/schedules")
async def create_operation_schedule(request: Request, payload: OperationScheduleCreateRequest):
    """Create an automated schedule for operation jobs."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=payload.userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("schedule-create", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        interval_hours = int(payload.intervalHours)
        if interval_hours < 1 or interval_hours > 168:
            raise HTTPException(status_code=400, detail="intervalHours must be between 1 and 168.")

        schedule_payload = validate_operation_action_payload(request, effective_user_id, payload.action, payload.groveId)

        now = datetime.datetime.now(datetime.timezone.utc)
        next_run = now + datetime.timedelta(hours=interval_hours) if payload.enabled else None
        schedule_doc = {
            "userId": effective_user_id,
            "action": payload.action,
            "payload": schedule_payload,
            "enabled": bool(payload.enabled),
            "intervalHours": interval_hours,
            "nextRunAt": next_run,
            "lastRunAt": None,
            "lastJobId": None,
            "createdAt": now,
            "updatedAt": now,
        }

        schedule_id = db.collection("operation_schedules").add(schedule_doc)[1].id
        audit_operation("operation-schedule-create", effective_user_id, "success", {
            "scheduleId": schedule_id,
            "action": payload.action,
            "intervalHours": interval_hours,
            "enabled": bool(payload.enabled),
        })

        schedule_doc_ref = db.collection("operation_schedules").document(schedule_id).get()
        return format_operation_schedule(schedule_id, schedule_doc_ref.to_dict() or {})
    except HTTPException as e:
        audit_operation("operation-schedule-create", effective_user_id, "error", {
            "action": payload.action,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-schedule-create", effective_user_id, "error", {
            "action": payload.action,
            "error": str(e),
        })
        print(f"Error creating operation schedule: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/jobs/operations/schedules")
async def list_operation_schedules(request: Request, userId: Optional[str] = Query(None), limit: int = Query(20, ge=1, le=100)):
    """List operation schedules for the requesting user."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("schedule-list", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)

        schedules_snap = db.collection("operation_schedules") \
            .where("userId", "==", effective_user_id) \
            .limit(limit).get()

        schedules = []
        for doc_snap in schedules_snap:
            schedules.append(format_operation_schedule(doc_snap.id, doc_snap.to_dict() or {}))

        schedules.sort(key=lambda s: str(s.get("createdAt") or ""), reverse=True)
        return {"schedules": schedules, "count": len(schedules)}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error listing schedules: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/jobs/operations/schedules/{schedule_id}")
async def update_operation_schedule(schedule_id: str, request: Request, payload: OperationScheduleUpdateRequest):
    """Update interval/enabled state for a schedule."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=payload.userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("schedule-update", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        schedule_ref = db.collection("operation_schedules").document(schedule_id)
        schedule_doc = schedule_ref.get()
        if not schedule_doc.exists:
            raise HTTPException(status_code=404, detail="Schedule not found.")

        schedule = schedule_doc.to_dict() or {}
        if schedule.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="You do not have access to this schedule.")

        if payload.intervalHours is None and payload.enabled is None:
            raise HTTPException(status_code=400, detail="Provide intervalHours and/or enabled to update.")

        updates: Dict[str, Any] = {"updatedAt": datetime.datetime.now(datetime.timezone.utc)}
        interval_hours = schedule.get("intervalHours", 24)

        if payload.intervalHours is not None:
            interval_hours = int(payload.intervalHours)
            if interval_hours < 1 or interval_hours > 168:
                raise HTTPException(status_code=400, detail="intervalHours must be between 1 and 168.")
            updates["intervalHours"] = interval_hours

        enabled = schedule.get("enabled", True)
        if payload.enabled is not None:
            enabled = bool(payload.enabled)
            updates["enabled"] = enabled

        if enabled:
            updates["nextRunAt"] = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=interval_hours)
        else:
            updates["nextRunAt"] = None

        schedule_ref.set(updates, merge=True)
        updated_doc = schedule_ref.get()

        audit_operation("operation-schedule-update", effective_user_id, "success", {
            "scheduleId": schedule_id,
            "updates": to_json_safe(updates),
        })
        return format_operation_schedule(schedule_id, updated_doc.to_dict() or {})
    except HTTPException as e:
        audit_operation("operation-schedule-update", effective_user_id, "error", {
            "scheduleId": schedule_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-schedule-update", effective_user_id, "error", {
            "scheduleId": schedule_id,
            "error": str(e),
        })
        print(f"Error updating schedule: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/jobs/operations/schedules/{schedule_id}")
async def delete_operation_schedule(schedule_id: str, request: Request, userId: str = Query(...)):
    """Delete an operation schedule."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("schedule-delete", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        schedule_ref = db.collection("operation_schedules").document(schedule_id)
        schedule_doc = schedule_ref.get()
        if not schedule_doc.exists:
            raise HTTPException(status_code=404, detail="Schedule not found.")

        schedule = schedule_doc.to_dict() or {}
        if schedule.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="You do not have access to this schedule.")

        schedule_ref.delete()
        audit_operation("operation-schedule-delete", effective_user_id, "success", {"scheduleId": schedule_id})
        return {"success": True, "scheduleId": schedule_id}
    except HTTPException as e:
        audit_operation("operation-schedule-delete", effective_user_id, "error", {
            "scheduleId": schedule_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-schedule-delete", effective_user_id, "error", {
            "scheduleId": schedule_id,
            "error": str(e),
        })
        print(f"Error deleting schedule: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/jobs/operations/schedules/{schedule_id}/run")
async def run_operation_schedule_now(
    schedule_id: str,
    request: Request,
    payload: OperationScheduleRunRequest,
    background_tasks: BackgroundTasks,
):
    """Run a schedule immediately and queue its operation job."""
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=payload.userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("schedule-run", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        schedule_ref = db.collection("operation_schedules").document(schedule_id)
        schedule_doc = schedule_ref.get()
        if not schedule_doc.exists:
            raise HTTPException(status_code=404, detail="Schedule not found.")

        schedule = schedule_doc.to_dict() or {}
        if schedule.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="You do not have access to this schedule.")

        action = str(schedule.get("action") or "")
        schedule_payload = schedule.get("payload") or {}
        job_payload = validate_operation_action_payload(
            request,
            effective_user_id,
            action,
            schedule_payload.get("groveId"),
        )
        enforce_operation_start_rate_limit(effective_user_id, action, job_payload)

        queued_job = enqueue_operation_job(background_tasks, effective_user_id, action, payload=job_payload)

        now = datetime.datetime.now(datetime.timezone.utc)
        interval_hours = int(schedule.get("intervalHours") or 24)
        next_run = now + datetime.timedelta(hours=interval_hours) if schedule.get("enabled", True) else None
        schedule_ref.set({
            "lastRunAt": now,
            "lastJobId": queued_job["id"],
            "nextRunAt": next_run,
            "updatedAt": now,
        }, merge=True)

        updated_schedule = schedule_ref.get()
        audit_operation("operation-schedule-run", effective_user_id, "success", {
            "scheduleId": schedule_id,
            "jobId": queued_job["id"],
            "action": action,
        })

        return {
            "job": queued_job,
            "schedule": format_operation_schedule(schedule_id, updated_schedule.to_dict() or {}),
        }
    except HTTPException as e:
        audit_operation("operation-schedule-run", effective_user_id, "error", {
            "scheduleId": schedule_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-schedule-run", effective_user_id, "error", {
            "scheduleId": schedule_id,
            "error": str(e),
        })
        print(f"Error running schedule: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/jobs/operations/schedules/run-due")
async def run_due_operation_schedules(
    request: Request,
    payload: OperationRunDueSchedulesRequest,
    background_tasks: BackgroundTasks,
):
    """Run due schedules for a user. Intended for cron/scheduler triggers."""
    effective_user_id = "anonymous"
    try:
        if payload.trigger == "scheduler":
            verify_schedule_run_due_scheduler_access(request, payload.trigger)
            effective_user_id = (payload.userId or "").strip()
            if not effective_user_id:
                raise HTTPException(status_code=400, detail="Missing userId.")
        else:
            effective_user_id = resolve_request_user_id(request, claimed_user_id=payload.userId, required=API_REQUIRE_AUTH)
            require_operator_role(request, effective_user_id)

        enforce_rate_limit("schedule-run-due", effective_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        max_schedules = max(1, min(int(payload.maxSchedules), 50))
        schedules_snap = db.collection("operation_schedules") \
            .where("userId", "==", effective_user_id) \
            .where("enabled", "==", True) \
            .limit(200).get()

        now = datetime.datetime.now(datetime.timezone.utc)
        due_schedules = []
        for doc_snap in schedules_snap:
            schedule = doc_snap.to_dict() or {}
            next_run = schedule.get("nextRunAt")
            if next_run and hasattr(next_run, "timestamp") and next_run.timestamp() <= now.timestamp():
                due_schedules.append((doc_snap.id, next_run))

        due_schedules.sort(key=lambda item: str(item[1] or ""))
        due_schedules = due_schedules[:max_schedules]

        created_jobs = []
        failures = []
        skipped = []

        for schedule_id, _ in due_schedules:
            schedule_ref = db.collection("operation_schedules").document(schedule_id)
            claim = claim_due_schedule_for_run(schedule_id, effective_user_id, now, payload.trigger)
            if not claim.get("claimed"):
                skipped.append({
                    "scheduleId": schedule_id,
                    "reason": str(claim.get("reason") or "not-claimed"),
                })
                continue

            action = str(claim.get("action") or "")
            schedule_payload = claim.get("payload") or {}
            run_window_key = str(claim.get("runWindowKey") or "")

            try:
                job_payload = validate_operation_action_payload(
                    request,
                    effective_user_id,
                    action,
                    schedule_payload.get("groveId"),
                )

                job_payload["scheduleId"] = schedule_id
                if run_window_key:
                    job_payload["runWindowKey"] = run_window_key

                enforce_operation_start_rate_limit(effective_user_id, action, job_payload)
                queued_job = enqueue_operation_job(background_tasks, effective_user_id, action, payload=job_payload)

                schedule_ref.set({
                    "lastJobId": queued_job["id"],
                    "updatedAt": datetime.datetime.now(datetime.timezone.utc),
                    "lastRunError": None,
                }, merge=True)

                created_jobs.append({
                    "scheduleId": schedule_id,
                    "jobId": queued_job["id"],
                    "action": action,
                })
            except Exception as e:
                schedule_ref.set({
                    "nextRunAt": now,
                    "updatedAt": datetime.datetime.now(datetime.timezone.utc),
                    "lastRunError": str(e),
                    "lastRunWindowKey": None,
                    "lastRunSource": None,
                }, merge=True)

                failures.append({
                    "scheduleId": schedule_id,
                    "action": action,
                    "error": str(e),
                })

        audit_operation("operation-schedule-run-due", effective_user_id, "success", {
            "trigger": payload.trigger,
            "requestedMax": max_schedules,
            "dueSchedules": len(due_schedules),
            "createdJobs": len(created_jobs),
            "failedSchedules": len(failures),
            "skippedSchedules": len(skipped),
        })

        return {
            "processed": len(due_schedules),
            "createdJobs": created_jobs,
            "failures": failures,
            "skipped": skipped,
        }
    except HTTPException as e:
        audit_operation("operation-schedule-run-due", effective_user_id, "error", {
            "trigger": payload.trigger,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("operation-schedule-run-due", effective_user_id, "error", {
            "trigger": payload.trigger,
            "error": str(e),
        })
        print(f"Error running due schedules: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/jobs/operations/metrics")
async def get_operation_metrics(request: Request, userId: Optional[str] = Query(None), days: int = Query(7, ge=1, le=90)):
    """Get operation-job metrics for observability dashboards."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        enforce_rate_limit("job-metrics", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)
        return compute_operation_metrics(effective_user_id, days=days)
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error computing operation metrics: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/operations/history")
async def get_operations_history(request: Request, userId: Optional[str] = Query(None), limit: int = Query(20, ge=1, le=100)):
    """Get recent operation logs for the current user."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        enforce_rate_limit("operations-history", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)

        logs_snap = db.collection("operation_logs") \
            .where("userId", "==", effective_user_id) \
            .order_by("date", direction="DESCENDING") \
            .limit(limit).get()

        operations = []
        for doc_snap in logs_snap:
            op = doc_snap.to_dict() or {}
            op["id"] = doc_snap.id
            if op.get("date"):
                op["date"] = op["date"].isoformat() if hasattr(op["date"], "isoformat") else str(op["date"])
            operations.append(op)

        return {"operations": operations, "count": len(operations)}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error fetching operation history: {e}")
        raise HTTPException(status_code=500, detail=str(e))
