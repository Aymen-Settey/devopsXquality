"""Authentication, authorization, rate-limiting, and audit helpers."""

import datetime
import logging
import secrets
from typing import Any, Dict, Mapping, Optional, Tuple

from fastapi import Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from firebase_admin import auth as firebase_auth

from config import (
    db,
    API_REQUIRE_AUTH, API_ENFORCE_OPERATOR_ROLE, API_ENABLE_ROLE_MANAGEMENT,
    OPERATOR_ROLES,
    RATE_LIMIT_WINDOW_SECONDS, RATE_LIMIT_BUCKETS,
    API_SCHEDULE_RUN_DUE_REQUIRE_SECRET, API_SCHEDULE_RUN_DUE_SECRET,
    API_SCHEDULE_RUN_DUE_WINDOW_SECONDS,
)

logger = logging.getLogger("oliveguard.auth")


def enforce_rate_limit(scope: str, key: str, max_calls: int, window_seconds: int = RATE_LIMIT_WINDOW_SECONDS):
    now = datetime.datetime.now(datetime.timezone.utc).timestamp()
    bucket_key = f"{scope}:{key}"
    calls = [ts for ts in RATE_LIMIT_BUCKETS.get(bucket_key, []) if now - ts < window_seconds]
    if len(calls) >= max_calls:
        retry_after = max(1, int(window_seconds - (now - calls[0])))
        raise HTTPException(status_code=429, detail=f"Too many requests for {scope}. Retry in {retry_after}s.")
    calls.append(now)
    RATE_LIMIT_BUCKETS[bucket_key] = calls


def get_bearer_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("authorization")
    if not auth_header:
        return None
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(status_code=401, detail="Invalid Authorization header.")
    return parts[1].strip()


def normalize_role_name(value: str) -> str:
    return value.strip().lower().replace(" ", "_")


def _collect_roles(value: Any) -> set[str]:
    roles: set[str] = set()
    if isinstance(value, str):
        # Support both "admin" and "admin,operator" formats.
        pieces = value.split(",")
        roles.update(normalize_role_name(piece) for piece in pieces if piece.strip())
    elif isinstance(value, (list, tuple, set)):
        for item in value:
            if isinstance(item, str) and item.strip():
                roles.add(normalize_role_name(item))
    return roles


def extract_roles_from_claims(claims: Dict[str, Any]) -> set[str]:
    roles = set()
    roles.update(_collect_roles(claims.get("role")))
    roles.update(_collect_roles(claims.get("roles")))
    if claims.get("admin") is True or claims.get("isAdmin") is True:
        roles.add("admin")
    return roles


def extract_roles_from_user_doc(user_data: Dict[str, Any]) -> set[str]:
    roles = set()
    roles.update(_collect_roles(user_data.get("role")))
    roles.update(_collect_roles(user_data.get("roles")))
    if user_data.get("isAdmin") is True:
        roles.add("admin")
    return roles


def get_authenticated_identity(request: Request, required: bool = False) -> Tuple[Optional[str], Optional[Dict[str, Any]]]:
    token = get_bearer_token(request)
    if not token:
        if required or API_REQUIRE_AUTH:
            raise HTTPException(status_code=401, detail="Authentication required.")
        return None, None
    try:
        decoded = firebase_auth.verify_id_token(token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    uid = decoded.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Token missing user identifier.")
    return uid, decoded


def get_user_roles(user_id: str, token_claims: Optional[Dict[str, Any]] = None) -> set[str]:
    roles = set()
    if token_claims:
        roles.update(extract_roles_from_claims(token_claims))
    try:
        user_doc = db.collection("users").document(user_id).get()
        if user_doc.exists:
            roles.update(extract_roles_from_user_doc(user_doc.to_dict() or {}))
    except Exception:
        logger.warning("Role lookup failed; using token claims only", exc_info=True)
    return roles


def require_operator_role(request: Request, user_id: str):
    """Enforce operator/admin role on sensitive actions when enabled."""
    if not API_ENFORCE_OPERATOR_ROLE:
        return

    auth_uid, claims = get_authenticated_identity(request, required=True)
    if auth_uid != user_id:
        raise HTTPException(status_code=403, detail="Authenticated user does not match requested operator user.")

    roles = get_user_roles(auth_uid, token_claims=claims)
    if not roles.intersection(OPERATOR_ROLES):
        allowed = ", ".join(sorted(OPERATOR_ROLES))
        raise HTTPException(status_code=403, detail=f"Insufficient role for this operation. Required one of: {allowed}.")


def require_admin_role(request: Request) -> str:
    """Require authenticated admin role for privileged operations."""
    auth_uid, claims = get_authenticated_identity(request, required=True)
    roles = get_user_roles(auth_uid, token_claims=claims)
    if "admin" not in roles:
        raise HTTPException(status_code=403, detail="Admin role is required for this operation.")
    return auth_uid


def assert_role_management_enabled():
    if not API_ENABLE_ROLE_MANAGEMENT:
        raise HTTPException(status_code=403, detail="Role management is disabled on this server.")


def get_authenticated_user_id(request: Request, required: bool = False) -> Optional[str]:
    uid, _ = get_authenticated_identity(request, required=required)
    return uid


def _is_scheduler_call(request: Request) -> bool:
    """Cron call to run-due: it has no user token, the route checks its shared secret instead."""
    return (
        API_SCHEDULE_RUN_DUE_REQUIRE_SECRET
        and request.url.path == "/jobs/operations/schedules/run-due"
        and "x-operation-scheduler-secret" in request.headers
    )


def require_authentication(request: Request) -> Optional[str]:
    """Guard applied to every router except /health (main.py). Returns the authenticated user id.

    Without it, a route that forgets to check the token is open to everyone.
    Plain ``def``: token verification can block, so FastAPI runs it in a worker thread.
    """
    if not API_REQUIRE_AUTH or _is_scheduler_call(request):
        return None
    auth_uid = get_authenticated_user_id(request, required=True)
    claimed_user_id = request.query_params.get("userId")
    if claimed_user_id and claimed_user_id != auth_uid:
        raise HTTPException(status_code=403, detail="Authenticated user does not match userId.")
    return auth_uid


# Identifier sent by the client -> Firestore collection whose documents hold their owner (``userId``).
OWNED_FORM_FIELDS = {"groveId": "groves", "analysisId": "analysis_history"}
OWNED_PATH_PARAMETERS = {"plan_id": "treatment_plans", "grove_id": "groves"}


def _refuse_foreign_documents(owned_fields: Dict[str, str], values: Mapping[str, Any], auth_uid: str) -> None:
    """403 if one of the identifiers designates someone else's document.

    A missing document is left to the route, which answers 404 or works without it.
    """
    for field, collection in owned_fields.items():
        document_id = values.get(field)
        if not document_id:
            continue
        document = db.collection(collection).document(document_id).get()
        if document.exists and document.to_dict().get("userId") != auth_uid:
            raise HTTPException(status_code=403, detail="This document belongs to another user.")


async def require_own_form(request: Request, auth_uid: Optional[str] = Depends(require_authentication)) -> None:
    """Refuse a form sent for another user, or about another user's grove or analysis.

    FastAPI has already parsed the form: ``request.form()`` returns it without reading the body again.
    """
    if auth_uid is None or "form" not in request.headers.get("content-type", ""):
        return
    form = await request.form()
    if any(claimed != auth_uid for claimed in form.getlist("userId")):
        raise HTTPException(status_code=403, detail="Authenticated user does not match userId.")
    # Firestore reads block: run them outside the event loop.
    await run_in_threadpool(_refuse_foreign_documents, OWNED_FORM_FIELDS, form, auth_uid)


def require_document_owner(request: Request, auth_uid: Optional[str] = Depends(require_authentication)) -> None:
    """Refuse a treatment plan or a grove of the address that belongs to someone else.

    Plain ``def``: Firestore reads block, so FastAPI runs it in a worker thread.
    """
    if auth_uid is not None:
        _refuse_foreign_documents(OWNED_PATH_PARAMETERS, request.path_params, auth_uid)


def resolve_request_user_id(request: Request, claimed_user_id: Optional[str] = None, required: bool = False) -> str:
    auth_uid = get_authenticated_user_id(request, required=required)
    if auth_uid and claimed_user_id and auth_uid != claimed_user_id:
        raise HTTPException(status_code=403, detail="Authenticated user does not match userId.")
    if auth_uid:
        return auth_uid
    if claimed_user_id:
        return claimed_user_id
    raise HTTPException(status_code=400, detail="Missing userId.")


def verify_schedule_run_due_scheduler_access(request: Request, trigger: str):
    """Validate scheduler trigger headers when secure scheduler mode is enabled."""
    if trigger != "scheduler":
        return

    if not API_SCHEDULE_RUN_DUE_REQUIRE_SECRET:
        return

    if not API_SCHEDULE_RUN_DUE_SECRET:
        raise HTTPException(status_code=500, detail="Scheduler run-due secret is not configured.")

    provided_secret = request.headers.get("x-operation-scheduler-secret", "").strip()
    if not provided_secret or not secrets.compare_digest(provided_secret, API_SCHEDULE_RUN_DUE_SECRET):
        raise HTTPException(status_code=403, detail="Invalid scheduler secret.")

    ts_raw = request.headers.get("x-operation-scheduler-ts", "").strip()
    if not ts_raw:
        raise HTTPException(status_code=403, detail="Missing scheduler timestamp header.")

    try:
        ts_value = int(ts_raw)
    except ValueError:
        raise HTTPException(status_code=403, detail="Invalid scheduler timestamp header.")

    now_ts = int(datetime.datetime.now(datetime.timezone.utc).timestamp())
    if abs(now_ts - ts_value) > API_SCHEDULE_RUN_DUE_WINDOW_SECONDS:
        raise HTTPException(status_code=403, detail="Scheduler timestamp outside allowed window.")


def get_grove_and_authorize(request: Request, grove_id: str) -> Tuple[Any, Dict[str, Any], str]:
    grove_doc = db.collection("groves").document(grove_id).get()
    if not grove_doc.exists:
        raise HTTPException(status_code=404, detail="Grove not found")

    grove = grove_doc.to_dict() or {}
    owner_id = grove.get("userId")
    auth_uid = get_authenticated_user_id(request, required=API_REQUIRE_AUTH)

    if auth_uid and owner_id and auth_uid != owner_id:
        raise HTTPException(status_code=403, detail="You do not have access to this grove.")

    effective_user_id = auth_uid or owner_id or "anonymous"
    return grove_doc, grove, effective_user_id


def audit_operation(action: str, user_id: str, status: str, metadata: Optional[dict] = None):
    try:
        db.collection("operation_logs").add({
            "action": action,
            "userId": user_id,
            "status": status,
            "metadata": metadata or {},
            "date": datetime.datetime.now(datetime.timezone.utc),
        })
    except Exception:
        logger.error("Audit log write failed (%s)", action, exc_info=True)
