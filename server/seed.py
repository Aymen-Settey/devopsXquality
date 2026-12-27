"""
Seed script — populates Firestore with realistic test data for aymen@gmail.tn
Run: cd server && python seed.py
"""

import os
import sys
import datetime
import logging
from random import SystemRandom
from dotenv import load_dotenv
import firebase_admin
from firebase_admin import credentials, firestore, auth

load_dotenv()

# Journal commun de l'API (logging_config.py, PA-17). Le service « seed » lance ce fichier depuis
# infra/seed/seed-demo.py : son dossier n'est alors pas dans sys.path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import logging_config  # noqa: E402

logging_config.configure()
logger = logging.getLogger("oliveguard.seed")

# Générateur du système (python:S2245, PA-28) : ces données de démonstration n'ont pas à être rejouables.
rng = SystemRandom()

if not firebase_admin._apps:
    cred = credentials.Certificate(os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH"))
    firebase_admin.initialize_app(cred)

db = firestore.client()

# Find user by email
user = auth.get_user_by_email("aymen@gmail.tn")
USER_ID = user.uid
logger.info("Seeding data for user: %s (uid: %s)", user.email, USER_ID)

NOW = datetime.datetime.now(datetime.timezone.utc)

# ============================================================
# 1. Groves (3 groves in Tunisia olive regions)
# ============================================================
GROVES = [
    {
        "name": "Sfax North Grove",
        "coordinates": [[10.72, 34.78], [10.74, 34.78], [10.74, 34.76], [10.72, 34.76], [10.72, 34.78]],
        "areaHectares": 12.5,
    },
    {
        "name": "Sousse Olive Farm",
        "coordinates": [[10.58, 35.84], [10.60, 35.84], [10.60, 35.82], [10.58, 35.82], [10.58, 35.84]],
        "areaHectares": 8.3,
    },
    {
        "name": "Kairouan Estate",
        "coordinates": [[10.08, 35.68], [10.10, 35.68], [10.10, 35.66], [10.08, 35.66], [10.08, 35.68]],
        "areaHectares": 22.0,
    },
]

grove_ids = []
for g in GROVES:
    # Firestore Admin SDK rejects nested arrays.
    # Store coordinates as flat list of {lng, lat} objects (not wrapped in outer array).
    # Frontend handles both coordinates[0] (web) and coordinates directly (seed/mobile).
    coords_ring = [{"lng": c[0], "lat": c[1]} for c in g["coordinates"]]
    ref = db.collection("groves").add({
        "userId": USER_ID,
        "name": g["name"],
        "geometry": {"type": "Polygon", "coordinates": coords_ring},
        "areaHectares": g["areaHectares"],
        "healthStatus": rng.choice(["healthy", "watch", "healthy"]),
        "lastNdvi": round(rng.uniform(0.45, 0.78), 4),
        "createdAt": NOW - datetime.timedelta(days=rng.randint(30, 90)),
    })
    grove_ids.append(ref[1].id)
    logger.info("Grove: %s -> %s", g["name"], ref[1].id)

# ============================================================
# 2. Analysis History (15 scans over the past 2 weeks)
# ============================================================
DISEASES = [
    {"name": "Healthy", "severity": "None", "desc": "The olive leaf shows no signs of disease or pest damage.", "recs": ["Continue regular irrigation", "Monitor for seasonal pests", "Ensure proper soil nutrition"]},
    {"name": "Peacock Spot", "severity": "Medium", "desc": "Dark-brown spots on the upper leaf surface with yellow halo.", "recs": ["Apply copper-based fungicides", "Prune to improve air circulation", "Remove infected fallen leaves"]},
    {"name": "Aculus olearius", "severity": "Medium", "desc": "Tiny mites causing leaf deformation and silvering.", "recs": ["Use predatory mites as biological control", "Apply sulfur-based treatments", "Avoid excessive nitrogen"]},
]

analysis_ids = []
for i in range(15):
    disease = rng.choices(DISEASES, weights=[6, 5, 4])[0]
    grove_idx = rng.randint(0, 2)
    ts = NOW - datetime.timedelta(days=rng.randint(0, 14), hours=rng.randint(6, 18))
    coords = GROVES[grove_idx]["coordinates"][0]
    lat = coords[1] + rng.uniform(-0.005, 0.005)
    lng = coords[0] + rng.uniform(-0.005, 0.005)

    ref = db.collection("analysis_history").add({
        "userId": USER_ID,
        "diseaseName": disease["name"],
        "confidence": round(rng.uniform(0.72, 0.98), 4),
        "severity": disease["severity"],
        "description": disease["desc"],
        "recommendations": disease["recs"],
        "imageUrl": f"https://placehold.co/400x300/4d8558/white?text={disease['name'].replace(' ', '+')}",
        "timestamp": ts,
        "location": {"lat": lat, "lng": lng},
        "groveId": grove_ids[grove_idx],
    })
    analysis_ids.append(ref[1].id)
logger.info("Created %d analysis records", len(analysis_ids))

# ============================================================
# 3. VI Timeseries (for each grove, 30 days of NDVI data)
# ============================================================
for gid, g in zip(grove_ids, GROVES):
    base_ndvi = rng.uniform(0.55, 0.75)
    for d in range(30):
        date = (NOW - datetime.timedelta(days=30 - d)).strftime("%Y-%m-%d")
        drift = rng.uniform(-0.03, 0.02)
        ndvi = round(max(0.2, min(0.9, base_ndvi + drift)), 4)
        base_ndvi = ndvi

        db.collection("groves").document(gid).collection("vi_timeseries").document(date).set({
            "date": date,
            "ndvi": {"mean": ndvi, "min": round(ndvi - 0.05, 4), "max": round(ndvi + 0.05, 4)},
            "ndre": {"mean": round(ndvi * 0.65, 4), "min": round(ndvi * 0.6, 4), "max": round(ndvi * 0.7, 4)},
            "evi": {"mean": round(ndvi * 0.8, 4), "min": round(ndvi * 0.75, 4), "max": round(ndvi * 0.85, 4)},
            "ndmi": {"mean": round(ndvi * 0.5, 4), "min": round(ndvi * 0.45, 4), "max": round(ndvi * 0.55, 4)},
            "cloudCoverage": round(rng.uniform(0, 40), 1),
        })
    logger.info("VI data: 30 days for %s", g["name"])

# ============================================================
# 4. Alerts (mix of types)
# ============================================================
ALERT_TYPES = [
    {"type": "vi_decline", "severity": "watch", "msg": "NDVI shows moderate decline (0.52 vs baseline 0.68). Monitor closely."},
    {"type": "vi_decline", "severity": "anomaly", "msg": "NDVI dropped significantly (0.35 vs baseline 0.65). Possible disease."},
    {"type": "disease_detection", "severity": "watch", "msg": "Peacock Spot detected with 87% confidence. Apply copper fungicide."},
    {"type": "disease_detection", "severity": "anomaly", "msg": "Aculus olearius detected with 94% confidence. Immediate treatment needed."},
    {"type": "weather_frost", "severity": "anomaly", "msg": "Frost warning: -1.2°C expected tonight. Protect young trees."},
    {"type": "weather_heat", "severity": "watch", "msg": "Heat stress: 42°C recorded. Increase irrigation."},
    {"type": "weather_fungal", "severity": "watch", "msg": "High humidity (92%). Conditions favor Peacock Spot spread."},
]

for i, alert in enumerate(ALERT_TYPES):
    grove_idx = i % 3
    db.collection("alerts").add({
        "userId": USER_ID,
        "groveId": grove_ids[grove_idx],
        "groveName": GROVES[grove_idx]["name"],
        "type": alert["type"],
        "severity": alert["severity"],
        "message": alert["msg"],
        "ndviCurrent": round(rng.uniform(0.3, 0.6), 4) if "vi_" in alert["type"] else None,
        "ndviBaseline": round(rng.uniform(0.6, 0.75), 4) if "vi_" in alert["type"] else None,
        "deviation": round(rng.uniform(1.2, 2.8), 2),
        "date": NOW - datetime.timedelta(days=i, hours=rng.randint(0, 12)),
        "read": i > 3,  # First 4 are unread
        "metadata": {},
    })
logger.info("Created %d alerts", len(ALERT_TYPES))

# ============================================================
# 5. Treatment Plans (2 active, 1 completed)
# ============================================================
PLANS = [
    {
        "grove_idx": 0, "disease": "Peacock Spot", "status": "active",
        "steps": [
            {"title": "Apply copper fungicide (Bordeaux 1%)", "desc": "Spray both leaf surfaces.", "offset": 0, "done": True},
            {"title": "Sanitation pruning", "desc": "Remove infected leaves.", "offset": 3, "done": True},
            {"title": "Follow-up spray", "desc": "Re-apply if rain occurred.", "offset": 14, "done": False},
            {"title": "Inspect and assess", "desc": "Check for new spots.", "offset": 21, "done": False},
        ],
    },
    {
        "grove_idx": 2, "disease": "Aculus olearius", "status": "active",
        "steps": [
            {"title": "Apply sulfur acaricide", "desc": "Wettable sulfur 3-5 g/L.", "offset": 0, "done": True},
            {"title": "Release predatory mites", "desc": "Typhlodromus pyri.", "offset": 5, "done": False},
            {"title": "Reduce nitrogen", "desc": "Adjust fertilization.", "offset": 7, "done": False},
            {"title": "Monitor and re-assess", "desc": "10x lens on leaf undersides.", "offset": 14, "done": False},
        ],
    },
    {
        "grove_idx": 1, "disease": "Peacock Spot", "status": "completed",
        "steps": [
            {"title": "Apply copper fungicide", "desc": "Done.", "offset": 0, "done": True},
            {"title": "Pruning", "desc": "Done.", "offset": 3, "done": True},
            {"title": "Follow-up spray", "desc": "Done.", "offset": 14, "done": True},
            {"title": "Final inspection", "desc": "All clear.", "offset": 21, "done": True},
        ],
    },
]

for plan in PLANS:
    gi = plan["grove_idx"]
    plan_date = NOW - datetime.timedelta(days=18)
    ref = db.collection("treatment_plans").add({
        "userId": USER_ID,
        "groveId": grove_ids[gi],
        "groveName": GROVES[gi]["name"],
        "diseaseName": plan["disease"],
        "status": plan["status"],
        "createdAt": plan_date,
    })
    for j, step in enumerate(plan["steps"]):
        due = plan_date + datetime.timedelta(days=step["offset"])
        db.collection("treatment_plans").document(ref[1].id).collection("steps").add({
            "title": step["title"],
            "description": step["desc"],
            "dueDate": due,
            "completed": step["done"],
            "completedAt": due if step["done"] else None,
            "order": j,
        })
    logger.info("Plan: %s at %s (%s)", plan["disease"], GROVES[gi]["name"], plan["status"])

# ============================================================
# 6. Treatment Logs (8 entries)
# ============================================================
LOGS = [
    {"type": "spray", "product": "Bordeaux mixture 1%", "qty": "50L", "disease": "Peacock Spot"},
    {"type": "spray", "product": "Wettable sulfur 5g/L", "qty": "30L", "disease": "Aculus olearius"},
    {"type": "pruning", "product": "Manual pruning", "qty": "3 hours", "disease": ""},
    {"type": "fertilizer", "product": "NPK 10-10-10", "qty": "25kg/ha", "disease": ""},
    {"type": "irrigation", "product": "Drip irrigation", "qty": "200L/tree", "disease": ""},
    {"type": "spray", "product": "Copper hydroxide 2%", "qty": "40L", "disease": "Peacock Spot"},
    {"type": "biological", "product": "Typhlodromus pyri release", "qty": "500 mites/tree", "disease": "Aculus olearius"},
    {"type": "pruning", "product": "Dead branch removal", "qty": "2 hours", "disease": ""},
]

for i, log in enumerate(LOGS):
    gi = i % 3
    db.collection("treatment_logs").add({
        "userId": USER_ID,
        "groveId": grove_ids[gi],
        "groveName": GROVES[gi]["name"],
        "date": NOW - datetime.timedelta(days=rng.randint(1, 20)),
        "treatmentType": log["type"],
        "product": log["product"],
        "quantity": log["qty"],
        "targetDisease": log["disease"] or None,
        "weatherConditions": {"temp": round(rng.uniform(18, 32), 1), "humidity": rng.randint(40, 75), "wind": round(rng.uniform(1, 8), 1)},
        "notes": f"Applied to {GROVES[gi]['name']}. Conditions favorable.",
        "photoUrl": None,
        "createdAt": NOW - datetime.timedelta(days=rng.randint(1, 20)),
    })
logger.info("Created %d treatment logs", len(LOGS))

# ============================================================
# 7. UAV Inspections (2 entries)
# ============================================================
db.collection("uav_inspections").add({
    "userId": USER_ID,
    "groveId": grove_ids[0],
    "groveName": GROVES[0]["name"],
    "status": "planned",
    "triggerAlertId": None,
    "plannedDate": NOW + datetime.timedelta(days=3),
    "notes": "Scheduled after NDVI decline detected. Survey full grove perimeter.",
    "results": None,
    "createdAt": NOW - datetime.timedelta(days=1),
})
db.collection("uav_inspections").add({
    "userId": USER_ID,
    "groveId": grove_ids[2],
    "groveName": GROVES[2]["name"],
    "status": "completed",
    "triggerAlertId": None,
    "plannedDate": NOW - datetime.timedelta(days=5),
    "notes": "Completed survey. Found 3 stressed tree clusters in NE section.",
    "results": None,
    "createdAt": NOW - datetime.timedelta(days=7),
})
logger.info("Created 2 UAV inspections")

logger.info("Seed complete! Data ready for aymen@gmail.tn")
logger.info("Groves: %d", len(GROVES))
logger.info("Analyses: 15")
logger.info("VI timeseries: 30 days × 3 groves")
logger.info("Alerts: %d (4 unread)", len(ALERT_TYPES))
logger.info("Treatment plans: 3 (2 active, 1 completed)")
logger.info("Treatment logs: %d", len(LOGS))
logger.info("UAV inspections: 2")
