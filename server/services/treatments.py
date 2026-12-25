"""Business rules for treatment plan steps (pure functions: no Firestore, no FastAPI).

Extracted from routers/treatments.py::update_treatment_step without behaviour change (PA-19).
"""

from typing import Any, Callable, Dict, Iterable, Mapping, Optional

# Optional text fields copied as-is when provided (None = not sent by the client).
_TEXT_FIELDS = ("title", "description", "dueDate", "notes", "photoUrl")
# Fields stored as "" when an empty value is sent.
_EMPTY_AS_BLANK_FIELDS = ("product", "quantity")

# Checked in this order: the first matching keyword wins.
_TREATMENT_KEYWORDS = (
    ("spray", ("spray", "fungicide", "acaricide", "sulfur", "copper")),
    ("pruning", ("prune", "pruning", "remov")),
    ("biological", ("mite", "biological", "predator")),
    ("fertilizer", ("fertil", "nitrogen")),
)


def previous_steps_incomplete(current_order: int, steps: Iterable[Mapping[str, Any]]) -> bool:
    """True if a step with a lower order is not completed yet."""
    return any(
        s.get("order", 0) < current_order and not s.get("completed", False)
        for s in steps
    )


def build_step_update(fields: Mapping[str, Any], now) -> Dict[str, Any]:
    """Fields to write on the step document, from the client request."""
    update_data: Dict[str, Any] = {}
    completed = fields.get("completed")
    if completed is not None:
        update_data["completed"] = completed
        update_data["completedAt"] = now if completed else None
    for name in _TEXT_FIELDS:
        if fields.get(name) is not None:
            update_data[name] = fields[name]
    for name in _EMPTY_AS_BLANK_FIELDS:
        if fields.get(name) is not None:
            update_data[name] = fields[name] or ""
    return update_data


def completion_location(lat: Optional[float], lng: Optional[float], now) -> Optional[Dict[str, Any]]:
    """GPS point where the step was completed, or None if a coordinate is missing."""
    if lat is None or lng is None:
        return None
    return {"lat": lat, "lng": lng, "timestamp": now}


def distance_from_scan(
    scan_loc: Optional[Mapping[str, Any]],
    lat: float,
    lng: float,
    distance_fn: Callable[[float, float, float, float], float],
) -> Optional[float]:
    """Distance in metres (1 decimal) between the scan point and the completion point."""
    if not (scan_loc and scan_loc.get("lat") and scan_loc.get("lng")):
        return None
    return round(distance_fn(scan_loc["lat"], scan_loc["lng"], lat, lng), 1)


def distance_field(
    scan_loc: Optional[Mapping[str, Any]],
    lat: float,
    lng: float,
    distance_fn: Callable[[float, float, float, float], float],
) -> Dict[str, float]:
    """{"distanceFromScan": d} to add to the step update, or {} if there is no valid scan point."""
    distance = distance_from_scan(scan_loc, lat, lng, distance_fn)
    return {} if distance is None else {"distanceFromScan": distance}


def should_reopen_plan(plan: Optional[Mapping[str, Any]]) -> bool:
    """True if undoing a step must put the plan back to "active".

    plan is the plan document as a dict, or None if it does not exist
    (Firestore's DocumentSnapshot.to_dict() returns None for a missing document).
    """
    return plan is not None and plan.get("status") == "completed"


def treatment_type_from_title(title: Optional[str]) -> str:
    """Treatment type deduced from keywords in the step title."""
    title_lower = (title or "").lower()
    for t_type, keywords in _TREATMENT_KEYWORDS:
        if any(k in title_lower for k in keywords):
            return t_type
    return "other"


def build_treatment_log(
    plan: Mapping[str, Any],
    step: Mapping[str, Any],
    fields: Mapping[str, Any],
    plan_id: str,
    step_id: str,
    now,
) -> Dict[str, Any]:
    """Treatment log created automatically when a step is completed."""
    title = step.get("title", "")
    return {
        "userId": plan.get("userId"),
        "groveId": plan.get("groveId"),
        "groveName": plan.get("groveName"),
        "date": now,
        "treatmentType": treatment_type_from_title(title),
        "product": fields.get("product") or title,
        "quantity": fields.get("quantity") or "",
        "targetDisease": plan.get("diseaseName"),
        "notes": fields.get("notes") or f"Completed step: {title}",
        "photoUrl": fields.get("photoUrl"),
        "weather": None,
        "createdAt": now,
        "planId": plan_id,
        "stepId": step_id,
    }


def serialize_step(data: Mapping[str, Any], step_id: str) -> Dict[str, Any]:
    """Step returned to the client: id added, dates as ISO strings."""
    result = dict(data)
    result["id"] = step_id
    for field in ("dueDate", "completedAt"):
        if result.get(field) and hasattr(result[field], "isoformat"):
            result[field] = result[field].isoformat()
    return result
