"""Weather API and weather alert endpoints."""

import requests as http_requests
from fastapi import APIRouter, HTTPException, Form, Request

from config import db, OPENWEATHER_API_KEY
from utils import normalize_geometry
from auth import (
    enforce_rate_limit, resolve_request_user_id,
    require_operator_role, get_grove_and_authorize,
)
from config import RATE_LIMIT_ALERTS_PER_WINDOW
from services.notifications import check_weather_alerts

router = APIRouter()


@router.get("/weather")
async def get_weather(lat: float, lon: float):
    """Fetch current weather + 5-day forecast for a location."""
    try:
        current_url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric"
        current = http_requests.get(current_url, timeout=10).json()

        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric&cnt=40"
        forecast = http_requests.get(forecast_url, timeout=10).json()

        daily = {}
        for item in forecast.get("list", []):
            date = item["dt_txt"][:10]
            if date not in daily:
                daily[date] = {
                    "date": date,
                    "tempMin": item["main"]["temp_min"],
                    "tempMax": item["main"]["temp_max"],
                    "humidity": item["main"]["humidity"],
                    "description": item["weather"][0]["description"],
                    "icon": item["weather"][0]["icon"],
                    "rain": 0,
                }
            else:
                daily[date]["tempMin"] = min(daily[date]["tempMin"], item["main"]["temp_min"])
                daily[date]["tempMax"] = max(daily[date]["tempMax"], item["main"]["temp_max"])
            daily[date]["rain"] += item.get("rain", {}).get("3h", 0)

        return {
            "current": {
                "temp": current["main"]["temp"],
                "feelsLike": current["main"]["feels_like"],
                "humidity": current["main"]["humidity"],
                "windSpeed": current["wind"]["speed"],
                "description": current["weather"][0]["description"],
                "icon": current["weather"][0]["icon"],
            },
            "forecast": list(daily.values())[:5],
        }
    except Exception as e:
        print(f"Weather API error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/weather/check-alerts")
async def check_weather_alerts_endpoint(request: Request, userId: str = Form(...), groveId: str = Form(...)):
    """Check weather at a grove and create alerts for extreme conditions."""
    try:
        from config import API_REQUIRE_AUTH
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("weather-check", f"{effective_user_id}:{groveId}", RATE_LIMIT_ALERTS_PER_WINDOW)

        _, grove, _ = get_grove_and_authorize(request, groveId)
        if grove.get("userId") and grove.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="Grove does not belong to userId.")

        grove_name = grove.get("name", "Unknown")
        geom = normalize_geometry(grove.get("geometry", {}))
        ring = geom.get("coordinates", [[]])[0]
        if not ring or len(ring) < 3:
            raise HTTPException(status_code=400, detail="Grove has no coordinates")
        lat = sum(c[1] for c in ring) / len(ring)
        lon = sum(c[0] for c in ring) / len(ring)

        weather_url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather = http_requests.get(weather_url, timeout=10).json()
        check_weather_alerts(effective_user_id, groveId, grove_name, weather)
        return {"checked": True, "temp": weather["main"]["temp"], "humidity": weather["main"]["humidity"]}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Weather alert check error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
