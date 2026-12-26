"""Rules of the analysis and smart recommendation routes (pure functions: no Firestore, no FastAPI).

Extracted from routers/analysis.py::analyze_image and ::smart_recommendation without behaviour
change (PA-19). The prompt and the formats are those of the original route; they differ from
those of services/treatments.py, which is only reused where the code was identical.
"""

from typing import Any, Dict, Iterable, Mapping, Optional, Tuple

import numpy as np

_UNKNOWN_DISEASE_INFO = {"description": "Unknown disease or pest detected.", "severity": "Low"}
_DAY_OFFSETS = [0, 3, 7, 14, 21]
_PUSH_SUFFIX = "Use AI recommendation for treatment guidance."


# ─── Image analysis (extracted from analyze_image) ─────────────────────────────

def disease_from_prediction(probabilities, class_names) -> Tuple[str, float]:
    """Most probable class and its confidence; "Unknown" when the index is outside class_names."""
    class_idx = np.argmax(probabilities)
    confidence = float(probabilities[class_idx])
    if class_idx >= len(class_names):
        return "Unknown", confidence
    return class_names[class_idx], confidence


def disease_info(disease_name: str, table: Mapping[str, Any]) -> Mapping[str, Any]:
    """Description and severity of the disease, with a Low-severity default."""
    return table.get(disease_name, _UNKNOWN_DISEASE_INFO)


def grove_ring(geometry_coords: list) -> list:
    """(lng, lat) points of a grove outline: GeoJSON [[[lng, lat]]], flat [[lng, lat]] or {lng, lat}."""
    ring = geometry_coords
    if isinstance(geometry_coords[0], list) and isinstance(geometry_coords[0][0], list):
        ring = geometry_coords[0]
    return [(c[0], c[1]) if isinstance(c, list) else (c.get("lng", 0), c.get("lat", 0)) for c in ring]


def grove_containing(latitude: float, longitude: float, groves: Iterable[Tuple[str, Mapping[str, Any]]]):
    """(id, name) of the first grove whose outline contains the point, or None.

    Groves without coordinates or with fewer than 3 points are skipped. A malformed outline
    raises, which stops the search, as in the original route.
    """
    from shapely.geometry import Point, Polygon as ShapelyPolygon

    scan_point = Point(longitude, latitude)
    for grove_id, g in groves:
        raw_coords = g.get("geometry", {}).get("coordinates", [])
        if not raw_coords:
            continue
        poly_coords = grove_ring(raw_coords)
        if len(poly_coords) >= 3 and ShapelyPolygon(poly_coords).contains(scan_point):
            return grove_id, g.get("name")
    return None


def build_analysis_record(*, user_id, disease_name, confidence, info, image_url, now,
                          latitude, longitude, grove_id) -> Dict[str, Any]:
    """Document written to analysis_history."""
    record = {
        "userId": user_id,
        "diseaseName": disease_name,
        "confidence": confidence,
        "severity": info["severity"],
        "description": info["description"],
        "imageUrl": image_url,
        "timestamp": now,
    }
    if latitude is not None and longitude is not None:
        record["location"] = {"lat": latitude, "lng": longitude}
    if grove_id:
        record["groveId"] = grove_id
    return record


def build_disease_alert(*, user_id, grove_id, grove_name, disease_name, confidence, info,
                        image_url, now) -> Dict[str, Any]:
    """Alert written when the scan is not healthy ("anomaly" for a High severity, else "watch")."""
    return {
        "userId": user_id,
        "groveId": grove_id or "",
        "groveName": grove_name,
        "type": "disease_detection",
        "severity": "anomaly" if info["severity"] == "High" else "watch",
        "message": f"{disease_name} detected with {confidence*100:.0f}% confidence. {_PUSH_SUFFIX}",
        "ndviCurrent": None,
        "ndviBaseline": None,
        "deviation": 0,
        "date": now,
        "read": False,
        "metadata": {"diseaseName": disease_name, "confidence": confidence, "imageUrl": image_url},
    }


def disease_push(user_id: str, alert: Mapping[str, Any]) -> tuple:
    """Arguments of send_push_if_allowed for a disease alert."""
    disease_name = alert["metadata"]["diseaseName"]
    confidence = alert["metadata"]["confidence"]
    return (user_id, "disease_detection", alert["severity"], f"Disease Detected: {disease_name}",
            f"{confidence*100:.0f}% confidence. {_PUSH_SUFFIX}")


def analysis_response(analysis_id: str, record: Mapping[str, Any]) -> Dict[str, Any]:
    """Body returned by POST /analyze."""
    return {
        "analysisId": analysis_id,
        "diseaseName": record["diseaseName"],
        "confidence": record["confidence"],
        "severity": record["severity"],
        "description": record["description"],
        "imageUrl": record["imageUrl"],
    }


# ─── Smart recommendation (extracted from smart_recommendation) ────────────────

def weather_line(weather: Optional[Mapping[str, Any]]) -> str:
    """Weather sentence of the recommendation, or "" without weather data."""
    if not weather:
        return ""
    return (
        f"Temperature: {weather['temp']}\u00b0C, "
        f"Humidity: {weather['humidity']}%, "
        f"Wind: {weather['wind']} m/s, "
        f"Conditions: {weather['description']}"
    )


def recent_treatments_brief(logs: Iterable[Mapping[str, Any]]) -> str:
    """The 5 most recent treatments as "product (date)", or "" if there is none."""
    recent = sorted(logs, key=lambda x: str(x.get("date", "")), reverse=True)[:5]
    if not recent:
        return ""
    return "Recent treatments: " + ", ".join(
        f"{log.get('product', '')} ({str(log.get('date', ''))[:10]})" for log in recent)


def ndvi_trend(vi_records: Iterable[Mapping[str, Any]]) -> str:
    """Mean NDVI of the 5 most recent records (recent first), or "" if there is none."""
    recent = sorted(vi_records, key=lambda x: x.get("date", ""), reverse=True)[:5]
    values = [v.get("ndvi", {}).get("mean", 0) for v in recent if isinstance(v.get("ndvi"), dict)]
    if not values:
        return ""
    return f"NDVI trend: {' \u2192 '.join(f'{v:.3f}' for v in values)}"


def build_recommendation_prompt(*, disease_name, confidence, severity, grove_name, grove_area,
                                season, month_year, weather_ctx, scans_ctx, treatments_ctx,
                                ndvi_ctx) -> str:
    """Gemini prompt, identical to the one of the original route."""
    grove_info = f"Grove: {grove_name} ({grove_area} ha)" if grove_name else ""
    return f"""You are an expert olive tree agronomist. Based on this diagnosis, provide BOTH a text recommendation AND a structured treatment plan.

Diagnosis: {disease_name} ({confidence * 100:.1f}% confidence, {severity} severity)
{grove_info}
Season: {season} ({month_year})
{f"Weather: {weather_ctx}" if weather_ctx else ""}
{scans_ctx}
{treatments_ctx}
{ndvi_ctx}

Respond in this EXACT JSON format (no other text):
{{
  "advice": "A detailed 150-200 word recommendation covering: assessment of the situation, key considerations based on weather/season, when to act (immediate/this week/this month), and one preventive tip.",
  "steps": [
    {{
      "title": "Short action name",
      "description": "Detailed 2-3 sentence instructions specific to the conditions above. Include product quantities for {grove_area} ha if relevant.",
      "dayOffset": 0,
      "priority": "high"
    }}
  ]
}}

Generate 5-7 steps. Consider:
- Don't repeat treatments already recently applied
- Adjust timing for current weather and season
- {f"Product quantities for {grove_area} hectares" if grove_area else "Practical quantities"}
- Include monitoring/inspection steps between treatment steps"""


def gemini_recommendation(data: Any, context: Mapping[str, Any]) -> Dict[str, Any]:
    """Response built from Gemini's parsed JSON. Raises when it is not an object (no .get)."""
    return {
        "recommendation": data.get("advice", ""),
        "steps": data.get("steps", []),
        "source": "gemini",
        "context": context,
    }


def local_steps(actions: Iterable[str], grove_area: Any, weather: Optional[Mapping[str, Any]]) -> list:
    """Fallback steps built from the local recommendation actions."""
    steps = []
    for i, action in enumerate(actions):
        desc = action
        if grove_area > 0:
            desc += f" Coverage: {grove_area} hectares."
        if weather and weather.get("temp", 20) > 35:
            desc += " Apply in early morning or evening due to high temperature."
        steps.append({
            "title": action.split("\u2014")[0].split("(")[0].strip()[:50],
            "description": desc,
            "dayOffset": _DAY_OFFSETS[i] if i < len(_DAY_OFFSETS) else (i * 7),
            "priority": "high" if i == 0 else "medium" if i < 3 else "low",
        })
    return steps


def local_actions(disease_name: str, recommendations: Mapping[str, Any]) -> list:
    """Actions of the disease, or those of "Healthy" for an unknown disease."""
    return recommendations.get(disease_name, recommendations["Healthy"])["actions"]


def recommendation_response(recommendation: str, steps: list, context: Mapping[str, Any]) -> Dict[str, Any]:
    """Body returned by the local fallback."""
    return {"recommendation": recommendation, "steps": steps, "source": "local", "context": context}
