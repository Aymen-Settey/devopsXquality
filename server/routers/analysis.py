"""Analysis & AI recommendation endpoints."""

import logging
import datetime
import os
import requests as http_requests
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Query
import cloudinary.uploader

from config import db, GEMINI_API_KEY, OPENWEATHER_API_KEY
from ml.constants import (
    CLASS_NAMES, DISEASE_INFO,
    LOCAL_RECOMMENDATIONS, generate_local_recommendation,
)
from ml.model import model, preprocess_image
from services import analysis as analysis_rules
from services import treatments as step_rules
from services.notifications import send_push_if_allowed
from services.errors import internal_error

# PA-16 : routes « def » et non « async def » (même raison que routers/treatments.py).
router = APIRouter()
logger = logging.getLogger("oliveguard.analysis")
# PA-14 : délai court pour Cloudinary ; sans lui, une panne peut faire attendre la requête sans limite.
CLOUDINARY_TIMEOUT_SECONDS = float(os.getenv("CLOUDINARY_TIMEOUT_SECONDS", "10"))


def _auto_link_grove(user_id, latitude, longitude):
    """Id of the user's grove containing the scan point, or None (not found or read error)."""
    try:
        user_groves = db.collection("groves").where("userId", "==", user_id).get()
        found = analysis_rules.grove_containing(
            latitude, longitude, ((gdoc.id, gdoc.to_dict()) for gdoc in user_groves))
        if found:
            grove_id, _ = found
            logger.info("Scan auto-linked to grove %s", grove_id)
            return grove_id
    except Exception:
        logger.warning("Grove auto-detection failed; scan not linked", exc_info=True)
    return None


def _alert_grove_name(grove_id):
    """Name shown in the disease alert ("Field scan" without a known grove)."""
    if grove_id:
        grove_doc = db.collection("groves").document(grove_id).get()
        if grove_doc.exists:
            return grove_doc.to_dict().get("name", "Field scan")
    return "Field scan"


def _upload_scan(contents):
    """URL of the scan on Cloudinary, or None if Cloudinary fails (the diagnosis is still returned)."""
    try:
        upload_result = cloudinary.uploader.upload(
            contents, folder="olive_analysis", timeout=CLOUDINARY_TIMEOUT_SECONDS)
        return upload_result.get("secure_url")
    except Exception:
        logger.warning("Cloudinary upload failed; diagnosis returned without image", exc_info=True)
        return None


@router.post("/analyze")
def analyze_image(
    file: UploadFile = File(...),
    userId: str = Form(...),
    latitude: float = Form(None),
    longitude: float = Form(None),
    groveId: str = Form(None),
):
    if not model:
        raise HTTPException(status_code=500, detail="Inference model is not loaded.")

    try:
        contents = file.file.read()

        # PA-14 : le modèle est local, il passe avant Cloudinary. En v0, une panne de Cloudinary
        # empêchait le diagnostic (500) ; maintenant le diagnostic est rendu, sans image.
        predictions = model.predict(preprocess_image(contents))
        disease_name, confidence = analysis_rules.disease_from_prediction(predictions[0], CLASS_NAMES)
        info = analysis_rules.disease_info(disease_name, DISEASE_INFO)
        image_url = _upload_scan(contents)

        if latitude is not None and longitude is not None and not groveId:
            groveId = _auto_link_grove(userId, latitude, longitude) or groveId

        analysis_data = analysis_rules.build_analysis_record(
            user_id=userId, disease_name=disease_name, confidence=confidence, info=info,
            image_url=image_url, now=datetime.datetime.now(datetime.timezone.utc),
            latitude=latitude, longitude=longitude, grove_id=groveId)
        analysis_id = db.collection("analysis_history").add(analysis_data)[1].id

        if disease_name != "Healthy":
            disease_alert = analysis_rules.build_disease_alert(
                user_id=userId, grove_id=groveId, grove_name=_alert_grove_name(groveId),
                disease_name=disease_name, confidence=confidence, info=info, image_url=image_url,
                now=datetime.datetime.now(datetime.timezone.utc))
            db.collection("alerts").add(disease_alert)
            send_push_if_allowed(*analysis_rules.disease_push(userId, disease_alert))

        return analysis_rules.analysis_response(analysis_id, analysis_data)

    except HTTPException:
        raise
    except Exception as e:
        raise internal_error("during analysis") from e


@router.delete("/analysis/{analysis_id}")
def delete_analysis(analysis_id: str, userId: str = Query(...)):
    """Delete an analysis record and cascade-delete related alerts and treatment plans."""
    try:
        analysis_ref = db.collection("analysis_history").document(analysis_id)
        analysis_doc = analysis_ref.get()
        if not analysis_doc.exists:
            raise HTTPException(status_code=404, detail="Analysis not found")
        analysis = analysis_doc.to_dict() or {}
        if analysis.get("userId") != userId:
            raise HTTPException(status_code=403, detail="Not authorized")

        image_url = analysis.get("imageUrl", "")

        deleted_alerts = 0
        if image_url:
            alert_docs = db.collection("alerts").where("userId", "==", userId).where("metadata.imageUrl", "==", image_url).get()
            for alert_doc in alert_docs:
                alert_doc.reference.delete()
                deleted_alerts += 1

        deleted_plans = 0
        plan_docs = db.collection("treatment_plans").where("analysisId", "==", analysis_id).get()
        if not plan_docs:
            grove_id = analysis.get("groveId")
            disease_name = analysis.get("diseaseName")
            if grove_id and disease_name:
                plan_docs = (
                    db.collection("treatment_plans")
                    .where("userId", "==", userId)
                    .where("groveId", "==", grove_id)
                    .where("diseaseName", "==", disease_name)
                    .get()
                )
        for plan_doc in plan_docs:
            steps = plan_doc.reference.collection("steps").get()
            for step_doc in steps:
                step_doc.reference.delete()
            plan_doc.reference.delete()
            deleted_plans += 1

        analysis_ref.delete()

        return {
            "success": True,
            "deletedAlerts": deleted_alerts,
            "deletedPlans": deleted_plans,
        }

    except HTTPException:
        raise
    except Exception as e:
        raise internal_error("deleting analysis") from e


def _recommendation_weather(lat, lon):
    """Current weather at the point, or None (no key, no position, or API failure)."""
    if not (lat is not None and lon is not None and OPENWEATHER_API_KEY):
        return None
    try:
        weather_url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric"
        return step_rules.parse_weather(http_requests.get(weather_url, timeout=5).json())
    except Exception:
        return None


def _safe(read, default=""):
    """Value read from Firestore, or the default if reading or formatting fails."""
    try:
        return read()
    except Exception:
        return default


def _grove_name_and_area(grove_id):
    gd = db.collection("groves").document(grove_id).get()
    if gd.exists:
        return gd.to_dict().get("name", ""), gd.to_dict().get("areaHectares", 0)
    return "", 0


def _grove_history(grove_id):
    """Grove name and area plus the scans, treatments and NDVI sections of the prompt.

    Each part is read separately: a failure only empties that part, as in the original route.
    """
    if not grove_id:
        return {"name": "", "area": 0, "scans": "", "treatments": "", "ndvi": ""}
    name, area = _safe(lambda: _grove_name_and_area(grove_id), ("", 0))
    return {
        "name": name,
        "area": area,
        "scans": _safe(lambda: step_rules.scans_context(
            s.to_dict() for s in db.collection("analysis_history").where("groveId", "==", grove_id).get())),
        "treatments": _safe(lambda: analysis_rules.recent_treatments_brief(
            log.to_dict() for log in db.collection("treatment_logs").where("groveId", "==", grove_id).get())),
        "ndvi": _safe(lambda: analysis_rules.ndvi_trend(
            v.to_dict() for v in db.collection("groves").document(grove_id).collection("vi_timeseries").get())),
    }


def _ask_gemini_recommendation(prompt, context):
    """Recommendation from Gemini, or None (API failure, invalid JSON or not a JSON object)."""
    try:
        from google import genai
        client = genai.Client(api_key=GEMINI_API_KEY)
        response = client.models.generate_content(model="gemini-2.0-flash", contents=prompt)
        data = step_rules.parse_gemini_steps(response.text)
        return analysis_rules.gemini_recommendation(data, context)
    except Exception:
        logger.warning("Gemini recommendation failed; using local rules", exc_info=True)
        return None


@router.post("/smart-recommendation")
def smart_recommendation(
    diseaseName: str = Form(...),
    confidence: float = Form(...),
    severity: str = Form(...),
    lat: float = Form(None),
    lon: float = Form(None),
    groveId: str = Form(None),
):
    """Single AI call that returns BOTH text advice AND structured treatment steps."""
    weather_data = _recommendation_weather(lat, lon)
    weather_context = analysis_rules.weather_line(weather_data)
    now = datetime.datetime.now()
    season = step_rules.season_for_month(now.month)
    grove = _grove_history(groveId)
    context = step_rules.plan_context(weather_data, season, grove["name"], grove["area"])

    if GEMINI_API_KEY:
        prompt = analysis_rules.build_recommendation_prompt(
            disease_name=diseaseName, confidence=confidence, severity=severity,
            grove_name=grove["name"], grove_area=grove["area"], season=season,
            month_year=now.strftime("%B %Y"), weather_ctx=weather_context,
            scans_ctx=grove["scans"], treatments_ctx=grove["treatments"], ndvi_ctx=grove["ndvi"])
        result = _ask_gemini_recommendation(prompt, context)
        if result is not None:
            return result

    recommendation = generate_local_recommendation(diseaseName, confidence, severity, weather_context)
    steps = analysis_rules.local_steps(
        analysis_rules.local_actions(diseaseName, LOCAL_RECOMMENDATIONS), grove["area"], weather_data)
    return analysis_rules.recommendation_response(recommendation, steps, context)
