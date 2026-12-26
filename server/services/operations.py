"""Operation job system: creation, processing, scheduling, metrics, and dead-letter."""

import datetime
import threading
from typing import Any, Dict, Optional

from fastapi import BackgroundTasks, HTTPException, Request
from firebase_admin import firestore as fb_firestore

from config import (
    db,
    OPERATION_JOB_ACTIONS,
    RATE_LIMIT_SYNC_PER_WINDOW, RATE_LIMIT_HEALTH_PER_WINDOW,
    RATE_LIMIT_ALERTS_PER_WINDOW,
    API_OPERATION_JOB_AUTO_RETRY_ENABLED, API_OPERATION_JOB_MAX_ATTEMPTS,
    API_OPERATION_JOB_BASE_BACKOFF_SECONDS, API_OPERATION_JOB_MAX_BACKOFF_SECONDS,
)
from utils import to_json_safe, format_operation_job
from auth import enforce_rate_limit, get_grove_and_authorize, audit_operation
from services.grove_ops import (
    run_sync_satellite_core, run_grove_health_core, run_check_alerts_core,
)
from services import operation_rules as rules
from services.errors import ClientMessageError, log_error, public_message

_GROVE_ACTIONS = ("sync_satellite", "compute_health", "sync_and_compute")


def validate_operation_action_payload(
    request: Request,
    effective_user_id: str,
    action: str,
    grove_id: Optional[str],
) -> Dict[str, Any]:
    if action not in OPERATION_JOB_ACTIONS:
        raise HTTPException(status_code=400, detail="Unsupported operation action.")

    job_payload: Dict[str, Any] = {}
    if action in {"sync_satellite", "compute_health", "sync_and_compute"}:
        if not grove_id:
            raise HTTPException(status_code=400, detail="groveId is required for grove-scoped jobs.")
        _, grove, _ = get_grove_and_authorize(request, grove_id)
        if grove.get("userId") and grove.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="Grove does not belong to userId.")
        job_payload["groveId"] = grove_id

    return job_payload


def enforce_operation_start_rate_limit(user_id: str, action: str, payload: Dict[str, Any]):
    if action in {"sync_satellite", "sync_and_compute"}:
        enforce_rate_limit("job-start-sync", f"{user_id}:{payload.get('groveId', '')}", RATE_LIMIT_SYNC_PER_WINDOW)
    elif action == "compute_health":
        enforce_rate_limit("job-start-health", f"{user_id}:{payload.get('groveId', '')}", RATE_LIMIT_HEALTH_PER_WINDOW)
    else:
        enforce_rate_limit("job-start-alerts", user_id, RATE_LIMIT_ALERTS_PER_WINDOW)


def create_operation_job(
    user_id: str,
    action: str,
    payload: Optional[Dict[str, Any]] = None,
    retry_of: Optional[str] = None,
    attempt: int = 1,
    max_attempts: Optional[int] = None,
    auto_retry_enabled: Optional[bool] = None,
    root_job_id: Optional[str] = None,
    next_retry_at: Optional[datetime.datetime] = None,
    retry_backoff_seconds: Optional[int] = None,
) -> str:
    now = datetime.datetime.now(datetime.timezone.utc)
    resolved_max_attempts = max(1, int(max_attempts if max_attempts is not None else API_OPERATION_JOB_MAX_ATTEMPTS))
    resolved_auto_retry = API_OPERATION_JOB_AUTO_RETRY_ENABLED if auto_retry_enabled is None else bool(auto_retry_enabled)
    doc = {
        "userId": user_id,
        "action": action,
        "status": "queued",
        "payload": payload or {},
        "createdAt": now,
        "startedAt": None,
        "completedAt": None,
        "errorMessage": None,
        "result": None,
        "retryOf": retry_of,
        "rootJobId": root_job_id,
        "attempt": max(1, int(attempt)),
        "maxAttempts": resolved_max_attempts,
        "autoRetryEnabled": resolved_auto_retry,
        "nextRetryAt": next_retry_at,
        "retryBackoffSeconds": retry_backoff_seconds,
        "willRetry": False,
        "retryJobId": None,
        "retryScheduledAt": None,
        "deadLetteredAt": None,
        "deadLetterReason": None,
        "deadLetterId": None,
    }
    return db.collection("operation_jobs").add(doc)[1].id


def compute_operation_job_backoff_seconds(next_attempt: int) -> int:
    # next_attempt starts at 2 for first retry.
    step = max(0, next_attempt - 2)
    delay = API_OPERATION_JOB_BASE_BACKOFF_SECONDS * (2 ** step)
    return max(1, min(delay, API_OPERATION_JOB_MAX_BACKOFF_SECONDS))


def schedule_operation_job_processing(job_id: str, delay_seconds: int = 0):
    def _run():
        try:
            process_operation_job(job_id)
        except Exception as e:
            print(f"Operation-job timer processing error for {job_id}: {e}")

    if delay_seconds <= 0:
        worker = threading.Thread(target=_run, daemon=True)
        worker.start()
        return

    timer = threading.Timer(delay_seconds, _run)
    timer.daemon = True
    timer.start()


def send_operation_job_to_dead_letter(job_id: str, job_data: Dict[str, Any], reason: str) -> str:
    dead_letter_doc = {
        **to_json_safe(job_data),
        "jobId": job_id,
        "reason": reason,
        "deadLetteredAt": datetime.datetime.now(datetime.timezone.utc),
    }
    return db.collection("operation_jobs_dead_letter").add(dead_letter_doc)[1].id


def schedule_run_window_key(now: datetime.datetime) -> str:
    return now.strftime("%Y%m%d%H%M")


@fb_firestore.transactional
def _claim_due_schedule_transaction(
    transaction: Any,
    schedule_ref: Any,
    expected_user_id: str,
    now: datetime.datetime,
    run_window_key: str,
    source: str,
) -> Dict[str, Any]:
    schedule_doc = schedule_ref.get(transaction=transaction)
    if not schedule_doc.exists:
        return {"claimed": False, "reason": "not-found"}

    schedule = schedule_doc.to_dict() or {}
    if schedule.get("userId") != expected_user_id:
        return {"claimed": False, "reason": "forbidden"}
    if not bool(schedule.get("enabled", True)):
        return {"claimed": False, "reason": "disabled"}

    next_run = schedule.get("nextRunAt")
    if not next_run or not hasattr(next_run, "timestamp") or next_run.timestamp() > now.timestamp():
        return {"claimed": False, "reason": "not-due"}

    if str(schedule.get("lastRunWindowKey") or "") == run_window_key:
        return {"claimed": False, "reason": "already-claimed-window"}

    interval_hours = int(schedule.get("intervalHours") or 24)
    if interval_hours < 1 or interval_hours > 168:
        return {"claimed": False, "reason": "invalid-interval"}

    transaction.set(schedule_ref, {
        "lastRunAt": now,
        "nextRunAt": now + datetime.timedelta(hours=interval_hours),
        "updatedAt": now,
        "lastRunWindowKey": run_window_key,
        "lastRunSource": source,
        "lastRunError": None,
    }, merge=True)

    return {
        "claimed": True,
        "action": str(schedule.get("action") or ""),
        "payload": schedule.get("payload") or {},
        "intervalHours": interval_hours,
        "runWindowKey": run_window_key,
    }


def claim_due_schedule_for_run(
    schedule_id: str,
    expected_user_id: str,
    now: datetime.datetime,
    source: str,
) -> Dict[str, Any]:
    schedule_ref = db.collection("operation_schedules").document(schedule_id)
    transaction = db.transaction()
    return _claim_due_schedule_transaction(
        transaction,
        schedule_ref,
        expected_user_id,
        now,
        schedule_run_window_key(now),
        source,
    )


def compute_operation_metrics(user_id: str, days: int = 7) -> Dict[str, Any]:
    cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=days)
    jobs_snap = db.collection("operation_jobs") \
        .where("userId", "==", user_id) \
        .order_by("createdAt", direction="DESCENDING") \
        .limit(500).get()

    jobs = rules.jobs_in_window(((doc_snap.id, doc_snap.to_dict() or {}) for doc_snap in jobs_snap), cutoff)
    return rules.metrics_response(days, jobs)


def enqueue_operation_job(
    background_tasks: BackgroundTasks,
    user_id: str,
    action: str,
    payload: Optional[Dict[str, Any]] = None,
    retry_of: Optional[str] = None,
    attempt: int = 1,
    max_attempts: Optional[int] = None,
    auto_retry_enabled: Optional[bool] = None,
    root_job_id: Optional[str] = None,
    next_retry_at: Optional[datetime.datetime] = None,
    retry_backoff_seconds: Optional[int] = None,
) -> Dict[str, Any]:
    job_id = create_operation_job(
        user_id,
        action,
        payload=payload,
        retry_of=retry_of,
        attempt=attempt,
        max_attempts=max_attempts,
        auto_retry_enabled=auto_retry_enabled,
        root_job_id=root_job_id,
        next_retry_at=next_retry_at,
        retry_backoff_seconds=retry_backoff_seconds,
    )
    background_tasks.add_task(process_operation_job, job_id)
    job_doc = db.collection("operation_jobs").document(job_id).get()
    return format_operation_job(job_id, job_doc.to_dict() or {})


def _utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


def _run_action(action: Any, payload: Dict[str, Any], user_id: str) -> Any:
    """Runs the grove operation of the job. Raises ValueError for a missing grove or an unknown action."""
    if action == "check_alerts":
        return run_check_alerts_core(user_id)
    if action not in _GROVE_ACTIONS:
        raise ClientMessageError(f"Unsupported operation action: {action}")
    grove_id = payload.get("groveId")
    if not grove_id:
        raise ClientMessageError(f"Missing groveId for {action} job.")
    if action == "sync_satellite":
        return run_sync_satellite_core(grove_id)
    if action == "compute_health":
        return run_grove_health_core(grove_id)
    sync_result = run_sync_satellite_core(grove_id)
    health_result = run_grove_health_core(grove_id)
    return {"sync": sync_result, "health": health_result}


def _retry_or_dead_letter(job_id: str, job: Dict[str, Any], settings: Dict[str, Any], now: datetime.datetime):
    """Plans the next attempt, or sends the job to the dead letter when no attempt is left
    or when planning the retry fails."""
    next_attempt = settings["attempt"] + 1
    if rules.should_retry(settings):
        try:
            retry_backoff_seconds = compute_operation_job_backoff_seconds(next_attempt)
            next_retry_time = now + datetime.timedelta(seconds=retry_backoff_seconds)
            retry_job_id = create_operation_job(
                settings["user_id"],
                settings["action"],
                payload=settings["payload"],
                retry_of=job_id,
                attempt=next_attempt,
                max_attempts=settings["max_attempts"],
                auto_retry_enabled=settings["auto_retry"],
                root_job_id=settings["root_job_id"],
                next_retry_at=next_retry_time,
                retry_backoff_seconds=retry_backoff_seconds,
            )
            schedule_operation_job_processing(retry_job_id, delay_seconds=retry_backoff_seconds)
            return rules.failure_outcome(should_retry=True, retry_job_id=retry_job_id, next_retry_time=next_retry_time,
                                         retry_backoff_seconds=retry_backoff_seconds)
        except Exception as schedule_error:
            log_error("scheduling the next attempt of a job")
            retry_schedule_error = public_message(schedule_error)
            dead_letter_reason = "retry-schedule-failed"
            return rules.failure_outcome(
                retry_schedule_error=retry_schedule_error, dead_letter_reason=dead_letter_reason,
                dead_letter_id=send_operation_job_to_dead_letter(job_id, job, dead_letter_reason))
    if rules.attempts_exhausted(settings):
        dead_letter_reason = "max-attempts-exceeded"
        return rules.failure_outcome(dead_letter_reason=dead_letter_reason,
                                     dead_letter_id=send_operation_job_to_dead_letter(job_id, job, dead_letter_reason))
    return rules.failure_outcome()


def process_operation_job(job_id: str):
    job_ref = db.collection("operation_jobs").document(job_id)
    job_doc = job_ref.get()
    if not job_doc.exists:
        return

    job = job_doc.to_dict() or {}
    settings = rules.job_settings(job, job_id, API_OPERATION_JOB_MAX_ATTEMPTS, API_OPERATION_JOB_AUTO_RETRY_ENABLED)
    if rules.retry_not_due(job.get("nextRetryAt"), _utc_now):
        # Not due yet; keep in queued state.
        return

    try:
        job_ref.set(rules.running_update(_utc_now()), merge=True)
        result = _run_action(settings["action"], settings["payload"], settings["user_id"])
        job_ref.set(rules.completed_update(_utc_now(), to_json_safe(result)), merge=True)
        audit_operation("operation-job", settings["user_id"], "success", rules.success_audit(job_id, settings))
    except Exception as e:
        log_error(f"processing operation job {job_id}")
        message = public_message(e)
        now = _utc_now()
        outcome = _retry_or_dead_letter(job_id, job, settings, now)
        job_ref.set(rules.failure_update(now, message, settings, outcome), merge=True)
        audit_operation("operation-job", settings["user_id"], "error",
                        rules.failure_audit(job_id, settings, outcome, message))
