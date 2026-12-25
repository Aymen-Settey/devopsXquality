"""Business rules for treatment plan steps (pure functions: no Firestore, no FastAPI).

Extracted from routers/treatments.py::update_treatment_step without behaviour change (PA-19).
"""

import json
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


# ─── Treatment plan generation (extracted from ai_generate_treatment_plan, PA-19) ───

DEFAULT_PLAN_STEPS = [
    {"title": "Consult agronomist", "description": "Get professional diagnosis.", "dayOffset": 0},
    {"title": "Apply recommended treatment", "description": "Follow agronomist advice.", "dayOffset": 3},
    {"title": "Monitor and re-assess", "description": "Check for improvement.", "dayOffset": 14},
]


def season_for_month(month: int) -> str:
    """Season (northern hemisphere) used in the prompt and the plan context."""
    if month in [12, 1, 2]:
        return "Winter"
    if month in [3, 4, 5]:
        return "Spring"
    if month in [6, 7, 8]:
        return "Summer"
    return "Autumn"


def parse_weather(payload: Mapping[str, Any]) -> Dict[str, Any]:
    """Fields kept from an OpenWeather 'current weather' response."""
    return {
        "temp": payload["main"]["temp"], "humidity": payload["main"]["humidity"],
        "wind": payload["wind"]["speed"], "description": payload["weather"][0]["description"],
    }


def weather_context(weather: Optional[Mapping[str, Any]]) -> str:
    """Weather line of the prompt, or "" without weather data."""
    if not weather:
        return ""
    return (f"Weather: {weather['temp']}\u00b0C, {weather['humidity']}% humidity, "
            f"{weather['wind']} m/s wind, {weather['description']}")


def scans_context(scans: Iterable[Mapping[str, Any]]) -> str:
    """The 5 most recent scans of the grove, or "" if there is none."""
    recent = sorted(scans, key=lambda x: str(x.get("timestamp", "")), reverse=True)[:5]
    if not recent:
        return ""
    return "Recent scans: " + ", ".join(
        f"{s.get('diseaseName', '')} ({str(s.get('timestamp', ''))[:10]})" for s in recent)


def treatments_context(logs: Iterable[Mapping[str, Any]]) -> str:
    """The 5 most recent treatments of the grove, or "" if there is none."""
    recent = sorted(logs, key=lambda x: str(x.get("date", "")), reverse=True)[:5]
    if not recent:
        return ""
    return "Recent treatments: " + ", ".join(
        f"{log.get('product', '')} on {str(log.get('date', ''))[:10]}" for log in recent)


def ndvi_context(vi_records: Iterable[Mapping[str, Any]]) -> str:
    """NDVI trend of the 5 most recent readings (recent to old), or ""."""
    recent = sorted(vi_records, key=lambda x: x.get("date", ""), reverse=True)[:5]
    values = [v.get("ndvi", {}).get("mean", 0) for v in recent if isinstance(v.get("ndvi"), dict)]
    if not values:
        return ""
    trend = " \u2192 ".join(f"{v:.3f}" for v in values)
    return f"NDVI trend (recent\u2192old): {trend}"


def build_treatment_prompt(
    *, disease_name: str, confidence: float, severity: str, grove_name: str, grove_area: Any,
    season: str, month_year: str, weather_ctx: str, scans_ctx: str, treatments_ctx: str, ndvi_ctx: str,
) -> str:
    """Prompt sent to Gemini (text unchanged from the original route)."""
    return f"""You are an expert olive tree agronomist. Generate a personalized treatment plan.

Disease: {disease_name} ({confidence*100:.0f}% confidence, {severity} severity)
Location: {grove_name} ({grove_area} ha)
Season: {season} ({month_year})
{weather_ctx}

Grove History:
{scans_ctx if scans_ctx else '- No previous scans'}
{treatments_ctx if treatments_ctx else '- No previous treatments'}
{ndvi_ctx if ndvi_ctx else '- No NDVI data available'}

Generate exactly 5-7 treatment steps as a JSON array. Each step must have:
- "title": short action name (e.g., "Apply copper fungicide")
- "description": detailed instructions specific to the conditions above (2-3 sentences)
- "dayOffset": days from today (0 = today, 3 = in 3 days, etc.)
- "priority": "high", "medium", or "low"

IMPORTANT:
- Don't repeat treatments already recently applied
- Adjust timing for current weather (e.g., delay spraying if rain expected)
- Include product quantities appropriate for {grove_area} hectares
- Consider {season} season timing for olive trees
- If NDVI is declining, increase urgency

Return ONLY the JSON array, no other text."""


def parse_gemini_steps(text: str) -> Any:
    """Steps parsed from Gemini's answer (optional ```json fence). Raises on invalid JSON.

    The parsed JSON is returned as-is, like the original route (no schema validation).
    """
    text = text.strip()
    if "```json" in text:
        text = text.split("```json")[1].split("```")[0].strip()
    elif "```" in text:
        text = text.split("```")[1].split("```")[0].strip()
    return json.loads(text)


def describe_step(description: str, weather: Optional[Mapping[str, Any]], grove_area: Any) -> str:
    """Template description completed with weather notes and grove coverage."""
    if weather and weather.get("temp", 20) > 35:
        description += f" Note: High temperature ({weather['temp']}\u00b0C) \u2014 apply in early morning or evening."
    if weather and weather.get("humidity", 50) > 80:
        description += f" Note: High humidity ({weather['humidity']}%) \u2014 monitor for secondary fungal issues."
    if grove_area > 0:
        description += f" Coverage: {grove_area} hectares."
    return description


def fallback_steps(
    disease_name: str, weather: Optional[Mapping[str, Any]], grove_area: Any,
    schedules: Mapping[str, Any],
) -> list:
    """Template plan used when Gemini is not available or fails."""
    return [
        {
            "title": s["title"],
            "description": describe_step(s["description"], weather, grove_area),
            "dayOffset": s["dayOffset"],
            "priority": "high" if s["dayOffset"] == 0 else "medium",
        }
        for s in schedules.get(disease_name, DEFAULT_PLAN_STEPS)
    ]


def plan_context(weather: Optional[Mapping[str, Any]], season: str, grove_name: str, grove_area: Any) -> Dict[str, Any]:
    """Context returned with the preview plan."""
    return {"weather": weather, "season": season, "groveName": grove_name, "groveArea": grove_area}
