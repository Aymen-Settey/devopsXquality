"""Treatment plans, treatment logs, and grove timeline endpoints."""

import datetime
from typing import Optional
from fastapi import APIRouter, HTTPException, Query, Form, UploadFile, File
from pydantic import BaseModel
import requests as http_requests
import cloudinary
import cloudinary.uploader

from config import db, GEMINI_API_KEY, OPENWEATHER_API_KEY
from utils import haversine_meters, normalize_geometry
from ml.constants import TREATMENT_SCHEDULES

router = APIRouter()


class StepUpdate(BaseModel):
    completed: Optional[bool] = None
    title: Optional[str] = None
    description: Optional[str] = None
    dueDate: Optional[str] = None
    notes: Optional[str] = None
    photoUrl: Optional[str] = None
    product: Optional[str] = None
    quantity: Optional[str] = None
    completionLat: Optional[float] = None
    completionLng: Optional[float] = None


@router.post("/treatment-plans/ai-generate")
async def ai_generate_treatment_plan(
    userId: str = Form(...),
    groveId: str = Form(...),
    diseaseName: str = Form(...),
    confidence: float = Form(0.0),
    severity: str = Form("Medium"),
    latitude: float = Form(None),
    longitude: float = Form(None),
):
    """AI-powered treatment plan generation. Returns preview steps (NOT saved yet)."""
    try:
        import json as json_module

        # 1. Gather context
        grove_name = "Unknown Grove"
        grove_area = 0
        grove_doc = db.collection("groves").document(groveId).get()
        if grove_doc.exists:
            gd = grove_doc.to_dict()
            grove_name = gd.get("name", grove_name)
            grove_area = gd.get("areaHectares", 0)

        # Weather
        weather_ctx = ""
        weather_data = None
        if latitude and longitude and OPENWEATHER_API_KEY:
            try:
                wr = http_requests.get(
                    f"https://api.openweathermap.org/data/2.5/weather?lat={latitude}&lon={longitude}&appid={OPENWEATHER_API_KEY}&units=metric",
                    timeout=5).json()
                weather_data = {
                    "temp": wr["main"]["temp"], "humidity": wr["main"]["humidity"],
                    "wind": wr["wind"]["speed"], "description": wr["weather"][0]["description"]
                }
                weather_ctx = f"Weather: {weather_data['temp']}\u00b0C, {weather_data['humidity']}% humidity, {weather_data['wind']} m/s wind, {weather_data['description']}"
            except Exception:
                pass

        # Season
        month = datetime.datetime.now().month
        season = "Winter" if month in [12,1,2] else "Spring" if month in [3,4,5] else "Summer" if month in [6,7,8] else "Autumn"

        # Grove history: last 5 scans
        scans_ctx = ""
        try:
            scans = db.collection("analysis_history").where("groveId", "==", groveId).get()
            scan_list = sorted([s.to_dict() for s in scans], key=lambda x: str(x.get("timestamp", "")), reverse=True)[:5]
            if scan_list:
                scans_ctx = "Recent scans: " + ", ".join(
                    f"{s.get('diseaseName','')} ({str(s.get('timestamp',''))[:10]})" for s in scan_list)
        except Exception:
            pass

        # Recent treatments
        treatments_ctx = ""
        try:
            logs = db.collection("treatment_logs").where("groveId", "==", groveId).get()
            log_list = sorted([l.to_dict() for l in logs], key=lambda x: str(x.get("date", "")), reverse=True)[:5]
            if log_list:
                treatments_ctx = "Recent treatments: " + ", ".join(
                    f"{l.get('product','')} on {str(l.get('date',''))[:10]}" for l in log_list)
        except Exception:
            pass

        # NDVI trend
        ndvi_ctx = ""
        try:
            vi_docs = db.collection("groves").document(groveId).collection("vi_timeseries").get()
            vi_list = sorted([v.to_dict() for v in vi_docs], key=lambda x: x.get("date", ""), reverse=True)[:5]
            if vi_list:
                ndvi_vals = [v.get("ndvi", {}).get("mean", 0) for v in vi_list if isinstance(v.get("ndvi"), dict)]
                if ndvi_vals:
                    ndvi_ctx = f"NDVI trend (recent\u2192old): {' \u2192 '.join(f'{v:.3f}' for v in ndvi_vals)}"
        except Exception:
            pass

        # 2. Build prompt
        prompt = f"""You are an expert olive tree agronomist. Generate a personalized treatment plan.

Disease: {diseaseName} ({confidence*100:.0f}% confidence, {severity} severity)
Location: {grove_name} ({grove_area} ha)
Season: {season} ({datetime.datetime.now().strftime('%B %Y')})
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

        # 3. Try Gemini
        steps = None
        try:
            if GEMINI_API_KEY:
                from google import genai
                client = genai.Client(api_key=GEMINI_API_KEY)
                response = client.models.generate_content(model="gemini-2.0-flash", contents=prompt)
                text = response.text.strip()
                # Extract JSON from response
                if "```json" in text:
                    text = text.split("```json")[1].split("```")[0].strip()
                elif "```" in text:
                    text = text.split("```")[1].split("```")[0].strip()
                steps = json_module.loads(text)
        except Exception as e:
            print(f"Gemini treatment generation failed (using fallback): {e}")

        # 4. Fallback to enhanced templates
        if not steps:
            base = TREATMENT_SCHEDULES.get(diseaseName, [
                {"title": "Consult agronomist", "description": "Get professional diagnosis.", "dayOffset": 0},
                {"title": "Apply recommended treatment", "description": "Follow agronomist advice.", "dayOffset": 3},
                {"title": "Monitor and re-assess", "description": "Check for improvement.", "dayOffset": 14},
            ])
            steps = []
            for s in base:
                desc = s["description"]
                if weather_data and weather_data.get("temp", 20) > 35:
                    desc += f" Note: High temperature ({weather_data['temp']}\u00b0C) \u2014 apply in early morning or evening."
                if weather_data and weather_data.get("humidity", 50) > 80:
                    desc += f" Note: High humidity ({weather_data['humidity']}%) \u2014 monitor for secondary fungal issues."
                if grove_area > 0:
                    desc += f" Coverage: {grove_area} hectares."
                steps.append({
                    "title": s["title"],
                    "description": desc,
                    "dayOffset": s["dayOffset"],
                    "priority": "high" if s["dayOffset"] == 0 else "medium",
                })

        return {
            "steps": steps,
            "context": {
                "weather": weather_data,
                "season": season,
                "groveName": grove_name,
                "groveArea": grove_area,
            }
        }

    except Exception as e:
        print(f"Error AI-generating treatment plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/treatment-plans/confirm")
async def confirm_treatment_plan(
    userId: str = Form(...),
    groveId: str = Form(...),
    diseaseName: str = Form(...),
    analysisId: str = Form(None),
    latitude: float = Form(None),
    longitude: float = Form(None),
    steps_json: str = Form(...),
):
    """Confirm and save a treatment plan with farmer-reviewed steps."""
    try:
        import json as json_module
        now = datetime.datetime.now(datetime.timezone.utc)
        steps = json_module.loads(steps_json)

        grove_name = "Unknown Grove"
        grove_doc = db.collection("groves").document(groveId).get()
        if grove_doc.exists:
            grove_name = grove_doc.to_dict().get("name", grove_name)

        scan_location = None
        if latitude is not None and longitude is not None:
            scan_location = {"lat": latitude, "lng": longitude}

        plan_data = {
            "userId": userId,
            "groveId": groveId,
            "groveName": grove_name,
            "diseaseName": diseaseName,
            "analysisId": analysisId,
            "scanLocation": scan_location,
            "status": "active",
            "createdAt": now,
        }
        plan_ref = db.collection("treatment_plans").add(plan_data)
        plan_id = plan_ref[1].id

        created_steps = []
        for idx, step in enumerate(steps):
            due = now + datetime.timedelta(days=step.get("dayOffset", idx * 3))
            step_data = {
                "title": step.get("title", f"Step {idx+1}"),
                "description": step.get("description", ""),
                "dueDate": due,
                "completed": False,
                "completedAt": None,
                "order": idx,
            }
            ref = db.collection("treatment_plans").document(plan_id).collection("steps").add(step_data)
            created_steps.append({"id": ref[1].id, **step_data, "dueDate": due.isoformat()})

        return {"id": plan_id, **plan_data, "createdAt": now.isoformat(), "steps": created_steps}

    except Exception as e:
        print(f"Error confirming treatment plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/treatment-plans")
async def get_treatment_plans(userId: str = Query(...)):
    """Get all treatment plans for a user with their steps."""
    try:
        plans_snap = db.collection("treatment_plans") \
            .where("userId", "==", userId) \
            .get()

        plans = []
        for plan_doc in plans_snap:
            plan = plan_doc.to_dict()
            plan["id"] = plan_doc.id
            if plan.get("createdAt") and hasattr(plan["createdAt"], "isoformat"):
                plan["createdAt"] = plan["createdAt"].isoformat()

            steps_snap = db.collection("treatment_plans").document(plan_doc.id) \
                .collection("steps").get()
            steps = []
            for step_doc in steps_snap:
                step = step_doc.to_dict()
                step["id"] = step_doc.id
                if step.get("dueDate") and hasattr(step["dueDate"], "isoformat"):
                    step["dueDate"] = step["dueDate"].isoformat()
                if step.get("completedAt") and hasattr(step["completedAt"], "isoformat"):
                    step["completedAt"] = step["completedAt"].isoformat()
                steps.append(step)

            steps.sort(key=lambda s: s.get("order", 0))
            plan["steps"] = steps
            plans.append(plan)

        plans.sort(key=lambda p: p.get("createdAt", ""), reverse=True)
        return {"plans": plans}

    except Exception as e:
        print(f"Error fetching treatment plans: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/treatment-plans/{plan_id}/steps/{step_id}")
async def update_treatment_step(plan_id: str, step_id: str, body: StepUpdate):
    """Update a treatment plan step. Auto-creates log on completion. Supports undo."""
    try:
        step_ref = db.collection("treatment_plans").document(plan_id) \
            .collection("steps").document(step_id)
        step_doc = step_ref.get()
        if not step_doc.exists:
            raise HTTPException(status_code=404, detail="Step not found")

        now = datetime.datetime.now(datetime.timezone.utc)
        current_step = step_doc.to_dict()
        update_data = {}

        # Sequential enforcement: can't complete a step if previous steps aren't done
        if body.completed and body.completed is True:
            current_order = current_step.get("order", 0)
            if current_order > 0:
                all_steps_snap = db.collection("treatment_plans").document(plan_id) \
                    .collection("steps").get()
                for s in all_steps_snap:
                    sd = s.to_dict()
                    if sd.get("order", 0) < current_order and not sd.get("completed", False):
                        raise HTTPException(status_code=400, detail="Complete previous steps first")

        if body.completed is not None:
            update_data["completed"] = body.completed
            if body.completed:
                update_data["completedAt"] = now
            else:
                update_data["completedAt"] = None
        if body.title is not None:
            update_data["title"] = body.title
        if body.description is not None:
            update_data["description"] = body.description
        if body.dueDate is not None:
            update_data["dueDate"] = body.dueDate
        if body.notes is not None:
            update_data["notes"] = body.notes
        if body.photoUrl is not None:
            update_data["photoUrl"] = body.photoUrl
        if body.product is not None:
            update_data["product"] = body.product or ""
        if body.quantity is not None:
            update_data["quantity"] = body.quantity or ""

        # Store completion GPS location and compute distance from scan
        distance_from_scan = None
        if body.completionLat is not None and body.completionLng is not None:
            update_data["completionLocation"] = {
                "lat": body.completionLat,
                "lng": body.completionLng,
                "timestamp": now,
            }
            plan_doc_for_loc = db.collection("treatment_plans").document(plan_id).get()
            if plan_doc_for_loc.exists:
                scan_loc = plan_doc_for_loc.to_dict().get("scanLocation")
                if scan_loc and scan_loc.get("lat") and scan_loc.get("lng"):
                    distance_from_scan = round(haversine_meters(
                        scan_loc["lat"], scan_loc["lng"],
                        body.completionLat, body.completionLng
                    ), 1)
                    update_data["distanceFromScan"] = distance_from_scan

        if update_data:
            step_ref.update(update_data)

        # If a step was undone, revert plan to active
        if body.completed is False:
            plan_snap = db.collection("treatment_plans").document(plan_id).get()
            if plan_snap.exists and plan_snap.to_dict().get("status") == "completed":
                db.collection("treatment_plans").document(plan_id).update({"status": "active"})

        # Auto-create treatment log when step is completed
        if body.completed:
            plan_doc = db.collection("treatment_plans").document(plan_id).get()
            if plan_doc.exists:
                plan = plan_doc.to_dict()
                step_data = step_doc.to_dict()
                title_lower = (step_data.get("title", "") or "").lower()
                if "spray" in title_lower or "fungicide" in title_lower or "acaricide" in title_lower or "sulfur" in title_lower or "copper" in title_lower:
                    t_type = "spray"
                elif "prune" in title_lower or "pruning" in title_lower or "remov" in title_lower:
                    t_type = "pruning"
                elif "mite" in title_lower or "biological" in title_lower or "predator" in title_lower:
                    t_type = "biological"
                elif "fertil" in title_lower or "nitrogen" in title_lower:
                    t_type = "fertilizer"
                else:
                    t_type = "other"

                db.collection("treatment_logs").add({
                    "userId": plan.get("userId"),
                    "groveId": plan.get("groveId"),
                    "groveName": plan.get("groveName"),
                    "date": now,
                    "treatmentType": t_type,
                    "product": body.product or step_data.get("title", ""),
                    "quantity": body.quantity or "",
                    "targetDisease": plan.get("diseaseName"),
                    "notes": body.notes or f"Completed step: {step_data.get('title', '')}",
                    "photoUrl": body.photoUrl,
                    "weather": None,
                    "createdAt": now,
                    "planId": plan_id,
                    "stepId": step_id,
                })

        # Return updated step
        updated = step_ref.get().to_dict()
        updated["id"] = step_id
        for field in ["dueDate", "completedAt"]:
            if updated.get(field) and hasattr(updated[field], "isoformat"):
                updated[field] = updated[field].isoformat()
        return updated

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error updating treatment step: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/treatment-plans/{plan_id}/steps/{step_id}/upload-photo")
async def upload_step_photo(plan_id: str, step_id: str, file: UploadFile = File(...)):
    """Upload a photo for a treatment step. Returns the Cloudinary URL."""
    try:
        contents = await file.read()
        result = cloudinary.uploader.upload(contents, folder="treatment_steps")
        photo_url = result.get("secure_url")
        return {"photoUrl": photo_url}
    except Exception as e:
        print(f"Error uploading step photo: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/treatment-plans/{plan_id}/steps/{step_id}")
async def delete_treatment_step(plan_id: str, step_id: str):
    """Delete a single step from a treatment plan and reorder remaining steps."""
    try:
        step_ref = db.collection("treatment_plans").document(plan_id) \
            .collection("steps").document(step_id)
        step_doc = step_ref.get()
        if not step_doc.exists:
            raise HTTPException(status_code=404, detail="Step not found")

        deleted_order = step_doc.to_dict().get("order", 0)
        step_ref.delete()

        remaining = db.collection("treatment_plans").document(plan_id) \
            .collection("steps").get()
        for s in remaining:
            sd = s.to_dict()
            if sd.get("order", 0) > deleted_order:
                s.reference.update({"order": sd["order"] - 1})

        return {"success": True}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error deleting step: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/treatment-plans/{plan_id}")
async def delete_treatment_plan(plan_id: str):
    """Delete a treatment plan and all its steps."""
    try:
        plan_ref = db.collection("treatment_plans").document(plan_id)
        plan_doc = plan_ref.get()
        if not plan_doc.exists:
            raise HTTPException(status_code=404, detail="Plan not found")

        steps = plan_ref.collection("steps").get()
        for step_doc in steps:
            step_doc.reference.delete()

        plan_ref.delete()
        return {"success": True}

    except HTTPException:
        raise
    except Exception as e:
        print(f"Error deleting treatment plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/treatment-plans/{plan_id}/complete")
async def complete_treatment_plan(plan_id: str):
    """Manually mark a treatment plan as completed (all steps must be done)."""
    try:
        plan_ref = db.collection("treatment_plans").document(plan_id)
        plan_doc = plan_ref.get()
        if not plan_doc.exists:
            raise HTTPException(status_code=404, detail="Plan not found")
        if plan_doc.to_dict().get("status") != "active":
            raise HTTPException(status_code=400, detail="Only active plans can be completed")
        all_steps = plan_ref.collection("steps").get()
        if not all(s.to_dict().get("completed", False) for s in all_steps):
            raise HTTPException(status_code=400, detail="All steps must be completed first")
        plan_ref.update({"status": "completed"})
        return {"success": True, "status": "completed"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error completing treatment plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/treatment-plans/{plan_id}/archive")
async def archive_treatment_plan(plan_id: str):
    """Archive a completed treatment plan (soft hide from map)."""
    try:
        plan_ref = db.collection("treatment_plans").document(plan_id)
        plan_doc = plan_ref.get()
        if not plan_doc.exists:
            raise HTTPException(status_code=404, detail="Plan not found")
        if plan_doc.to_dict().get("status") != "completed":
            raise HTTPException(status_code=400, detail="Only completed plans can be archived")
        plan_ref.update({"status": "archived"})
        return {"success": True, "status": "archived"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error archiving treatment plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/treatment-plans/{plan_id}/unarchive")
async def unarchive_treatment_plan(plan_id: str):
    """Restore an archived treatment plan back to completed status."""
    try:
        plan_ref = db.collection("treatment_plans").document(plan_id)
        plan_doc = plan_ref.get()
        if not plan_doc.exists:
            raise HTTPException(status_code=404, detail="Plan not found")
        if plan_doc.to_dict().get("status") != "archived":
            raise HTTPException(status_code=400, detail="Only archived plans can be unarchived")
        plan_ref.update({"status": "completed"})
        return {"success": True, "status": "completed"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error unarchiving treatment plan: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/treatment-logs")
async def create_treatment_log(
    userId: str = Form(...),
    groveId: str = Form(...),
    date: str = Form(...),
    treatmentType: str = Form(...),
    product: str = Form(""),
    quantity: str = Form(""),
    targetDisease: str = Form(None),
    notes: str = Form(None),
    photo: UploadFile = File(None),
):
    """Log a treatment application with optional photo and auto-fetched weather."""
    try:
        now = datetime.datetime.now(datetime.timezone.utc)

        grove_name = "Unknown Grove"
        lat, lon = None, None
        grove_doc = db.collection("groves").document(groveId).get()
        if grove_doc.exists:
            grove = grove_doc.to_dict()
            grove_name = grove.get("name", grove_name)
            geom = normalize_geometry(grove.get("geometry", {}))
            ring = geom.get("coordinates", [[]])[0]
            if ring and len(ring) >= 3:
                lat = sum(c[1] for c in ring) / len(ring)
                lon = sum(c[0] for c in ring) / len(ring)

        # Auto-fetch weather at grove centroid
        weather_data = None
        if lat is not None and lon is not None and OPENWEATHER_API_KEY:
            try:
                weather_url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric"
                weather_resp = http_requests.get(weather_url, timeout=5).json()
                weather_data = {
                    "temp": weather_resp["main"]["temp"],
                    "humidity": weather_resp["main"]["humidity"],
                    "windSpeed": weather_resp["wind"]["speed"],
                    "description": weather_resp["weather"][0]["description"],
                }
            except Exception:
                pass

        # Upload photo to Cloudinary if provided
        photo_url = None
        if photo:
            photo_bytes = await photo.read()
            upload_result = cloudinary.uploader.upload(photo_bytes, folder="treatment_logs")
            photo_url = upload_result.get("secure_url")

        log_data = {
            "userId": userId,
            "groveId": groveId,
            "groveName": grove_name,
            "date": date,
            "treatmentType": treatmentType,
            "product": product,
            "quantity": quantity,
            "targetDisease": targetDisease,
            "notes": notes,
            "photoUrl": photo_url,
            "weather": weather_data,
            "createdAt": now,
        }
        log_ref = db.collection("treatment_logs").add(log_data)

        return {"id": log_ref[1].id, **log_data, "createdAt": now.isoformat()}

    except Exception as e:
        print(f"Error creating treatment log: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/treatment-logs")
async def get_treatment_logs(userId: str = Query(...), groveId: str = Query(None)):
    """Get treatment logs for a user, optionally filtered by grove."""
    try:
        q = db.collection("treatment_logs").where("userId", "==", userId)
        if groveId:
            q = q.where("groveId", "==", groveId)
        logs_snap = q.get()

        logs = []
        for log_doc in logs_snap:
            log = log_doc.to_dict()
            log["id"] = log_doc.id
            for field in ["date", "createdAt"]:
                if log.get(field) and hasattr(log[field], "isoformat"):
                    log[field] = log[field].isoformat()
            logs.append(log)

        logs.sort(key=lambda l: l.get("date", ""), reverse=True)
        return {"logs": logs}

    except Exception as e:
        print(f"Error fetching treatment logs: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/groves/{grove_id}/timeline")
async def grove_timeline(grove_id: str, limit: int = Query(50)):
    """Aggregate events from multiple sources into a unified grove timeline."""
    try:
        events = []

        # 1. Disease detections from analysis_history
        analyses = db.collection("analysis_history") \
            .where("groveId", "==", grove_id).get()
        for doc in analyses:
            d = doc.to_dict()
            ts = d.get("timestamp")
            date_str = ts.isoformat() if ts and hasattr(ts, "isoformat") else str(ts) if ts else ""
            events.append({
                "type": "detection",
                "date": date_str,
                "title": d.get("diseaseName", "Unknown"),
                "description": f"Detected with {d.get('confidence', 0)*100:.0f}% confidence. Severity: {d.get('severity', 'N/A')}",
                "metadata": {"analysisId": doc.id, "imageUrl": d.get("imageUrl")},
            })

        # 2. Treatment logs
        logs = db.collection("treatment_logs") \
            .where("groveId", "==", grove_id).get()
        for doc in logs:
            d = doc.to_dict()
            ts = d.get("date")
            date_str = ts.isoformat() if ts and hasattr(ts, "isoformat") else str(ts) if ts else ""
            events.append({
                "type": "treatment",
                "date": date_str,
                "title": d.get("product", "Treatment"),
                "description": f"{d.get('treatmentType', '')} \u2014 {d.get('quantity', '')}",
                "metadata": {"logId": doc.id, "photoUrl": d.get("photoUrl")},
            })

        # 3. Alerts
        alerts = db.collection("alerts") \
            .where("groveId", "==", grove_id).get()
        for doc in alerts:
            d = doc.to_dict()
            ts = d.get("date")
            date_str = ts.isoformat() if ts and hasattr(ts, "isoformat") else str(ts) if ts else ""
            events.append({
                "type": "alert",
                "date": date_str,
                "title": f"{d.get('groveName', 'Grove')} alert",
                "description": d.get("message", ""),
                "metadata": {"alertId": doc.id, "severity": d.get("severity")},
            })

        # 4. Completed treatment plan steps
        plans = db.collection("treatment_plans") \
            .where("groveId", "==", grove_id).get()
        for plan_doc in plans:
            steps_snap = db.collection("treatment_plans").document(plan_doc.id) \
                .collection("steps").where("completed", "==", True).get()
            plan_data = plan_doc.to_dict()
            for step_doc in steps_snap:
                s = step_doc.to_dict()
                ts = s.get("completedAt") or s.get("dueDate")
                date_str = ts.isoformat() if ts and hasattr(ts, "isoformat") else str(ts) if ts else ""
                events.append({
                    "type": "plan_step",
                    "date": date_str,
                    "title": s.get("title", "Plan step"),
                    "description": f"Plan: {plan_data.get('diseaseName', '')} \u2014 {s.get('description', '')}",
                    "metadata": {"planId": plan_doc.id, "stepId": step_doc.id},
                })

        # 5. NDVI readings (last 10)
        try:
            ndvi_docs = db.collection("groves").document(grove_id) \
                .collection("vi_timeseries").order_by("date", direction="DESCENDING").limit(10).get()
            for doc in ndvi_docs:
                d = doc.to_dict()
                ts = d.get("date")
                ndvi_date_str = ts.isoformat() if ts and hasattr(ts, "isoformat") else str(ts) if ts else ""
                ndvi_val = d.get("ndvi", {}).get("mean") if isinstance(d.get("ndvi"), dict) else d.get("ndvi")
                events.append({
                    "type": "ndvi",
                    "date": ndvi_date_str,
                    "title": "NDVI Reading",
                    "description": f"NDVI value: {ndvi_val:.4f}" if ndvi_val is not None else "NDVI value: N/A",
                    "metadata": {"ndvi": d.get("ndvi")},
                })
        except Exception as ndvi_err:
            print(f"Warning: Could not fetch NDVI timeseries for grove {grove_id}: {ndvi_err}")

        # Sort by date descending and limit
        events.sort(key=lambda e: e["date"] or "", reverse=True)
        events = events[:limit]

        return {"groveId": grove_id, "events": events}

    except Exception as e:
        print(f"Error building grove timeline: {e}")
        raise HTTPException(status_code=500, detail=str(e))
