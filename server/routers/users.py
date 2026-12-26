"""User role management, push tokens, and notification preferences."""

import logging
import datetime
from typing import Optional
from fastapi import APIRouter, HTTPException, Query, Request, Form
from pydantic import BaseModel
from firebase_admin import auth as firebase_auth

from config import (
    db, API_REQUIRE_AUTH,
    RATE_LIMIT_ALERTS_PER_WINDOW, RATE_LIMIT_READ_PER_WINDOW,
    ASSIGNABLE_ROLES,
)
from auth import (
    enforce_rate_limit, resolve_request_user_id,
    require_admin_role, assert_role_management_enabled,
    normalize_role_name, extract_roles_from_user_doc,
    audit_operation,
)
from services.notifications import get_user_prefs
from services.errors import internal_error, public_message

router = APIRouter()
logger = logging.getLogger("oliveguard.users")


class UserRoleUpdateRequest(BaseModel):
    targetUserId: str
    role: str


@router.get("/users/role")
async def get_user_role(request: Request, targetUserId: str = Query(...)):
    """Admin-only role lookup for a target user."""
    try:
        assert_role_management_enabled()
        admin_user_id = require_admin_role(request)
        enforce_rate_limit("role-get", admin_user_id, RATE_LIMIT_READ_PER_WINDOW)

        user_doc = db.collection("users").document(targetUserId).get()
        if not user_doc.exists:
            raise HTTPException(status_code=404, detail="Target user not found.")

        user_data = user_doc.to_dict() or {}
        derived_roles = sorted(extract_roles_from_user_doc(user_data))

        primary_role = user_data.get("role")
        if not isinstance(primary_role, str) or not primary_role.strip():
            primary_role = derived_roles[0] if derived_roles else "user"

        return {
            "userId": targetUserId,
            "role": normalize_role_name(primary_role),
            "roles": derived_roles,
            "isAdmin": "admin" in derived_roles,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise internal_error("fetching user role") from e


@router.put("/users/role")
async def update_user_role(request: Request, payload: UserRoleUpdateRequest):
    """Admin-only role update for a target user."""
    admin_user_id = "anonymous"
    target_user_id = payload.targetUserId.strip()
    try:
        assert_role_management_enabled()
        admin_user_id = require_admin_role(request)
        enforce_rate_limit("role-set", admin_user_id, RATE_LIMIT_ALERTS_PER_WINDOW)

        if not target_user_id:
            raise HTTPException(status_code=400, detail="targetUserId is required.")

        normalized_role = normalize_role_name(payload.role)
        if normalized_role not in ASSIGNABLE_ROLES:
            allowed = ", ".join(sorted(ASSIGNABLE_ROLES))
            raise HTTPException(status_code=400, detail=f"Invalid role. Allowed values: {allowed}.")

        target_user_ref = db.collection("users").document(target_user_id)
        target_doc = target_user_ref.get()
        if not target_doc.exists:
            raise HTTPException(status_code=404, detail="Target user not found.")

        is_admin_role = normalized_role == "admin"
        target_user_ref.set({
            "role": normalized_role,
            "roles": [normalized_role],
            "isAdmin": is_admin_role,
            "roleUpdatedAt": datetime.datetime.now(datetime.timezone.utc),
            "roleUpdatedBy": admin_user_id,
        }, merge=True)

        claims_synced = True
        claims_error = None
        try:
            user_record = firebase_auth.get_user(target_user_id)
            existing_claims = user_record.custom_claims or {}
            updated_claims = {
                **existing_claims,
                "role": normalized_role,
                "roles": [normalized_role],
                "isAdmin": is_admin_role,
            }
            firebase_auth.set_custom_user_claims(target_user_id, updated_claims)
        except Exception as e:
            claims_synced = False
            claims_error = public_message(e)
            logger.warning("Custom-claims sync failed; role saved in Firestore only", exc_info=True)

        audit_operation("role-update", admin_user_id, "success", {
            "targetUserId": target_user_id,
            "role": normalized_role,
            "claimsSynced": claims_synced,
        })

        return {
            "success": True,
            "userId": target_user_id,
            "role": normalized_role,
            "roles": [normalized_role],
            "isAdmin": is_admin_role,
            "claimsSynced": claims_synced,
            "claimsError": claims_error,
        }
    except HTTPException as e:
        audit_operation("role-update", admin_user_id, "error", {
            "targetUserId": target_user_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("role-update", admin_user_id, "error", {
            "targetUserId": target_user_id,
            "error": public_message(e),
        })
        raise internal_error("updating user role") from e


@router.post("/users/push-token")
async def register_push_token(request: Request, userId: str = Form(...), token: str = Form(...)):
    """Store Expo push token for a user."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        enforce_rate_limit("push-token", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)
        db.collection("users").document(effective_user_id).set({"pushToken": token}, merge=True)
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise internal_error("registering push token") from e


@router.get("/users/{user_id}/preferences")
async def get_preferences(user_id: str, request: Request):
    """Get notification preferences for a user."""
    effective_user_id = resolve_request_user_id(request, claimed_user_id=user_id, required=API_REQUIRE_AUTH)
    enforce_rate_limit("preferences-read", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)
    return get_user_prefs(effective_user_id)


@router.put("/users/{user_id}/preferences")
async def update_preferences(user_id: str, request: Request, prefs: dict = None):
    """Update notification preferences."""
    try:
        effective_user_id = resolve_request_user_id(request, claimed_user_id=user_id, required=API_REQUIRE_AUTH)
        enforce_rate_limit("preferences-write", effective_user_id, RATE_LIMIT_READ_PER_WINDOW)
        db.collection("users").document(effective_user_id).set({"notificationPrefs": prefs}, merge=True)
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise internal_error("updating notification preferences") from e
