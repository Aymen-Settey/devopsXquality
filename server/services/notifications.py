"""Push notification helpers and weather alert creation."""

import datetime
import logging

import requests as http_requests

from config import db, EXPO_PUSH_URL, DEFAULT_PREFERENCES

logger = logging.getLogger("oliveguard.notifications")


def get_user_prefs(user_id: str) -> dict:
    """Get notification preferences for a user, with defaults."""
    doc = db.collection("users").document(user_id).get()
    if doc.exists:
        data = doc.to_dict()
        prefs = data.get("notificationPrefs", {})
        # Merge with defaults
        result = {**DEFAULT_PREFERENCES}
        result.update({k: v for k, v in prefs.items() if v is not None})
        if "enabledTypes" in prefs:
            result["enabledTypes"] = {**DEFAULT_PREFERENCES["enabledTypes"], **prefs["enabledTypes"]}
        return result
    return {**DEFAULT_PREFERENCES}


def should_notify(user_id: str, alert_type: str, severity: str, grove_id: str = "") -> bool:
    """Check if a push notification should be sent based on user preferences."""
    prefs = get_user_prefs(user_id)
    if not prefs.get("pushEnabled", True):
        return False
    # Severity threshold
    threshold = prefs.get("severityThreshold", "watch")
    if threshold == "anomaly" and severity == "watch":
        return False
    # Alert type enabled
    enabled_types = prefs.get("enabledTypes", {})
    if not enabled_types.get(alert_type, True):
        return False
    # Muted groves
    if grove_id and grove_id in prefs.get("mutedGroves", []):
        return False
    # Quiet hours
    qstart = prefs.get("quietHoursStart")
    qend = prefs.get("quietHoursEnd")
    if qstart is not None and qend is not None:
        now_hour = datetime.datetime.now().hour
        if qstart > qend:  # e.g., 22 to 7 (overnight)
            if now_hour >= qstart or now_hour < qend:
                return False
        else:
            if qstart <= now_hour < qend:
                return False
    return True


def send_push_if_allowed(user_id: str, alert_type: str, severity: str, title: str, body: str):
    """Send Expo push notification if user preferences allow it."""
    try:
        if not should_notify(user_id, alert_type, severity):
            return
        user_doc = db.collection("users").document(user_id).get()
        if not user_doc.exists:
            return
        token = user_doc.to_dict().get("pushToken")
        if not token:
            return
        http_requests.post(EXPO_PUSH_URL, json={
            "to": token,
            "title": title,
            "body": body,
            "sound": "default",
            "data": {"type": alert_type},
        }, timeout=5)
    except Exception as e:
        # Type de l'erreur seulement : le message peut contenir le jeton push de l'appareil. Pas de
        # user_id, qui vient de la requête (log injection, pythonsecurity:S5145) : l'identifiant de
        # requête [req=...] de la ligne suffit à retrouver l'appel.
        logger.warning("Push notification failed: %s", type(e).__name__)


def check_weather_alerts(user_id: str, grove_id: str, grove_name: str, weather: dict):
    """Create weather alerts based on extreme conditions. Deduplicates within 24h."""
    temp = weather.get("main", {}).get("temp", 20)
    humidity = weather.get("main", {}).get("humidity", 50)
    wind = weather.get("wind", {}).get("speed", 0)

    alerts_to_create = []
    if temp < 2:
        alerts_to_create.append(("weather_frost", "anomaly",
            f"Frost warning at {grove_name}: {temp:.1f}\u00b0C. Protect young trees and irrigate to raise ground temperature."))
    if temp > 40:
        alerts_to_create.append(("weather_heat", "watch",
            f"Heat stress at {grove_name}: {temp:.1f}\u00b0C. Increase irrigation and consider shade netting."))
    if humidity > 85:
        alerts_to_create.append(("weather_fungal", "watch",
            f"High humidity at {grove_name}: {humidity}%. Conditions favor fungal diseases. Monitor for Peacock Spot."))
    if wind > 13.9:  # ~50 km/h in m/s
        alerts_to_create.append(("weather_storm", "watch",
            f"Strong winds at {grove_name}: {wind:.1f} m/s. Secure young trees and delay spraying."))

    for alert_type, severity, message in alerts_to_create:
        # Deduplicate: check if same type alert exists within 24h
        cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=24)
        existing = db.collection("alerts") \
            .where("userId", "==", user_id) \
            .where("type", "==", alert_type) \
            .where("groveId", "==", grove_id) \
            .limit(1).get()
        # Simple dedup: skip if recent alert of same type exists for this grove
        skip = False
        for doc in existing:
            d = doc.to_dict()
            alert_date = d.get("date")
            if alert_date and hasattr(alert_date, "timestamp"):
                if alert_date.timestamp() > cutoff.timestamp():
                    skip = True
                    break
        if skip:
            continue

        alert_data = {
            "userId": user_id,
            "groveId": grove_id,
            "groveName": grove_name,
            "type": alert_type,
            "severity": severity,
            "message": message,
            "ndviCurrent": None,
            "ndviBaseline": None,
            "deviation": 0,
            "date": datetime.datetime.now(datetime.timezone.utc),
            "read": False,
            "metadata": {"temp": temp, "humidity": humidity, "windSpeed": wind},
        }
        db.collection("alerts").add(alert_data)
        send_push_if_allowed(user_id, alert_type, severity,
            f"Weather Alert: {grove_name}", message)
