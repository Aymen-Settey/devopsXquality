"""Analysis & AI recommendation endpoints."""

import datetime
import numpy as np
import requests as http_requests
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Query
import cloudinary.uploader

from config import db, GEMINI_API_KEY, OPENWEATHER_API_KEY
from ml.constants import (
    CLASS_NAMES, DISEASE_INFO,
    LOCAL_RECOMMENDATIONS, generate_local_recommendation,
)
from ml.model import model, preprocess_image
from services.notifications import send_push_if_allowed

router = APIRouter()


@router.post("/analyze")
async def analyze_image(
    file: UploadFile = File(...),
    userId: str = Form(...),
    latitude: float = Form(None),
    longitude: float = Form(None),
    groveId: str = Form(None),
):
    if not model:
        raise HTTPException(status_code=500, detail="Inference model is not loaded.")

    try:
        contents = await file.read()

        upload_result = cloudinary.uploader.upload(contents, folder="olive_analysis")
        image_url = upload_result.get("secure_url")

        preprocessed_img = preprocess_image(contents)
        predictions = model.predict(preprocessed_img)
        class_idx = np.argmax(predictions[0])
        confidence = float(predictions[0][class_idx])

        if class_idx >= len(CLASS_NAMES):
            disease_name = "Unknown"
        else:
            disease_name = CLASS_NAMES[class_idx]

        info = DISEASE_INFO.get(disease_name, {
            "description": "Unknown disease or pest detected.",
            "severity": "Low"
        })

        if latitude is not None and longitude is not None and not groveId:
            try:
                from shapely.geometry import Point, Polygon as ShapelyPolygon
                scan_point = Point(longitude, latitude)
                user_groves = db.collection("groves").where("userId", "==", userId).get()
                for gdoc in user_groves:
                    g = gdoc.to_dict()
                    raw_coords = g.get("geometry", {}).get("coordinates", [])
                    if not raw_coords:
                        continue
                    ring = raw_coords
                    if isinstance(raw_coords[0], list) and isinstance(raw_coords[0][0], list):
                        ring = raw_coords[0]
                    poly_coords = [(c[0], c[1]) if isinstance(c, list) else (c.get("lng", 0), c.get("lat", 0)) for c in ring]
                    if len(poly_coords) >= 3 and ShapelyPolygon(poly_coords).contains(scan_point):
                        groveId = gdoc.id
                        print(f"Auto-linked scan to grove: {g.get('name')} ({gdoc.id})")
                        break
            except Exception as e:
                print(f"Auto-detect grove error (non-fatal): {e}")

        analysis_data = {
            "userId": userId,
            "diseaseName": disease_name,
            "confidence": confidence,
            "severity": info["severity"],
            "description": info["description"],
            "imageUrl": image_url,
            "timestamp": datetime.datetime.now(datetime.timezone.utc),
        }
        if latitude is not None and longitude is not None:
            analysis_data["location"] = {"lat": latitude, "lng": longitude}
        if groveId:
            analysis_data["groveId"] = groveId
        analysis_ref = db.collection("analysis_history").add(analysis_data)
        analysis_id = analysis_ref[1].id

        if disease_name != "Healthy":
            grove_name = "Field scan"
            if groveId:
                grove_doc = db.collection("groves").document(groveId).get()
                if grove_doc.exists:
                    grove_name = grove_doc.to_dict().get("name", grove_name)

            disease_alert = {
                "userId": userId,
                "groveId": groveId or "",
                "groveName": grove_name,
                "type": "disease_detection",
                "severity": "anomaly" if info["severity"] == "High" else "watch",
                "message": f"{disease_name} detected with {confidence*100:.0f}% confidence. Use AI recommendation for treatment guidance.",
                "ndviCurrent": None,
                "ndviBaseline": None,
                "deviation": 0,
                "date": datetime.datetime.now(datetime.timezone.utc),
                "read": False,
                "metadata": {"diseaseName": disease_name, "confidence": confidence, "imageUrl": image_url},
            }
            db.collection("alerts").add(disease_alert)
            send_push_if_allowed(userId, "disease_detection", disease_alert["severity"],
                f"Disease Detected: {disease_name}",
                f"{confidence*100:.0f}% confidence. Use AI recommendation for treatment guidance.")

        return {
            "analysisId": analysis_id,
            "diseaseName": disease_name,
            "confidence": confidence,
            "severity": info["severity"],
            "description": info["description"],
            "imageUrl": image_url
        }

    except Exception as e:
        print(f"Error during analysis: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/analysis/{analysis_id}")
async def delete_analysis(analysis_id: str, userId: str = Query(...)):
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
        print(f"Error deleting analysis: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/smart-recommendation")
async def smart_recommendation(
    diseaseName: str = Form(...),
    confidence: float = Form(...),
    severity: str = Form(...),
    lat: float = Form(None),
    lon: float = Form(None),
    groveId: str = Form(None),
):
    """Single AI call that returns BOTH text advice AND structured treatment steps."""
    import json as json_module

    weather_context = ""
    weather_data = None
    if lat is not None and lon is not None and OPENWEATHER_API_KEY:
        try:
            weather_url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric"
            weather = http_requests.get(weather_url, timeout=5).json()
            weather_data = {
                "temp": weather["main"]["temp"], "humidity": weather["main"]["humidity"],
                "wind": weather["wind"]["speed"], "description": weather["weather"][0]["description"],
            }
            weather_context = (
                f"Temperature: {weather_data['temp']}\u00b0C, "
                f"Humidity: {weather_data['humidity']}%, "
                f"Wind: {weather_data['wind']} m/s, "
                f"Conditions: {weather_data['description']}"
            )
        except Exception:
            pass

    month = datetime.datetime.now().month
    season = "Winter" if month in [12,1,2] else "Spring" if month in [3,4,5] else "Summer" if month in [6,7,8] else "Autumn"

    grove_name = ""
    grove_area = 0
    scans_ctx = ""
    treatments_ctx = ""
    ndvi_ctx = ""
    if groveId:
        try:
            gd = db.collection("groves").document(groveId).get()
            if gd.exists:
                grove_name = gd.to_dict().get("name", "")
                grove_area = gd.to_dict().get("areaHectares", 0)
        except Exception:
            pass
        try:
            scans = db.collection("analysis_history").where("groveId", "==", groveId).get()
            scan_list = sorted([s.to_dict() for s in scans], key=lambda x: str(x.get("timestamp", "")), reverse=True)[:5]
            if scan_list:
                scans_ctx = "Recent scans: " + ", ".join(f"{s.get('diseaseName','')} ({str(s.get('timestamp',''))[:10]})" for s in scan_list)
        except Exception:
            pass
        try:
            logs = db.collection("treatment_logs").where("groveId", "==", groveId).get()
            log_list = sorted([l.to_dict() for l in logs], key=lambda x: str(x.get("date", "")), reverse=True)[:5]
            if log_list:
                treatments_ctx = "Recent treatments: " + ", ".join(f"{l.get('product','')} ({str(l.get('date',''))[:10]})" for l in log_list)
        except Exception:
            pass
        try:
            vi_docs = db.collection("groves").document(groveId).collection("vi_timeseries").get()
            vi_list = sorted([v.to_dict() for v in vi_docs], key=lambda x: x.get("date", ""), reverse=True)[:5]
            ndvi_vals = [v.get("ndvi", {}).get("mean", 0) for v in vi_list if isinstance(v.get("ndvi"), dict)]
            if ndvi_vals:
                ndvi_ctx = f"NDVI trend: {' \u2192 '.join(f'{v:.3f}' for v in ndvi_vals)}"
        except Exception:
            pass

    grove_info = f"Grove: {grove_name} ({grove_area} ha)" if grove_name else ""

    if GEMINI_API_KEY:
        try:
            from google import genai

            prompt = f"""You are an expert olive tree agronomist. Based on this diagnosis, provide BOTH a text recommendation AND a structured treatment plan.

Diagnosis: {diseaseName} ({confidence * 100:.1f}% confidence, {severity} severity)
{grove_info}
Season: {season} ({datetime.datetime.now().strftime('%B %Y')})
{f"Weather: {weather_context}" if weather_context else ""}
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

            client = genai.Client(api_key=GEMINI_API_KEY)
            response = client.models.generate_content(model="gemini-2.0-flash", contents=prompt)
            text = response.text.strip()
            if "```json" in text:
                text = text.split("```json")[1].split("```")[0].strip()
            elif "```" in text:
                text = text.split("```")[1].split("```")[0].strip()
            data = json_module.loads(text)
            return {
                "recommendation": data.get("advice", ""),
                "steps": data.get("steps", []),
                "source": "gemini",
                "context": {"weather": weather_data, "season": season, "groveName": grove_name, "groveArea": grove_area},
            }

        except Exception as e:
            print(f"Gemini API error (falling back to local): {e}")

    recommendation = generate_local_recommendation(diseaseName, confidence, severity, weather_context)

    info = LOCAL_RECOMMENDATIONS.get(diseaseName, LOCAL_RECOMMENDATIONS["Healthy"])
    fallback_steps = []
    day_offsets = [0, 3, 7, 14, 21]
    for i, action in enumerate(info["actions"]):
        desc = action
        if grove_area > 0:
            desc += f" Coverage: {grove_area} hectares."
        if weather_data and weather_data.get("temp", 20) > 35:
            desc += " Apply in early morning or evening due to high temperature."
        fallback_steps.append({
            "title": action.split("\u2014")[0].split("(")[0].strip()[:50],
            "description": desc,
            "dayOffset": day_offsets[i] if i < len(day_offsets) else (i * 7),
            "priority": "high" if i == 0 else "medium" if i < 3 else "low",
        })

    return {
        "recommendation": recommendation,
        "steps": fallback_steps,
        "source": "local",
        "context": {"weather": weather_data, "season": season, "groveName": grove_name, "groveArea": grove_area},
    }
