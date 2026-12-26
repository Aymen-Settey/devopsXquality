"""Rules of operation jobs and schedules (pure functions: no Firestore, no FastAPI, no clock).

Extracted from services/operations.py (compute_operation_metrics, process_operation_job) and
routers/operations.py (run_due_operation_schedules) without behaviour change (PA-19). The
current time is always passed in, or as a clock callable when the original read it only on a
condition.
"""

import datetime
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional, Tuple

from utils import to_json_safe

_STATUS_FIELDS = ("total", "completed", "failed", "running", "queued", "deadLettered")


# ─── Metrics (extracted from compute_operation_metrics) ────────────────────────

def jobs_in_window(docs: Iterable[Tuple[str, Mapping[str, Any]]], cutoff: datetime.datetime) -> List[Dict[str, Any]]:
    """Jobs created after the cutoff; jobs without a usable timestamp are kept."""
    jobs = []
    for doc_id, data in docs:
        created_at = data.get("createdAt")
        if created_at and hasattr(created_at, "timestamp") and created_at.timestamp() < cutoff.timestamp():
            continue
        jobs.append({"id": doc_id, **data})
    return jobs


def _is_final_failure(status: Any, job: Mapping[str, Any]) -> bool:
    """Failed and not followed by an automatic retry."""
    return status == "failed" and not job.get("willRetry")


def status_counts(jobs: List[Mapping[str, Any]]) -> Dict[str, int]:
    """Totals per status (a failure followed by a retry is not counted as failed)."""
    return {
        "total": len(jobs),
        "completed": sum(1 for job in jobs if job.get("status") == "completed"),
        "failed": sum(1 for job in jobs if _is_final_failure(job.get("status"), job)),
        "running": sum(1 for job in jobs if job.get("status") == "running"),
        "queued": sum(1 for job in jobs if job.get("status") == "queued"),
        "deadLettered": sum(1 for job in jobs if job.get("deadLetteredAt")),
    }


def _action_and_status(job: Mapping[str, Any]) -> Tuple[str, str]:
    return str(job.get("action") or "unknown"), str(job.get("status") or "unknown")


def action_breakdown(jobs: Iterable[Mapping[str, Any]]) -> Dict[str, Dict[str, int]]:
    """Counters per action; unknown statuses only count in the total."""
    by_action: Dict[str, Dict[str, int]] = {}
    for job in jobs:
        action, status = _action_and_status(job)
        counters = by_action.setdefault(action, dict.fromkeys(_STATUS_FIELDS, 0))
        counters["total"] += 1
        if job.get("deadLetteredAt"):
            counters["deadLettered"] += 1
        if status == "failed" and job.get("willRetry"):
            continue
        if status in counters:
            counters[status] += 1
    return by_action


def _has_timestamp(value: Any) -> bool:
    return bool(value) and hasattr(value, "timestamp")


def completed_durations(jobs: Iterable[Mapping[str, Any]]) -> List[float]:
    """Run time in seconds of completed jobs having both timestamps (never negative)."""
    durations = []
    for job in jobs:
        _, status = _action_and_status(job)
        started, finished = job.get("startedAt"), job.get("completedAt")
        if status == "completed" and _has_timestamp(started) and _has_timestamp(finished):
            durations.append(max(0.0, finished.timestamp() - started.timestamp()))
    return durations


def recent_failures(jobs: Iterable[Mapping[str, Any]], limit: int = 5) -> List[Dict[str, Any]]:
    """The first final failures, in query order (most recent first)."""
    failures = []
    for job in jobs:
        action, status = _action_and_status(job)
        if _is_final_failure(status, job):
            failures.append({
                "id": job.get("id"),
                "action": action,
                "errorMessage": job.get("errorMessage"),
                "createdAt": to_json_safe(job.get("createdAt")),
            })
    return failures[:limit]


def success_rate(completed: int, failed: int) -> float:
    """Share of completed jobs among terminal ones, in %, rounded to 2 decimals (0 without any)."""
    terminal_count = completed + failed
    return round((completed / terminal_count) * 100 if terminal_count > 0 else 0.0, 2)


def average_duration(durations: List[float]) -> Optional[float]:
    """Mean run time, rounded to 2 decimals, or None without any duration."""
    return round(sum(durations) / len(durations), 2) if durations else None


def metrics_response(days: int, jobs: List[Mapping[str, Any]]) -> Dict[str, Any]:
    """Body returned by the metrics endpoint."""
    counts = status_counts(jobs)
    return {
        "days": days,
        **counts,
        "successRate": success_rate(counts["completed"], counts["failed"]),
        "averageDurationSeconds": average_duration(completed_durations(jobs)),
        "byAction": action_breakdown(jobs),
        "recentFailures": recent_failures(jobs),
    }


# ─── Job processing (extracted from process_operation_job) ─────────────────────

def job_settings(job: Mapping[str, Any], job_id: str, default_max_attempts: int,
                 default_auto_retry: bool) -> Dict[str, Any]:
    """Who runs the job, what it does and its retry settings, with the configured defaults."""
    return {
        "user_id": job.get("userId", "anonymous"),
        "action": job.get("action"),
        "payload": job.get("payload") or {},
        "attempt": max(1, int(job.get("attempt") or 1)),
        "max_attempts": max(1, int(job.get("maxAttempts") or default_max_attempts)),
        "auto_retry": bool(job.get("autoRetryEnabled", default_auto_retry)),
        "root_job_id": str(job.get("rootJobId") or job_id),
    }


def retry_not_due(next_retry_at: Any, clock: Callable[[], datetime.datetime]) -> bool:
    """True when the job is a retry planned later (the clock is only read in that case)."""
    if _has_timestamp(next_retry_at):
        return next_retry_at.timestamp() > clock().timestamp()
    return False


def running_update(now: datetime.datetime) -> Dict[str, Any]:
    return {"status": "running", "startedAt": now, "errorMessage": None, "willRetry": False,
            "retryJobId": None, "nextRetryAt": None}


def completed_update(now: datetime.datetime, safe_result: Any) -> Dict[str, Any]:
    return {"status": "completed", "completedAt": now, "result": safe_result, "errorMessage": None,
            "willRetry": False, "retryJobId": None, "nextRetryAt": None}


def success_audit(job_id: str, settings: Mapping[str, Any]) -> Dict[str, Any]:
    return {"jobId": job_id, "action": settings["action"], "attempt": settings["attempt"],
            "maxAttempts": settings["max_attempts"]}


def should_retry(settings: Mapping[str, Any]) -> bool:
    """Automatic retry allowed and the next attempt stays within the maximum."""
    return settings["auto_retry"] and settings["attempt"] + 1 <= settings["max_attempts"]


def attempts_exhausted(settings: Mapping[str, Any]) -> bool:
    """Automatic retry enabled but no attempt left: the job goes to the dead letter."""
    return settings["auto_retry"] and settings["attempt"] >= settings["max_attempts"]


def failure_outcome(**fields) -> Dict[str, Any]:
    """Result of the failure handling: retry planned, dead letter, or nothing."""
    outcome = {"should_retry": False, "retry_job_id": None, "next_retry_time": None,
               "retry_backoff_seconds": None, "dead_letter_id": None, "dead_letter_reason": None,
               "retry_schedule_error": None}
    outcome.update(fields)
    return outcome


def failure_update(now: datetime.datetime, error_message: str, settings: Mapping[str, Any],
                   outcome: Mapping[str, Any]) -> Dict[str, Any]:
    """Fields written on the failed job."""
    return {
        "status": "failed",
        "completedAt": now,
        "errorMessage": error_message,
        "attempt": settings["attempt"],
        "maxAttempts": settings["max_attempts"],
        "autoRetryEnabled": settings["auto_retry"],
        "rootJobId": settings["root_job_id"],
        "willRetry": outcome["should_retry"],
        "retryJobId": outcome["retry_job_id"],
        "nextRetryAt": outcome["next_retry_time"],
        "retryBackoffSeconds": outcome["retry_backoff_seconds"],
        "retryScheduledAt": now if outcome["should_retry"] else None,
        "deadLetteredAt": now if outcome["dead_letter_id"] else None,
        "deadLetterReason": outcome["dead_letter_reason"],
        "deadLetterId": outcome["dead_letter_id"],
        "retryScheduleError": outcome["retry_schedule_error"],
    }


def failure_audit(job_id: str, settings: Mapping[str, Any], outcome: Mapping[str, Any],
                  error_message: str) -> Dict[str, Any]:
    """Metadata of the error audit."""
    next_retry_time = outcome["next_retry_time"]
    return {
        "jobId": job_id,
        "action": settings["action"],
        "attempt": settings["attempt"],
        "maxAttempts": settings["max_attempts"],
        "willRetry": outcome["should_retry"],
        "retryJobId": outcome["retry_job_id"],
        "nextRetryAt": to_json_safe(next_retry_time) if next_retry_time else None,
        "deadLetterId": outcome["dead_letter_id"],
        "retryScheduleError": outcome["retry_schedule_error"],
        "error": error_message,
    }


# ─── Due schedules (extracted from run_due_operation_schedules) ────────────────

def clamp_max_schedules(requested: Any) -> int:
    """Number of schedules run in one call: between 1 and 50."""
    return max(1, min(int(requested), 50))


def due_schedules(docs: Iterable[Tuple[str, Mapping[str, Any]]], now: datetime.datetime,
                  max_schedules: int) -> List[str]:
    """Ids of the schedules due at `now`, oldest due date first, at most max_schedules."""
    due = []
    for schedule_id, schedule in docs:
        next_run = schedule.get("nextRunAt")
        if _has_timestamp(next_run) and next_run.timestamp() <= now.timestamp():
            due.append((schedule_id, next_run))
    due.sort(key=lambda item: str(item[1] or ""))
    return [schedule_id for schedule_id, _ in due[:max_schedules]]


def skipped_entry(schedule_id: str, claim: Mapping[str, Any]) -> Dict[str, str]:
    return {"scheduleId": schedule_id, "reason": str(claim.get("reason") or "not-claimed")}


def mark_scheduled_payload(job_payload: Dict[str, Any], schedule_id: str, run_window_key: str) -> Dict[str, Any]:
    """Adds the schedule id and the run window to the job payload (in place, as the original)."""
    job_payload["scheduleId"] = schedule_id
    if run_window_key:
        job_payload["runWindowKey"] = run_window_key
    return job_payload


def run_due_success_update(job_id: str, now: datetime.datetime) -> Dict[str, Any]:
    return {"lastJobId": job_id, "updatedAt": now, "lastRunError": None}


def run_due_failure_update(run_at: datetime.datetime, now: datetime.datetime, error_message: str) -> Dict[str, Any]:
    """Schedule reset after a failed run: due again, claim released."""
    return {"nextRunAt": run_at, "updatedAt": now, "lastRunError": error_message,
            "lastRunWindowKey": None, "lastRunSource": None}


def run_due_summary(trigger: str, max_schedules: int, due_count: int, outcome: Mapping[str, list]) -> Dict[str, Any]:
    """Metadata of the success audit."""
    return {
        "trigger": trigger,
        "requestedMax": max_schedules,
        "dueSchedules": due_count,
        "createdJobs": len(outcome["createdJobs"]),
        "failedSchedules": len(outcome["failures"]),
        "skippedSchedules": len(outcome["skipped"]),
    }


def run_due_response(due_count: int, outcome: Mapping[str, list]) -> Dict[str, Any]:
    return {"processed": due_count, "createdJobs": outcome["createdJobs"], "failures": outcome["failures"],
            "skipped": outcome["skipped"]}
